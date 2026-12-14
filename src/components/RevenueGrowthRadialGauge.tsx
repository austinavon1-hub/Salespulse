import React, { useMemo, useState } from 'react';
import * as d3 from 'd3';
import { ArrowDownRight, ArrowUpRight, Minus, TrendingUp } from 'lucide-react';
import type { FiscalMonth } from '../types/sales';
import { fmtCrOrLakhs } from '../utils/formatters';

export interface MonthlyRevenuePoint {
  month: FiscalMonth;
  target: number;
  achieved: number;
}

interface RevenueGrowthRadialGaugeProps {
  activeMonth: FiscalMonth;
  previousMonth: FiscalMonth | null;
  currentAchieved: number;
  previousAchieved: number;
  currentTarget?: number;
  scopeLabel?: string;
  monthlySeries?: MonthlyRevenuePoint[];
  onOpenRevenue?: () => void;
}

interface HealthAssessment {
  id: 'expansion' | 'positive' | 'watchlist' | 'contraction' | 'baseline';
  label: string;
  summary: string;
  accentColor: string;
  textColor: string;
}

interface TrajectoryPoint {
  month: FiscalMonth;
  shortLabel: string;
  achieved: number;
  growthPct: number | null;
  displayPct: string;
  isCurrent: boolean;
}

// Gauge sweep from -115 deg (left, -25%) to +115 deg (right, +25%)
const MIN_PCT = -25;
const MAX_PCT = 25;
const START_ANGLE_DEG = -115;
const END_ANGLE_DEG = 115;

const degToRad = (deg: number) => (deg * Math.PI) / 180;

function pctToAngleDeg(pct: number): number {
  const clamped = Math.max(MIN_PCT, Math.min(MAX_PCT, pct));
  const ratio = (clamped - MIN_PCT) / (MAX_PCT - MIN_PCT);
  return START_ANGLE_DEG + ratio * (END_ANGLE_DEG - START_ANGLE_DEG);
}

function getHealthAssessment(growthPct: number, hasComparison: boolean): HealthAssessment {
  if (!hasComparison) {
    return {
      id: 'baseline',
      label: 'Opening Baseline',
      summary: 'Select May-26 or later to track month-over-month velocity.',
      accentColor: '#64748B',
      textColor: 'text-[#5A6B82]',
    };
  }
  if (growthPct >= 5) {
    return {
      id: 'expansion',
      label: 'Strong Expansion',
      summary: 'Revenue accelerating well ahead of prior-month pace.',
      accentColor: '#16A34A',
      textColor: 'text-[#15803D]',
    };
  }
  if (growthPct > 0) {
    return {
      id: 'positive',
      label: 'Healthy Growth',
      summary: 'Steady month-over-month revenue gain maintained.',
      accentColor: '#2E8B84',
      textColor: 'text-[#0F766E]',
    };
  }
  if (growthPct >= -5) {
    return {
      id: 'watchlist',
      label: 'Flat / Watchlist',
      summary: 'Mild softening compared to prior month; monitor collections.',
      accentColor: '#D97706',
      textColor: 'text-[#B45309]',
    };
  }
  return {
    id: 'contraction',
    label: 'Contraction Alert',
    summary: 'Significant dip vs prior month requiring pipeline intervention.',
    accentColor: '#DC2626',
    textColor: 'text-[#B91C1C]',
  };
}

interface ZoneSpec {
  id: string;
  label: string;
  rangeText: string;
  fromPct: number;
  toPct: number;
  bandColor: string;
  trackTint: string;
}

const HEALTH_ZONES: ZoneSpec[] = [
  {
    id: 'contraction',
    label: 'Contraction',
    rangeText: '< -5%',
    fromPct: -25,
    toPct: -5,
    bandColor: '#DC2626',
    trackTint: '#FEE2E2',
  },
  {
    id: 'watchlist',
    label: 'Watchlist',
    rangeText: '-5% to 0%',
    fromPct: -5,
    toPct: 0,
    bandColor: '#D97706',
    trackTint: '#FEF3C7',
  },
  {
    id: 'positive',
    label: 'Healthy',
    rangeText: '0% to +5%',
    fromPct: 0,
    toPct: 5,
    bandColor: '#2E8B84',
    trackTint: '#CCFBF1',
  },
  {
    id: 'expansion',
    label: 'Expansion',
    rangeText: '>= +5%',
    fromPct: 5,
    toPct: 25,
    bandColor: '#16A34A',
    trackTint: '#DCFCE7',
  },
];

