import React, { useMemo, useState } from 'react';
import { Flame, MapPin } from 'lucide-react';
import type { FiscalMonth, RegionRecord, SalesAppState } from '../types/sales';
import {
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtLakhs,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface RegionRevenueHeatmapChartProps {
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

type IntensityMode = 'volume' | 'attainment';

interface RegionCellData {
  month: FiscalMonth;
  achieved: number;
  target: number;
  pct: number;
  shareOfMonthPct: number;
}

interface RegionRowData {
  region: RegionRecord;
  branchCount: number;
  totalAchieved: number;
  totalTarget: number;
  shareOfPeriodPct: number;
  cells: RegionCellData[];
}

function getVolumeTileStyle(achieved: number, maxCellAchieved: number): {
  bg: string;
  text: string;
  border: string;
} {
  if (achieved <= 0 || maxCellAchieved <= 0) {
    return {
      bg: '#F8FAFC',
      text: '#94A3B8',
      border: '#E2E8F0',
    };
  }
  const ratio = achieved / maxCellAchieved;
  if (ratio >= 0.8) {
    return { bg: '#10233F', text: '#FFFFFF', border: '#10233F' };
  }
  if (ratio >= 0.55) {
    return { bg: '#2E8B84', text: '#FFFFFF', border: '#24716B' };
  }
  if (ratio >= 0.3) {
    return { bg: '#99D5CF', text: '#10233F', border: '#6FC0B8' };
  }
  return { bg: '#E6F4F2', text: '#10233F', border: '#BEE3DE' };
}

function getAttainmentTileStyle(achieved: number, target: number): {
  bg: string;
  text: string;
  border: string;
} {
  if (achieved <= 0) {
    return {
      bg: '#F8FAFC',
      text: '#94A3B8',
      border: '#E2E8F0',
    };
  }
  const pct = target > 0 ? (achieved / target) * 100 : 100;
  if (pct >= 105) {
    return { bg: '#14532D', text: '#FFFFFF', border: '#14532D' };
  }
  if (pct >= 100) {
    return { bg: '#22C55E', text: '#FFFFFF', border: '#16A34A' };
  }
  if (pct >= 80) {
    return { bg: '#FEF3C7', text: '#92400E', border: '#FCD34D' };
  }
  return { bg: '#FEE2E2', text: '#991B1B', border: '#FCA5A5' };
}

export const RegionRevenueHeatmapChart: React.FC<RegionRevenueHeatmapChartProps> = ({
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
  const [mode, setMode] = useState<IntensityMode>('volume');
  const [hoveredCell, setHoveredCell] = useState<{
    regionName: string;
    cell: RegionCellData;
  } | null>(null);

  const visibleMonths = useMemo(
    () => FISCAL_MONTHS.slice(startIdx, endIdx + 1),
    [startIdx, endIdx]
  );

  const heatmap = useMemo(() => {
    // Monthly totals across all visible regions for share calculation
    const monthTotals: Record<string, number> = {};
    visibleMonths.forEach((m) => {
      monthTotals[m] = 0;
    });

    const rawRows = regions.map((region) => {
      const regBranches = state.branches.filter((b) => b.regionId === region.id);
      let totalAchieved = 0;
      let totalTarget = 0;

      const cells: RegionCellData[] = visibleMonths.map((m) => {
        const mIdx = FISCAL_MONTHS.indexOf(m);
        let achieved = 0;
        let target = 0;

        regBranches.forEach((b) => {
          target += monthlyTotalTarget(state.targets[b.id], mIdx);
          const achObj = state.achieved[b.id]?.[m];
          if (achObj) achieved += sumMonthlyAchievement(achObj);
        });

        totalAchieved += achieved;
        totalTarget += target;
        monthTotals[m] += achieved;

        return {
          month: m,
          achieved,
          target,
          pct: target > 0 ? (achieved / target) * 100 : 0,
          shareOfMonthPct: 0,
        };
      });

      return {
        region,
        branchCount: regBranches.length,
        totalAchieved,
        totalTarget,
        shareOfPeriodPct: 0,
        cells,
      };
    });

    const grandTotalAchieved = rawRows.reduce((s, r) => s + r.totalAchieved, 0);
    let maxCellAchieved = 0;
    let peakHotspot: { regionName: string; month: FiscalMonth; achieved: number } | null = null;

    const rows: RegionRowData[] = rawRows
      .map((row) => {
        const enrichedCells = row.cells.map((c) => {
          if (c.achieved > maxCellAchieved) {
            maxCellAchieved = c.achieved;
            peakHotspot = {
              regionName: row.region.name,
              month: c.month,
              achieved: c.achieved,
            };
          }
          return {
            ...c,
            shareOfMonthPct: monthTotals[c.month] > 0 ? (c.achieved / monthTotals[c.month]) * 100 : 0,
          };
        });
        return {
          ...row,
          shareOfPeriodPct:
            grandTotalAchieved > 0 ? (row.totalAchieved / grandTotalAchieved) * 100 : 0,
          cells: enrichedCells,
        };
      })
      .sort((a, b) => b.totalAchieved - a.totalAchieved);

    const topRegion = rows[0] && rows[0].totalAchieved > 0 ? rows[0] : null;
    const activeRegionsCount = rows.filter((r) => r.totalAchieved > 0).length;

    return {
      rows,
      grandTotalAchieved,
      maxCellAchieved,
      peakHotspot: peakHotspot as {
        regionName: string;
        month: FiscalMonth;
        achieved: number;
      } | null,
      topRegion,
      activeRegionsCount,
    };
  }, [regions, state.branches, state.targets, state.achieved, visibleMonths]);

  return (
    <section
      aria-label="Regional Revenue Intensity Heatmap"
      className="bg-white border border-[#DDE3EC] rounded-xl p-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 pb-3 border-b border-[#EEF2F6]">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#2E8B84]" />
            <h2 className="text-base font-semibold text-[#10233F]">
              Regional Revenue Intensity Heatmap
            </h2>
          </div>
          <p className="text-xs text-[#5A6B82] mt-0.5">
            {rangeLabel} geographic revenue density by region · Click a cell to inspect month or filter region
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Heatmap intensity metric"
            className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
          >
            <button
              type="button"
              onClick={() => setMode('volume')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'volume'
                  ? 'bg-[#10233F] text-white'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Revenue Volume
            </button>
            <button
              type="button"
              onClick={() => setMode('attainment')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'attainment'
                  ? 'bg-[#10233F] text-white'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Quota Intensity %
            </button>
          </div>

          {mode === 'volume' ? (
            <div className="flex items-center gap-1.5 text-[11px] text-[#5A6B82]">
              <span>Low</span>
              <span className="w-3.5 h-3.5 rounded-sm bg-[#E6F4F2] border border-[#BEE3DE]" />
              <span className="w-3.5 h-3.5 rounded-sm bg-[#99D5CF] border border-[#6FC0B8]" />
              <span className="w-3.5 h-3.5 rounded-sm bg-[#2E8B84] border border-[#24716B]" />
              <span className="w-3.5 h-3.5 rounded-sm bg-[#10233F] border border-[#10233F]" />
              <span>Peak Hotspot</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-[11px] text-[#5A6B82]">
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded-sm bg-[#FEE2E2] border border-[#FCA5A5]" />
                &lt;80%
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded-sm bg-[#FEF3C7] border border-[#FCD34D]" />
                80–99%
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded-sm bg-[#22C55E] border border-[#16A34A]" />
                100%+
              </span>
              <span className="flex items-center gap-1">
                <span className="w-3 h-3 rounded-sm bg-[#14532D] border border-[#14532D]" />
                105%+
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Hotspot Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 border-b border-[#EEF2F6] text-xs">
        <div>
          <span className="text-[#5A6B82] block">Top Geographic Hotspot</span>
          {heatmap.topRegion ? (
            <span className="font-mono tabular-nums font-semibold text-sm text-[#10233F]">
              {heatmap.topRegion.region.name} · {fmtCrOrLakhs(heatmap.topRegion.totalAchieved)}{' '}
              <span className="text-xs font-normal text-[#2E8B84]">
                ({heatmap.topRegion.shareOfPeriodPct.toFixed(1)}% share)
              </span>
            </span>
          ) : (
            <span className="font-mono text-sm text-[#6B7C93]">No revenue logged</span>
          )}
        </div>

        <div>
          <span className="text-[#5A6B82] block">Peak Monthly Cell</span>
          {heatmap.peakHotspot ? (
            <span className="font-mono tabular-nums font-semibold text-sm text-[#10233F]">
              {heatmap.peakHotspot.regionName} · {heatmap.peakHotspot.month} (
              {fmtLakhs(heatmap.peakHotspot.achieved)})
            </span>
          ) : (
            <span className="font-mono text-sm text-[#6B7C93]">—</span>
          )}
        </div>

        <div>
          <span className="text-[#5A6B82] block">
            {hoveredCell
              ? `${hoveredCell.regionName} · ${hoveredCell.cell.month}`
              : 'Active Regional Footprint'}
          </span>
          {hoveredCell ? (
            <span className="font-mono tabular-nums font-semibold text-sm text-[#2E8B84]">
              {fmtLakhs(hoveredCell.cell.achieved)} / {fmtLakhs(hoveredCell.cell.target)} (
              {hoveredCell.cell.pct.toFixed(1)}% · {hoveredCell.cell.shareOfMonthPct.toFixed(0)}% share)
            </span>
          ) : (
            <span className="font-mono tabular-nums font-semibold text-sm text-[#10233F]">
              {heatmap.activeRegionsCount} of {heatmap.rows.length} regions contributing
            </span>
          )}
        </div>
      </div>

      {heatmap.rows.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#5A6B82]">
          <MapPin className="w-6 h-6 text-[#94A3B8] mx-auto mb-2" />
          No regions configured for this workspace.
        </div>
      ) : (
        <div className="overflow-x-auto thin-scroll pt-3">
          <table className="w-full text-xs border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[#DDE3EC] text-[#5A6B82]">
                <th className="py-2 px-2 text-left font-semibold sticky left-0 bg-white z-10">
                  Region
                </th>
                {visibleMonths.map((m) => (
                  <th
                    key={m}
                    className={`py-2 px-1 text-center font-mono font-semibold ${
                      m === activeMonth ? 'text-[#10233F] underline decoration-[#2E8B84] decoration-2 underline-offset-4' : ''
                    }`}
                  >
                    {m.slice(0, 3)}
                  </th>
                ))}
                <th className="py-2 px-2 text-right font-semibold">Period Rev</th>
                <th className="py-2 px-2 text-right font-semibold">Share %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {heatmap.rows.map((row) => {
                const isSelectedRegion = selectedRegionId === row.region.id;
                return (
                  <tr
                    key={row.region.id}
                    className={isSelectedRegion ? 'bg-[#F0FDFA]/50' : 'hover:bg-[#F8FAFC]/70'}
                  >
                    <td className="py-2 px-2 sticky left-0 bg-white z-10 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (!onSelectRegion) return;
                          onSelectRegion(isSelectedRegion ? 'ALL' : row.region.id);
                        }}
                        className="text-left group cursor-pointer"
                        title={
                          onSelectRegion
                            ? isSelectedRegion
                              ? 'Click to clear region filter'
                              : `Filter dashboard to ${row.region.name}`
                            : undefined
                        }
                      >
                        <span
                          className={`font-semibold ${
                            isSelectedRegion
                              ? 'text-[#2E8B84]'
                              : 'text-[#10233F] group-hover:text-[#2E8B84]'
                          }`}
                        >
                          {row.region.name}
                        </span>
                        <span className="text-[#6B7C93] font-normal ml-1.5">
                          ({row.branchCount})
                        </span>
                      </button>
                    </td>

                    {row.cells.map((cell) => {
                      const style =
                        mode === 'volume'
                          ? getVolumeTileStyle(cell.achieved, heatmap.maxCellAchieved)
                          : getAttainmentTileStyle(cell.achieved, cell.target);
                      const isActiveCol = cell.month === activeMonth;
                      return (
                        <td key={cell.month} className="p-1">
                          <button
                            type="button"
                            onMouseEnter={() =>
                              setHoveredCell({ regionName: row.region.name, cell })
                            }
                            onMouseLeave={() => setHoveredCell(null)}
                            onFocus={() =>
                              setHoveredCell({ regionName: row.region.name, cell })
                            }
                            onBlur={() => setHoveredCell(null)}
                            onClick={() => onSelectMonth?.(cell.month)}
                            title={`${row.region.name} · ${cell.month}: ${fmtLakhs(cell.achieved)} achieved / ${fmtLakhs(cell.target)} target (${cell.pct.toFixed(1)}%, ${cell.shareOfMonthPct.toFixed(1)}% regional share)`}
                            style={{
                              backgroundColor: style.bg,
                              color: style.text,
                              borderColor: isActiveCol ? '#10233F' : style.border,
                            }}
                            className={`w-full py-2 px-1 border rounded font-mono tabular-nums text-[11px] font-medium transition-opacity hover:opacity-85 cursor-pointer ${
                              isActiveCol ? 'ring-1 ring-[#10233F]/30' : ''
                            }`}
                          >
                            {cell.achieved > 0
                              ? mode === 'volume'
                                ? `${cell.achieved.toFixed(0)}L`
                                : `${cell.pct.toFixed(0)}%`
                              : '—'}
                          </button>
                        </td>
                      );
                    })}

                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-[#10233F] whitespace-nowrap">
                      {fmtCrOrLakhs(row.totalAchieved)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-[#2E8B84] whitespace-nowrap">
                      {row.shareOfPeriodPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
