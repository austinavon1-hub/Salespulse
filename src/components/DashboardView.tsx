import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  IndianRupee,
  Minus,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  AppTab,
  FiscalMonth,
  SalesAppState,
  UserAccount,
} from '../types/sales';
import {
  computeBranchPerformance,
  computeRegionSummary,
  getScopedContext,
} from '../utils/calculations';
import { collectContractReminders, formatContractDate } from '../utils/contractReminders';
import {
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtInrExact,
  fmtLakhs,
  getRagStatus,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';
import { MonthlyRevenueTrendChart } from './MonthlyRevenueTrendChart';
import { RevenueGrowthRadialGauge } from './RevenueGrowthRadialGauge';
import { DateRangeSelector } from './DateRangeSelector';
import { RemainingYearProjectionChart } from './RemainingYearProjectionChart';
import { RollingThreeMonthForecast } from './RollingThreeMonthForecast';
import { RegionRevenueHeatmapChart } from './RegionRevenueHeatmapChart';
import { D3RegionalAchievementHeatmap } from './D3RegionalAchievementHeatmap';
import { MonthlyVarianceTable } from './MonthlyVarianceTable';
import { TeamPerformanceLeaderboard } from './TeamPerformanceLeaderboard';
import { WeeklySalesVelocityChart } from './WeeklySalesVelocityChart';

interface DashboardViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
  onSelectMonth: (month: FiscalMonth) => void;
  onNavigate: (tab: AppTab, branchId?: string, month?: FiscalMonth) => void;
}

interface TrendMeta {
  direction: 'up' | 'down' | 'flat';
  tone: 'positive' | 'negative' | 'neutral';
  text: string;
}

