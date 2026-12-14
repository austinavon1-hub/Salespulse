import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import type { FiscalMonth } from '../types/sales';
import { fmtCrOrLakhs, fmtLakhs, getRagStatus } from '../utils/formatters';

export interface MonthlyTrendPoint {
  month: FiscalMonth;
  target: number;
  achieved: number;
}

interface MonthlyRevenueTrendChartProps {
  data: MonthlyTrendPoint[];
  activeMonth: FiscalMonth;
  monthsCompleted: number;
  rangeLabel?: string;
  onSelectMonth?: (month: FiscalMonth) => void;
  onOpenRevenue?: () => void;
}

type TrendMode = 'monthly' | 'cumulative';

interface ComputedPoint extends MonthlyTrendPoint {
  shortMonth: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    dataKey: string;
    payload: ComputedPoint;
  }>;
  mode: TrendMode;
}

const CustomTrendTooltip: React.FC<CustomTooltipProps> = ({ active, payload, mode }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  const pct = point.target > 0 ? (point.achieved / point.target) * 100 : 0;
  const gap = point.target - point.achieved;
  const rag = getRagStatus(pct);

  return (
    <div className="bg-white border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 text-xs shadow-sm min-w-[205px]">
      <div className="flex items-center justify-between gap-4 pb-1.5 mb-1.5 border-b border-[#EEF2F6]">
        <span className="font-mono font-semibold text-[#10233F]">{point.month}</span>
        <span className="text-[11px] text-[#5A6B82]">
          {mode === 'cumulative' ? 'Cumulative YTD' : 'Monthly'}
        </span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#5A6B82]">Target</span>
          <span className="font-mono tabular-nums font-medium text-[#33465E]">
            {fmtLakhs(point.target)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-[#5A6B82]">Achievement</span>
          <span className="font-mono tabular-nums font-semibold text-[#2E8B84]">
            {fmtLakhs(point.achieved)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-5 pt-1 border-t border-[#EEF2F6]">
          <span className="text-[#5A6B82]">Attainment</span>
          <span className={`font-mono tabular-nums font-semibold ${point.achieved > 0 ? rag.textColor : 'text-[#6B7C93]'}`}>
            {point.achieved > 0 ? `${pct.toFixed(1)}%` : 'Pending'}
          </span>
        </div>
        {(point.achieved > 0 || point.target > 0) && (
          <div className="flex items-center justify-between gap-5">
            <span className="text-[#5A6B82]">{gap > 0 ? 'Shortfall' : 'Surplus'}</span>
            <span className="font-mono tabular-nums text-[#10233F]">
              {fmtLakhs(Math.abs(gap))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const MonthlyRevenueTrendChart: React.FC<MonthlyRevenueTrendChartProps> = ({
  data,
  activeMonth,
  monthsCompleted,
  rangeLabel = 'FY 2026-27',
  onSelectMonth,
  onOpenRevenue,
}) => {
  const [mode, setMode] = useState<TrendMode>('monthly');

  const { chartData, annualTarget, ytdAchieved, ytdPct, hasAnyData, showActiveMarker } = useMemo(() => {
    let runTarget = 0;
    let runAchieved = 0;
    const series: ComputedPoint[] = data.map((d) => {
      runTarget += d.target;
      runAchieved += d.achieved;
      return {
        month: d.month,
        shortMonth: d.month.slice(0, 3),
        target: Number((mode === 'cumulative' ? runTarget : d.target).toFixed(2)),
        achieved: Number((mode === 'cumulative' ? runAchieved : d.achieved).toFixed(2)),
      };
    });

    const totalTarget = data.reduce((s, d) => s + d.target, 0);
    const totalAchieved = data.reduce((s, d) => s + d.achieved, 0);
    const pct = totalTarget > 0 ? (totalAchieved / totalTarget) * 100 : 0;

    return {
      chartData: series,
      annualTarget: totalTarget,
      ytdAchieved: totalAchieved,
      ytdPct: pct,
      hasAnyData: totalTarget > 0 || totalAchieved > 0,
      showActiveMarker: data.some((d) => d.month === activeMonth),
    };
  }, [data, mode, activeMonth]);

  const activeShortMonth = activeMonth.slice(0, 3);
  const ytdRag = getRagStatus(ytdPct);

  const handleChartClick = (chartState: { activeLabel?: string | number }) => {
    if (!onSelectMonth || !chartState?.activeLabel) return;
    const match = data.find((d) => d.month.slice(0, 3) === String(chartState.activeLabel));
    if (match) {
      onSelectMonth(match.month);
    }
  };

  return (
    <section
      aria-label="Monthly Revenue Trend FY 2026-27"
      className="xl:col-span-8 bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 pb-3 border-b border-[#EEF2F6]">
        <div>
          <h2 className="text-base font-semibold text-[#10233F]">Monthly Revenue Trend</h2>
          <p className="text-xs text-[#5A6B82] mt-0.5">
            {rangeLabel} Target vs. Achievement (₹ Lakhs) · {monthsCompleted} of {data.length}{' '}
            {data.length === 1 ? 'month' : 'months'} logged · Active{' '}
            <span className="font-mono font-medium text-[#10233F]">{activeMonth}</span>
          </p>
        </div>

        <div
          role="group"
          aria-label="Trend aggregation mode"
          className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC] shrink-0 self-start"
        >
          <button
            type="button"
            onClick={() => setMode('monthly')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'monthly'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setMode('cumulative')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'cumulative'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Cumulative
          </button>
        </div>
      </div>

      {hasAnyData ? (
        <>
          <div className="grid grid-cols-3 gap-4 py-3 mb-2 border-b border-[#EEF2F6] text-xs">
            <div>
              <span className="text-[#5A6B82] block">{rangeLabel} Target</span>
              <span className="font-mono tabular-nums font-semibold text-sm text-[#10233F]">
                {fmtCrOrLakhs(annualTarget)}
              </span>
            </div>
            <div>
              <span className="text-[#5A6B82] block">{rangeLabel} Achieved</span>
              <span className="font-mono tabular-nums font-semibold text-sm text-[#2E8B84]">
                {fmtCrOrLakhs(ytdAchieved)}
              </span>
            </div>
            <div>
              <span className="text-[#5A6B82] block">Period Attainment</span>
              <span className={`font-mono tabular-nums font-semibold text-sm ${ytdRag.textColor}`}>
                {ytdPct.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="w-full h-[235px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                onClick={handleChartClick}
                margin={{ top: 10, right: 16, left: -4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF1F5" vertical={false} />
                <XAxis
                  dataKey="shortMonth"
                  tick={{ fill: '#5A6B82', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: '#DDE3EC' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `₹${(v / 100).toFixed(1)}Cr` : `₹${v}L`
                  }
                  tick={{ fill: '#5A6B82', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip content={<CustomTrendTooltip mode={mode} />} />
                <Legend
                  verticalAlign="top"
                  align="right"
                  height={28}
                  iconType="plainline"
                  wrapperStyle={{ fontSize: '12px', color: '#33465E' }}
                />
                {showActiveMarker && (
                  <ReferenceLine
                    x={activeShortMonth}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                    label={{
                      value: activeMonth,
                      position: 'insideTopRight',
                      fill: '#5A6B82',
                      fontSize: 10,
                      fontFamily: 'JetBrains Mono, monospace',
                    }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="target"
                  name="Target"
                  stroke="#475569"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3, fill: '#475569', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#10233F', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="achieved"
                  name="Achievement"
                  stroke="#2E8B84"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#2E8B84', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                  activeDot={{ r: 6, fill: '#10233F', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-4 py-8">
          <TrendingUp className="w-8 h-8 text-[#94A3B8] mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            No FY 2026-27 target or revenue figures logged yet
          </p>
          <p className="text-xs text-[#5A6B82] max-w-sm mt-1">
            Configure quarterly targets and monthly achievements for your branches to plot the
            target versus achievement trend line.
          </p>
          {onOpenRevenue && (
            <button
              type="button"
              onClick={onOpenRevenue}
              className="mt-4 px-3.5 py-2 rounded-lg bg-[#10233F] hover:bg-[#1B365D] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Set Targets &amp; Log Revenue
            </button>
          )}
        </div>
      )}
    </section>
  );
};
