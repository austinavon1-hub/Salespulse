import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { BarChart2, MapPin } from 'lucide-react';
import type { FiscalMonth, RegionRecord, SalesAppState } from '../types/sales';
import {
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtLakhs,
  getRagStatus,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface D3RegionalAchievementHeatmapProps {
  state: SalesAppState;
  regions: RegionRecord[];
  startIdx: number;
  endIdx: number;
  rangeLabel: string;
  activeMonth: FiscalMonth;
  selectedRegionId: string;
  onSelectRegion?: (regionId: string) => void;
  onSelectMonth?: (month: FiscalMonth) => void;
}

type HeatmapMetric = 'attainment' | 'variance';

interface HeatmapCellDatum {
  regionId: string;
  regionName: string;
  regionCode: string;
  month: FiscalMonth;
  target: number;
  achieved: number;
  variance: number;
  pct: number;
  hasActivity: boolean;
}

interface RegionAggregate {
  regionId: string;
  regionName: string;
  regionCode: string;
  branchCount: number;
  totalTarget: number;
  totalAchieved: number;
  totalPct: number;
}

interface HoveredTooltipState {
  cell: HeatmapCellDatum;
  left: number;
  top: number;
  alignRight: boolean;
  svgWidth: number;
}

function getContrastTextColor(hexOrRgb: string): string {
  const c = d3.color(hexOrRgb)?.rgb();
  if (!c) return '#10233F';
  const lum = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  return lum < 0.58 ? '#FFFFFF' : '#10233F';
}

export const D3RegionalAchievementHeatmap: React.FC<D3RegionalAchievementHeatmapProps> = ({
  state,
  regions,
  startIdx,
  endIdx,
  rangeLabel,
  activeMonth,
  selectedRegionId,
  onSelectRegion,
  onSelectMonth,
}) => {
  const [metric, setMetric] = useState<HeatmapMetric>('attainment');
  const [containerWidth, setContainerWidth] = useState<number>(920);
  const [tooltip, setTooltip] = useState<HoveredTooltipState | null>(null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleMonths = useMemo(
    () => FISCAL_MONTHS.slice(startIdx, endIdx + 1),
    [startIdx, endIdx]
  );

  // Build matrix dataset for D3
  const { regionRows, cells, maxAbsVariance, summary } = useMemo(() => {
    const aggregates: RegionAggregate[] = [];
    const allCells: HeatmapCellDatum[] = [];

    regions.forEach((region) => {
      const regBranches = state.branches.filter((b) => b.regionId === region.id);
      let totalTarget = 0;
      let totalAchieved = 0;

      visibleMonths.forEach((m) => {
        const mIdx = FISCAL_MONTHS.indexOf(m);
        let target = 0;
        let achieved = 0;
        regBranches.forEach((b) => {
          target += monthlyTotalTarget(state.targets[b.id], mIdx);
          const achObj = state.achieved[b.id]?.[m];
          if (achObj) achieved += sumMonthlyAchievement(achObj);
        });
        totalTarget += target;
        totalAchieved += achieved;
        const pct = target > 0 ? (achieved / target) * 100 : achieved > 0 ? 100 : 0;
        allCells.push({
          regionId: region.id,
          regionName: region.name,
          regionCode: region.code,
          month: m,
          target,
          achieved,
          variance: achieved - target,
          pct,
          hasActivity: achieved > 0 || target > 0,
        });
      });

      aggregates.push({
        regionId: region.id,
        regionName: region.name,
        regionCode: region.code,
        branchCount: regBranches.length,
        totalTarget,
        totalAchieved,
        totalPct: totalTarget > 0 ? (totalAchieved / totalTarget) * 100 : 0,
      });
    });

    // Sort regions by overall period attainment descending
    aggregates.sort((a, b) => b.totalPct - a.totalPct);

    const activeLoggedCells = allCells.filter((c) => c.achieved > 0);
    const maxAbsVar = Math.max(
      10,
      ...activeLoggedCells.map((c) => Math.abs(c.variance))
    );

    const bestCell =
      activeLoggedCells.length > 0
        ? activeLoggedCells.reduce((best, cur) => (cur.pct > best.pct ? cur : best))
        : null;

    const worstShortfallCell =
      activeLoggedCells.length > 0
        ? activeLoggedCells.reduce((worst, cur) =>
            cur.variance < worst.variance ? cur : worst
          )
        : null;

    const regionsMeetingTarget = aggregates.filter(
      (r) => r.totalAchieved > 0 && r.totalPct >= 100
    ).length;

    return {
      regionRows: aggregates,
      cells: allCells,
      maxAbsVariance: maxAbsVar,
      summary: {
        bestCell,
        worstShortfallCell,
        regionsMeetingTarget,
      },
    };
  }, [regions, state.branches, state.targets, state.achieved, visibleMonths]);

  // Responsive container measurement
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setContainerWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Render D3 SVG heatmap
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || regionRows.length === 0 || visibleMonths.length === 0) return;

    const minChartWidth = Math.max(660, 175 + visibleMonths.length * 54 + 86);
    const width = Math.max(containerWidth, minChartWidth);

    const margin = { top: 38, right: 86, bottom: 44, left: 156 };
    const rowHeight = 44;
    const innerHeight = Math.max(120, regionRows.length * rowHeight);
    const height = margin.top + innerHeight + margin.bottom;
    const innerWidth = Math.max(240, width - margin.left - margin.right);

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .style('display', 'block');

    const defs = svg.append('defs');

    // D3 scales
    const xScale = d3
      .scaleBand<FiscalMonth>()
      .domain(visibleMonths)
      .range([0, innerWidth])
      .padding(0.1);

    const yScale = d3
      .scaleBand<string>()
      .domain(regionRows.map((r) => r.regionId))
      .range([0, innerHeight])
      .padding(0.16);

    // Continuous piecewise D3 color scales
    const attainmentColorScale = d3
      .scaleLinear<string>()
      .domain([45, 78, 92, 100, 115])
      .range(['#FCA5A5', '#FDE68A', '#BEF264', '#2E8B84', '#10233F'])
      .interpolate(d3.interpolateRgb)
      .clamp(true);

    const varianceColorScale = d3
      .scaleLinear<string>()
      .domain([-maxAbsVariance, -maxAbsVariance * 0.2, 0, maxAbsVariance * 0.25, maxAbsVariance])
      .range(['#DC2626', '#FDE68A', '#F1F5F9', '#6EE7B7', '#10233F'])
      .interpolate(d3.interpolateRgb)
      .clamp(true);

    const rootG = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Active month column highlight backdrop
    if (visibleMonths.includes(activeMonth)) {
      const ax = xScale(activeMonth);
      if (ax !== undefined) {
        rootG
          .append('rect')
          .attr('x', ax - 3)
          .attr('y', -6)
          .attr('width', xScale.bandwidth() + 6)
          .attr('height', innerHeight + 10)
          .attr('rx', 6)
          .attr('fill', '#F0FDFA')
          .attr('stroke', '#99D5CF')
          .attr('stroke-width', 1);
      }
    }

    // Top Month Axis rendered via D3
    const topAxis = d3
      .axisTop(xScale)
      .tickSize(0)
      .tickFormat((m) => String(m).slice(0, 3));

    const topAxisG = rootG
      .append('g')
      .attr('class', 'd3-x-axis')
      .attr('transform', 'translate(0,-8)')
      .call(topAxis);

    topAxisG.select('.domain').remove();
    topAxisG
      .selectAll<SVGTextElement, FiscalMonth>('text')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '11px')
      .style('font-weight', (d) => (d === activeMonth ? '700' : '600'))
      .style('fill', (d) => (d === activeMonth ? '#10233F' : '#5A6B82'))
      .style('cursor', onSelectMonth ? 'pointer' : 'default')
      .on('click', (_event, d) => {
        onSelectMonth?.(d);
      });

    // Period Total header on right
    rootG
      .append('text')
      .attr('x', innerWidth + 14)
      .attr('y', -13)
      .attr('text-anchor', 'start')
      .style('font-family', 'IBM Plex Sans, sans-serif')
      .style('font-size', '11px')
      .style('font-weight', '600')
      .style('fill', '#5A6B82')
      .text('Period %');

    // Left Region Labels (D3 joined rows)
    const rowLabelG = rootG
      .selectAll<SVGGElement, RegionAggregate>('g.region-label-row')
      .data(regionRows, (d) => d.regionId)
      .enter()
      .append('g')
      .attr('class', 'region-label-row')
      .attr('transform', (d) => `translate(-12, ${(yScale(d.regionId) ?? 0) + yScale.bandwidth() / 2})`)
      .style('cursor', onSelectRegion ? 'pointer' : 'default')
      .on('click', (_event, d) => {
        if (!onSelectRegion) return;
        onSelectRegion(selectedRegionId === d.regionId ? 'ALL' : d.regionId);
      });

    rowLabelG
      .append('text')
      .attr('text-anchor', 'end')
      .attr('dy', '-0.12em')
      .style('font-family', 'IBM Plex Sans, sans-serif')
      .style('font-size', '12px')
      .style('font-weight', (d) => (selectedRegionId === d.regionId ? '700' : '600'))
      .style('fill', (d) => (selectedRegionId === d.regionId ? '#2E8B84' : '#10233F'))
      .text((d) =>
        d.regionName.length > 16 ? `${d.regionName.slice(0, 15)}…` : d.regionName
      );

    rowLabelG
      .append('text')
      .attr('text-anchor', 'end')
      .attr('dy', '1.08em')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '10px')
      .style('fill', '#6B7C93')
      .text((d) => `${d.branchCount} br · ${fmtCrOrLakhs(d.totalAchieved)}`);

    // Right Period Attainment Summary Column
    const summaryLabelG = rootG
      .selectAll<SVGGElement, RegionAggregate>('g.region-summary-col')
      .data(regionRows, (d) => d.regionId)
      .enter()
      .append('g')
      .attr('class', 'region-summary-col')
      .attr(
        'transform',
        (d) => `translate(${innerWidth + 14}, ${(yScale(d.regionId) ?? 0) + yScale.bandwidth() / 2})`
      );

    summaryLabelG
      .append('text')
      .attr('dy', '0.05em')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '12px')
      .style('font-weight', '700')
      .style('fill', (d) => {
        if (d.totalAchieved <= 0) return '#6B7C93';
        if (d.totalPct >= 100) return '#15803D';
        if (d.totalPct >= 80) return '#B45309';
        return '#B91C1C';
      })
      .text((d) => (d.totalAchieved > 0 ? `${d.totalPct.toFixed(1)}%` : '—'));

    summaryLabelG
      .append('text')
      .attr('dy', '1.25em')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '10px')
      .style('fill', '#6B7C93')
      .text((d) => `of ${fmtCrOrLakhs(d.totalTarget)}`);

    // Heatmap Cells
    const cellGroups = rootG
      .selectAll<SVGGElement, HeatmapCellDatum>('g.heatmap-cell')
      .data(cells, (d) => `${d.regionId}-${d.month}`)
      .enter()
      .append('g')
      .attr('class', 'heatmap-cell')
      .attr(
        'transform',
        (d) => `translate(${xScale(d.month) ?? 0}, ${yScale(d.regionId) ?? 0})`
      )
      .style('cursor', 'pointer');

    const cellRects = cellGroups
      .append('rect')
      .attr('width', xScale.bandwidth())
      .attr('height', yScale.bandwidth())
      .attr('rx', 5)
      .attr('ry', 5)
      .attr('fill', (d) => {
        if (d.achieved <= 0) return '#F8FAFC';
        return metric === 'attainment'
          ? attainmentColorScale(d.pct)
          : varianceColorScale(d.variance);
      })
      .attr('stroke', (d) => {
        if (d.month === activeMonth) return '#10233F';
        if (d.achieved <= 0) return '#E2E8F0';
        return 'rgba(16, 35, 63, 0.14)';
      })
      .attr('stroke-width', (d) => (d.month === activeMonth ? 1.5 : 1));

    // Value label inside each D3 cell
    cellGroups
      .append('text')
      .attr('x', xScale.bandwidth() / 2)
      .attr('y', yScale.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'middle')
      .style('pointer-events', 'none')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', xScale.bandwidth() < 48 ? '10px' : '11px')
      .style('font-weight', '600')
      .style('fill', (d) => {
        if (d.achieved <= 0) return '#94A3B8';
        const bg =
          metric === 'attainment'
            ? attainmentColorScale(d.pct)
            : varianceColorScale(d.variance);
        return getContrastTextColor(bg);
      })
      .text((d) => {
        if (d.achieved <= 0) return '—';
        if (metric === 'attainment') return `${d.pct.toFixed(0)}%`;
        const sign = d.variance >= 0 ? '+' : '-';
        return `${sign}${Math.abs(d.variance).toFixed(0)}L`;
      });

    // Interactive hover + click handlers
    cellGroups
      .on('mouseenter', function (_event, d) {
        d3.select(this)
          .select('rect')
          .attr('stroke', '#10233F')
          .attr('stroke-width', 2);

        const cx = margin.left + (xScale(d.month) ?? 0) + xScale.bandwidth() / 2;
        const cy = margin.top + (yScale(d.regionId) ?? 0);
        setTooltip({
          cell: d,
          left: cx,
          top: cy,
          alignRight: cx > width * 0.65,
          svgWidth: width,
        });
      })
      .on('mouseleave', function (_event, d) {
        d3.select(this)
          .select('rect')
          .attr('stroke', d.month === activeMonth ? '#10233F' : d.achieved <= 0 ? '#E2E8F0' : 'rgba(16, 35, 63, 0.14)')
          .attr('stroke-width', d.month === activeMonth ? 1.5 : 1);
        setTooltip(null);
      })
      .on('click', (_event, d) => {
        onSelectMonth?.(d.month);
      });

    // Continuous D3 Color Legend at bottom
    const legendWidth = Math.min(260, innerWidth);
    const legendX = 0;
    const legendY = innerHeight + 18;
    const gradientId = `d3-heatmap-grad-${metric}`;
    const linearGrad = defs
      .append('linearGradient')
      .attr('id', gradientId)
      .attr('x1', '0%')
      .attr('x2', '100%')
      .attr('y1', '0%')
      .attr('y2', '0%');

    const stopOffsets = [0, 0.25, 0.5, 0.75, 1];
    stopOffsets.forEach((t) => {
      const color =
        metric === 'attainment'
          ? attainmentColorScale(45 + t * (115 - 45))
          : varianceColorScale(-maxAbsVariance + t * (2 * maxAbsVariance));
      linearGrad
        .append('stop')
        .attr('offset', `${t * 100}%`)
        .attr('stop-color', color);
    });

    const legendG = rootG
      .append('g')
      .attr('transform', `translate(${legendX}, ${legendY})`);

    legendG
      .append('rect')
      .attr('width', legendWidth)
      .attr('height', 8)
      .attr('rx', 4)
      .attr('fill', `url(#${gradientId})`)
      .attr('stroke', '#DDE3EC')
      .attr('stroke-width', 0.75);

    const legendLabels =
      metric === 'attainment'
        ? [
            { x: 0, anchor: 'start', text: '<50% Critical' },
            { x: legendWidth * 0.5, anchor: 'middle', text: '80–99% Watch' },
            { x: legendWidth, anchor: 'end', text: '115%+ Exceeded' },
          ]
        : [
            { x: 0, anchor: 'start', text: `-${maxAbsVariance.toFixed(0)}L Shortfall` },
            { x: legendWidth * 0.5, anchor: 'middle', text: '0L On Target' },
            { x: legendWidth, anchor: 'end', text: `+${maxAbsVariance.toFixed(0)}L Surplus` },
          ];

    legendLabels.forEach((lbl) => {
      legendG
        .append('text')
        .attr('x', lbl.x)
        .attr('y', 20)
        .attr('text-anchor', lbl.anchor)
        .style('font-family', 'JetBrains Mono, monospace')
        .style('font-size', '10px')
        .style('fill', '#5A6B82')
        .text(lbl.text);
    });

    // Subtle D3 reference tick at 100% quota or 0 variance
    const markerRatio =
      metric === 'attainment' ? (100 - 45) / (115 - 45) : 0.5;
    legendG
      .append('line')
      .attr('x1', legendWidth * markerRatio)
      .attr('x2', legendWidth * markerRatio)
      .attr('y1', -2)
      .attr('y2', 10)
      .attr('stroke', '#10233F')
      .attr('stroke-width', 1.5);

    return () => {
      cellRects.interrupt();
    };
  }, [
    regionRows,
    cells,
    visibleMonths,
    containerWidth,
    metric,
    maxAbsVariance,
    activeMonth,
    selectedRegionId,
    onSelectMonth,
    onSelectRegion,
  ]);

  const tooltipRag = tooltip ? getRagStatus(tooltip.cell.pct) : null;

  return (
    <section
      aria-label="Regional Performance Against Target D3 Heatmap"
      className="bg-white border border-[#DDE3EC] rounded-xl p-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 pb-3 border-b border-[#EEF2F6]">
        <div>
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-[#2E8B84]" />
            <h2 className="text-base font-semibold text-[#10233F]">
              Regional Target vs. Achievement Matrix
            </h2>
          </div>
          <p className="text-xs text-[#5A6B82] mt-0.5">
            {rangeLabel} monthly quota attainment by region · Click any month cell to focus or region label to filter
          </p>
        </div>

        <div
          role="group"
          aria-label="D3 heatmap display metric"
          className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC] self-start shrink-0"
        >
          <button
            type="button"
            onClick={() => setMetric('attainment')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              metric === 'attainment'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Attainment %
          </button>
          <button
            type="button"
            onClick={() => setMetric('variance')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              metric === 'variance'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Target Variance (₹L)
          </button>
        </div>
      </div>

      {/* Unboxed Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 border-b border-[#EEF2F6] text-xs">
        <div>
          <span className="text-[#5A6B82] block">Highest Attainment Cell</span>
          {summary.bestCell ? (
            <span className="font-mono tabular-nums font-semibold text-sm text-[#15803D]">
              {summary.bestCell.regionName} · {summary.bestCell.month} ({summary.bestCell.pct.toFixed(1)}%)
            </span>
          ) : (
            <span className="font-mono text-sm text-[#6B7C93]">No revenue logged</span>
          )}
        </div>

        <div>
          <span className="text-[#5A6B82] block">Regions At / Above Period Quota</span>
          <span className="font-mono tabular-nums font-semibold text-sm text-[#10233F]">
            {summary.regionsMeetingTarget} of {regionRows.length} regions (≥100%)
          </span>
        </div>

        <div>
          <span className="text-[#5A6B82] block">Largest Monthly Target Gap</span>
          {summary.worstShortfallCell && summary.worstShortfallCell.variance < 0 ? (
            <span className="font-mono tabular-nums font-semibold text-sm text-[#B91C1C]">
              {summary.worstShortfallCell.regionName} · {summary.worstShortfallCell.month} (
              {fmtLakhs(summary.worstShortfallCell.variance)})
            </span>
          ) : (
            <span className="font-mono text-sm text-[#15803D]">All logged cells on target</span>
          )}
        </div>
      </div>

      {regionRows.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#5A6B82]">
          <MapPin className="w-6 h-6 text-[#94A3B8] mx-auto mb-2" />
          No regions available for this workspace scope.
        </div>
      ) : (
        <div ref={wrapperRef} className="relative overflow-x-auto thin-scroll pt-3">
          <svg
            ref={svgRef}
            role="img"
            aria-label="D3 regional monthly target achievement heatmap"
            className="select-none"
          />

          {tooltip && tooltipRag && (
            <div
              role="status"
              className="pointer-events-none absolute z-20 bg-white border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 text-xs shadow-md min-w-[215px]"
              style={{
                left: tooltip.alignRight
                  ? Math.max(8, tooltip.left - 225)
                  : Math.min(Math.max(8, tooltip.svgWidth - 230), tooltip.left + 12),
                top: Math.max(8, tooltip.top + 8),
              }}
            >
              <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-[#EEF2F6]">
                <span className="font-semibold text-[#10233F]">{tooltip.cell.regionName}</span>
                <span className="font-mono text-[#5A6B82]">{tooltip.cell.month}</span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#5A6B82]">Target</span>
                  <span className="font-mono tabular-nums font-medium text-[#33465E]">
                    {fmtLakhs(tooltip.cell.target)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#5A6B82]">Achieved</span>
                  <span className="font-mono tabular-nums font-semibold text-[#2E8B84]">
                    {fmtLakhs(tooltip.cell.achieved)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#5A6B82]">Variance</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      tooltip.cell.variance >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {tooltip.cell.variance >= 0 ? '+' : ''}
                    {fmtLakhs(tooltip.cell.variance)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#EEF2F6]">
                  <span className="text-[#5A6B82]">Attainment</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      tooltip.cell.achieved > 0 ? tooltipRag.textColor : 'text-[#6B7C93]'
                    }`}
                  >
                    {tooltip.cell.achieved > 0 ? `${tooltip.cell.pct.toFixed(1)}%` : 'Pending'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
