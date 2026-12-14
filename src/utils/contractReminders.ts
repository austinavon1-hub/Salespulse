import type { SalesAppState } from '../types/sales.ts';

export type ContractReminderStatus = 'none' | 'active' | 'reminder_due' | 'expired';

export interface ContractStatusEvaluation {
  status: ContractReminderStatus;
  startDateIso: string;
  endDateIso: string;
  triggerDateIso: string | null;
  daysRemaining: number | null;
  summary: string;
}

export interface ContractExpiryReminder {
  id: string;
  source: 'client_revenue' | 'pipeline';
  clientName: string;
  branchId: string;
  branchName: string;
  regionId: string;
  regionName: string;
  ownerName: string;
  monthlyValueLakhs: number;
  contractStartDate: string;
  contractEndDate: string;
  triggerDateIso: string;
  daysRemaining: number;
  status: 'reminder_due' | 'expired';
}

export function toIsoDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function formatContractDate(raw?: string | null): string {
  const dt = parseIsoDate(raw);
  if (!dt) return 'Not set';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Computes the reminder trigger date exactly 1 calendar month and 15 days
 * prior to the contract end date (clamping month-end overflow cleanly).
 */
export function computeReminderTriggerDate(endDateIso?: string | null): Date | null {
  const end = parseIsoDate(endDateIso);
  if (!end) return null;

  const origDay = end.getDate();
  const targetMonth = end.getMonth() - 1;
  const targetYear = end.getFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;

  const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(origDay, daysInTargetMonth);

  const minusOneMonth = new Date(targetYear, normalizedMonth, clampedDay);
  minusOneMonth.setDate(minusOneMonth.getDate() - 15);
  minusOneMonth.setHours(0, 0, 0, 0);
  return minusOneMonth;
}

export function evaluateContractStatus(
  contractStartDate?: string | null,
  contractEndDate?: string | null,
  referenceDate: Date = new Date()
): ContractStatusEvaluation {
  const startIso = contractStartDate?.trim() || '';
  const endIso = contractEndDate?.trim() || '';
  const end = parseIsoDate(endIso);
  const trigger = computeReminderTriggerDate(endIso);

  if (!end || !trigger) {
    return {
      status: 'none',
      startDateIso: startIso,
      endDateIso: endIso,
      triggerDateIso: null,
      daysRemaining: null,
      summary: 'No contract expiry date',
    };
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  today.setHours(0, 0, 0, 0);

  const msPerDay = 86_400_000;
  const daysRemaining = Math.round((end.getTime() - today.getTime()) / msPerDay);
  const triggerDateIso = toIsoDateString(trigger);

  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      status: 'expired',
      startDateIso: startIso,
      endDateIso: endIso,
      triggerDateIso,
      daysRemaining,
      summary: `Agreement expired ${overdueDays} day${overdueDays === 1 ? '' : 's'} ago`,
    };
  }

  if (today.getTime() >= trigger.getTime()) {
    return {
      status: 'reminder_due',
      startDateIso: startIso,
      endDateIso: endIso,
      triggerDateIso,
      daysRemaining,
      summary:
        daysRemaining === 0
          ? 'Agreement expires today'
          : `Expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'} (1M 15D reminder)`,
    };
  }

  return {
    status: 'active',
    startDateIso: startIso,
    endDateIso: endIso,
    triggerDateIso,
    daysRemaining,
    summary: `Reminder on ${formatContractDate(triggerDateIso)}`,
  };
}

export function collectContractReminders(
  state: SalesAppState,
  branchIds: string[],
  referenceDate: Date = new Date()
): ContractExpiryReminder[] {
  const branchSet = new Set(branchIds);
  const branchById = new Map(state.branches.map((b) => [b.id, b]));
  const regionById = new Map(state.regions.map((r) => [r.id, r]));
  const seenKeys = new Set<string>();
  const reminders: ContractExpiryReminder[] = [];

  for (const client of state.clientRevenues) {
    if (!branchSet.has(client.branchId) || !client.contractEndDate) continue;
    const evalRes = evaluateContractStatus(
      client.contractStartDate,
      client.contractEndDate,
      referenceDate
    );
    if (evalRes.status !== 'reminder_due' && evalRes.status !== 'expired') continue;

    const dedupeKey = `${client.clientName.trim().toLowerCase()}::${client.contractEndDate}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const br = branchById.get(client.branchId);
    const reg = regionById.get(client.regionId);
    reminders.push({
      id: `cr-${client.id}`,
      source: 'client_revenue',
      clientName: client.clientName,
      branchId: client.branchId,
      branchName: br?.name || client.branchId,
      regionId: client.regionId,
      regionName: reg?.name || 'Region',
      ownerName: client.accountOwner,
      monthlyValueLakhs: client.monthlyTarget,
      contractStartDate: client.contractStartDate || '',
      contractEndDate: client.contractEndDate,
      triggerDateIso: evalRes.triggerDateIso || '',
      daysRemaining: evalRes.daysRemaining ?? 0,
      status: evalRes.status,
    });
  }

  for (const deal of state.pipelineDeals) {
    if (!branchSet.has(deal.branchId) || deal.stage === 'Lost' || !deal.contractEndDate) continue;
    const evalRes = evaluateContractStatus(
      deal.contractStartDate,
      deal.contractEndDate,
      referenceDate
    );
    if (evalRes.status !== 'reminder_due' && evalRes.status !== 'expired') continue;

    const dedupeKey = `${deal.clientName.trim().toLowerCase()}::${deal.contractEndDate}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const br = branchById.get(deal.branchId);
    const reg = regionById.get(deal.regionId);
    reminders.push({
      id: `pipe-${deal.id}`,
      source: 'pipeline',
      clientName: deal.clientName,
      branchId: deal.branchId,
      branchName: br?.name || deal.branchId,
      regionId: deal.regionId,
      regionName: reg?.name || 'Region',
      ownerName: deal.ownerName,
      monthlyValueLakhs: deal.amount,
      contractStartDate: deal.contractStartDate || '',
      contractEndDate: deal.contractEndDate,
      triggerDateIso: evalRes.triggerDateIso || '',
      daysRemaining: evalRes.daysRemaining ?? 0,
      status: evalRes.status,
    });
  }

  return reminders.sort((a, b) => a.daysRemaining - b.daysRemaining);
}
