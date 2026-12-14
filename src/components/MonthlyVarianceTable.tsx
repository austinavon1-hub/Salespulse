import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { BranchRecord, FiscalMonth, RevenueCategory, SalesAppState } from '../types/sales';
import {
  CATEGORIES,
  FISCAL_MONTHS,
  fmtCrOrLakhs,
  fmtLakhs,
  getRagStatus,
  monthlyCategoryTarget,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface MonthlyVarianceTableProps {
  state: SalesAppState;
  branches: BranchRecord[];
  activeMonth: FiscalMonth;
  startIdx: number;
  endIdx: number;
  rangeLabel: string;
  onOpenBranchRevenue: (branchId: string, month: FiscalMonth) => void;
}

type ScopeMode = 'month' | 'period';
type StatusFilter = 'all' | 'green' | 'amber' | 'red';
type SortField = 'branch' | 'target' | 'actual' | 'variance' | 'variancePct' | 'attainment';

interface CategoryVarianceRow {
  key: RevenueCategory;
  label: string;
  target: number;
  actual: number;
  variance: number;
  variancePct: number;
}

interface BranchVarianceRow {
  branchId: string;
  branchName: string;
  city: string;
  regionName: string;
  target: number;
  actual: number;
  variance: number;
  variancePct: number;
  attainmentPct: number;
  categories: CategoryVarianceRow[];
}

export const MonthlyVarianceTable: React.FC<MonthlyVarianceTableProps> = ({
  state,
  branches,
  activeMonth,
  startIdx,
  endIdx,
  rangeLabel,
  onOpenBranchRevenue,
}) => {
  const [scopeMode, setScopeMode] = useState<ScopeMode>('month');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('variance');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [expandedBranchIds, setExpandedBranchIds] = useState<Record<string, boolean>>({});

  const regionNameById = useMemo(() => {
    const map: Record<string, string> = {};
    state.regions.forEach((r) => {
      map[r.id] = r.name;
    });
    return map;
  }, [state.regions]);

  const monthIndices = useMemo(() => {
    if (scopeMode === 'month') {
      const idx = Math.max(0, FISCAL_MONTHS.indexOf(activeMonth));
      return [idx];
    }
    const list: number[] = [];
    for (let i = startIdx; i <= endIdx; i++) {
      list.push(i);
    }
    return list;
  }, [scopeMode, activeMonth, startIdx, endIdx]);

  const rows = useMemo<BranchVarianceRow[]>(() => {
    return branches.map((b) => {
      const bt = state.targets[b.id];
      const achMap = state.achieved[b.id];
      let target = 0;
      let actual = 0;

      const catTotals: Record<RevenueCategory, { target: number; actual: number }> = {
        base: { target: 0, actual: 0 },
        mmw: { target: 0, actual: 0 },
        oneTime: { target: 0, actual: 0 },
        newRev: { target: 0, actual: 0 },
        mining: { target: 0, actual: 0 },
      };

      monthIndices.forEach((mIdx) => {
        const m = FISCAL_MONTHS[mIdx];
        target += monthlyTotalTarget(bt, mIdx);
        const ach = achMap?.[m];
        if (ach) {
          actual += sumMonthlyAchievement(ach);
        }
        CATEGORIES.forEach((c) => {
          catTotals[c.key].target += monthlyCategoryTarget(bt, c.key, mIdx);
          if (ach) {
            catTotals[c.key].actual += ach[c.key] || 0;
          }
        });
      });

      const variance = actual - target;
      const variancePct = target > 0 ? (variance / target) * 100 : 0;
      const attainmentPct = target > 0 ? (actual / target) * 100 : 0;

      const categories: CategoryVarianceRow[] = CATEGORIES.map((c) => {
        const ct = catTotals[c.key].target;
        const ca = catTotals[c.key].actual;
        const cv = ca - ct;
        return {
          key: c.key,
          label: c.label,
          target: ct,
          actual: ca,
          variance: cv,
          variancePct: ct > 0 ? (cv / ct) * 100 : 0,
        };
      });

      return {
        branchId: b.id,
        branchName: b.name,
        city: b.city,
        regionName: regionNameById[b.regionId] || 'Unassigned',
        target,
        actual,
        variance,
        variancePct,
        attainmentPct,
        categories,
      };
    });
  }, [branches, state.targets, state.achieved, monthIndices, regionNameById]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (q) {
        const hay = `${r.branchName} ${r.city} ${r.regionName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== 'all') {
        const rag = getRagStatus(r.attainmentPct);
        if (rag.band !== statusFilter) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'branch':
          cmp = a.branchName.localeCompare(b.branchName);
          break;
        case 'target':
          cmp = a.target - b.target;
          break;
        case 'actual':
          cmp = a.actual - b.actual;
          break;
        case 'variance':
          cmp = a.variance - b.variance;
          break;
        case 'variancePct':
          cmp = a.variancePct - b.variancePct;
          break;
        case 'attainment':
          cmp = a.attainmentPct - b.attainmentPct;
          break;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [rows, searchQuery, statusFilter, sortField, sortAsc]);

  const maxAbsVariance = useMemo(
    () => Math.max(1, ...filteredAndSorted.map((r) => Math.abs(r.variance))),
    [filteredAndSorted]
  );

  const totals = useMemo(() => {
    const target = filteredAndSorted.reduce((s, r) => s + r.target, 0);
    const actual = filteredAndSorted.reduce((s, r) => s + r.actual, 0);
    const variance = actual - target;
    const variancePct = target > 0 ? (variance / target) * 100 : 0;
    const attainmentPct = target > 0 ? (actual / target) * 100 : 0;
    const shortfallCount = filteredAndSorted.filter((r) => r.variance < -0.01).length;
    const surplusCount = filteredAndSorted.filter((r) => r.variance >= 0).length;
    return { target, actual, variance, variancePct, attainmentPct, shortfallCount, surplusCount };
  }, [filteredAndSorted]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'branch' || field === 'variance');
    }
  };

  const toggleExpand = (branchId: string) => {
    setExpandedBranchIds((prev) => ({ ...prev, [branchId]: !prev[branchId] }));
  };

  const periodLabel = scopeMode === 'month' ? activeMonth : rangeLabel;

  return (
    <section
      aria-label="Monthly Variance Table"
      className="bg-white border border-[#DDE3EC] rounded-xl p-5"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 pb-4 border-b border-[#EEF2F6]">
        <div>
          <h2 className="text-base font-semibold text-[#10233F]">Monthly Variance Table</h2>
          <p className="text-xs text-[#5A6B82] mt-0.5">
            Branch-level Target vs. Actual discrepancy breakdown for{' '}
            <span className="font-mono font-medium text-[#10233F]">{periodLabel}</span> · Click any
            branch row to inspect stream variances
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Variance scope"
            className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
          >
            <button
              type="button"
              onClick={() => setScopeMode('month')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                scopeMode === 'month'
                  ? 'bg-[#10233F] text-white'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Active ({activeMonth})
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('period')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                scopeMode === 'period'
                  ? 'bg-[#10233F] text-white'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Period ({rangeLabel})
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Summary Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 py-3 border-b border-[#EEF2F6]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7C93] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search branch or region..."
              aria-label="Search branch or region in variance table"
              className="pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F] placeholder-[#94A3B8] focus:outline-none focus:border-[#2E8B84] w-52"
            />
          </div>

          <div
            role="group"
            aria-label="Filter by attainment band"
            className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'red', label: 'Shortfall (<80%)' },
                { id: 'amber', label: 'Watchlist (80–99%)' },
                { id: 'green', label: 'On Target (≥100%)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === opt.id
                    ? 'bg-[#10233F] text-white'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-[#5A6B82]">
          <span>
            Surplus:{' '}
            <strong className="text-[#15803D]">{totals.surplusCount}</strong>
          </span>
          <span>
            Shortfall:{' '}
            <strong className="text-[#B91C1C]">{totals.shortfallCount}</strong>
          </span>
          <span>
            Net Variance:{' '}
            <strong
              className={totals.variance >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}
            >
              {totals.variance >= 0 ? '+' : '-'}
              {fmtCrOrLakhs(Math.abs(totals.variance))}
            </strong>
          </span>
        </div>
      </div>

      {/* Data Grid */}
      {filteredAndSorted.length === 0 ? (
        <div className="py-10 text-center">
          <SlidersHorizontal className="w-7 h-7 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#10233F]">
            No branch variance records match the active filter
          </p>
          <p className="text-xs text-[#5A6B82] mt-1">
            Adjust your search query or attainment band filter to inspect branch discrepancies.
          </p>
          {(searchQuery || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="mt-3 px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#10233F] hover:bg-[#F8FAFC] cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto thin-scroll pt-2">
          <table className="w-full text-sm border-collapse min-w-[840px]">
            <thead>
              <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase tracking-wider">
                <th className="py-2.5 px-2 text-left font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('branch')}
                    className="inline-flex items-center gap-1 hover:text-[#10233F] cursor-pointer"
                  >
                    <span>Branch / Region</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('target')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#10233F] cursor-pointer"
                  >
                    <span>Target</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('actual')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#10233F] cursor-pointer"
                  >
                    <span>Actual</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('variance')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#10233F] cursor-pointer"
                  >
                    <span>Variance (₹)</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('variancePct')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#10233F] cursor-pointer"
                  >
                    <span>Variance %</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort('attainment')}
                    className="inline-flex items-center justify-end gap-1 hover:text-[#10233F] cursor-pointer"
                  >
                    <span>Attainment</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-right font-semibold">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#EEF2F6]">
              {filteredAndSorted.map((row) => {
                const rag = getRagStatus(row.attainmentPct);
                const isExpanded = Boolean(expandedBranchIds[row.branchId]);
                const barWidthPct = Math.min(100, (Math.abs(row.variance) / maxAbsVariance) * 100);
                const isSurplus = row.variance >= 0;

                return (
                  <React.Fragment key={row.branchId}>
                    <tr className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => toggleExpand(row.branchId)}
                          className="flex items-center gap-2 text-left cursor-pointer group"
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-[#2E8B84] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#10233F] shrink-0" />
                          )}
                          <div>
                            <p className="font-medium text-[#10233F] group-hover:text-[#2E8B84]">
                              {row.branchName}{' '}
                              <span className="text-xs font-normal text-[#6B7C93]">
                                · {row.regionName}
                              </span>
                            </p>
                            <p className="text-[11px] text-[#6B7C93]">{row.city}</p>
                          </div>
                        </button>
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#33465E]">
                        {fmtLakhs(row.target)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                        {fmtLakhs(row.actual)}
                      </td>

                      <td className="py-2.5 px-2 text-right">
                        <div className="inline-flex flex-col items-end">
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              isSurplus ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {isSurplus ? '+' : '-'}
                            {fmtLakhs(Math.abs(row.variance))}
                          </span>
                          <div className="w-24 h-1 bg-[#EDF1F5] rounded-full mt-1 overflow-hidden">
                            <div
                              className="h-full"
                              style={{
                                width: `${barWidthPct}%`,
                                backgroundColor: isSurplus ? '#16A34A' : '#DC2626',
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${
                          isSurplus ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {row.variancePct > 0 ? '+' : ''}
                        {row.variancePct.toFixed(1)}%
                      </td>

                      <td className="py-2.5 px-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className={`w-2 h-2 rounded-sm ${rag.dotColor}`} />
                          <span className={`font-mono tabular-nums text-xs font-semibold ${rag.textColor}`}>
                            {row.attainmentPct.toFixed(1)}%
                          </span>
                        </div>
                        <p className={`text-[11px] ${rag.textColor}`}>{rag.shortLabel}</p>
                      </td>

                      <td className="py-2.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenBranchRevenue(row.branchId, activeMonth)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] cursor-pointer"
                        >
                          <span>Update</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#F8FAFC]">
                        <td colSpan={7} className="px-6 py-3 border-t border-[#EEF2F6]">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6B82] mb-2">
                            {row.branchName} · Category Discrepancy Breakdown ({periodLabel})
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                            {row.categories.map((cat) => {
                              const catSurplus = cat.variance >= 0;
                              return (
                                <div
                                  key={cat.key}
                                  className="bg-white border border-[#DDE3EC] rounded-lg p-2.5 text-xs"
                                >
                                  <p className="text-[11px] font-medium text-[#5A6B82] truncate">
                                    {cat.label}
                                  </p>
                                  <div className="mt-1.5 flex items-baseline justify-between gap-2 font-mono tabular-nums">
                                    <span className="text-[#10233F] font-semibold">
                                      {fmtLakhs(cat.actual)}
                                    </span>
                                    <span className="text-[11px] text-[#6B7C93]">
                                      / {fmtLakhs(cat.target)}
                                    </span>
                                  </div>
                                  <p
                                    className={`mt-1 font-mono tabular-nums text-[11px] font-semibold ${
                                      catSurplus ? 'text-[#15803D]' : 'text-[#B91C1C]'
                                    }`}
                                  >
                                    {catSurplus ? '+' : '-'}
                                    {fmtLakhs(Math.abs(cat.variance))} ({cat.variancePct > 0 ? '+' : ''}
                                    {cat.variancePct.toFixed(1)}%)
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="border-t-2 border-[#DDE3EC] bg-[#F8FAFC] font-semibold text-xs text-[#10233F]">
                <td className="py-2.5 px-2">
                  Total ({filteredAndSorted.length} branch{filteredAndSorted.length === 1 ? '' : 'es'})
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                  {fmtCrOrLakhs(totals.target)}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#2E8B84]">
                  {fmtCrOrLakhs(totals.actual)}
                </td>
                <td
                  className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                    totals.variance >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {totals.variance >= 0 ? '+' : '-'}
                  {fmtCrOrLakhs(Math.abs(totals.variance))}
                </td>
                <td
                  className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                    totals.variance >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {totals.variancePct > 0 ? '+' : ''}
                  {totals.variancePct.toFixed(1)}%
                </td>
                <td
                  className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                    getRagStatus(totals.attainmentPct).textColor
                  }`}
                >
                  {totals.attainmentPct.toFixed(1)}%
                </td>
                <td className="py-2.5 px-2" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
