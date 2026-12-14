import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, TrendingUp } from 'lucide-react';
import type { BranchRecord, FiscalMonth, SalesAppState } from '../types/sales';
import {
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtLakhs,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface RollingThreeMonthForecastProps {
  state: SalesAppState;
  activeBranches: BranchRecord[];
  activeMonth: FiscalMonth;
  scopeLabel: string;
  onOpenPipeline?: () => void;
  onOpenRevenue?: () => void;
}

type ForecastScenario = 'blended' | 'conservative' | 'optimistic';

interface ForecastMonthRow {
  monthLabel: string;
  shortLabel: string;
  isNextFy: boolean;
  historicalBase: number;
  pipelineContribution: number;
  forecastTotal: number;
  conservativeTotal: number;
  optimisticTotal: number;
  target: number;
  coveragePct: number;
  variance: number;
}

const NEXT_FY_LABELS = ['Apr-27', 'May-27', 'Jun-27'] as const;

interface ForecastTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ForecastMonthRow }>;
}

const CustomForecastTooltip: React.FC<ForecastTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  const covColor =
    row.coveragePct >= 100
      ? 'text-[#15803D]'
      : row.coveragePct >= 80
      ? 'text-[#B45309]'
      : 'text-[#B91C1C]';

  return (
    <div className="bg-white border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 text-xs shadow-sm min-w-[230px]">
      <div className="flex items-center justify-between gap-4 pb-1.5 mb-1.5 border-b border-[#EEF2F6]">
        <span className="font-mono font-semibold text-[#10233F]">{row.monthLabel}</span>
        <span className="text-[11px] text-[#5A6B82]">
          {row.isNextFy ? 'Next FY Roll' : 'Rolling Forecast'}
        </span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#5A6B82]">Historical Run-Rate</span>
          <span className="font-mono tabular-nums font-medium text-[#10233F]">
            {fmtLakhs(row.historicalBase)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#5A6B82]">Pipeline Contribution</span>
          <span className="font-mono tabular-nums font-semibold text-[#2E8B84]">
            +{fmtLakhs(row.pipelineContribution)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#EEF2F6]">
          <span className="font-medium text-[#10233F]">Selected Forecast</span>
          <span className="font-mono tabular-nums font-bold text-[#10233F]">
            {fmtLakhs(row.forecastTotal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[11px] text-[#6B7C93]">
          <span>Range (Floor – Stretch)</span>
          <span className="font-mono tabular-nums">
            {fmtLakhs(row.conservativeTotal)} – {fmtLakhs(row.optimisticTotal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#EEF2F6]">
          <span className="text-[#5A6B82]">Monthly Target</span>
          <span className="font-mono tabular-nums text-[#33465E]">
            {fmtLakhs(row.target)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#5A6B82]">Forecast Attainment</span>
          <span className={`font-mono tabular-nums font-semibold ${covColor}`}>
            {row.target > 0 ? `${row.coveragePct.toFixed(1)}%` : '—'}
          </span>
        </div>
      </div>
    </div>
  );
};

export const RollingThreeMonthForecast: React.FC<RollingThreeMonthForecastProps> = ({
  state,
  activeBranches,
  activeMonth,
  scopeLabel,
  onOpenPipeline,
  onOpenRevenue,
}) => {
  const [scenario, setScenario] = useState<ForecastScenario>('blended');

  const forecast = useMemo(() => {
    const activeIdx = Math.max(0, FISCAL_MONTHS.indexOf(activeMonth));
    const branchIds = new Set(activeBranches.map((b) => b.id));

    // 1. Historical monthly achievement series up to activeMonth
    const historicalMonths: {
      month: FiscalMonth;
      achieved: number;
      recurringAchieved: number;
      target: number;
    }[] = [];

    for (let i = 0; i <= activeIdx; i++) {
      const m = FISCAL_MONTHS[i];
      let achieved = 0;
      let recurringAchieved = 0;
      let target = 0;

      activeBranches.forEach((b) => {
        target += monthlyTotalTarget(state.targets[b.id], i);
        const ach = state.achieved[b.id]?.[m];
        if (ach) {
          achieved += sumMonthlyAchievement(ach);
          recurringAchieved += ach.base + ach.mmw + ach.newRev + ach.mining;
        }
      });

      if (achieved > 0) {
        historicalMonths.push({ month: m, achieved, recurringAchieved, target });
      }
    }

    const trailingThree = historicalMonths.slice(-3);
    const trailingRunRate =
      trailingThree.length > 0
        ? trailingThree.reduce((s, r) => s + r.recurringAchieved, 0) / trailingThree.length
        : 0;

    const fullAvgRunRate =
      historicalMonths.length > 0
        ? historicalMonths.reduce((s, r) => s + r.recurringAchieved, 0) / historicalMonths.length
        : 0;

    // Historical target attainment consistency (mean achieved/target across logged months)
    const loggedWithTarget = historicalMonths.filter((h) => h.target > 0);
    const avgHistoricalAttainmentPct =
      loggedWithTarget.length > 0
        ? (loggedWithTarget.reduce((s, h) => s + h.achieved / h.target, 0) /
            loggedWithTarget.length) *
          100
        : 0;

    // Damped MoM historical momentum factor from trailing months (bounded -6% to +8% per step)
    let momentumSlope = 0;
    if (trailingThree.length >= 2) {
      const first = trailingThree[0].recurringAchieved;
      const last = trailingThree[trailingThree.length - 1].recurringAchieved;
      if (first > 0) {
        const rawStep = (last - first) / first / (trailingThree.length - 1);
        momentumSlope = Math.max(-0.06, Math.min(0.08, rawStep * 0.5));
      }
    }

    // 2. Current pipeline health diagnostics
    const scopedDeals = state.pipelineDeals.filter((d) => branchIds.has(d.branchId));
    const wonDeals = scopedDeals.filter((d) => d.stage === 'Won');
    const lostDeals = scopedDeals.filter((d) => d.stage === 'Lost');
    const openDeals = scopedDeals.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');

    const wonValue = wonDeals.reduce((s, d) => s + d.amount, 0);
    const lostValue = lostDeals.reduce((s, d) => s + d.amount, 0);
    const openValue = openDeals.reduce((s, d) => s + d.amount, 0);
    const weightedOpenValue = openDeals.reduce(
      (s, d) => s + d.amount * (d.probabilityPct / 100),
      0
    );
    const lateStageValue =
      wonValue +
      openDeals
        .filter((d) => d.stage === 'Negotiation')
        .reduce((s, d) => s + d.amount, 0);
    const nonLostValue = wonValue + openValue;

    const avgOpenProbPct = openValue > 0 ? (weightedOpenValue / openValue) * 100 : 0;
    const lateStageSharePct = nonLostValue > 0 ? (lateStageValue / nonLostValue) * 100 : 0;

    const historicalWinRate =
      wonValue + lostValue > 0
        ? wonValue / (wonValue + lostValue)
        : nonLostValue > 0
        ? (wonValue + weightedOpenValue) / nonLostValue
        : 0;

    // Blend stage probability with historical win efficiency for pipeline health multiplier
    const pipelineHealthFactor =
      wonValue + lostValue > 0
        ? Math.min(1.15, Math.max(0.55, 0.5 + historicalWinRate * 0.65))
        : 1.0;

    // Fallback monthly target if rolling past Mar-27
    const lastFyTarget = activeBranches.reduce(
      (s, b) => s + monthlyTotalTarget(state.targets[b.id], FISCAL_MONTHS.length - 1),
      0
    );

    // Horizon months: M+1, M+2, M+3
    const horizonSpecs = [1, 2, 3].map((offset) => {
      const targetIdx = activeIdx + offset;
      if (targetIdx < FISCAL_MONTHS.length) {
        const m = FISCAL_MONTHS[targetIdx];
        const t = activeBranches.reduce(
          (s, b) => s + monthlyTotalTarget(state.targets[b.id], targetIdx),
          0
        );
        return {
          offset,
          monthIdx: targetIdx,
          monthLabel: m,
          shortLabel: m.slice(0, 3),
          isNextFy: false,
          target: t,
        };
      }
      const nextIdx = targetIdx - FISCAL_MONTHS.length;
      const nextLabel = NEXT_FY_LABELS[nextIdx] || `M+${offset}`;
      return {
        offset,
        monthIdx: targetIdx,
        monthLabel: nextLabel,
        shortLabel: nextLabel.slice(0, 3),
        isNextFy: true,
        target: lastFyTarget,
      };
    });

    // Unclosed carryover deals scheduled <= activeMonth phased into M+1..M+3 by stage readiness
    const carryoverDeals = openDeals.filter(
      (d) => FISCAL_MONTHS.indexOf(d.month) <= activeIdx
    );

    const stageHorizonShare = (stage: string, offset: number): number => {
      if (stage === 'Negotiation') return offset === 1 ? 0.65 : offset === 2 ? 0.25 : 0.1;
      if (stage === 'Proposal Shared') return offset === 1 ? 0.25 : offset === 2 ? 0.45 : 0.3;
      return offset === 1 ? 0.1 : offset === 2 ? 0.3 : 0.6;
    };

    const rows: ForecastMonthRow[] = horizonSpecs.map((spec) => {
      // Historical base across scenarios
      const conservativeBase = Math.min(
        trailingRunRate || fullAvgRunRate,
        fullAvgRunRate || trailingRunRate
      ) * 0.96;
      const blendedBase = trailingRunRate * (1 + momentumSlope * spec.offset);
      const optimisticBase =
        Math.max(trailingRunRate, fullAvgRunRate) *
        (1 + Math.max(0.02, momentumSlope) * spec.offset);

      // Scheduled pipeline deals in fiscal year window
      const scheduledRecurring = scopedDeals.filter((d) => {
        if (d.stage === 'Lost' || d.recurring !== 'Recurring') return false;
        const idx = FISCAL_MONTHS.indexOf(d.month);
        return idx > activeIdx && idx <= spec.monthIdx;
      });

      const scheduledOneTime = scopedDeals.filter((d) => {
        if (d.stage === 'Lost' || d.recurring !== 'One Time') return false;
        return FISCAL_MONTHS.indexOf(d.month) === spec.monthIdx;
      });

      const calcPipelineLift = (mode: ForecastScenario): number => {
        const scheduledVal = [...scheduledRecurring, ...scheduledOneTime].reduce((sum, d) => {
          if (d.stage === 'Won') return sum + d.amount;
          if (mode === 'conservative') {
            return d.stage === 'Negotiation'
              ? sum + d.amount * (d.probabilityPct / 100) * 0.8
              : sum;
          }
          if (mode === 'optimistic') {
            const boostedProb = Math.min(1, d.probabilityPct / 100 + 0.15);
            return sum + d.amount * boostedProb;
          }
          return sum + d.amount * (d.probabilityPct / 100) * pipelineHealthFactor;
        }, 0);

        const carryoverVal = carryoverDeals.reduce((sum, d) => {
          const share = stageHorizonShare(d.stage, spec.offset);
          if (mode === 'conservative') {
            return d.stage === 'Negotiation'
              ? sum + d.amount * (d.probabilityPct / 100) * share * 0.75
              : sum;
          }
          if (mode === 'optimistic') {
            return sum + d.amount * Math.min(1, d.probabilityPct / 100 + 0.15) * share;
          }
          return sum + d.amount * (d.probabilityPct / 100) * pipelineHealthFactor * share;
        }, 0);

        return scheduledVal + carryoverVal;
      };

      const consPipe = calcPipelineLift('conservative');
      const blendPipe = calcPipelineLift('blended');
      const optPipe = calcPipelineLift('optimistic');

      const conservativeTotal = Number((conservativeBase + consPipe).toFixed(2));
      const blendedTotal = Number((blendedBase + blendPipe).toFixed(2));
      const optimisticTotal = Number((optimisticBase + optPipe).toFixed(2));

      const selectedBase =
        scenario === 'conservative'
          ? conservativeBase
          : scenario === 'optimistic'
          ? optimisticBase
          : blendedBase;
      const selectedPipe =
        scenario === 'conservative'
          ? consPipe
          : scenario === 'optimistic'
          ? optPipe
          : blendPipe;
      const forecastTotal =
        scenario === 'conservative'
          ? conservativeTotal
          : scenario === 'optimistic'
          ? optimisticTotal
          : blendedTotal;

      const target = Number(spec.target.toFixed(2));
      const coveragePct = target > 0 ? (forecastTotal / target) * 100 : 0;
      const variance = forecastTotal - target;

      return {
        monthLabel: spec.monthLabel,
        shortLabel: spec.shortLabel,
        isNextFy: spec.isNextFy,
        historicalBase: Number(selectedBase.toFixed(2)),
        pipelineContribution: Number(selectedPipe.toFixed(2)),
        forecastTotal,
        conservativeTotal,
        optimisticTotal,
        target,
        coveragePct,
        variance: Number(variance.toFixed(2)),
      };
    });

    const totalForecast = rows.reduce((s, r) => s + r.forecastTotal, 0);
    const totalHistoricalBase = rows.reduce((s, r) => s + r.historicalBase, 0);
    const totalPipelineContribution = rows.reduce((s, r) => s + r.pipelineContribution, 0);
    const totalTarget = rows.reduce((s, r) => s + r.target, 0);
    const totalCoveragePct = totalTarget > 0 ? (totalForecast / totalTarget) * 100 : 0;
    const totalVariance = totalForecast - totalTarget;

    // Pipeline health classification
    let healthLabel = 'Balanced Pipeline';
    let healthColorClass = 'text-[#2E8B84]';
    if (totalCoveragePct >= 100 && lateStageSharePct >= 35) {
      healthLabel = 'Strong Coverage';
      healthColorClass = 'text-[#15803D]';
    } else if (totalCoveragePct < 80 || (openValue === 0 && wonValue === 0)) {
      healthLabel = 'Thin Pipeline Coverage';
      healthColorClass = 'text-[#B91C1C]';
    } else if (avgOpenProbPct < 35) {
      healthLabel = 'Early-Stage Heavy';
      healthColorClass = 'text-[#B45309]';
    }

    return {
      rows,
      trailingRunRate,
      avgHistoricalAttainmentPct,
      historicalMonthsCount: historicalMonths.length,
      openDealsCount: openDeals.length,
      weightedOpenValue,
      lateStageSharePct,
      avgOpenProbPct,
      historicalWinRatePct: historicalWinRate * 100,
      totalForecast,
      totalHistoricalBase,
      totalPipelineContribution,
      totalTarget,
      totalCoveragePct,
      totalVariance,
      healthLabel,
      healthColorClass,
      hasData: historicalMonths.length > 0 || scopedDeals.length > 0,
    };
  }, [state, activeBranches, activeMonth, scenario]);

  const horizonTitle =
    forecast.rows.length === 3
      ? `${forecast.rows[0].monthLabel} – ${forecast.rows[2].monthLabel}`
      : 'Next 3 Months';

  return (
    <section
      aria-label="3-Month Rolling Revenue Forecast"
      className="bg-white border border-[#DDE3EC] rounded-xl p-5 sm:p-6"
    >
      {/* Header + Scenario Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-[#EEF2F6]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-semibold text-[#10233F]">
              3-Month Rolling Revenue Forecast
            </h2>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className={`text-xs font-semibold ${forecast.healthColorClass}`}>
              {forecast.healthLabel}
            </span>
          </div>
          <p className="text-xs text-[#5A6B82] mt-0.5">
            {horizonTitle} outlook for {scopeLabel} · Built from trailing{' '}
            {Math.min(3, forecast.historicalMonthsCount)}-month achievement run-rate &amp; weighted
            pipeline health
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Forecast scenario model"
            className="inline-flex bg-[#F3F5F7] p-1 rounded-lg gap-1"
          >
            {(
              [
                { id: 'conservative', label: 'Conservative' },
                { id: 'blended', label: 'Expected' },
                { id: 'optimistic', label: 'Upside' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScenario(opt.id)}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  scenario === opt.id
                    ? 'bg-white text-[#10233F] shadow-sm'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onOpenPipeline && (
            <button
              type="button"
              onClick={onOpenPipeline}
              className="text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Manage Pipeline</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!forecast.hasData ? (
        <div className="py-12 flex flex-col items-center justify-center text-center">
          <TrendingUp className="w-7 h-7 text-[#94A3B8] mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            No historical achievement or pipeline deals yet
          </p>
          <p className="text-xs text-[#5A6B82] mt-1 max-w-md">
            Log monthly revenue actuals or add active acquisition deals to compute the 3-month
            rolling revenue forecast.
          </p>
          <div className="flex items-center gap-2 mt-4">
            {onOpenRevenue && (
              <button
                type="button"
                onClick={onOpenRevenue}
                className="min-h-[40px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Log Monthly Revenue
              </button>
            )}
            {onOpenPipeline && (
              <button
                type="button"
                onClick={onOpenPipeline}
                className="min-h-[40px] px-4 bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] text-[#10233F] text-xs font-medium rounded-lg cursor-pointer"
              >
                Add Pipeline Leads
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Headline Forecast KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-b border-[#EEF2F6]">
            <div>
              <p className="text-xs text-[#5A6B82]">3-Month Rolling Forecast</p>
              <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#10233F] mt-0.5">
                {fmtCrOrLakhs(forecast.totalForecast)}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6B7C93] mt-0.5">
                Target {fmtCrOrLakhs(forecast.totalTarget)}
              </p>
            </div>

            <div>
              <p className="text-xs text-[#5A6B82]">Historical Run-Rate Base</p>
              <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#33465E] mt-0.5">
                {fmtCrOrLakhs(forecast.totalHistoricalBase)}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6B7C93] mt-0.5">
                {fmtLakhs(forecast.trailingRunRate)}/mo · {forecast.avgHistoricalAttainmentPct.toFixed(1)}% hist. quota
              </p>
            </div>

            <div>
              <p className="text-xs text-[#5A6B82]">Weighted Pipeline Lift</p>
              <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#2E8B84] mt-0.5">
                +{fmtCrOrLakhs(forecast.totalPipelineContribution)}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6B7C93] mt-0.5">
                {forecast.openDealsCount} open deals · {forecast.lateStageSharePct.toFixed(0)}% late-stage
              </p>
            </div>

            <div>
              <p className="text-xs text-[#5A6B82]">Projected 3-Mo Coverage</p>
              <p
                className={`font-mono tabular-nums text-xl sm:text-2xl font-bold mt-0.5 ${
                  forecast.totalCoveragePct >= 100
                    ? 'text-[#15803D]'
                    : forecast.totalCoveragePct >= 80
                    ? 'text-[#B45309]'
                    : 'text-[#B91C1C]'
                }`}
              >
                {forecast.totalTarget > 0 ? `${forecast.totalCoveragePct.toFixed(1)}%` : '—'}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6B7C93] mt-0.5">
                {forecast.totalVariance >= 0
                  ? `+${fmtCrOrLakhs(forecast.totalVariance)} vs target`
                  : `${fmtCrOrLakhs(forecast.totalVariance)} shortfall`}
              </p>
            </div>
          </div>

          {/* Chart + Month-by-Month Rolling Table */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-5">
            <div className="xl:col-span-7">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-[#5A6B82]">
                  Stacked Forecast Composition vs. Target Quota (₹ Lakhs)
                </p>
                <span className="text-[11px] font-mono tabular-nums text-[#6B7C93]">
                  Win / Prob Efficiency: {forecast.historicalWinRatePct.toFixed(1)}%
                </span>
              </div>
              <div className="w-full h-[230px] min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={forecast.rows}
                    margin={{ top: 10, right: 12, left: -4, bottom: 2 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDF1F5" vertical={false} />
                    <XAxis
                      dataKey="monthLabel"
                      tick={{ fill: '#5A6B82', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: '#DDE3EC' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v: number) =>
                        v >= 1000 ? `₹${(v / 100).toFixed(1)}Cr` : `₹${Math.round(v)}L`
                      }
                      tick={{ fill: '#5A6B82', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={false}
                      tickLine={false}
                      width={62}
                    />
                    <Tooltip content={<CustomForecastTooltip />} />
                    <Legend
                      verticalAlign="top"
                      align="right"
                      height={26}
                      wrapperStyle={{ fontSize: '11px', color: '#33465E' }}
                    />
                    <Bar
                      dataKey="historicalBase"
                      name="Historical Run-Rate"
                      stackId="rolling"
                      fill="#10233F"
                      barSize={38}
                    />
                    <Bar
                      dataKey="pipelineContribution"
                      name="Pipeline Lift"
                      stackId="rolling"
                      fill="#2E8B84"
                      radius={[4, 4, 0, 0]}
                      barSize={38}
                    />
                    <Line
                      type="monotone"
                      dataKey="target"
                      name="Monthly Target"
                      stroke="#D97706"
                      strokeWidth={2.2}
                      strokeDasharray="5 4"
                      dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#D97706', strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-5 flex flex-col justify-between">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DDE3EC] text-[#5A6B82] uppercase tracking-wider">
                      <th className="py-2 text-left font-semibold">Month</th>
                      <th className="py-2 text-right font-semibold">Run-Rate</th>
                      <th className="py-2 text-right font-semibold">Pipeline</th>
                      <th className="py-2 text-right font-semibold">Forecast</th>
                      <th className="py-2 text-right font-semibold">Target</th>
                      <th className="py-2 text-right font-semibold">Cov %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {forecast.rows.map((r) => {
                      const covColor =
                        r.coveragePct >= 100
                          ? 'text-[#15803D]'
                          : r.coveragePct >= 80
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]';
                      return (
                        <tr key={r.monthLabel} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 font-mono font-semibold text-[#10233F]">
                            {r.monthLabel}
                            {r.isNextFy && (
                              <span className="ml-1 font-sans text-[10px] font-normal text-[#6B7C93]">
                                (Next FY)
                              </span>
                            )}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-[#33465E]">
                            {fmtLakhs(r.historicalBase)}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-[#2E8B84] font-medium">
                            +{fmtLakhs(r.pipelineContribution)}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums font-bold text-[#10233F]">
                            {fmtLakhs(r.forecastTotal)}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-[#5A6B82]">
                            {fmtLakhs(r.target)}
                          </td>
                          <td className={`py-3 text-right font-mono tabular-nums font-semibold ${covColor}`}>
                            {r.target > 0 ? `${r.coveragePct.toFixed(1)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-[#F8FAFC] font-semibold">
                      <td className="py-2.5 text-[#10233F]">3-Mo Total</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#33465E]">
                        {fmtLakhs(forecast.totalHistoricalBase)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#2E8B84]">
                        +{fmtLakhs(forecast.totalPipelineContribution)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#10233F]">
                        {fmtLakhs(forecast.totalForecast)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#5A6B82]">
                        {fmtLakhs(forecast.totalTarget)}
                      </td>
                      <td
                        className={`py-2.5 text-right font-mono tabular-nums ${
                          forecast.totalCoveragePct >= 100
                            ? 'text-[#15803D]'
                            : forecast.totalCoveragePct >= 80
                            ? 'text-[#B45309]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {forecast.totalTarget > 0 ? `${forecast.totalCoveragePct.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-3 pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6B82]">
                <span>
                  Open Weighted Pipeline:{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#10233F]">
                    {fmtLakhs(forecast.weightedOpenValue)}
                  </span>{' '}
                  (Avg prob {forecast.avgOpenProbPct.toFixed(0)}%)
                </span>
                <span>
                  {forecast.rows.some((r) => r.isNextFy)
                    ? 'Next-FY months benchmarked against Q4 monthly quota'
                    : `Anchored to ${activeMonth} actuals & live pipeline`}
                </span>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