function buildPctTrend(
  current: number,
  previous: number | null,
  higherIsBetter = true
): TrendMeta | null {
  if (previous === null) return null;
  if (previous === 0 && current === 0) {
    return { direction: 'flat', tone: 'neutral', text: '0.0%' };
  }
  if (previous === 0) {
    return {
      direction: 'up',
      tone: higherIsBetter ? 'positive' : 'negative',
      text: '+100%',
    };
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pct) < 0.05) {
    return { direction: 'flat', tone: 'neutral', text: '0.0%' };
  }
  const direction = pct > 0 ? 'up' : 'down';
  const favorable = higherIsBetter ? pct > 0 : pct < 0;
  return {
    direction,
    tone: favorable ? 'positive' : 'negative',
    text: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`,
  };
}

function buildPointTrend(
  current: number,
  previous: number | null,
  unit = 'pp',
  higherIsBetter = true
): TrendMeta | null {
  if (previous === null) return null;
  const diff = current - previous;
  if (Math.abs(diff) < 0.05) {
    return { direction: 'flat', tone: 'neutral', text: `0.0 ${unit}` };
  }
  const direction = diff > 0 ? 'up' : 'down';
  const favorable = higherIsBetter ? diff > 0 : diff < 0;
  return {
    direction,
    tone: favorable ? 'positive' : 'negative',
    text: `${diff > 0 ? '+' : ''}${diff.toFixed(1)} ${unit}`,
  };
}

const TrendIndicator: React.FC<{
  trend: TrendMeta | null;
  prevMonth: FiscalMonth | null;
}> = ({ trend, prevMonth }) => {
  if (!trend || !prevMonth) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums text-[#6B7C93]">
        <Minus className="w-3 h-3" />
        <span>Baseline</span>
      </span>
    );
  }
  const colorClass =
    trend.tone === 'positive'
      ? 'text-[#15803D]'
      : trend.tone === 'negative'
      ? 'text-[#B91C1C]'
      : 'text-[#5A6B82]';

  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums font-semibold ${colorClass}`}
      title={`Compared to ${prevMonth}`}
    >
      {trend.direction === 'up' ? (
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
      ) : trend.direction === 'down' ? (
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Minus className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>{trend.text}</span>
      <span className="font-sans font-normal text-[#6B7C93] ml-0.5">vs {prevMonth}</span>
    </span>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  currentUser,
  onSelectMonth,
  onNavigate,
}) => {
  const ctx = useMemo(() => getScopedContext(state, currentUser), [state, currentUser]);
  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [startMonth, setStartMonth] = useState<FiscalMonth>('Apr-26');
  const [endMonth, setEndMonth] = useState<FiscalMonth>('Mar-27');

  const safeStartIdx = Math.max(0, FISCAL_MONTHS.indexOf(startMonth));
  const safeEndIdx = Math.max(safeStartIdx, FISCAL_MONTHS.indexOf(endMonth));
  const isFullFy = safeStartIdx === 0 && safeEndIdx === FISCAL_MONTHS.length - 1;
  const rangeLabel = isFullFy
    ? 'FY 2026-27'
    : startMonth === endMonth
    ? startMonth
    : `${startMonth} – ${endMonth}`;
  const rangeLength = safeEndIdx - safeStartIdx + 1;

  const handleRangeChange = (nextStart: FiscalMonth, nextEnd: FiscalMonth) => {
    setStartMonth(nextStart);
    setEndMonth(nextEnd);
    const sIdx = FISCAL_MONTHS.indexOf(nextStart);
    const eIdx = FISCAL_MONTHS.indexOf(nextEnd);
    const activeIdx = FISCAL_MONTHS.indexOf(state.activeMonth);
    if (activeIdx < sIdx || activeIdx > eIdx) {
      onSelectMonth(nextEnd);
    }
  };

  const activeRegions = useMemo(() => {
    if (regionFilter === 'ALL') return ctx.regions;
    return ctx.regions.filter((r) => r.id === regionFilter);
  }, [ctx.regions, regionFilter]);

  const activeBranches = useMemo(() => {
    if (regionFilter === 'ALL') return ctx.branches;
    return ctx.branches.filter((b) => b.regionId === regionFilter);
  }, [ctx.branches, regionFilter]);

  const regionRows = useMemo(
    () =>
      activeRegions
        .map((r) => computeRegionSummary(state, r, state.activeMonth))
        .sort((a, b) => b.monthlyPct - a.monthlyPct),
    [activeRegions, state]
  );

  const branchRows = useMemo(
    () =>
      activeBranches
        .map((b) => computeBranchPerformance(state, b, state.activeMonth))
        .sort((a, b) => b.monthlyPct - a.monthlyPct),
    [activeBranches, state]
  );

  const summaryTotals = useMemo(() => {
    let monthlyTarget = 0;
    let monthlyAchieved = 0;

    branchRows.forEach((b) => {
      monthlyTarget += b.monthlyTarget;
      monthlyAchieved += b.monthlyAchieved;
    });

    const activeMonthIdx = Math.max(0, FISCAL_MONTHS.indexOf(state.activeMonth));
    const prevMonth = activeMonthIdx > 0 ? FISCAL_MONTHS[activeMonthIdx - 1] : null;
    const isMonthInRange = (m: FiscalMonth) => {
      const idx = FISCAL_MONTHS.indexOf(m);
      return idx >= safeStartIdx && idx <= safeEndIdx;
    };

    const evalEndIdx = isFullFy
      ? Math.max(safeStartIdx, activeMonthIdx)
      : safeEndIdx;

    let rangeTarget = 0;
    let rangeAchieved = 0;
    let rangeEvalTarget = 0;
    let rangeEvalAchieved = 0;
    let prevEvalTarget = 0;
    let prevEvalAchieved = 0;
    let prevMonthlyTarget = 0;
    let prevMonthlyAchieved = 0;

    activeBranches.forEach((b) => {
      for (let i = safeStartIdx; i <= safeEndIdx; i++) {
        rangeTarget += monthlyTotalTarget(state.targets[b.id], i);
        const ach = state.achieved[b.id]?.[FISCAL_MONTHS[i]];
        if (ach) rangeAchieved += sumMonthlyAchievement(ach);
      }
      for (let i = safeStartIdx; i <= evalEndIdx; i++) {
        rangeEvalTarget += monthlyTotalTarget(state.targets[b.id], i);
        const achEval = state.achieved[b.id]?.[FISCAL_MONTHS[i]];
        if (achEval) rangeEvalAchieved += sumMonthlyAchievement(achEval);
      }
      if (prevMonth) {
        const prevUpper = Math.max(safeStartIdx, evalEndIdx - 1);
        for (let i = safeStartIdx; i <= prevUpper; i++) {
          prevEvalTarget += monthlyTotalTarget(state.targets[b.id], i);
          const achPrevEval = state.achieved[b.id]?.[FISCAL_MONTHS[i]];
          if (achPrevEval) prevEvalAchieved += sumMonthlyAchievement(achPrevEval);
        }
        prevMonthlyTarget += monthlyTotalTarget(state.targets[b.id], activeMonthIdx - 1);
        const prevAchObj = state.achieved[b.id]?.[prevMonth];
        if (prevAchObj) prevMonthlyAchieved += sumMonthlyAchievement(prevAchObj);
      }
    });

    const monthlyPct = monthlyTarget > 0 ? (monthlyAchieved / monthlyTarget) * 100 : 0;
    const prevMonthlyPct = prevMonthlyTarget > 0 ? (prevMonthlyAchieved / prevMonthlyTarget) * 100 : 0;
    const balanceRequired = Math.max(0, monthlyTarget - monthlyAchieved);
    const prevBalanceRequired = Math.max(0, prevMonthlyTarget - prevMonthlyAchieved);

    const ytdPct = rangeTarget > 0 ? (rangeAchieved / rangeTarget) * 100 : 0;
    const ytdToDatePct = rangeEvalTarget > 0 ? (rangeEvalAchieved / rangeEvalTarget) * 100 : 0;
    const prevYtdToDatePct =
      prevEvalTarget > 0 ? (prevEvalAchieved / prevEvalTarget) * 100 : 0;

    const branchIds = new Set(activeBranches.map((b) => b.id));

    const scopedLost = state.lostClients.filter(
      (l) => branchIds.has(l.branchId) && isMonthInRange(l.month)
    );
    const lostAnnualInr = scopedLost.reduce((s, l) => s + l.annualLoss, 0);
    const lostMonthlyInr = scopedLost.reduce((s, l) => s + l.monthlyBilling, 0);
    const currMonthLostInr = scopedLost
      .filter((l) => l.month === state.activeMonth)
      .reduce((s, l) => s + l.annualLoss, 0);
    const prevMonthLostInr = prevMonth
      ? state.lostClients
          .filter((l) => branchIds.has(l.branchId) && l.month === prevMonth)
          .reduce((s, l) => s + l.annualLoss, 0)
      : 0;

    const scopedPipe = state.pipelineDeals.filter(
      (p) => branchIds.has(p.branchId) && p.stage !== 'Lost' && isMonthInRange(p.month)
    );
    const pipelineValue = scopedPipe.reduce((s, p) => s + p.amount, 0);
    const weightedPipeline = scopedPipe.reduce(
      (s, p) => s + p.amount * (p.probabilityPct / 100),
      0
    );
    const currThroughPipeVal = scopedPipe
      .filter((p) => FISCAL_MONTHS.indexOf(p.month) <= activeMonthIdx)
      .reduce((s, p) => s + p.amount, 0);
    const prevThroughPipeVal = prevMonth
      ? state.pipelineDeals
          .filter(
            (p) =>
              branchIds.has(p.branchId) &&
              p.stage !== 'Lost' &&
              FISCAL_MONTHS.indexOf(p.month) >= safeStartIdx &&
              FISCAL_MONTHS.indexOf(p.month) <= activeMonthIdx - 1
          )
          .reduce((s, p) => s + p.amount, 0)
      : 0;

    const openOpportunities = scopedPipe.filter((p) => p.stage !== 'Won');
    const openOpportunitiesValue = openOpportunities.reduce((s, p) => s + p.amount, 0);
    const openWeightedPipeline = openOpportunities.reduce(
      (s, p) => s + p.amount * (p.probabilityPct / 100),
      0
    );
    const wonDealsCount = scopedPipe.length - openOpportunities.length;
    const currThroughOpenOppsVal = openOpportunities
      .filter((p) => FISCAL_MONTHS.indexOf(p.month) <= activeMonthIdx)
      .reduce((s, p) => s + p.amount, 0);
    const prevThroughOpenOppsVal = prevMonth
      ? state.pipelineDeals
          .filter(
            (p) =>
              branchIds.has(p.branchId) &&
              p.stage !== 'Lost' &&
              p.stage !== 'Won' &&
              FISCAL_MONTHS.indexOf(p.month) >= safeStartIdx &&
              FISCAL_MONTHS.indexOf(p.month) <= activeMonthIdx - 1
          )
          .reduce((s, p) => s + p.amount, 0)
      : 0;

    const scopedDaily = state.dailyEntries.filter(
      (d) => branchIds.has(d.branchId) && isMonthInRange(d.month)
    );
    const collectionsInr = scopedDaily.reduce((s, d) => s + d.collections, 0);
    const pendingCollectionsInr = scopedDaily.reduce((s, d) => s + d.pendingCollections, 0);
    const pendingApprovals = scopedDaily.filter((d) => d.status === 'Pending Approval').length;
    const currMonthCollectionsInr = scopedDaily
      .filter((d) => d.month === state.activeMonth)
      .reduce((s, d) => s + d.collections, 0);
    const prevMonthCollectionsInr = prevMonth
      ? state.dailyEntries
          .filter((d) => branchIds.has(d.branchId) && d.month === prevMonth)
          .reduce((s, d) => s + d.collections, 0)
      : 0;
    const currMonthPendingApprovals = scopedDaily.filter(
      (d) => d.month === state.activeMonth && d.status === 'Pending Approval'
    ).length;
    const prevMonthPendingApprovals = prevMonth
      ? state.dailyEntries.filter(
          (d) => branchIds.has(d.branchId) && d.month === prevMonth && d.status === 'Pending Approval'
        ).length
      : 0;

    const scopedRenewals = state.clientRevenues.filter(
      (c) => branchIds.has(c.branchId) && (isFullFy || isMonthInRange(c.renewalDueMonth))
    );
    const atRiskRenewals = scopedRenewals.filter((c) => c.renewalStatus !== 'Renewed').length;
    const currDueRenewals = scopedRenewals.filter(
      (c) => c.renewalStatus !== 'Renewed' && c.renewalDueMonth === state.activeMonth
    ).length;
    const prevDueRenewals = prevMonth
      ? state.clientRevenues.filter(
          (c) =>
            branchIds.has(c.branchId) &&
            c.renewalStatus !== 'Renewed' &&
            c.renewalDueMonth === prevMonth
        ).length
      : 0;

    return {
      monthlyTarget,
      prevMonthlyTarget,
      monthlyAchieved,
      prevMonthlyAchieved,
      monthlyPct,
      prevMonthlyPct,
      balanceRequired,
      prevBalanceRequired,
      annualTarget: rangeTarget,
      ytdTargetToDate: rangeEvalTarget,
      ytdAchieved: rangeAchieved,
      ytdPct,
      ytdToDatePct,
      prevYtdToDatePct,
      lostCount: scopedLost.length,
      lostAnnualInr,
      lostMonthlyInr,
      currMonthLostInr,
      prevMonthLostInr,
      pipelineCount: scopedPipe.length,
      pipelineValue,
      weightedPipeline,
      currThroughPipeVal,
      prevThroughPipeVal,
      openOpportunitiesCount: openOpportunities.length,
      openOpportunitiesValue,
      openWeightedPipeline,
      currThroughOpenOppsVal,
      prevThroughOpenOppsVal,
      wonDealsCount,
      collectionsInr,
      currMonthCollectionsInr,
      prevMonthCollectionsInr,
      pendingCollectionsInr,
      pendingApprovals,
      currActionLoad: currMonthPendingApprovals + currDueRenewals,
      prevActionLoad: prevMonthPendingApprovals + prevDueRenewals,
      renewalsCount: scopedRenewals.length,
      atRiskRenewals,
    };
  }, [branchRows, activeBranches, state, safeStartIdx, safeEndIdx, isFullFy]);

  const ytdRag = getRagStatus(summaryTotals.ytdToDatePct);

  const rag = getRagStatus(summaryTotals.monthlyPct);

  const scopeTitle =
    regionFilter !== 'ALL'
      ? activeRegions[0]?.name || 'Region'
      : currentUser.role === 'super_admin' || currentUser.role === 'company_admin'
      ? state.company?.name || 'All India'
      : currentUser.role === 'regional_head'
      ? ctx.regions[0]?.name || 'Region'
      : ctx.branches[0]?.name || 'Branch';

  const contractReminders = useMemo(
    () =>
      collectContractReminders(
        state,
        activeBranches.map((b) => b.id)
      ),
    [state, activeBranches]
  );

  const dashboardHeading =
    regionFilter === 'ALL' &&
    (currentUser.role === 'super_admin' || currentUser.role === 'company_admin')
      ? state.company?.name || 'Salespulse'
      : `${state.company?.name || 'Salespulse'} · ${scopeTitle}`;

  // Monthly curve across FY 2026-27
  const monthlySeries = useMemo(() => {
    return FISCAL_MONTHS.map((m, idx) => {
      let target = 0;
      let achieved = 0;
      activeBranches.forEach((b) => {
        target += monthlyTotalTarget(state.targets[b.id], idx);
        const ach = state.achieved[b.id]?.[m];
        if (ach) achieved += sumMonthlyAchievement(ach);
      });
      return { month: m, target, achieved };
    });
  }, [activeBranches, state]);

  const filteredMonthlySeries = useMemo(
    () => monthlySeries.slice(safeStartIdx, safeEndIdx + 1),
    [monthlySeries, safeStartIdx, safeEndIdx]
  );

  const monthsCompleted = filteredMonthlySeries.filter((d) => d.achieved > 0).length;

  const activeMonthIndex = FISCAL_MONTHS.indexOf(state.activeMonth);
  const previousMonth = activeMonthIndex > 0 ? FISCAL_MONTHS[activeMonthIndex - 1] : null;
  const currentMonthTarget =
    activeMonthIndex >= 0 ? monthlySeries[activeMonthIndex]?.target ?? 0 : 0;
  const currentMonthAchieved =
    activeMonthIndex >= 0 ? monthlySeries[activeMonthIndex]?.achieved ?? 0 : 0;
  const previousMonthAchieved =
    activeMonthIndex > 0 ? monthlySeries[activeMonthIndex - 1]?.achieved ?? 0 : 0;

  return (
    <div className="space-y-6">
      {/* Scope & Month Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-12 w-14 rounded-xl bg-white border border-[#DDE3EC] p-1 flex items-center justify-center shrink-0">
            <img
              src={
                state.company?.logoUrl ||
                '/assets/aistudio/SalesPulse_Branding_Concepts_cae00b49.png'
              }
              alt={state.company?.name || 'Salespulse'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight truncate">
              {dashboardHeading}
            </h1>
            <p className="text-sm text-[#5A6B82] mt-0.5">
              {rangeLabel} Performance · {activeBranches.length} active branch
              {activeBranches.length === 1 ? '' : 'es'} · Reporting month {state.activeMonth}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ctx.regions.length > 1 && (
            <select
              aria-label="Filter by region"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#10233F] font-medium focus:outline-none focus:border-[#2E8B84]"
            >
              <option value="ALL">All Regions ({ctx.regions.length} Regions)</option>
              {ctx.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} Region
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Active fiscal month"
            value={state.activeMonth}
            onChange={(e) => onSelectMonth(e.target.value as FiscalMonth)}
            className="min-h-[40px] px-3 py-1.5 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#10233F] font-mono font-medium focus:outline-none focus:border-[#2E8B84]"
          >
            {FISCAL_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Start–End Month Date Range Selector */}
      <DateRangeSelector
        startMonth={startMonth}
        endMonth={endMonth}
        activeMonth={state.activeMonth}
        onChange={handleRangeChange}
      />

      {/* Primary Revenue Summary Card (Matches Target / Achievement / Ach % / Balance Required brief) */}
      <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#EDF1F5]">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#5A6B82]">
              Revenue Summary · {state.activeMonth}
            </span>
            <span className="text-[#CBD5E1]">·</span>
            <span className="text-sm font-semibold text-[#10233F]">Region: {scopeTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-sm ${rag.dotColor}`} />
            <span className={`text-xs font-semibold ${rag.textColor}`}>{rag.label}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-5">
          <div>
            <p className="text-xs text-[#5A6B82] font-medium">Monthly Target ({state.activeMonth})</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#10233F] mt-1">
              {fmtCrOrLakhs(summaryTotals.monthlyTarget)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <TrendIndicator
                trend={
                  previousMonth
                    ? buildPctTrend(summaryTotals.monthlyTarget, summaryTotals.prevMonthlyTarget, true)
                    : null
                }
                prevMonth={previousMonth}
              />
              <span className="text-[11px] text-[#6B7C93] font-mono tabular-nums">
                {isFullFy ? 'FY' : rangeLabel}: {fmtCrOrLakhs(summaryTotals.annualTarget)}
              </span>
            </div>
          </div>

          <div>
            <p className="text-xs text-[#5A6B82] font-medium">Achievement</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#2E8B84] mt-1">
              {fmtCrOrLakhs(summaryTotals.monthlyAchieved)}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <TrendIndicator
                trend={
                  previousMonth
                    ? buildPctTrend(
                        summaryTotals.monthlyAchieved,
                        summaryTotals.prevMonthlyAchieved,
                        true
                      )
                    : null
                }
                prevMonth={previousMonth}
              />
              <span className="text-[11px] text-[#6B7C93] font-mono tabular-nums">
                {isFullFy ? 'YTD' : rangeLabel}: {fmtCrOrLakhs(summaryTotals.ytdAchieved)}
              </span>
            </div>
          </div>

          <div>
            <p className="text-xs text-[#5A6B82] font-medium">Achievement %</p>
            <p className={`font-mono tabular-nums text-2xl sm:text-3xl font-bold mt-1 ${rag.textColor}`}>
              {summaryTotals.monthlyPct.toFixed(2)}%
            </p>
            <div className="w-full h-1.5 bg-[#EDF1F5] rounded-full mt-2 overflow-hidden">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, summaryTotals.monthlyPct)}%`,
                  backgroundColor: rag.barColor,
                }}
              />
            </div>
            <div className="mt-1.5">
              <TrendIndicator
                trend={
                  previousMonth
                    ? buildPointTrend(summaryTotals.monthlyPct, summaryTotals.prevMonthlyPct, 'pp', true)
                    : null
                }
                prevMonth={previousMonth}
              />
            </div>
          </div>

          <div>
            <p className="text-xs text-[#5A6B82] font-medium">Balance Required</p>
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#10233F] mt-1">
              {summaryTotals.balanceRequired === 0
                ? '₹ 0.00 Lakhs'
                : fmtCrOrLakhs(summaryTotals.balanceRequired)}
            </p>
            <div className="mt-1.5 flex flex-col gap-0.5">
              <TrendIndicator
                trend={
                  previousMonth
                    ? buildPctTrend(
                        summaryTotals.balanceRequired,
                        summaryTotals.prevBalanceRequired,
                        false
                      )
                    : null
                }
                prevMonth={previousMonth}
              />
              <span className="text-[11px] text-[#6B7C93]">
                {summaryTotals.balanceRequired === 0
                  ? 'Target exceeded for this month'
                  : 'Shortfall to hit 100% quota'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Secondary Operational KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('daily')}
          className="bg-white border border-[#DDE3EC] hover:border-[#2E8B84] rounded-xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Collections &amp; Outstanding</span>
            <IndianRupee className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="font-mono tabular-nums text-xl font-bold text-[#10233F]">
              {fmtInrExact(summaryTotals.collectionsInr)}
            </p>
          </div>
          <div className="mt-1">
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPctTrend(
                      summaryTotals.currMonthCollectionsInr,
                      summaryTotals.prevMonthCollectionsInr,
                      true
                    )
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1 font-mono tabular-nums">
            Pending: <span className="text-[#B45309] font-medium">{fmtInrExact(summaryTotals.pendingCollectionsInr)}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('lost')}
          className="bg-white border border-[#DDE3EC] hover:border-[#C0524A] rounded-xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Lost Client Impact</span>
            <TrendingDown className="w-4 h-4 text-[#C0524A]" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold text-[#B91C1C] mt-2">
            {fmtInrExact(summaryTotals.lostAnnualInr)}
          </p>
          <div className="mt-1">
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPctTrend(
                      summaryTotals.currMonthLostInr,
                      summaryTotals.prevMonthLostInr,
                      false
                    )
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1">
            {summaryTotals.lostCount} client{summaryTotals.lostCount === 1 ? '' : 's'} lost ·{' '}
            <span className="font-mono">{fmtInrExact(summaryTotals.lostMonthlyInr)}/mo</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pipeline')}
          className="bg-white border border-[#DDE3EC] hover:border-[#2E8B84] rounded-xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>New Acquisition Pipeline</span>
            <TrendingUp className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold text-[#10233F] mt-2">
            {fmtLakhs(summaryTotals.pipelineValue)}
          </p>
          <div className="mt-1">
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPctTrend(
                      summaryTotals.currThroughPipeVal,
                      summaryTotals.prevThroughPipeVal,
                      true
                    )
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1">
            {summaryTotals.pipelineCount} active deals · Weighted{' '}
            <span className="font-mono font-medium text-[#10233F]">
              {fmtLakhs(summaryTotals.weightedPipeline)}
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(summaryTotals.pendingApprovals > 0 ? 'daily' : 'revenue')}
          className="bg-white border border-[#DDE3EC] hover:border-[#2E8B84] rounded-xl p-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Renewals &amp; Approvals</span>
            {summaryTotals.pendingApprovals > 0 ? (
              <Clock className="w-4 h-4 text-[#D97706]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
            )}
          </div>
          <p className="font-mono tabular-nums text-xl font-bold text-[#10233F] mt-2">
            {summaryTotals.atRiskRenewals} Renewals Due
          </p>
          <div className="mt-1">
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPointTrend(
                      summaryTotals.currActionLoad,
                      summaryTotals.prevActionLoad,
                      'items',
                      false
                    )
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1">
            {summaryTotals.pendingApprovals} daily submission
            {summaryTotals.pendingApprovals === 1 ? '' : 's'} pending approval
          </p>
        </button>
      </section>

      {/* Contract Agreement Expiry Reminders (1 Month 15 Days Notice) */}
      {contractReminders.length > 0 && (
        <section
          aria-label="Contract Agreement Expiry Reminders"
          className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 text-[#92400E]">
              <Calendar className="w-4 h-4 text-[#D97706] shrink-0" />
              <div>
                <h2 className="text-sm font-semibold">
                  Contract Expiry Reminders ({contractReminders.length}) · 1 Month 15 Days Notice
                </h2>
                <p className="text-xs text-[#B45309]">
                  Agreements expiring within 1 month 15 days or overdue require renewal outreach.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('revenue')}
              className="text-xs font-semibold text-[#10233F] hover:text-[#2E8B84] underline cursor-pointer self-start sm:self-auto"
            >
              Review Client Agreements
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {contractReminders.slice(0, 6).map((rem) => (
              <button
                key={rem.id}
                type="button"
                onClick={() =>
                  onNavigate(rem.source === 'pipeline' ? 'pipeline' : 'revenue', rem.branchId)
                }
                className="bg-white border border-[#FDE68A] hover:border-[#D97706] rounded-lg px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#10233F] truncate">{rem.clientName}</p>
                  <p className="text-[11px] text-[#5A6B82] truncate">
                    {rem.branchName} · End {formatContractDate(rem.contractEndDate)}
                  </p>
                </div>
                <span
                  className={`font-mono text-[11px] font-bold shrink-0 ${
                    rem.status === 'expired' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                  }`}
                >
                  {rem.status === 'expired'
                    ? `-${Math.abs(rem.daysRemaining)}d`
                    : rem.daysRemaining === 0
                    ? 'Today'
                    : `${rem.daysRemaining}d`}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Executive YTD Summary KPI Row above Monthly Revenue Trend */}
      <section
        aria-label="Fiscal Year Summary KPIs"
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <button
          type="button"
          onClick={() => onNavigate('revenue')}
          className="bg-white border border-[#DDE3EC] hover:border-[#2E8B84] rounded-xl p-4 sm:p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#5A6B82]">
            <span>{isFullFy ? 'Total YTD Revenue' : `Period Revenue (${rangeLabel})`}</span>
            <TrendingUp className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F]">
              {fmtCrOrLakhs(summaryTotals.ytdAchieved)}
            </p>
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPctTrend(currentMonthAchieved, previousMonthAchieved, true)
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1.5 font-mono tabular-nums">
            {monthsCompleted} of {rangeLength} {rangeLength === 1 ? 'month' : 'months'} logged · Quota {fmtCrOrLakhs(summaryTotals.annualTarget)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('revenue')}
          className="bg-white border border-[#DDE3EC] hover:border-[#2E8B84] rounded-xl p-4 sm:p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#5A6B82]">
            <span>Total Target Met %</span>
            <Target className="w-4 h-4 text-[#10233F]" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className={`font-mono tabular-nums text-2xl font-bold ${ytdRag.textColor}`}>
              {summaryTotals.ytdToDatePct.toFixed(1)}%
            </p>
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPointTrend(
                      summaryTotals.ytdToDatePct,
                      summaryTotals.prevYtdToDatePct,
                      'pp',
                      true
                    )
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <div className="w-full h-1.5 bg-[#EDF1F5] rounded-full mt-2 overflow-hidden">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.min(100, summaryTotals.ytdToDatePct)}%`,
                backgroundColor: ytdRag.barColor,
              }}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1.5 font-mono tabular-nums">
            vs {fmtCrOrLakhs(summaryTotals.ytdTargetToDate)} ({isFullFy ? `YTD ${state.activeMonth}` : rangeLabel}) · {summaryTotals.ytdPct.toFixed(1)}% Period
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pipeline')}
          className="bg-white border border-[#DDE3EC] hover:border-[#2E8B84] rounded-xl p-4 sm:p-5 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#5A6B82]">
            <span>Active Opportunities</span>
            <Briefcase className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F]">
              {summaryTotals.openOpportunitiesCount}
            </p>
            <TrendIndicator
              trend={
                previousMonth
                  ? buildPctTrend(
                      summaryTotals.currThroughOpenOppsVal,
                      summaryTotals.prevThroughOpenOppsVal,
                      true
                    )
                  : null
              }
              prevMonth={previousMonth}
            />
          </div>
          <p className="text-xs text-[#5A6B82] mt-1.5 font-mono tabular-nums">
            {fmtLakhs(summaryTotals.openOpportunitiesValue)} open · Weighted {fmtLakhs(summaryTotals.openWeightedPipeline)}
            {summaryTotals.wonDealsCount > 0 ? ` · ${summaryTotals.wonDealsCount} won` : ''}
          </p>
        </button>
      </section>

      {/* Charts Row: Monthly Revenue Trend + MoM Revenue Growth Gauge */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <MonthlyRevenueTrendChart
          data={filteredMonthlySeries}
          activeMonth={state.activeMonth}
          monthsCompleted={monthsCompleted}
          rangeLabel={rangeLabel}
          onSelectMonth={onSelectMonth}
          onOpenRevenue={() => onNavigate('revenue')}
        />

        <RevenueGrowthRadialGauge
          activeMonth={state.activeMonth}
          previousMonth={previousMonth}
          currentAchieved={currentMonthAchieved}
          previousAchieved={previousMonthAchieved}
          currentTarget={currentMonthTarget}
          scopeLabel={scopeTitle}
          monthlySeries={monthlySeries}
          onOpenRevenue={() => onNavigate('revenue')}
        />
      </div>

      {/* Weekly Sales Velocity: Daily Net-New vs 7-Day Trailing Avg */}
      <WeeklySalesVelocityChart
        dailyEntries={state.dailyEntries}
        activeBranches={activeBranches}
        scopeLabel={scopeTitle}
        rangeLabel={rangeLabel}
        startMonthIdx={safeStartIdx}
        endMonthIdx={safeEndIdx}
        fiscalMonths={FISCAL_MONTHS}
        onOpenDaily={() => onNavigate('daily')}
      />

      {/* 3-Month Rolling Revenue Forecast */}
      <RollingThreeMonthForecast
        state={state}
        activeBranches={activeBranches}
        activeMonth={state.activeMonth}
        scopeLabel={scopeTitle}
        onOpenPipeline={() => onNavigate('pipeline')}
        onOpenRevenue={() => onNavigate('revenue')}
      />

      {/* Region-Wise Ranking + Remaining FY Revenue Projection */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-[#10233F]">
                Region-Wise Target Ranking
              </h2>
              <p className="text-xs text-[#5A6B82]">
                {state.activeMonth} quota attainment · Green ≥100%, Amber 80–99%, Red &lt;80%
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('revenue')}
              className="text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] flex items-center gap-1 cursor-pointer"
            >
              <span>Manage</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase tracking-wider">
                  <th className="py-2 text-left font-semibold">Region</th>
                  <th className="py-2 text-right font-semibold">Target</th>
                  <th className="py-2 text-right font-semibold">Achieved</th>
                  <th className="py-2 text-right font-semibold">Gap</th>
                  <th className="py-2 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {regionRows.map((r) => {
                  const status = getRagStatus(r.monthlyPct);
                  return (
                    <tr key={r.regionId} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-2">
                        <p className="font-medium text-[#10233F]">{r.regionName}</p>
                        <p className="text-xs text-[#6B7C93]">
                          {r.branchCount} branch{r.branchCount === 1 ? '' : 'es'}
                        </p>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#33465E]">
                        {fmtLakhs(r.monthlyTarget)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-medium text-[#10233F]">
                        {fmtLakhs(r.monthlyAchieved)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#5A6B82]">
                        {fmtLakhs(r.monthlyGap)}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className={`w-2 h-2 rounded-sm ${status.dotColor}`} />
                          <span className={`font-mono tabular-nums text-xs font-semibold ${status.textColor}`}>
                            {r.monthlyPct.toFixed(1)}%
                          </span>
                        </div>
                        <p className={`text-[11px] ${status.textColor}`}>{status.shortLabel}</p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <RemainingYearProjectionChart
          state={state}
          activeBranches={activeBranches}
          activeMonth={state.activeMonth}
          onOpenPipeline={() => onNavigate('pipeline')}
        />
      </div>

      {/* Team Performance Leaderboard */}
      <TeamPerformanceLeaderboard
        state={state}
        activeBranches={activeBranches}
        activeMonth={state.activeMonth}
        canManageTeams={
          currentUser.role === 'super_admin' || currentUser.role === 'company_admin'
        }
        onOpenBranchRevenue={(branchId, month) => onNavigate('revenue', branchId, month)}
        onOpenAdmin={() => onNavigate('admin')}
      />

      {/* D3 Monthly Performance Heatmap: Regional Achievement vs. Target */}
      <D3RegionalAchievementHeatmap
        state={state}
        regions={ctx.regions}
        startIdx={safeStartIdx}
        endIdx={safeEndIdx}
        rangeLabel={rangeLabel}
        activeMonth={state.activeMonth}
        selectedRegionId={regionFilter}
        onSelectRegion={(regionId) => setRegionFilter(regionId)}
        onSelectMonth={onSelectMonth}
      />

      {/* Regional Revenue Intensity Heatmap */}
      <RegionRevenueHeatmapChart
        state={state}
        regions={ctx.regions}
        startIdx={safeStartIdx}
        endIdx={safeEndIdx}
        rangeLabel={rangeLabel}
        activeMonth={state.activeMonth}
        selectedRegionId={regionFilter}
        onSelectRegion={(regionId) => setRegionFilter(regionId)}
        onSelectMonth={onSelectMonth}
      />

      {/* Detailed Monthly Variance Table by Branch */}
      <MonthlyVarianceTable
        state={state}
        branches={activeBranches}
        activeMonth={state.activeMonth}
        startIdx={safeStartIdx}
        endIdx={safeEndIdx}
        rangeLabel={rangeLabel}
        onOpenBranchRevenue={(branchId, month) => onNavigate('revenue', branchId, month)}
      />

      {/* Branch × Month Achievement Heatmap */}
      <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#10233F]">
              Branch × Month Achievement Heatmap (Click cell to update revenue)
            </h2>
            <p className="text-xs text-[#5A6B82]">
              Monthly attainment % against branch target · Green ≥100% · Amber 80–99% · Red &lt;80%
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#5A6B82]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#DCFCE7] border border-[#86EFAC] inline-block" />
              Above Target
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#FEF3C7] border border-[#FCD34D] inline-block" />
              80%–99%
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#FEE2E2] border border-[#FCA5A5] inline-block" />
              Below 80%
            </span>
          </div>
        </div>

        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-xs border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#DDE3EC] text-[#5A6B82]">
                <th className="py-2 px-2 text-left font-semibold sticky left-0 bg-white">Branch</th>
                {FISCAL_MONTHS.map((m) => (
                  <th key={m} className="py-2 px-1.5 text-center font-mono font-semibold">
                    {m.slice(0, 3)}
                  </th>
                ))}
                <th className="py-2 px-2 text-right font-semibold">YTD %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {branchRows.map((b) => (
                <tr key={b.branchId}>
                  <td className="py-2 px-2 font-medium text-[#10233F] sticky left-0 bg-white whitespace-nowrap">
                    {b.branchName}{' '}
                    <span className="text-[#6B7C93] font-normal">· {b.regionName}</span>
                  </td>
                  {FISCAL_MONTHS.map((m, idx) => {
                    const tgt = monthlyTotalTarget(state.targets[b.branchId], idx);
                    const achObj = state.achieved[b.branchId]?.[m];
                    const ach = achObj ? sumMonthlyAchievement(achObj) : 0;
                    const pct = tgt > 0 ? (ach / tgt) * 100 : 0;
                    let cellClass = 'bg-[#F8FAFC] text-[#94A3B8] border-[#E2E8F0]';
                    if (ach > 0) {
                      if (pct >= 100) cellClass = 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]';
                      else if (pct >= 80)
                        cellClass = 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]';
                      else cellClass = 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]';
                    }
                    return (
                      <td key={m} className="p-1">
                        <button
                          type="button"
                          onClick={() => onNavigate('revenue', b.branchId, m)}
                          title={`${b.branchName} ${m}: ${fmtLakhs(ach)} / ${fmtLakhs(tgt)} (${pct.toFixed(1)}%)`}
                          className={`w-full py-1.5 px-1 border rounded font-mono tabular-nums text-[11px] font-medium transition-opacity hover:opacity-80 cursor-pointer ${cellClass}`}
                        >
                          {ach > 0 ? `${pct.toFixed(0)}%` : '—'}
                        </button>
                      </td>
                    );
                  })}
                  <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                    {b.ytdPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Operational Grid: Team KPIs & Monthly Business Review */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#2E8B84]" />
              <h2 className="text-base font-semibold text-[#10233F]">
                Branch &amp; Team KPI Scorecard
              </h2>
            </div>
            <span className="text-xs text-[#6B7C93]">{state.activeMonth}</span>
          </div>
          <div className="divide-y divide-[#EEF2F6]">
            {branchRows.map((b) => {
              const status = getRagStatus(b.monthlyPct);
              const visits = state.dailyEntries
                .filter((d) => d.branchId === b.branchId)
                .reduce((s, d) => s + d.clientVisits, 0);
              return (
                <div
                  key={b.branchId}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#10233F] truncate">
                      {b.branchName} · <span className="text-[#5A6B82] font-normal">{b.regionName}</span>
                    </p>
                    <p className="text-xs text-[#6B7C93]">
                      {visits} field visits · Pipeline {fmtLakhs(b.pipelineLakhs)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums font-semibold text-[#10233F]">
                      {fmtLakhs(b.monthlyAchieved)} / {fmtLakhs(b.monthlyTarget)}
                    </p>
                    <p className={`text-xs font-mono font-medium ${status.textColor}`}>
                      {b.monthlyPct.toFixed(1)}% · {status.shortLabel}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D97706]" />
              <h2 className="text-base font-semibold text-[#10233F]">
                Monthly Business Review (MBR) Summary
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] cursor-pointer"
            >
              Open MIS Reports
            </button>
          </div>

          <div className="space-y-3 text-sm text-[#33465E]">
            {branchRows.length > 0 && (
              <div className="pb-3 border-b border-[#EEF2F6]">
                <p className="font-medium text-[#10233F]">
                  Top Performing Branch: {branchRows[0].branchName} ({branchRows[0].monthlyPct.toFixed(1)}%)
                </p>
                <p className="text-xs text-[#5A6B82] mt-0.5">
                  Delivered {fmtLakhs(branchRows[0].monthlyAchieved)} against{' '}
                  {fmtLakhs(branchRows[0].monthlyTarget)} monthly quota in {state.activeMonth}.
                </p>
              </div>
            )}

            {branchRows.length > 1 && (
              <div className="pb-3 border-b border-[#EEF2F6]">
                <p className="font-medium text-[#10233F]">
                  Focus Recovery Branch: {branchRows[branchRows.length - 1].branchName} (
                  {branchRows[branchRows.length - 1].monthlyPct.toFixed(1)}%)
                </p>
                <p className="text-xs text-[#5A6B82] mt-0.5">
                  Gap of {fmtLakhs(branchRows[branchRows.length - 1].monthlyGap)} requires closure
                  from active negotiation pipeline &amp; pending collections.
                </p>
              </div>
            )}

            <div>
              <p className="font-medium text-[#10233F]">
                Attrition &amp; Renewal Risk Coverage
              </p>
              <p className="text-xs text-[#5A6B82] mt-0.5">
                {summaryTotals.lostCount} lost account entries totaling{' '}
                <span className="font-mono font-medium text-[#B91C1C]">
                  {fmtInrExact(summaryTotals.lostAnnualInr)}
                </span>{' '}
                annualized impact; {summaryTotals.atRiskRenewals} active client renewals flagged Due
                Soon or At Risk.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
