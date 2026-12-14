import type {
  AppAlert,
  BranchRecord,
  FiscalMonth,
  RegionRecord,
  SalesAppState,
  UserAccount,
} from '../types/sales.ts';
import {
  annualBranchTarget,
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtInrExact,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from './formatters.ts';
import { collectContractReminders, formatContractDate } from './contractReminders.ts';

export interface ScopedContext {
  regions: RegionRecord[];
  branches: BranchRecord[];
  branchIds: string[];
}

export function getScopedContext(state: SalesAppState, user: UserAccount): ScopedContext {
  if (user.role === 'super_admin' || user.role === 'company_admin') {
    return {
      regions: state.regions,
      branches: state.branches,
      branchIds: state.branches.map((b) => b.id),
    };
  }
  if (user.role === 'regional_head') {
    const regions = state.regions.filter((r) => r.id === user.regionId);
    const branches = state.branches.filter((b) => b.regionId === user.regionId);
    return {
      regions,
      branches,
      branchIds: branches.map((b) => b.id),
    };
  }
  const branches = state.branches.filter((b) => b.id === user.branchId);
  const regions = state.regions.filter((r) => branches.some((b) => b.regionId === r.id));
  return {
    regions,
    branches,
    branchIds: branches.map((b) => b.id),
  };
}

export interface RegionPerformanceRow {
  regionId: string;
  regionName: string;
  regionCode: string;
  branchCount: number;
  monthlyTarget: number;
  monthlyAchieved: number;
  monthlyPct: number;
  monthlyGap: number;
  annualTarget: number;
  ytdAchieved: number;
  ytdPct: number;
  annualGap: number;
  lostAnnualInr: number;
  pipelineLakhs: number;
  collectionsInr: number;
  pendingCollectionsInr: number;
}

export function computeRegionSummary(
  state: SalesAppState,
  region: RegionRecord,
  activeMonth: FiscalMonth
): RegionPerformanceRow {
  const mIdx = FISCAL_MONTHS.indexOf(activeMonth);
  const regionBranches = state.branches.filter((b) => b.regionId === region.id);
  let monthlyTarget = 0;
  let monthlyAchieved = 0;
  let annualTarget = 0;
  let ytdAchieved = 0;

  regionBranches.forEach((b) => {
    const bt = state.targets[b.id];
    monthlyTarget += monthlyTotalTarget(bt, mIdx);
    annualTarget += annualBranchTarget(bt);
    const achMap = state.achieved[b.id];
    if (achMap) {
      monthlyAchieved += sumMonthlyAchievement(achMap[activeMonth]);
      FISCAL_MONTHS.forEach((m) => {
        ytdAchieved += sumMonthlyAchievement(achMap[m]);
      });
    }
  });

  const monthlyPct = monthlyTarget > 0 ? (monthlyAchieved / monthlyTarget) * 100 : 0;
  const monthlyGap = Math.max(0, monthlyTarget - monthlyAchieved);
  const ytdPct = annualTarget > 0 ? (ytdAchieved / annualTarget) * 100 : 0;
  const annualGap = Math.max(0, annualTarget - ytdAchieved);

  const lostAnnualInr = state.lostClients
    .filter((l) => l.regionId === region.id)
    .reduce((sum, l) => sum + l.annualLoss, 0);

  const pipelineLakhs = state.pipelineDeals
    .filter((p) => p.regionId === region.id && p.stage !== 'Lost')
    .reduce((sum, p) => sum + p.amount, 0);

  const regionDaily = state.dailyEntries.filter((d) => d.regionId === region.id);
  const collectionsInr = regionDaily.reduce((s, d) => s + d.collections, 0);
  const pendingCollectionsInr = regionDaily.reduce((s, d) => s + d.pendingCollections, 0);

  return {
    regionId: region.id,
    regionName: region.name,
    regionCode: region.code,
    branchCount: regionBranches.length,
    monthlyTarget,
    monthlyAchieved,
    monthlyPct,
    monthlyGap,
    annualTarget,
    ytdAchieved,
    ytdPct,
    annualGap,
    lostAnnualInr,
    pipelineLakhs,
    collectionsInr,
    pendingCollectionsInr,
  };
}

export interface BranchPerformanceRow {
  branchId: string;
  branchName: string;
  regionId: string;
  regionName: string;
  monthlyTarget: number;
  monthlyAchieved: number;
  monthlyPct: number;
  monthlyGap: number;
  annualTarget: number;
  ytdAchieved: number;
  ytdPct: number;
  lostAnnualInr: number;
  pipelineLakhs: number;
}

export function computeBranchPerformance(
  state: SalesAppState,
  branch: BranchRecord,
  activeMonth: FiscalMonth
): BranchPerformanceRow {
  const mIdx = FISCAL_MONTHS.indexOf(activeMonth);
  const bt = state.targets[branch.id];
  const achMap = state.achieved[branch.id];
  const monthlyTarget = monthlyTotalTarget(bt, mIdx);
  const monthlyAchieved = achMap ? sumMonthlyAchievement(achMap[activeMonth]) : 0;
  const monthlyPct = monthlyTarget > 0 ? (monthlyAchieved / monthlyTarget) * 100 : 0;
  const monthlyGap = Math.max(0, monthlyTarget - monthlyAchieved);
  const annualTarget = annualBranchTarget(bt);
  const ytdAchieved = achMap
    ? FISCAL_MONTHS.reduce((s, m) => s + sumMonthlyAchievement(achMap[m]), 0)
    : 0;
  const ytdPct = annualTarget > 0 ? (ytdAchieved / annualTarget) * 100 : 0;
  const regionName = state.regions.find((r) => r.id === branch.regionId)?.name || 'Unassigned';

  const lostAnnualInr = state.lostClients
    .filter((l) => l.branchId === branch.id)
    .reduce((s, l) => s + l.annualLoss, 0);

  const pipelineLakhs = state.pipelineDeals
    .filter((p) => p.branchId === branch.id && p.stage !== 'Lost')
    .reduce((s, p) => s + p.amount, 0);

  return {
    branchId: branch.id,
    branchName: branch.name,
    regionId: branch.regionId,
    regionName,
    monthlyTarget,
    monthlyAchieved,
    monthlyPct,
    monthlyGap,
    annualTarget,
    ytdAchieved,
    ytdPct,
    lostAnnualInr,
    pipelineLakhs,
  };
}

export interface TeamLeaderboardRow {
  rank: number;
  teamId: string;
  teamName: string;
  leadName: string;
  departmentName: string;
  branchId: string;
  branchName: string;
  regionId: string;
  regionName: string;
  isConfiguredTeam: boolean;
  memberCount: number;
  monthlyTarget: number;
  monthlyAchieved: number;
  monthlyPct: number;
  monthlyGap: number;
  monthlySurplus: number;
  prevMonthlyPct: number | null;
  momDeltaPp: number | null;
  pipelineLakhs: number;
  openDealsCount: number;
  ytdPct: number;
}

export function computeTeamLeaderboard(
  state: SalesAppState,
  activeBranches: BranchRecord[],
  activeMonth: FiscalMonth,
  options?: { includeBranchDesks?: boolean }
): TeamLeaderboardRow[] {
  const includeBranchDesks = options?.includeBranchDesks ?? true;
  const mIdx = FISCAL_MONTHS.indexOf(activeMonth);
  const prevMonth = mIdx > 0 ? FISCAL_MONTHS[mIdx - 1] : null;
  const deptNameById = new Map(state.departments.map((d) => [d.id, d.name]));

  const rows: Omit<TeamLeaderboardRow, 'rank'>[] = [];

  for (const branch of activeBranches) {
    const perf = computeBranchPerformance(state, branch, activeMonth);
    const prevPerf = prevMonth ? computeBranchPerformance(state, branch, prevMonth) : null;
    const prevBranchPct =
      prevPerf && prevPerf.monthlyTarget > 0 ? prevPerf.monthlyPct : null;

    const branchOpenDeals = state.pipelineDeals.filter(
      (p) => p.branchId === branch.id && p.stage !== 'Lost' && p.stage !== 'Won'
    );

    const branchTeams = state.teams.filter((t) => t.branchId === branch.id);

    if (branchTeams.length > 0) {
      // Compute proportional weights when multiple teams operate inside the same branch
      const weights = branchTeams.map((team) => {
        const teamUsers = state.users.filter((u) => u.teamId === team.id);
        const ownerNames = new Set<string>([
          team.leadName.trim().toLowerCase(),
          ...teamUsers.map((u) => u.fullName.trim().toLowerCase()),
        ]);

        let attributedSignal = 0;
        state.clientRevenues.forEach((cr) => {
          if (cr.branchId === branch.id && ownerNames.has(cr.accountOwner.trim().toLowerCase())) {
            attributedSignal += cr.achievedByMonth[activeMonth] ?? cr.monthlyTarget;
          }
        });
        state.momAchieved.forEach((mom) => {
          if (
            mom.branchId === branch.id &&
            mom.month === activeMonth &&
            ownerNames.has(mom.createdBy.trim().toLowerCase())
          ) {
            attributedSignal += mom.amount;
          }
        });
        branchOpenDeals.forEach((d) => {
          if (ownerNames.has(d.ownerName.trim().toLowerCase())) {
            attributedSignal += d.amount * 0.25;
          }
        });
        return { team, teamUsers, ownerNames, attributedSignal };
      });

      const totalSignal = weights.reduce((s, w) => s + w.attributedSignal, 0);
      const count = branchTeams.length;

      weights.forEach(({ team, teamUsers, ownerNames, attributedSignal }) => {
        const share =
          count === 1
            ? 1
            : totalSignal > 0
            ? Math.max(0.15 / count, attributedSignal / totalSignal)
            : 1 / count;
        const normalizedShare =
          count === 1
            ? 1
            : totalSignal > 0
            ? share /
              weights.reduce(
                (s, w) => s + Math.max(0.15 / count, w.attributedSignal / totalSignal),
                0
              )
            : 1 / count;

        const monthlyTarget = perf.monthlyTarget * normalizedShare;
        const monthlyAchieved = perf.monthlyAchieved * normalizedShare;
        const monthlyPct = monthlyTarget > 0 ? (monthlyAchieved / monthlyTarget) * 100 : 0;
        const prevMonthlyPct = prevBranchPct;
        const momDeltaPp =
          prevMonthlyPct !== null ? monthlyPct - prevMonthlyPct : null;

        const teamDeals =
          count === 1
            ? branchOpenDeals
            : branchOpenDeals.filter((d) => ownerNames.has(d.ownerName.trim().toLowerCase()));
        const pipelineLakhs =
          count === 1
            ? perf.pipelineLakhs
            : teamDeals.reduce((s, d) => s + d.amount, 0);

        rows.push({
          teamId: team.id,
          teamName: team.name,
          leadName: team.leadName || 'Unassigned Lead',
          departmentName: deptNameById.get(team.departmentId) || 'Sales & Operations',
          branchId: branch.id,
          branchName: branch.name,
          regionId: branch.regionId,
          regionName: perf.regionName,
          isConfiguredTeam: true,
          memberCount: teamUsers.length,
          monthlyTarget,
          monthlyAchieved,
          monthlyPct,
          monthlyGap: Math.max(0, monthlyTarget - monthlyAchieved),
          monthlySurplus: Math.max(0, monthlyAchieved - monthlyTarget),
          prevMonthlyPct,
          momDeltaPp,
          pipelineLakhs,
          openDealsCount: teamDeals.length,
          ytdPct: perf.ytdPct,
        });
      });
    } else if (includeBranchDesks) {
      const branchUsers = state.users.filter((u) => u.branchId === branch.id && u.active);
      const leadUser =
        branchUsers.find((u) => u.role === 'branch_user') ||
        state.users.find(
          (u) => u.regionId === branch.regionId && u.role === 'regional_head' && u.active
        );

      const momDeltaPp =
        prevBranchPct !== null ? perf.monthlyPct - prevBranchPct : null;

      rows.push({
        teamId: `desk-${branch.id}`,
        teamName: `${branch.name} Sales Team`,
        leadName: leadUser ? leadUser.fullName : `${branch.city} Desk`,
        departmentName: 'Branch Revenue Desk',
        branchId: branch.id,
        branchName: branch.name,
        regionId: branch.regionId,
        regionName: perf.regionName,
        isConfiguredTeam: false,
        memberCount: branchUsers.length,
        monthlyTarget: perf.monthlyTarget,
        monthlyAchieved: perf.monthlyAchieved,
        monthlyPct: perf.monthlyPct,
        monthlyGap: perf.monthlyGap,
        monthlySurplus: Math.max(0, perf.monthlyAchieved - perf.monthlyTarget),
        prevMonthlyPct: prevBranchPct,
        momDeltaPp,
        pipelineLakhs: perf.pipelineLakhs,
        openDealsCount: branchOpenDeals.length,
        ytdPct: perf.ytdPct,
      });
    }
  }

  rows.sort((a, b) => {
    if (Math.abs(b.monthlyPct - a.monthlyPct) > 0.001) {
      return b.monthlyPct - a.monthlyPct;
    }
    if (Math.abs(b.monthlyAchieved - a.monthlyAchieved) > 0.001) {
      return b.monthlyAchieved - a.monthlyAchieved;
    }
    return a.teamName.localeCompare(b.teamName);
  });

  return rows.map((row, index) => ({
    ...row,
    rank: index + 1,
  }));
}

export function generateScopedAlerts(
  state: SalesAppState,
  user: UserAccount
): AppAlert[] {
  const ctx = getScopedContext(state, user);
  const alerts: AppAlert[] = [];
  const month = state.activeMonth;

  // 1. Revenue below target (<80%) or Target Achieved (>=100%)
  ctx.branches.forEach((b) => {
    const perf = computeBranchPerformance(state, b, month);
    if (perf.monthlyTarget > 0 && perf.monthlyPct < 80) {
      alerts.push({
        id: `alert-gap-${b.id}-${month}`,
        severity: 'critical',
        category: 'Target Gap',
        title: `${b.name} below 80% in ${month}`,
        message: `Achieved ${fmtCrOrLakhs(perf.monthlyAchieved)} against ${fmtCrOrLakhs(perf.monthlyTarget)} (${perf.monthlyPct.toFixed(1)}%). Gap: ${fmtCrOrLakhs(perf.monthlyGap)}.`,
        regionName: perf.regionName,
        targetTab: 'revenue',
      });
    } else if (perf.monthlyTarget > 0 && perf.monthlyPct >= 100) {
      alerts.push({
        id: `alert-hit-${b.id}-${month}`,
        severity: 'success',
        category: 'Target Achieved',
        title: `${b.name} crossed 100% target in ${month}`,
        message: `Delivered ${fmtCrOrLakhs(perf.monthlyAchieved)} (${perf.monthlyPct.toFixed(1)}% of ${fmtCrOrLakhs(perf.monthlyTarget)}).`,
        regionName: perf.regionName,
        targetTab: 'dashboard',
      });
    }
  });

  // 2. Large client lost (>= ₹1,00,000/mo)
  state.lostClients
    .filter((l) => ctx.branchIds.includes(l.branchId) && l.monthlyBilling >= 100000)
    .slice(0, 3)
    .forEach((l) => {
      const regName = state.regions.find((r) => r.id === l.regionId)?.name || 'Region';
      alerts.push({
        id: `alert-lost-${l.id}`,
        severity: 'warning',
        category: 'Large Client Lost',
        title: `High-value attrition: ${l.clientName}`,
        message: `${fmtInrExact(l.monthlyBilling)}/mo lost to ${l.competitorName} (${l.reasonForLoss}). Recovery plan active.`,
        regionName: regName,
        targetTab: 'lost',
      });
    });

  // 3. New client won or added in pipeline
  state.pipelineDeals
    .filter((p) => ctx.branchIds.includes(p.branchId) && p.stage === 'Won')
    .slice(0, 2)
    .forEach((p) => {
      const regName = state.regions.find((r) => r.id === p.regionId)?.name || 'Region';
      alerts.push({
        id: `alert-won-${p.id}`,
        severity: 'success',
        category: 'New Acquisition',
        title: `New client won: ${p.clientName}`,
        message: `Expected monthly value ₹${p.amount.toFixed(2)}L (${p.segment} · ${p.recurring}).`,
        regionName: regName,
        targetTab: 'pipeline',
      });
    });

  // 4. Monthly report pending for branches with 0 achieved in activeMonth
  const missingBranches = ctx.branches.filter((b) => {
    const ach = state.achieved[b.id]?.[month];
    return !ach || sumMonthlyAchievement(ach) === 0;
  });
  if (missingBranches.length > 0) {
    alerts.push({
      id: `alert-pending-report-${month}`,
      severity: 'info',
      category: 'Report Pending',
      title: `${missingBranches.length} branch report(s) pending for ${month}`,
      message: `Awaiting monthly revenue close from: ${missingBranches.map((b) => b.name).join(', ')}.`,
      regionName:
        user.role === 'super_admin' || user.role === 'company_admin'
          ? 'All Regions'
          : ctx.regions[0]?.name || 'Region',
      targetTab: 'revenue',
    });
  }

  // 5. Pending daily approvals for admin / regional manager
  if (user.role !== 'branch_user') {
    const pendingApprovals = state.dailyEntries.filter(
      (d) => ctx.branchIds.includes(d.branchId) && d.status === 'Pending Approval'
    );
    if (pendingApprovals.length > 0) {
      alerts.push({
        id: `alert-approvals-${pendingApprovals.length}`,
        severity: 'warning',
        category: 'Approval Queue',
        title: `${pendingApprovals.length} field submission(s) awaiting review`,
        message: `Daily sales & collections entries require sign-off in Admin Approval Workflow.`,
        regionName:
          user.role === 'super_admin' || user.role === 'company_admin'
            ? 'All Regions'
            : ctx.regions[0]?.name || 'Region',
        targetTab: 'daily',
      });
    }
  }

  // 6. Collection Pending alert
  const pendingCollectionTotal = state.dailyEntries
    .filter((d) => ctx.branchIds.includes(d.branchId))
    .reduce((sum, d) => sum + d.pendingCollections, 0);
  if (pendingCollectionTotal > 0) {
    alerts.push({
      id: `alert-coll-pending-${month}`,
      severity: 'warning',
      category: 'Collection Pending',
      title: `Pending collections: ${fmtInrExact(pendingCollectionTotal)}`,
      message: `Outstanding receivables require branch follow-up across active accounts.`,
      regionName:
        user.role === 'super_admin' || user.role === 'company_admin'
          ? 'All Regions'
          : ctx.regions[0]?.name || 'Region',
      targetTab: 'daily',
    });
  }

  // 7. Follow-up Due alert for open Negotiation deals
  const negDeals = state.pipelineDeals.filter(
    (p) => ctx.branchIds.includes(p.branchId) && p.stage === 'Negotiation'
  );
  if (negDeals.length > 0) {
    alerts.push({
      id: `alert-followup-${negDeals.length}`,
      severity: 'info',
      category: 'Follow-up Due',
      title: `${negDeals.length} negotiation deal(s) due for follow-up`,
      message: `Follow up on ${negDeals
        .slice(0, 2)
        .map((d) => d.clientName)
        .join(', ')} to close monthly target gap.`,
      regionName:
        user.role === 'super_admin' || user.role === 'company_admin'
          ? 'All Regions'
          : ctx.regions[0]?.name || 'Region',
      targetTab: 'pipeline',
    });
  }

  // 8. Contract Agreement Expiry Reminders (1 month 15 days prior & expired)
  const contractReminders = collectContractReminders(state, ctx.branchIds);
  contractReminders.forEach((rem) => {
    const endLabel = formatContractDate(rem.contractEndDate);
    const title =
      rem.status === 'expired'
        ? `Contract expired: ${rem.clientName}`
        : rem.daysRemaining === 0
        ? `Contract expires today: ${rem.clientName}`
        : `Contract expiring in ${rem.daysRemaining}d: ${rem.clientName}`;
    const message =
      rem.status === 'expired'
        ? `Agreement ended on ${endLabel} (${Math.abs(rem.daysRemaining)} day(s) overdue). Value ₹${rem.monthlyValueLakhs.toFixed(2)}L/mo · Owner: ${rem.ownerName}.`
        : `Agreement ends on ${endLabel} (1 month 15 days renewal alert active). Value ₹${rem.monthlyValueLakhs.toFixed(2)}L/mo · Owner: ${rem.ownerName}.`;

    alerts.push({
      id: `alert-contract-${rem.id}-${rem.contractEndDate}`,
      severity: rem.status === 'expired' || rem.daysRemaining <= 15 ? 'critical' : 'warning',
      category: 'Contract Renewal',
      title,
      message,
      regionName: rem.regionName,
      targetTab: rem.source === 'pipeline' ? 'pipeline' : 'revenue',
    });
  });

  return alerts;
}
