import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { BranchRecord, DailySalesEntry, FiscalMonth } from '../types/sales';
import { fmtCrOrLakhs, fmtInrExact, fmtLakhs } from '../utils/formatters';
import {
  computeWeeklySalesVelocity,
  type SalesVelocityPoint,
  type VelocityWindow,
} from '../utils/salesVelocity';

interface WeeklySalesVelocityChartProps {
  dailyEntries: DailySalesEntry[];
  activeBranches: BranchRecord[];
  scopeLabel: string;
  rangeLabel: string;
  startMonthIdx: number;
  endMonthIdx: number;
  fiscalMonths: FiscalMonth[];
  onOpenDaily?: () => void;
}

interface VelocityTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: SalesVelocityPoint;
  }>;
}

const CustomVelocityTooltip: React.FC<VelocityTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0].payload;

  const hasData = p.dailyNetNewLakhs !== null;
  const diffLakhs =
    p.dailyNetNewLakhs !== null && p.trailingAvg7dLakhs !== null
      ? p.dailyNetNewLakhs - p.trailingAvg7dLakhs
      : null;
  const diffPct =
    diffLakhs !== null && p.trailingAvg7dLakhs && p.trailingAvg7dLakhs > 0
      ? (diffLakhs / p.trailingAvg7dLakhs) * 100
      : null;

  return (
    <div className="bg-white border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 text-xs shadow-sm min-w-[225px]">
      <div className="flex items-center justify-between gap-4 pb-1.5 mb-1.5 border-b border-[#EEF2F6]">
        <span className="font-mono font-semibold text-[#10233F]">{p.fullDate}</span>
        <span className="text-[11px] text-[#5A6B82]">
          {p.hasSubmissions
            ? `${p.entryCount} log${p.entryCount === 1 ? '' : 's'} · ${p.branchCount} br`
            : 'No entries'}
        </span>
      </div>

      {!hasData ? (
        <p className="text-[#6B7C93] py-1">No field activity logged prior to start date.</p>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-5">
            <span className="text-[#5A6B82]">Daily Net-New</span>
            <span className="font-mono tabular-nums font-semibold text-[#2E8B84]">
              {fmtLakhs(p.dailyNetNewLakhs ?? 0)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-5 text-[11px] text-[#6B7C93]">
            <span>Exact Value</span>
            <span className="font-mono tabular-nums">
              {fmtInrExact(p.dailyNetNewInr ?? 0)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-5 pt-1 border-t border-[#EEF2F6]">
            <span className="text-[#5A6B82]">7-Day Trailing Avg</span>
            <span className="font-mono tabular-nums font-semibold text-[#10233F]">
              {fmtLakhs(p.trailingAvg7dLakhs ?? 0)}/day
            </span>
          </div>
          {diffLakhs !== null && (
            <div className="flex items-center justify-between gap-5">
              <span className="text-[#5A6B82]">vs 7D Avg</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  diffLakhs > 0.005
                    ? 'text-[#15803D]'
                    : diffLakhs < -0.005
                    ? 'text-[#B91C1C]'
                    : 'text-[#5A6B82]'
                }`}
              >
                {diffLakhs > 0 ? '+' : ''}
                {fmtLakhs(diffLakhs)}
                {diffPct !== null ? ` (${diffPct > 0 ? '+' : ''}${diffPct.toFixed(1)}%)` : ''}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const WeeklySalesVelocityChart: React.FC<WeeklySalesVelocityChartProps> = ({
  dailyEntries,
  activeBranches,
  scopeLabel,
  rangeLabel,
  startMonthIdx,
  endMonthIdx,
  fiscalMonths,
  onOpenDaily,
}) => {
  const [windowMode, setWindowMode] = useState<VelocityWindow>('7d');
  const [approvedOnly, setApprovedOnly] = useState<boolean>(false);

  const scopedEntries = useMemo(() => {
    const branchIds = new Set(activeBranches.map((b) => b.id));
    return dailyEntries.filter((entry) => {
      if (!branchIds.has(entry.branchId)) return false;
      const mIdx = fiscalMonths.indexOf(entry.month);
      if (mIdx >= 0 && (mIdx < startMonthIdx || mIdx > endMonthIdx)) return false;
      return true;
    });
  }, [dailyEntries, activeBranches, fiscalMonths, startMonthIdx, endMonthIdx]);

  const summary = useMemo(
    () =>
      computeWeeklySalesVelocity(scopedEntries, {
        window: windowMode,
        approvedOnly,
      }),
    [scopedEntries, windowMode, approvedOnly]
  );

  const momentumTone =
    summary.velocityDeltaPct === null
      ? 'text-[#6B7C93]'
      : summary.velocityDeltaPct > 0.5
      ? 'text-[#15803D]'
      : summary.velocityDeltaPct < -0.5
      ? 'text-[#B91C1C]'
      : 'text-[#5A6B82]';

  const latestShortDate =
    summary.points.find((p) => p.date === summary.latestDate)?.shortDate ?? '';

  return (
    <section
      aria-label="Weekly Sales Velocity"
      className="bg-white border border-[#DDE3EC] rounded-xl p-5 sm:p-6 flex flex-col"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3.5 border-b border-[#EEF2F6]">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#2E8B84]" />
            <h2 className="text-base font-semibold text-[#10233F]">Weekly Sales Velocity</h2>
          </div>
          <p className="text-xs text-[#5A6B82] mt-0.5">
            Daily net-new client revenue vs. 7-day trailing average · {scopeLabel} ({rangeLabel})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Daily velocity window"
            className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
          >
            {(
              [
                { key: '7d', label: '7D' },
                { key: '14d', label: '14D' },
                { key: '30d', label: '30D' },
                { key: 'all', label: 'All' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setWindowMode(opt.key)}
                className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  windowMode === opt.key
                    ? 'bg-[#10233F] text-white'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Submission approval filter"
            className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
          >
            <button
              type="button"
              onClick={() => setApprovedOnly(false)}
              className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                !approvedOnly
                  ? 'bg-[#2E8B84] text-[#0B1B30] font-semibold'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              All Logs
            </button>
            <button
              type="button"
              onClick={() => setApprovedOnly(true)}
              className={`min-h-[34px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                approvedOnly
                  ? 'bg-[#2E8B84] text-[#0B1B30] font-semibold'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Approved
            </button>
          </div>

          {onOpenDaily && (
            <button
              type="button"
              onClick={onOpenDaily}
              className="min-h-[36px] px-3 text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] border border-[#DDE3EC] hover:border-[#2E8B84] rounded-lg transition-colors cursor-pointer"
            >
              Daily Log
            </button>
          )}
        </div>
      </div>

      {summary.points.length === 0 ? (
        <div className="min-h-[240px] flex flex-col items-center justify-center text-center px-4 py-8">
          <Activity className="w-8 h-8 text-[#94A3B8] mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            No daily net-new revenue entries match this filter
          </p>
          <p className="text-xs text-[#5A6B82] max-w-md mt-1">
            {approvedOnly
              ? 'Switch to "All Logs" to include pending field submissions, or approve entries in Daily Sales.'
              : 'Submit daily field sales logs with new client revenue to plot daily velocity against the 7-day trailing average.'}
          </p>
          <div className="mt-4 flex items-center gap-2">
            {approvedOnly && (
              <button
                type="button"
                onClick={() => setApprovedOnly(false)}
                className="min-h-[40px] px-3.5 rounded-lg border border-[#CBD5E1] text-[#10233F] text-xs font-medium hover:bg-[#F8FAFC] cursor-pointer"
              >
                Show All Logs
              </button>
            )}
            {onOpenDaily && (
              <button
                type="button"
                onClick={onOpenDaily}
                className="min-h-[40px] px-3.5 rounded-lg bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-medium cursor-pointer"
              >
                Log Daily Revenue
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* KPI Velocity Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3.5 mb-2 border-b border-[#EEF2F6]">
            <div>
              <span className="text-xs text-[#5A6B82] block">
                Latest Day Net-New{latestShortDate ? ` (${latestShortDate})` : ''}
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono tabular-nums text-lg font-bold text-[#2E8B84]">
                  {fmtLakhs(summary.latestDailyLakhs)}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#6B7C93]">
                  {fmtInrExact(summary.latestDailyInr)}
                </span>
              </div>
            </div>

            <div>
              <span className="text-xs text-[#5A6B82] block">7-Day Trailing Average</span>
              <div className="mt-1 flex flex-wrap items-baseline gap-2">
                <span className="font-mono tabular-nums text-lg font-bold text-[#10233F]">
                  {fmtLakhs(summary.latestTrailing7dLakhs)}/day
                </span>
                {summary.velocityDeltaPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums font-semibold ${momentumTone}`}
                  >
                    {summary.velocityDeltaPct > 0.5 ? (
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    ) : summary.velocityDeltaPct < -0.5 ? (
                      <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Minus className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {summary.velocityDeltaPct > 0 ? '+' : ''}
                      {summary.velocityDeltaPct.toFixed(1)}% latest vs 7D avg
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div>
              <span className="text-xs text-[#5A6B82] block">
                Window Net-New Total ({windowMode === 'all' ? 'All Days' : windowMode.toUpperCase()})
              </span>
              <div className="mt-1 flex flex-wrap items-baseline gap-2">
                <span className="font-mono tabular-nums text-lg font-bold text-[#10233F]">
                  {fmtCrOrLakhs(summary.windowTotalLakhs)}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#6B7C93]">
                  {summary.totalSubmissions} log{summary.totalSubmissions === 1 ? '' : 's'}
                  {summary.peakDay
                    ? ` · Peak ${fmtLakhs(summary.peakDay.lakhs)} (${summary.peakDay.shortDate})`
                    : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Trend Line Chart */}
          <div className="w-full h-[245px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={summary.points}
                margin={{ top: 12, right: 16, left: -4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF1F5" vertical={false} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: '#5A6B82', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#DDE3EC' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) =>
                    v >= 100 ? `₹${(v / 100).toFixed(1)}Cr` : `₹${v.toFixed(1)}L`
                  }
                  tick={{ fill: '#5A6B82', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip content={<CustomVelocityTooltip />} />
                <Legend
                  verticalAlign="top"
                  align="right"
                  height={28}
                  iconType="plainline"
                  wrapperStyle={{ fontSize: '12px', color: '#33465E' }}
                />
                <Line
                  type="monotone"
                  dataKey="dailyNetNewLakhs"
                  name="Daily Net-New Revenue"
                  stroke="#2E8B84"
                  strokeWidth={2.5}
                  connectNulls={false}
                  dot={(props) => {
                    const { cx, cy, payload } = props as {
                      cx?: number;
                      cy?: number;
                      payload?: SalesVelocityPoint;
                    };
                    if (
                      cx === undefined ||
                      cy === undefined ||
                      !payload ||
                      payload.dailyNetNewLakhs === null
                    ) {
                      return <g key={`empty-${payload?.date ?? Math.random()}`} />;
                    }
                    return (
                      <circle
                        key={`dot-${payload.date}`}
                        cx={cx}
                        cy={cy}
                        r={payload.hasSubmissions ? 4 : 2.5}
                        fill={payload.hasSubmissions ? '#2E8B84' : '#FFFFFF'}
                        stroke="#2E8B84"
                        strokeWidth={1.5}
                      />
                    );
                  }}
                  activeDot={{ r: 6, fill: '#10233F', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="trailingAvg7dLakhs"
                  name="7-Day Trailing Avg"
                  stroke="#10233F"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  connectNulls={false}
                  dot={false}
                  activeDot={{ r: 5, fill: '#10233F', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
};
