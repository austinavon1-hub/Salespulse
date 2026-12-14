import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileCode2, FileSpreadsheet, FileText, X } from 'lucide-react';
import { SalesAppState, UserAccount } from '../types/sales';
import {
  computeBranchPerformance,
  computeRegionSummary,
  getScopedContext,
} from '../utils/calculations';
import { exportCsvReport, exportStateJson, exportWorkbookXlsx } from '../utils/exportUtils';
import { downloadApplicationHtml, type HtmlExportResult } from '../utils/htmlExport';
import { generateMonthlyMisPdfReport, type PdfReportSummary } from '../utils/pdfReport';
import { HtmlDownloadModal } from './HtmlDownloadModal';
import {
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtInrExact,
  fmtLakhs,
  getRagStatus,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface ReportsViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
}

type ReportFamily = 'revenue' | 'lost' | 'performance';
type RevenueSubMode = 'region' | 'client' | 'month' | 'year';
type LostSubMode = 'impact' | 'region' | 'industry';
type PerfSubMode = 'target_ach' | 'branch' | 'user';

export const ReportsView: React.FC<ReportsViewProps> = ({
  state,
  currentUser,
}) => {
  const ctx = useMemo(() => getScopedContext(state, currentUser), [state, currentUser]);
  const [family, setFamily] = useState<ReportFamily>('revenue');
  const [revMode, setRevMode] = useState<RevenueSubMode>('region');
  const [lostMode, setLostMode] = useState<LostSubMode>('impact');
  const [perfMode, setPerfMode] = useState<PerfSubMode>('target_ach');
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfSummary, setPdfSummary] = useState<PdfReportSummary | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [htmlExportInfo, setHtmlExportInfo] = useState<HtmlExportResult | null>(null);
  const [htmlModalResult, setHtmlModalResult] = useState<HtmlExportResult | null>(null);

  const regionRows = useMemo(
    () => ctx.regions.map((r) => computeRegionSummary(state, r, state.activeMonth)),
    [ctx.regions, state]
  );

  const branchRows = useMemo(
    () => ctx.branches.map((b) => computeBranchPerformance(state, b, state.activeMonth)),
    [ctx.branches, state]
  );

  const scopedClients = useMemo(
    () => state.clientRevenues.filter((c) => ctx.branchIds.includes(c.branchId)),
    [state.clientRevenues, ctx.branchIds]
  );

  const scopedLost = useMemo(
    () => state.lostClients.filter((l) => ctx.branchIds.includes(l.branchId)),
    [state.lostClients, ctx.branchIds]
  );

  const monthWiseRows = useMemo(() => {
    return FISCAL_MONTHS.map((m, idx) => {
      let target = 0;
      let achieved = 0;
      ctx.branches.forEach((b) => {
        target += monthlyTotalTarget(state.targets[b.id], idx);
        const ach = state.achieved[b.id]?.[m];
        if (ach) achieved += sumMonthlyAchievement(ach);
      });
      const pct = target > 0 ? (achieved / target) * 100 : 0;
      return { month: m, target, achieved, gap: Math.max(0, target - achieved), pct };
    });
  }, [ctx.branches, state]);

  const lostByIndustry = useMemo(() => {
    const map: Record<string, { count: number; monthly: number; annual: number }> = {};
    scopedLost.forEach((l) => {
      if (!map[l.industry]) map[l.industry] = { count: 0, monthly: 0, annual: 0 };
      map[l.industry].count += 1;
      map[l.industry].monthly += l.monthlyBilling;
      map[l.industry].annual += l.annualLoss;
    });
    return Object.entries(map)
      .map(([industry, v]) => ({ industry, ...v }))
      .sort((a, b) => b.annual - a.annual);
  }, [scopedLost]);

  const lostByRegion = useMemo(() => {
    const map: Record<string, { count: number; monthly: number; annual: number }> = {};
    scopedLost.forEach((l) => {
      const regName = state.regions.find((r) => r.id === l.regionId)?.name || 'Region';
      if (!map[regName]) map[regName] = { count: 0, monthly: 0, annual: 0 };
      map[regName].count += 1;
      map[regName].monthly += l.monthlyBilling;
      map[regName].annual += l.annualLoss;
    });
    return Object.entries(map)
      .map(([region, v]) => ({ region, ...v }))
      .sort((a, b) => b.annual - a.annual);
  }, [scopedLost, state.regions]);

  const userPerformanceRows = useMemo(() => {
    return state.users
      .filter((u) => u.role !== 'super_admin')
      .filter(
        (u) =>
          currentUser.role === 'super_admin' ||
          currentUser.role === 'company_admin' ||
          u.regionId === currentUser.regionId
      )
      .map((u) => {
        const entries = state.dailyEntries.filter((d) => d.submittedBy === u.fullName);
        const totalSalesInr = entries.reduce(
          (s, e) => s + e.newClientRevenue + e.renewalRevenue + e.oneTimeBusiness,
          0
        );
        const totalCollInr = entries.reduce((s, e) => s + e.collections, 0);
        const visits = entries.reduce((s, e) => s + e.clientVisits, 0);
        const dealsCount = state.pipelineDeals.filter((p) => p.ownerName === u.fullName).length;
        return {
          user: u,
          totalSalesInr,
          totalCollInr,
          visits,
          dealsCount,
          regionName: state.regions.find((r) => r.id === u.regionId)?.name || 'All India',
        };
      });
  }, [state.users, state.dailyEntries, state.pipelineDeals, state.regions, currentUser]);

  const handleDownloadCurrentCsv = () => {
    if (family === 'revenue') {
      if (revMode === 'region') {
        exportCsvReport(
          `MIS_Revenue_Region_${state.activeMonth}.csv`,
          ['Region', 'Branches', 'Monthly Target (L)', 'Monthly Achieved (L)', 'Ach %', 'Annual Target (L)', 'YTD Achieved (L)'],
          regionRows.map((r) => [
            r.regionName,
            r.branchCount,
            r.monthlyTarget.toFixed(2),
            r.monthlyAchieved.toFixed(2),
            r.monthlyPct.toFixed(2),
            r.annualTarget.toFixed(2),
            r.ytdAchieved.toFixed(2),
          ])
        );
      } else if (revMode === 'client') {
        exportCsvReport(
          `MIS_Revenue_Client_${state.activeMonth}.csv`,
          ['Client', 'Industry', 'Segment', 'Monthly Target (L)', `${state.activeMonth} Achieved (L)`, 'Renewal Status'],
          scopedClients.map((c) => [
            c.clientName,
            c.industry,
            c.segment,
            c.monthlyTarget.toFixed(2),
            (c.achievedByMonth[state.activeMonth] || 0).toFixed(2),
            c.renewalStatus,
          ])
        );
      } else {
        exportCsvReport(
          `MIS_Revenue_Monthly_FY26-27.csv`,
          ['Month', 'Target (L)', 'Achieved (L)', 'Gap (L)', 'Ach %'],
          monthWiseRows.map((m) => [
            m.month,
            m.target.toFixed(2),
            m.achieved.toFixed(2),
            m.gap.toFixed(2),
            m.pct.toFixed(2),
          ])
        );
      }
    } else if (family === 'lost') {
      exportCsvReport(
        `MIS_Lost_Clients_FY26-27.csv`,
        ['Client', 'Industry', 'Month', 'Monthly Billing (INR)', 'Annual Loss (INR)', 'Competitor', 'Reason'],
        scopedLost.map((l) => [
          l.clientName,
          l.industry,
          l.month,
          l.monthlyBilling,
          l.annualLoss,
          l.competitorName,
          l.reasonForLoss,
        ])
      );
    } else {
      exportCsvReport(
        `MIS_Performance_${state.activeMonth}.csv`,
        ['Branch', 'Region', 'Monthly Target (L)', 'Monthly Achieved (L)', 'Gap (L)', 'Ach %', 'YTD Achieved (L)'],
        branchRows.map((b) => [
          b.branchName,
          b.regionName,
          b.monthlyTarget.toFixed(2),
          b.monthlyAchieved.toFixed(2),
          b.monthlyGap.toFixed(2),
          b.monthlyPct.toFixed(2),
          b.ytdAchieved.toFixed(2),
        ])
      );
    }
  };

  const scopeLabel =
    currentUser.role === 'super_admin' || currentUser.role === 'company_admin'
      ? state.company?.slug || 'Company_All'
      : ctx.regions[0]?.name || ctx.branches[0]?.name || 'Regional';

  const handleGeneratePdf = () => {
    setPdfError(null);
    setGeneratingPdf(true);
    try {
      const summary = generateMonthlyMisPdfReport({
        state,
        currentUser,
        scopedRegions: ctx.regions,
        scopedBranches: ctx.branches,
        scopeLabel,
      });
      setPdfSummary(summary);
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Unable to generate PDF report. Please try again.'
      );
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDownloadHtml = () => {
    const info = downloadApplicationHtml(state, currentUser);
    setHtmlExportInfo(info);
    setHtmlModalResult(info);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
            MIS Reports &amp; Data Export
          </h1>
          <p className="text-sm text-[#5A6B82] mt-0.5">
            Download standalone interactive HTML app, executive PDF summaries, Excel workbooks, and
            CSV extracts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGeneratePdf}
            disabled={generatingPdf}
            className="min-h-[42px] px-4 bg-[#2E8B84] hover:bg-[#24726C] disabled:opacity-60 text-white text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>{generatingPdf ? 'Generating PDF...' : 'Generate PDF Report'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="min-h-[42px] px-3.5 bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#10233F] text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <FileCode2 className="w-4 h-4 text-[#2E8B84]" />
            <span>Download HTML</span>
          </button>

          <button
            type="button"
            onClick={() => exportWorkbookXlsx(state, ctx.branches, scopeLabel)}
            className="min-h-[42px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#5EEAD4]" />
            <span>Export Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCurrentCsv}
            className="min-h-[42px] px-3.5 bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#10233F] text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#2E8B84]" />
            <span>Download CSV</span>
          </button>

          {(currentUser.role === 'super_admin' || currentUser.role === 'company_admin') && (
            <button
              type="button"
              onClick={() => exportStateJson(state)}
              className="min-h-[42px] px-3 bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#33465E] text-xs font-medium rounded-lg cursor-pointer"
            >
              Export JSON
            </button>
          )}
        </div>
      </div>

      {htmlExportInfo && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#065F46]">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            <span>
              Standalone HTML application downloaded as{' '}
              <span className="font-mono font-semibold text-[#10233F]">
                {htmlExportInfo.filename}
              </span>{' '}
              ({htmlExportInfo.regionCount} region{htmlExportInfo.regionCount === 1 ? '' : 's'},{' '}
              {htmlExportInfo.branchCount} branch{htmlExportInfo.branchCount === 1 ? '' : 'es'}) ·
              Open in any browser for offline interactive Dashboard, Revenue, Pipeline &amp; Ops
              views.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setHtmlExportInfo(null)}
            aria-label="Dismiss HTML export notice"
            className="p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pdfError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-[#991B1B]">
          <span>{pdfError}</span>
          <button
            type="button"
            onClick={() => setPdfError(null)}
            aria-label="Dismiss PDF error"
            className="p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pdfSummary && (
        <section
          aria-label="Generated PDF Report Executive Summary"
          className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#EEF2F6]">
            <div className="flex items-start sm:items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <p className="text-sm font-semibold text-[#10233F]">
                  MIS PDF Report Ready · {pdfSummary.activeMonth}
                </p>
                <p className="text-xs text-[#5A6B82]">
                  Downloaded <span className="font-mono text-[#10233F]">{pdfSummary.filename}</span> ·{' '}
                  {pdfSummary.generatedAt}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                type="button"
                onClick={handleGeneratePdf}
                className="min-h-[36px] px-3 border border-[#CBD5E1] hover:bg-[#F8FAFC] text-xs font-medium text-[#10233F] rounded-lg cursor-pointer"
              >
                Download Again
              </button>
              <button
                type="button"
                onClick={() => setPdfSummary(null)}
                aria-label="Close PDF summary"
                className="min-h-[36px] px-2 text-[#5A6B82] hover:text-[#10233F] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <p className="text-xs text-[#5A6B82]">{pdfSummary.activeMonth} Target</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#10233F] mt-0.5">
                {fmtCrOrLakhs(pdfSummary.monthlyTarget)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5A6B82]">{pdfSummary.activeMonth} Achieved</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#2E8B84] mt-0.5">
                {fmtCrOrLakhs(pdfSummary.monthlyAchieved)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5A6B82]">Quota Attainment</p>
              <p
                className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                  getRagStatus(pdfSummary.monthlyPct).textColor
                }`}
              >
                {pdfSummary.monthlyPct.toFixed(2)}%
              </p>
            </div>
            <div>
              <p className="text-xs text-[#5A6B82]">
                {pdfSummary.balanceRequired > 0 ? 'Balance Required' : 'Target Surplus'}
              </p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#10233F] mt-0.5">
                {pdfSummary.balanceRequired > 0
                  ? fmtCrOrLakhs(pdfSummary.balanceRequired)
                  : `+${fmtCrOrLakhs(pdfSummary.monthlyAchieved - pdfSummary.monthlyTarget)}`}
              </p>
            </div>
          </div>

          {pdfSummary.topRegions.length > 0 && (
            <div className="pt-3 border-t border-[#EEF2F6]">
              <p className="text-xs font-semibold text-[#10233F] mb-2">
                Top-Performing Regions ({pdfSummary.activeMonth})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {pdfSummary.topRegions.slice(0, 4).map((reg, idx) => {
                  const st = getRagStatus(reg.monthlyPct);
                  return (
                    <div
                      key={reg.regionId}
                      className="py-2 px-3 bg-[#F8FAFC] rounded-lg flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#10233F] truncate">
                          #{idx + 1} · {reg.regionName}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#5A6B82]">
                          {fmtLakhs(reg.monthlyAchieved)} / {fmtLakhs(reg.monthlyTarget)}
                        </p>
                      </div>
                      <span className={`font-mono tabular-nums font-bold shrink-0 ${st.textColor}`}>
                        {reg.monthlyPct.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Report Family Selector */}
      <div className="bg-white border border-[#DDE3EC] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex bg-[#F3F5F7] p-1 rounded-lg gap-1 self-start">
          {(
            [
              { id: 'revenue', label: 'Revenue Reports' },
              { id: 'lost', label: 'Lost Client Reports' },
              { id: 'performance', label: 'Performance Reports' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFamily(f.id)}
              className={`min-h-[38px] px-3.5 text-xs font-medium rounded-md cursor-pointer ${
                family === f.id ? 'bg-[#10233F] text-white' : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Sub-report Dimension Filter */}
        {family === 'revenue' && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'region', label: 'Region-wise' },
                { id: 'client', label: 'Client-wise' },
                { id: 'month', label: 'Month-wise' },
                { id: 'year', label: 'Year-wise FY26-27' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setRevMode(m.id)}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md border cursor-pointer ${
                  revMode === m.id
                    ? 'border-[#2E8B84] bg-[#EBF4F3] text-[#10233F]'
                    : 'border-[#DDE3EC] text-[#5A6B82]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        {family === 'lost' && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'impact', label: 'By Revenue Impact' },
                { id: 'region', label: 'By Region' },
                { id: 'industry', label: 'By Industry' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setLostMode(m.id)}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md border cursor-pointer ${
                  lostMode === m.id
                    ? 'border-[#2E8B84] bg-[#EBF4F3] text-[#10233F]'
                    : 'border-[#DDE3EC] text-[#5A6B82]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        {family === 'performance' && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'target_ach', label: 'Target vs Achievement' },
                { id: 'branch', label: 'Branch-wise' },
                { id: 'user', label: 'User-wise' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPerfMode(m.id)}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md border cursor-pointer ${
                  perfMode === m.id
                    ? 'border-[#2E8B84] bg-[#EBF4F3] text-[#10233F]'
                    : 'border-[#DDE3EC] text-[#5A6B82]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Report Data Table */}
      <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
        {family === 'revenue' && revMode === 'region' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Region</th>
                  <th className="py-2 text-right font-semibold">{state.activeMonth} Target</th>
                  <th className="py-2 text-right font-semibold">{state.activeMonth} Achieved</th>
                  <th className="py-2 text-right font-semibold">Ach %</th>
                  <th className="py-2 text-right font-semibold">Annual Target</th>
                  <th className="py-2 text-right font-semibold">YTD Achieved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {regionRows.map((r) => {
                  const st = getRagStatus(r.monthlyPct);
                  return (
                    <tr key={r.regionId}>
                      <td className="py-2.5 font-medium text-[#10233F]">{r.regionName} Region</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{fmtLakhs(r.monthlyTarget)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#2E8B84]">
                        {fmtLakhs(r.monthlyAchieved)}
                      </td>
                      <td className={`py-2.5 text-right font-mono tabular-nums font-semibold ${st.textColor}`}>
                        {r.monthlyPct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{fmtLakhs(r.annualTarget)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{fmtLakhs(r.ytdAchieved)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {family === 'revenue' && revMode === 'client' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Client</th>
                  <th className="py-2 text-left font-semibold">Industry · Seg</th>
                  <th className="py-2 text-right font-semibold">Monthly Target</th>
                  <th className="py-2 text-right font-semibold">{state.activeMonth} Achieved</th>
                  <th className="py-2 text-right font-semibold">Renewal Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {scopedClients.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 font-medium text-[#10233F]">{c.clientName}</td>
                    <td className="py-2.5 text-xs text-[#5A6B82]">
                      {c.industry} · {c.segment}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{fmtLakhs(c.monthlyTarget)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                      {fmtLakhs(c.achievedByMonth[state.activeMonth] || 0)}
                    </td>
                    <td className="py-2.5 text-right text-xs font-medium text-[#33465E]">
                      {c.renewalStatus} ({c.renewalDueMonth})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {family === 'revenue' && (revMode === 'month' || revMode === 'year') && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[540px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Fiscal Month</th>
                  <th className="py-2 text-right font-semibold">Target</th>
                  <th className="py-2 text-right font-semibold">Achieved</th>
                  <th className="py-2 text-right font-semibold">Gap</th>
                  <th className="py-2 text-right font-semibold">Ach %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {monthWiseRows.map((m) => {
                  const st = getRagStatus(m.pct);
                  return (
                    <tr key={m.month}>
                      <td className="py-2 font-mono font-medium text-[#10233F]">{m.month}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{fmtLakhs(m.target)}</td>
                      <td className="py-2 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                        {fmtLakhs(m.achieved)}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-[#5A6B82]">
                        {fmtLakhs(m.gap)}
                      </td>
                      <td className={`py-2 text-right font-mono font-semibold ${m.achieved > 0 ? st.textColor : 'text-[#94A3B8]'}`}>
                        {m.achieved > 0 ? `${m.pct.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-[#F8FAFC] font-semibold">
                  <td className="py-2.5 text-[#10233F]">FY 2026-27 Total</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">
                    {fmtLakhs(monthWiseRows.reduce((s, r) => s + r.target, 0))}
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-[#2E8B84]">
                    {fmtLakhs(monthWiseRows.reduce((s, r) => s + r.achieved, 0))}
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums">
                    {fmtLakhs(monthWiseRows.reduce((s, r) => s + r.gap, 0))}
                  </td>
                  <td className="py-2.5 text-right font-mono">
                    {(
                      (monthWiseRows.reduce((s, r) => s + r.achieved, 0) /
                        Math.max(
                          1,
                          monthWiseRows.reduce((s, r) => s + r.target, 0)
                        )) *
                      100
                    ).toFixed(1)}
                    %
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {family === 'lost' && lostMode === 'impact' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Client</th>
                  <th className="py-2 text-left font-semibold">Industry · Moved To</th>
                  <th className="py-2 text-right font-semibold">Monthly Lost</th>
                  <th className="py-2 text-right font-semibold">Annual Impact</th>
                  <th className="py-2 text-left pl-4 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {[...scopedLost]
                  .sort((a, b) => b.annualLoss - a.annualLoss)
                  .map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 font-medium text-[#10233F]">{l.clientName}</td>
                      <td className="py-2.5 text-xs text-[#5A6B82]">
                        {l.industry} · {l.competitorName}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#B91C1C]">
                        {fmtInrExact(l.monthlyBilling)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                        {fmtInrExact(l.annualLoss)}
                      </td>
                      <td className="py-2.5 pl-4 text-xs text-[#33465E]">{l.reasonForLoss}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {family === 'lost' && lostMode === 'region' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Region</th>
                  <th className="py-2 text-right font-semibold">Lost Accounts</th>
                  <th className="py-2 text-right font-semibold">Monthly Loss</th>
                  <th className="py-2 text-right font-semibold">Annual Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {lostByRegion.map((r) => (
                  <tr key={r.region}>
                    <td className="py-2.5 font-medium text-[#10233F]">{r.region} Region</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{r.count}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#B91C1C]">
                      {fmtInrExact(r.monthly)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                      {fmtInrExact(r.annual)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {family === 'lost' && lostMode === 'industry' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Industry</th>
                  <th className="py-2 text-right font-semibold">Lost Accounts</th>
                  <th className="py-2 text-right font-semibold">Monthly Loss</th>
                  <th className="py-2 text-right font-semibold">Annual Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {lostByIndustry.map((i) => (
                  <tr key={i.industry}>
                    <td className="py-2.5 font-medium text-[#10233F]">{i.industry}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{i.count}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#B91C1C]">
                      {fmtInrExact(i.monthly)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#B91C1C]">
                      {fmtInrExact(i.annual)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {family === 'performance' && (perfMode === 'target_ach' || perfMode === 'branch') && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Branch</th>
                  <th className="py-2 text-left font-semibold">Region</th>
                  <th className="py-2 text-right font-semibold">{state.activeMonth} Target</th>
                  <th className="py-2 text-right font-semibold">{state.activeMonth} Achieved</th>
                  <th className="py-2 text-right font-semibold">Gap</th>
                  <th className="py-2 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {branchRows.map((b) => {
                  const st = getRagStatus(b.monthlyPct);
                  return (
                    <tr key={b.branchId}>
                      <td className="py-2.5 font-medium text-[#10233F]">{b.branchName}</td>
                      <td className="py-2.5 text-xs text-[#5A6B82]">{b.regionName}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{fmtLakhs(b.monthlyTarget)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                        {fmtLakhs(b.monthlyAchieved)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{fmtLakhs(b.monthlyGap)}</td>
                      <td className={`py-2.5 text-right font-mono text-xs font-semibold ${st.textColor}`}>
                        {b.monthlyPct.toFixed(1)}% · {st.shortLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {family === 'performance' && perfMode === 'user' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">User</th>
                  <th className="py-2 text-left font-semibold">Region</th>
                  <th className="py-2 text-right font-semibold">Daily Sales Logged</th>
                  <th className="py-2 text-right font-semibold">Collections</th>
                  <th className="py-2 text-right font-semibold">Visits · Deals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {userPerformanceRows.map((u) => (
                  <tr key={u.user.id}>
                    <td className="py-2.5">
                      <p className="font-medium text-[#10233F]">{u.user.fullName}</p>
                      <p className="text-xs text-[#6B7C93]">{u.user.designation}</p>
                    </td>
                    <td className="py-2.5 text-xs text-[#5A6B82]">{u.regionName}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                      {fmtInrExact(u.totalSalesInr)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                      {fmtInrExact(u.totalCollInr)}
                    </td>
                    <td className="py-2.5 text-right font-mono text-xs text-[#5A6B82]">
                      {u.visits} visits · {u.dealsCount} deals
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <HtmlDownloadModal
        result={htmlModalResult}
        companyName={state.company?.name || 'Salespulse'}
        onClose={() => setHtmlModalResult(null)}
      />
    </div>
  );
};