const SCALE_TICKS = [-25, -15, -5, 0, 5, 15, 25];

const SPARK_WIDTH = 44;
const SPARK_HEIGHT = 20;

export const RevenueGrowthRadialGauge: React.FC<RevenueGrowthRadialGaugeProps> = ({
  activeMonth,
  previousMonth,
  currentAchieved,
  previousAchieved,
  currentTarget = 0,
  scopeLabel,
  monthlySeries,
  onOpenRevenue,
}) => {
  const [hoveredZone, setHoveredZone] = useState<ZoneSpec | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<TrajectoryPoint | null>(null);

  const metrics = useMemo(() => {
    const delta = currentAchieved - previousAchieved;

    if (!previousMonth) {
      return {
        state: 'opening' as const,
        growthPct: 0,
        delta,
        displayPct: 'Baseline',
      };
    }

    if (previousAchieved <= 0 && currentAchieved <= 0) {
      return {
        state: 'empty' as const,
        growthPct: 0,
        delta: 0,
        displayPct: '0.0%',
      };
    }

    if (previousAchieved <= 0 && currentAchieved > 0) {
      return {
        state: 'zero_prior' as const,
        growthPct: 100,
        delta: currentAchieved,
        displayPct: '+100%',
      };
    }

    const growthPct = (delta / previousAchieved) * 100;
    const sign = growthPct > 0 ? '+' : '';
    return {
      state: 'ready' as const,
      growthPct,
      delta,
      displayPct: `${sign}${growthPct.toFixed(1)}%`,
    };
  }, [previousMonth, currentAchieved, previousAchieved]);

  const hasComparison = metrics.state === 'ready' || metrics.state === 'zero_prior';
  const health = getHealthAssessment(metrics.growthPct, hasComparison);
  const isEmpty = metrics.state === 'empty';

  // Compute last 3 months' MoM growth trajectory ending at activeMonth
  const trajectory = useMemo(() => {
    if (!monthlySeries || monthlySeries.length === 0) {
      return {
        points: [] as TrajectoryPoint[],
        validPoints: [] as (TrajectoryPoint & { growthPct: number })[],
        direction: 'flat' as 'up' | 'down' | 'flat',
        momentumDelta: 0,
      };
    }

    const activeIdx = monthlySeries.findIndex((m) => m.month === activeMonth);
    if (activeIdx < 0) {
      return {
        points: [] as TrajectoryPoint[],
        validPoints: [] as (TrajectoryPoint & { growthPct: number })[],
        direction: 'flat' as 'up' | 'down' | 'flat',
        momentumDelta: 0,
      };
    }

    const startIdx = Math.max(0, activeIdx - 2);
    const points: TrajectoryPoint[] = [];

    for (let i = startIdx; i <= activeIdx; i++) {
      const curr = monthlySeries[i];
      const prev = i > 0 ? monthlySeries[i - 1] : null;
      let growthPct: number | null = null;
      let displayPct = 'Base';

      if (prev) {
        if (prev.achieved <= 0 && curr.achieved <= 0) {
          growthPct = null;
          displayPct = '—';
        } else if (prev.achieved <= 0 && curr.achieved > 0) {
          growthPct = 100;
          displayPct = '+100%';
        } else {
          growthPct = ((curr.achieved - prev.achieved) / prev.achieved) * 100;
          const sign = growthPct > 0 ? '+' : '';
          displayPct = `${sign}${growthPct.toFixed(1)}%`;
        }
      }

      points.push({
        month: curr.month,
        shortLabel: curr.month.slice(0, 3),
        achieved: curr.achieved,
        growthPct,
        displayPct,
        isCurrent: i === activeIdx,
      });
    }

    const validPoints = points.filter(
      (p): p is TrajectoryPoint & { growthPct: number } => p.growthPct !== null
    );

    let direction: 'up' | 'down' | 'flat' = 'flat';
    let momentumDelta = 0;
    if (validPoints.length >= 2) {
      const first = validPoints[0].growthPct;
      const last = validPoints[validPoints.length - 1].growthPct;
      momentumDelta = last - first;
      if (momentumDelta > 0.5) direction = 'up';
      else if (momentumDelta < -0.5) direction = 'down';
    } else if (validPoints.length === 1) {
      const only = validPoints[0].growthPct;
      if (only > 0.5) direction = 'up';
      else if (only < -0.5) direction = 'down';
    }

    return { points, validPoints, direction, momentumDelta };
  }, [monthlySeries, activeMonth]);

  // Build D3 sparkline geometry for the 3-month trajectory
  const sparkline = useMemo(() => {
    const pts = trajectory.validPoints;
    if (pts.length < 2) {
      return null;
    }

    const values = pts.map((p) => p.growthPct);
    const minRaw = Math.min(...values, 0);
    const maxRaw = Math.max(...values, 0);
    const span = Math.max(4, maxRaw - minRaw);
    const pad = span * 0.16;

    const xScale = d3
      .scaleLinear()
      .domain([0, pts.length - 1])
      .range([4, SPARK_WIDTH - 4]);

    const yScale = d3
      .scaleLinear()
      .domain([minRaw - pad, maxRaw + pad])
      .range([SPARK_HEIGHT - 3, 3]);

    const zeroY = yScale(0);

    const lineGen = d3
      .line<(TrajectoryPoint & { growthPct: number })>()
      .x((_, i) => xScale(i))
      .y((d) => yScale(d.growthPct))
      .curve(d3.curveMonotoneX);

    const areaGen = d3
      .area<(TrajectoryPoint & { growthPct: number })>()
      .x((_, i) => xScale(i))
      .y0(zeroY)
      .y1((d) => yScale(d.growthPct))
      .curve(d3.curveMonotoneX);

    const coords = pts.map((p, i) => ({
      point: p,
      x: xScale(i),
      y: yScale(p.growthPct),
    }));

    return {
      linePath: lineGen(pts) || '',
      areaPath: areaGen(pts) || '',
      zeroY,
      coords,
    };
  }, [trajectory.validPoints]);

  const geometry = useMemo(() => {
    const outerBandGen = d3
      .arc<{ fromPct: number; toPct: number }>()
      .innerRadius(108)
      .outerRadius(114)
      .startAngle((d) => degToRad(pctToAngleDeg(d.fromPct)))
      .endAngle((d) => degToRad(pctToAngleDeg(d.toPct)))
      .padAngle(0.015)
      .cornerRadius(3);

    const trackBandGen = d3
      .arc<{ fromPct: number; toPct: number }>()
      .innerRadius(84)
      .outerRadius(103)
      .startAngle((d) => degToRad(pctToAngleDeg(d.fromPct)))
      .endAngle((d) => degToRad(pctToAngleDeg(d.toPct)))
      .padAngle(0.01)
      .cornerRadius(4);

    const zeroAngle = pctToAngleDeg(0);
    const valAngle = pctToAngleDeg(hasComparison ? metrics.growthPct : 0);
    const arcStart = Math.min(zeroAngle, valAngle);
    const arcEnd = Math.max(zeroAngle, valAngle);

    const activeArcPath =
      hasComparison && Math.abs(arcEnd - arcStart) > 0.4
        ? d3
            .arc()
            .innerRadius(84)
            .outerRadius(103)
            .startAngle(degToRad(arcStart))
            .endAngle(degToRad(arcEnd))
            .cornerRadius(5)({
            innerRadius: 84,
            outerRadius: 103,
            startAngle: degToRad(arcStart),
            endAngle: degToRad(arcEnd),
          })
        : null;

    const zones = HEALTH_ZONES.map((z) => ({
      ...z,
      outerPath: outerBandGen(z) || '',
      trackPath: trackBandGen(z) || '',
    }));

    const ticks = SCALE_TICKS.map((val) => {
      const deg = pctToAngleDeg(val);
      const rad = degToRad(deg);
      const sin = Math.sin(rad);
      const cos = -Math.cos(rad);
      return {
        val,
        label: val > 0 ? `+${val}%` : `${val}%`,
        x1: sin * 78,
        y1: cos * 78,
        x2: sin * 83,
        y2: cos * 83,
        lx: sin * 127,
        ly: cos * 127,
        isZero: val === 0,
      };
    });

    const needleDeg = hasComparison ? pctToAngleDeg(metrics.growthPct) : 0;
    const needleRad = degToRad(needleDeg);
    const tipX = Math.sin(needleRad) * 98;
    const tipY = -Math.cos(needleRad) * 98;
    const baseOuterX = Math.sin(needleRad) * 76;
    const baseOuterY = -Math.cos(needleRad) * 76;

    return { zones, activeArcPath, ticks, tipX, tipY, baseOuterX, baseOuterY };
  }, [hasComparison, metrics.growthPct]);

  // Center layout math: place 3-month sparkline or directional trend indicator cleanly next to %
  const centerLayout = useMemo(() => {
    const hasSpark = Boolean(sparkline);
    const hasSingleTrend = !hasSpark && trajectory.validPoints.length === 1 && hasComparison;
    const fontSize =
      metrics.displayPct.length >= 8 ? 18 : metrics.displayPct.length >= 7 ? 20 : 23;
    const approxPctWidth = metrics.displayPct.length * (fontSize * 0.61);

    if (hasSpark) {
      const gap = 6;
      const totalWidth = approxPctWidth + gap + SPARK_WIDTH;
      const startX = -totalWidth / 2;
      return {
        mode: 'sparkline' as const,
        fontSize,
        pctX: startX,
        indicatorX: startX + approxPctWidth + gap,
      };
    }

    if (hasSingleTrend) {
      const gap = 5;
      const arrowWidth = 14;
      const totalWidth = approxPctWidth + gap + arrowWidth;
      const startX = -totalWidth / 2;
      return {
        mode: 'arrow' as const,
        fontSize,
        pctX: startX,
        indicatorX: startX + approxPctWidth + gap,
      };
    }

    return {
      mode: 'centered' as const,
      fontSize: metrics.displayPct.length >= 7 ? 24 : 28,
      pctX: 0,
      indicatorX: 0,
    };
  }, [sparkline, trajectory.validPoints.length, hasComparison, metrics.displayPct]);

  const targetAttainmentPct =
    currentTarget > 0 ? (currentAchieved / currentTarget) * 100 : null;

  return (
    <section
      aria-label="Current vs Previous Month Revenue Growth Radial Gauge"
      className="xl:col-span-4 bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col justify-between"
    >
      {/* Card Header */}
      <div className="pb-3 border-b border-[#EEF2F6]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#10233F]">
            Revenue Growth Health Check
          </h2>
          <span className={`inline-flex items-center gap-1 text-xs font-semibold ${health.textColor}`}>
            {hasComparison ? (
              metrics.growthPct > 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              ) : metrics.growthPct < 0 ? (
                <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Minus className="w-3.5 h-3.5 shrink-0" />
              )
            ) : (
              <Minus className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{health.label}</span>
          </span>
        </div>
        <p className="text-xs text-[#5A6B82] mt-0.5">
          {previousMonth
            ? `${activeMonth} vs ${previousMonth}${scopeLabel ? ` · ${scopeLabel}` : ''}`
            : `${activeMonth} opening month of FY 2026-27`}
        </p>
      </div>

      {/* Radial Gauge Visual */}
      {isEmpty ? (
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-3 py-6">
          <TrendingUp className="w-7 h-7 text-[#94A3B8] mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            No revenue logged for {previousMonth} or {activeMonth}
          </p>
          <p className="text-xs text-[#5A6B82] mt-1">
            Enter monthly revenue figures to unlock the month-over-month health gauge.
          </p>
          {onOpenRevenue && (
            <button
              type="button"
              onClick={onOpenRevenue}
              className="mt-3 px-4 py-2 rounded-lg bg-[#10233F] hover:bg-[#1B365D] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Log Monthly Revenue
            </button>
          )}
        </div>
      ) : (
        <div className="my-2 flex flex-col items-center">
          <div className="w-full max-w-[320px]">
            <svg
              viewBox="-155 -142 310 212"
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label={`Radial gauge showing ${metrics.displayPct} revenue growth for ${activeMonth}${previousMonth ? ` compared to ${previousMonth}` : ''}`}
            >
              {/* Health zone outer indicator ring & background track */}
              {geometry.zones.map((z) => (
                <g
                  key={z.id}
                  onMouseEnter={() => setHoveredZone(z)}
                  onMouseLeave={() => setHoveredZone(null)}
                  className="cursor-default"
                >
                  <path d={z.outerPath} fill={z.bandColor} opacity={0.85} />
                  <path
                    d={z.trackPath}
                    fill={hoveredZone?.id === z.id ? z.trackTint : '#F1F5F9'}
                    className="transition-colors duration-150"
                  />
                </g>
              ))}

              {/* Active zero-centered sweep arc */}
              {geometry.activeArcPath && (
                <path
                  d={geometry.activeArcPath}
                  fill={health.accentColor}
                  className="transition-all duration-300"
                />
              )}

              {/* Scale ticks & radial labels */}
              {geometry.ticks.map((t) => (
                <g key={t.val}>
                  <line
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={t.isZero ? '#10233F' : '#94A3B8'}
                    strokeWidth={t.isZero ? 2 : 1.25}
                  />
                  <text
                    x={t.lx}
                    y={t.ly}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="fill-[#6B7C93] text-[9.5px] font-mono"
                  >
                    {t.label}
                  </text>
                </g>
              ))}

              {/* Precision marker needle across the track */}
              {hasComparison && (
                <g>
                  <line
                    x1={geometry.baseOuterX}
                    y1={geometry.baseOuterY}
                    x2={geometry.tipX}
                    y2={geometry.tipY}
                    stroke="#10233F"
                    strokeWidth={3}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={geometry.tipX}
                    cy={geometry.tipY}
                    r={3.5}
                    fill="#FFFFFF"
                    stroke="#10233F"
                    strokeWidth={2}
                  />
                </g>
              )}

              {/* Center metric readout + 3-month sparkline / trend indicator */}
              <g>
                <text
                  x={centerLayout.pctX}
                  y={-12}
                  textAnchor={centerLayout.mode === 'centered' ? 'middle' : 'start'}
                  className="font-mono font-bold"
                  fontSize={centerLayout.fontSize}
                  fill={health.accentColor}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {metrics.displayPct}
                </text>

                {centerLayout.mode === 'sparkline' && sparkline && (
                  <g
                    transform={`translate(${centerLayout.indicatorX}, -31)`}
                    aria-label="Last 3 months growth trajectory sparkline"
                  >
                    {/* Subtle 0% baseline reference */}
                    <line
                      x1={2}
                      y1={sparkline.zeroY}
                      x2={SPARK_WIDTH - 2}
                      y2={sparkline.zeroY}
                      stroke="#CBD5E1"
                      strokeWidth={0.8}
                      strokeDasharray="2 2"
                    />
                    {/* Area tint */}
                    <path
                      d={sparkline.areaPath}
                      fill={health.accentColor}
                      fillOpacity={0.14}
                    />
                    {/* Growth trajectory line */}
                    <path
                      d={sparkline.linePath}
                      fill="none"
                      stroke={health.accentColor}
                      strokeWidth={1.75}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {/* Trajectory points */}
                    {sparkline.coords.map((c) => {
                      const isHovered = hoveredPoint?.month === c.point.month;
                      return (
                        <g
                          key={c.point.month}
                          onMouseEnter={() => setHoveredPoint(c.point)}
                          onMouseLeave={() => setHoveredPoint(null)}
                          className="cursor-pointer"
                        >
                          <circle cx={c.x} cy={c.y} r={6} fill="transparent" />
                          <circle
                            cx={c.x}
                            cy={c.y}
                            r={isHovered || c.point.isCurrent ? 2.7 : 2}
                            fill={c.point.isCurrent || isHovered ? health.accentColor : '#FFFFFF'}
                            stroke={c.point.isCurrent ? '#FFFFFF' : health.accentColor}
                            strokeWidth={c.point.isCurrent ? 1 : 1.3}
                          />
                        </g>
                      );
                    })}
                  </g>
                )}

                {centerLayout.mode === 'arrow' && (
                  <g transform={`translate(${centerLayout.indicatorX}, -26)`}>
                    {trajectory.direction === 'up' ? (
                      <path
                        d="M2 12 L11 3 M6 3 H11 V8"
                        fill="none"
                        stroke={health.accentColor}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : trajectory.direction === 'down' ? (
                      <path
                        d="M2 3 L11 12 M6 12 H11 V7"
                        fill="none"
                        stroke={health.accentColor}
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <line
                        x1={2}
                        y1={7.5}
                        x2={12}
                        y2={7.5}
                        stroke={health.accentColor}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    )}
                  </g>
                )}
              </g>

              <text
                x={0}
                y={10}
                textAnchor="middle"
                className="text-[11px] font-medium fill-[#5A6B82]"
              >
                {metrics.state === 'opening'
                  ? 'Baseline opening month'
                  : metrics.state === 'zero_prior'
                  ? `New vs ₹0 in ${previousMonth}`
                  : `MoM growth vs ${previousMonth}`}
              </text>
              <text
                x={0}
                y={28}
                textAnchor="middle"
                className="text-[10.5px] fill-[#6B7C93]"
              >
                {hoveredPoint
                  ? `${hoveredPoint.month}: ${hoveredPoint.displayPct} MoM`
                  : hoveredZone
                  ? `${hoveredZone.label}: ${hoveredZone.rangeText}`
                  : targetAttainmentPct !== null
                  ? `Quota attainment: ${targetAttainmentPct.toFixed(1)}%`
                  : health.summary}
              </text>
            </svg>
          </div>

          {/* Quiet typographic health band key (no pills) */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-[#5A6B82] mt-1">
            {HEALTH_ZONES.map((z) => (
              <span key={z.id} className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-sm inline-block"
                  style={{ backgroundColor: z.bandColor }}
                />
                <span>{z.label}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 3-Month Growth Trajectory Strip */}
      {!isEmpty && trajectory.points.length > 1 && trajectory.validPoints.length > 0 && (
        <div className="py-2.5 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-medium text-[#5A6B82]">
            <span>3-Mo Trajectory</span>
            {trajectory.validPoints.length >= 2 && (
              trajectory.direction === 'up' ? (
                <ArrowUpRight className="w-3.5 h-3.5 text-[#15803D]" aria-label="Improving trend" />
              ) : trajectory.direction === 'down' ? (
                <ArrowDownRight className="w-3.5 h-3.5 text-[#B91C1C]" aria-label="Softening trend" />
              ) : (
                <Minus className="w-3.5 h-3.5 text-[#64748B]" aria-label="Steady trend" />
              )
            )}
          </span>
          <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
            {trajectory.points.map((pt, idx) => {
              const colorClass =
                pt.growthPct === null
                  ? 'text-[#6B7C93]'
                  : pt.growthPct >= 5
                  ? 'text-[#15803D]'
                  : pt.growthPct > 0
                  ? 'text-[#0F766E]'
                  : pt.growthPct >= -5
                  ? 'text-[#B45309]'
                  : 'text-[#B91C1C]';
              const isHighlighted = hoveredPoint?.month === pt.month;

              return (
                <React.Fragment key={pt.month}>
                  {idx > 0 && <span className="text-[#CBD5E1]" aria-hidden="true">·</span>}
                  <span
                    onMouseEnter={() => pt.growthPct !== null && setHoveredPoint(pt)}
                    onMouseLeave={() => setHoveredPoint(null)}
                    className={`inline-flex items-center gap-1 transition-colors ${
                      pt.isCurrent ? 'font-semibold' : ''
                    } ${isHighlighted ? 'underline decoration-[#10233F]' : ''}`}
                  >
                    <span className="font-sans text-[#5A6B82]">{pt.shortLabel}</span>
                    <span className={colorClass}>{pt.displayPct}</span>
                  </span>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Period Comparison Footer */}
      <div className="pt-3 border-t border-[#EEF2F6] space-y-2 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="text-[#5A6B82] block">
              {previousMonth ? `Previous (${previousMonth})` : 'Prior FY Month'}
            </span>
            <span className="font-mono tabular-nums font-semibold text-[#33465E] text-sm">
              {previousMonth ? fmtCrOrLakhs(previousAchieved) : '—'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[#5A6B82] block">Current ({activeMonth})</span>
            <span className="font-mono tabular-nums font-semibold text-[#10233F] text-sm">
              {fmtCrOrLakhs(currentAchieved)}
            </span>
          </div>
        </div>

        {hasComparison && (
          <div className="flex items-center justify-between pt-2 border-t border-[#F1F5F9]">
            <span className="text-[#5A6B82]">Net MoM Delta</span>
            <div className="flex items-center gap-3">
              <span className={`font-mono tabular-nums font-semibold ${health.textColor}`}>
                {metrics.delta > 0 ? '+' : metrics.delta < 0 ? '-' : ''}
                {fmtCrOrLakhs(Math.abs(metrics.delta))}
              </span>
              {onOpenRevenue && (
                <button
                  type="button"
                  onClick={onOpenRevenue}
                  className="text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Details</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
