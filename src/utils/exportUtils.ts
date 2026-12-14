import * as XLSX from 'xlsx';
import { BranchRecord, SalesAppState } from '../types/sales';
import {
  computeBranchPerformance,
  computeRegionSummary,
} from './calculations';
import { CATEGORIES, FISCAL_MONTHS, sumMonthlyAchievement } from './formatters';

export function exportWorkbookXlsx(
  state: SalesAppState,
  scopedBranches: BranchRecord[],
  scopeLabel: string
): void {
  const wb = XLSX.utils.book_new();
  const branchIds = new Set(scopedBranches.map((b) => b.id));

  // Sheet 1: Regional Summary
  const regionRows = state.regions
    .filter((r) => scopedBranches.some((b) => b.regionId === r.id))
    .map((r) => {
      const s = computeRegionSummary(state, r, state.activeMonth);
      return {
        Region: s.regionName,
        Code: s.regionCode,
        Branches: s.branchCount,
        [`${state.activeMonth} Target (L)`]: Number(s.monthlyTarget.toFixed(2)),
        [`${state.activeMonth} Achieved (L)`]: Number(s.monthlyAchieved.toFixed(2)),
        'Achievement %': Number(s.monthlyPct.toFixed(2)),
        'Balance Required (L)': Number(s.monthlyGap.toFixed(2)),
        'Annual Target (L)': Number(s.annualTarget.toFixed(2)),
        'YTD Achieved (L)': Number(s.ytdAchieved.toFixed(2)),
        'Lost Revenue Impact (INR)': s.lostAnnualInr,
        'Active Pipeline (L)': Number(s.pipelineLakhs.toFixed(2)),
      };
    });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(regionRows), 'Regional Summary');

  // Sheet 2: Branch Monthly Performance
  const branchPerfRows = scopedBranches.map((b) => {
    const p = computeBranchPerformance(state, b, state.activeMonth);
    const row: Record<string, string | number> = {
      Branch: p.branchName,
      Region: p.regionName,
      [`${state.activeMonth} Target (L)`]: Number(p.monthlyTarget.toFixed(2)),
      [`${state.activeMonth} Achieved (L)`]: Number(p.monthlyAchieved.toFixed(2)),
      'Ach %': Number(p.monthlyPct.toFixed(2)),
      'Gap (L)': Number(p.monthlyGap.toFixed(2)),
      'Annual Target (L)': Number(p.annualTarget.toFixed(2)),
      'YTD Achieved (L)': Number(p.ytdAchieved.toFixed(2)),
    };
    FISCAL_MONTHS.forEach((m) => {
      const val = state.achieved[b.id]?.[m];
      row[m] = val ? Number(sumMonthlyAchievement(val).toFixed(2)) : 0;
    });
    return row;
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(branchPerfRows), 'Branch Monthly');

  // Sheet 3: Quarterly Targets
  const targetRows: Record<string, string | number>[] = [];
  scopedBranches.forEach((b) => {
    const bt = state.targets[b.id];
    if (!bt) return;
    CATEGORIES.forEach((c) => {
      const q = bt[c.key] || [0, 0, 0, 0];
      targetRows.push({
        Branch: b.name,
        Category: c.label,
        Q1: q[0],
        Q2: q[1],
        Q3: q[2],
        Q4: q[3],
        Annual: Number((q[0] + q[1] + q[2] + q[3]).toFixed(2)),
      });
    });
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(targetRows), 'Quarterly Targets');

  // Sheet 4: Lost Clients
  const lostRows = state.lostClients
    .filter((l) => branchIds.has(l.branchId))
    .map((l) => ({
      Client: l.clientName,
      Particulars: l.particulars,
      Industry: l.industry,
      Segment: l.segment,
      Branch: state.branches.find((b) => b.id === l.branchId)?.name || l.branchId,
      'Month Lost': l.month,
      'Monthly Billing Lost (INR)': l.monthlyBilling,
      'Annual Loss (INR)': l.annualLoss,
      'Moved To Competitor': l.competitorName,
      Reason: l.reasonForLoss,
      'Recovery Action Plan': l.recoveryActionPlan,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lostRows), 'Lost Clients');

  // Sheet 5: Pipeline Deals
  const pipeRows = state.pipelineDeals
    .filter((p) => branchIds.has(p.branchId))
    .map((p) => ({
      Client: p.clientName,
      Contact: p.contactPerson,
      'Lead Source': p.leadSource,
      Branch: state.branches.find((b) => b.id === p.branchId)?.name || p.branchId,
      Type: p.type,
      Segment: p.segment,
      Recurrence: p.recurring,
      Month: p.month,
      'Expected Revenue (L)': p.amount,
      'Probability %': p.probabilityPct,
      Stage: p.stage,
      Owner: p.ownerName,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pipeRows), 'Acquisition Pipeline');

  // Sheet 6: Daily Field Entries
  const dailyRows = state.dailyEntries
    .filter((d) => branchIds.has(d.branchId))
    .map((d) => ({
      Date: d.date,
      Month: d.month,
      Branch: state.branches.find((b) => b.id === d.branchId)?.name || d.branchId,
      'Submitted By': d.submittedBy,
      'New Client Rev (INR)': d.newClientRevenue,
      'Renewal Rev (INR)': d.renewalRevenue,
      'One-Time Business (INR)': d.oneTimeBusiness,
      'Collections (INR)': d.collections,
      'Pending Collections (INR)': d.pendingCollections,
      'Client Visits': d.clientVisits,
      Status: d.status,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailyRows), 'Daily Sales & Collections');

  const safeSlug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  XLSX.writeFile(wb, `Salespulse_FY2026-27_${safeSlug}_${state.activeMonth}.xlsx`);
}

export function exportCsvReport(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportStateJson(state: SalesAppState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Salespulse_FY26-27_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
