import React, { useMemo } from 'react';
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
import { Sparkles } from 'lucide-react';
import type { BranchRecord, FiscalMonth, SalesAppState } from '../types/sales';
import {
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtLakhs,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface RemainingYearProjectionChartProps {
  state: SalesAppState;
  activeBranches: BranchRecord[];
  activeMonth: FiscalMonth;
  onOpenPipeline?: () => void;
}

interface ProjectionPoint {
  month: FiscalMonth;
  shortMonth: string;
  baseRunRate: number;
  pipelineLift: number;
  projectedTotal: number;
  target: number;
}

interface CustomProjectionTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: ProjectionPoint;
  }>;
}

const CustomProjectionTooltip: React.FC<CustomProjectionTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0].payload;
  const coveragePct = p.target > 0 ? (p.projectedTotal / p.target) * 100 : 0;

  return (
    <div className="bg-white border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 text-xs shadow-sm min-w-[215px]">
      <div className="flex items-center justify-between gap-4 pb-1.5 mb-1.5 border-b border-[#EEF2F6]">
        <span className="font-mono font-semibold text-[#10233F]">{p.month}</span>
        <span className="text-[11px] text-[#5A6B82]">Forecast</span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#5A6B82]">Base Run-Rate</span>
          <span className="font-mono tabular-nums font-medium text-[#10233F]">
            {fmtLakhs(p.baseRunRate)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#5A6B82]">Converted Pipeline</span>
          <span className="font-mono tabular-nums font-semibold text-[#2E8B84]">
            +{fmtLakhs(p.pipelineLift)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#EEF2F6]">
          <span className="text-[#5A6B82]">Projected Revenue</span>
          <span className="font-mono tabular-nums font-semibold text-[#10233F]">
            {fmtLakhs(p.projectedTotal)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#5A6B82]">Target Quota</span>
          <span className="font-mono tabular-nums text-[#475569]">
            {fmtLakhs(p.target)}
          </span>
        </div>
        {p.target > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#5A6B82]">Projected Coverage</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                coveragePct >= 100
                  ? 'text-[#15803D]'
                  : coveragePct >= 80
                  ? 'text-[#B45309]'
                  : 'text-[#B91C1C]'
              }`}
            >
              {coveragePct.toFixed(1)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const RemainingYearProjectionChart: React.FC<RemainingYearProjectionChartProps> = ({
  state,
  activeBranches,
  activeMonth,
  onOpenPipeline,
}) => {
  const projection = useMemo(() => {
    const activeIdx = Math.max(0, FISCAL_MONTHS.indexOf(activeMonth));
    const remainingMonths = FISCAL_MONTHS.slice(activeIdx + 1);
    const branchIds = new Set(activeBranches.map((b) => b.id));

    // 1. Historical realized recurring monthly run-rate from logged months <= activeIdx
    let loggedMonthsCount = 0;
    let totalLoggedRecurring = 0;

    for (let i = 0; i <= activeIdx; i++) {
      const m = FISCAL_MONTHS[i];
      let monthAchieved = 0;
      let monthRecurring = 0;
      activeBranches.forEach((b) => {
        const ach = state.achieved[b.id]?.[m];
        if (ach) {
          const total = sumMonthlyAchievement(ach);
          monthAchieved += total;
          // Exclude one-time spikes from baseline recurring run-rate
          monthRecurring += ach.base + ach.mmw + ach.newRev + ach.mining;
        }
      });
      if (monthAchieved > 0) {
        loggedMonthsCount += 1;
        totalLoggedRecurring += monthRecurring;
      }
    }

    const baseRunRate = loggedMonthsCount > 0 ? totalLoggedRecurring / loggedMonthsCount : 0;

    // 2. Historical pipeline conversion rate from scoped pipeline deals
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

    let conversionRate = 0;
    let rateBasis = 'Weighted pipeline probability';

    if (wonDeals.length > 0 && lostDeals.length > 0 && wonValue + lostValue > 0) {
      conversionRate = wonValue / (wonValue + lostValue);
      rateBasis = `Historical win rate (${wonDeals.length}W / ${lostDeals.length}L)`;
    } else if (scopedDeals.length > 0) {
      const totalNonLostValue = wonValue + openValue;
      conversionRate =
        totalNonLostValue > 0 ? (wonValue + weightedOpenValue) / totalNonLostValue : 0;
      rateBasis =
        wonDeals.length > 0
          ? `Blended win + stage probability (${wonDeals.length} won)`
          : 'Stage-weighted conversion rate';
    }

    // 3. Project remaining months: Base run-rate + recurring/scheduled pipeline conversions
    const recurringCarryDeals = scopedDeals.filter(
      (d) =>
        d.stage !== 'Lost' &&
        d.recurring === 'Recurring' &&
        FISCAL_MONTHS.indexOf(d.month) > activeIdx
    );
    const oneTimeDeals = scopedDeals.filter(
      (d) =>
        d.stage !== 'Lost' &&
        d.recurring === 'One Time' &&
        FISCAL_MONTHS.indexOf(d.month) > activeIdx
    );

    const points: ProjectionPoint[] = remainingMonths.map((m) => {
      const mIdx = FISCAL_MONTHS.indexOf(m);
      let target = 0;
      activeBranches.forEach((b) => {
        target += monthlyTotalTarget(state.targets[b.id], mIdx);
      });

      // Recurring pipeline deals scheduled at or before month `m` carry forward monthly revenue
      const recurringPipelineLift = recurringCarryDeals
        .filter((d) => FISCAL_MONTHS.indexOf(d.month) <= mIdx)
        .reduce((sum, d) => {
          const factor = d.stage === 'Won' ? 1 : conversionRate;
          return sum + d.amount * factor;
        }, 0);

      // One-time deals only contribute in their target closing month
      const oneTimePipelineLift = oneTimeDeals
        .filter((d) => d.month === m)
        .reduce((sum, d) => {
          const factor = d.stage === 'Won' ? 1 : conversionRate;
          return sum + d.amount * factor;
        }, 0);

      const pipelineLift = Number((recurringPipelineLift + oneTimePipelineLift).toFixed(2));
      const base = Number(baseRunRate.toFixed(2));

      return {
        month: m,
        shortMonth: m.slice(0, 3),
        baseRunRate: base,
        pipelineLift,
        projectedTotal: Number((base + pipelineLift).toFixed(2)),
        target: Number(target.toFixed(2)),
      };
    });

    const totalProjected = points.reduce((s, p) => s + p.projectedTotal, 0);
    const totalPipelineLift = points.reduce((s, p) => s + p.pipelineLift, 0);
    const totalRemainingTarget = points.reduce((s, p) => s + p.target, 0);

    return {
      points,
      conversionRatePct: conversionRate * 100,
      rateBasis,
      totalProjected,
      totalPipelineLift,
      totalRemainingTarget,
      hasData: baseRunRate > 0 || scopedDeals.length > 0,
    };
  }, [state, activeBranches, activeMonth]);

  return (
    <section
      aria-label="Remaining Fiscal Year Revenue Projection"
      className="xl:col-span-5 bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col justify-between"
    >
      <div className="pb-3 border-b border-[#EEF2F6]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#10233F]">
            Remaining FY Revenue Projection
          </h2>
          <span className="font-mono tabular-nums text-xs font-semibold text-[#2E8B84]">
            {projection.conversionRatePct.toFixed(1)}% Conv.
          </span>
        </div>
        <p className="text-xs text-[#5A6B82] mt-0.5">
          {projection.points.length > 0
            ? `${projection.points[0].month}–Mar-27 forecast · ${projection.rateBasis}`
            : `FY 2026-27 closed at ${activeMonth}`}
        </p>
      </div>

      {projection.points.length === 0 ? (
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-3 py-6">
          <Sparkles className="w-7 h-7 text-[#94A3B8] mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            No remaining months after {activeMonth}
          </p>
          <p className="text-xs text-[#5A6B82] mt-1">
            Select an earlier reporting month to project remaining FY 2026-27 revenue from active pipeline deals.
          </p>
        </div>
      ) : !projection.hasData ? (
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-3 py-6">
          <Sparkles className="w-7 h-7 text-[#94A3B8] mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            Insufficient revenue or pipeline data to project
          </p>
          <p className="text-xs text-[#5A6B82] mt-1">
            Add monthly revenue actuals or pipeline opportunities to generate remaining-year projections.
          </p>
          {onOpenPipeline && (
            <button
              type="button"
              onClick={onOpenPipeline}
              className="mt-3 px-3 py-1.5 rounded-lg bg-[#10233F] hover:bg-[#1B365D] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Open Pipeline
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 py-3 mb-1 border-b border-[#EEF2F6] text-xs">
            <div>
              <span className="text-[#5A6B82] block">Projected Rem.</span>
              <span className="font-mono tabular-nums font-semibold text-sm text-[#10233F]">
                {fmtCrOrLakhs(projection.totalProjected)}
              </span>
            </div>
            <div>
              <span className="text-[#5A6B82] block">Pipeline Lift</span>
              <span className="font-mono tabular-nums font-semibold text-sm text-[#2E8B84]">
                +{fmtCrOrLakhs(projection.totalPipelineLift)}
              </span>
            </div>
            <div>
              <span className="text-[#5A6B82] block">Rem. Target</span>
              <span className="font-mono tabular-nums font-semibold text-sm text-[#475569]">
                {fmtCrOrLakhs(projection.totalRemainingTarget)}
              </span>
            </div>
          </div>

          <div className="w-full h-[215px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={projection.points}
                margin={{ top: 10, right: 8, left: -8, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF1F5" vertical={false} />
                <XAxis
                  dataKey="shortMonth"
                  tick={{ fill: '#5A6B82', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#DDE3EC' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `₹${(v / 100).toFixed(1)}Cr` : `₹${Math.round(v)}L`
                  }
                  tick={{ fill: '#5A6B82', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                />
                <Tooltip content={<CustomProjectionTooltip />} />
                <Legend
                  verticalAlign="top"
                  align="right"
                  height={24}
                  wrapperStyle={{ fontSize: '11px', color: '#33465E' }}
                />
                <Bar
                  dataKey="baseRunRate"
                  name="Base Run-Rate"
                  stackId="proj"
                  fill="#10233F"
                  radius={[0, 0, 0, 0]}
                  barSize={16}
                />
                <Bar
                  dataKey="pipelineLift"
                  name="Pipeline Lift"
                  stackId="proj"
                  fill="#2E8B84"
                  radius={[3, 3, 0, 0]}
                  barSize={16}
                />
                <Line
                  type="monotone"
                  dataKey="target"
                  name="Target"
                  stroke="#64748B"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
};
