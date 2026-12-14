import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Trophy, Users } from 'lucide-react';
import type { BranchRecord, FiscalMonth, SalesAppState } from '../types/sales';
import { computeBranchPerformance, computeTeamLeaderboard } from '../utils/calculations';
import { FISCAL_MONTHS, fmtLakhs, getRagStatus } from '../utils/formatters';

interface TeamPerformanceLeaderboardProps {
  state: SalesAppState;
  activeBranches: BranchRecord[];
  activeMonth: FiscalMonth;
  canManageTeams?: boolean;
  onOpenBranchRevenue: (branchId: string, month: FiscalMonth) => void;
  onOpenAdmin?: () => void;
}

type LeaderboardSort = 'attainment' | 'achieved' | 'mom';
type LeaderboardScope = 'all' | 'configured';

export const TeamPerformanceLeaderboard: React.FC<TeamPerformanceLeaderboardProps> = ({
  state,
  activeBranches,
  activeMonth,
  canManageTeams = false,
  onOpenBranchRevenue,
  onOpenAdmin,
}) => {
  const [scope, setScope] = useState<LeaderboardScope>('all');
  const [sortBy, setSortBy] = useState<LeaderboardSort>('attainment');

  const activeMonthIdx = FISCAL_MONTHS.indexOf(activeMonth);
  const prevMonth = activeMonthIdx > 0 ? FISCAL_MONTHS[activeMonthIdx - 1] : null;

  const allTeams = useMemo(
    () =>
      computeTeamLeaderboard(state, activeBranches, activeMonth, {
        includeBranchDesks: true,
      }),
    [state, activeBranches, activeMonth]
  );

  const configuredCount = useMemo(
    () => allTeams.filter((t) => t.isConfiguredTeam).length,
    [allTeams]
  );

  const visibleTeams = useMemo(() => {
    const base = scope === 'configured' ? allTeams.filter((t) => t.isConfiguredTeam) : allTeams;
    const sorted = [...base];
    if (sortBy === 'achieved') {
      sorted.sort((a, b) => b.monthlyAchieved - a.monthlyAchieved || b.monthlyPct - a.monthlyPct);
    } else if (sortBy === 'mom') {
      sorted.sort(
        (a, b) =>
          (b.momDeltaPp ?? Number.NEGATIVE_INFINITY) -
            (a.momDeltaPp ?? Number.NEGATIVE_INFINITY) || b.monthlyPct - a.monthlyPct
      );
    } else {
      sorted.sort((a, b) => b.monthlyPct - a.monthlyPct || b.monthlyAchieved - a.monthlyAchieved);
    }
    return sorted.map((row, idx) => ({ ...row, rank: idx + 1 }));
  }, [allTeams, scope, sortBy]);

  const topBranches = useMemo(() => {
    return activeBranches
      .map((b) => computeBranchPerformance(state, b, activeMonth))
      .sort((a, b) => b.monthlyPct - a.monthlyPct || b.monthlyAchieved - a.monthlyAchieved)
      .slice(0, 3);
  }, [state, activeBranches, activeMonth]);

  const targetMetCount = useMemo(
    () => allTeams.filter((t) => t.monthlyPct >= 100).length,
    [allTeams]
  );

  const topTeam = visibleTeams[0];

  return (
    <section
      aria-label="Team Performance Leaderboard"
      className="bg-white border border-[#DDE3EC] rounded-xl p-5 sm:p-6 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-[#EDF1F5]">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#2E8B84]" />
            <h2 className="text-base sm:text-lg font-semibold text-[#10233F]">
              Team Performance Leaderboard
            </h2>
          </div>
          <p className="text-xs text-[#5A6B82] mt-1">
            {activeMonth} sales team rankings by quota attainment · {targetMetCount} of{' '}
            {allTeams.length} team{allTeams.length === 1 ? '' : 's'} at or above 100% target
            {topBranches[0]
              ? ` · Top branch: ${topBranches[0].branchName} (${topBranches[0].monthlyPct.toFixed(1)}%)`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {configuredCount > 0 && configuredCount < allTeams.length && (
            <div
              role="group"
              aria-label="Filter team scope"
              className="inline-flex items-center gap-1 p-1 bg-[#F3F5F7] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  scope === 'all'
                    ? 'bg-white text-[#10233F] shadow-xs font-semibold'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                All Teams ({allTeams.length})
              </button>
              <button
                type="button"
                onClick={() => setScope('configured')}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  scope === 'configured'
                    ? 'bg-white text-[#10233F] shadow-xs font-semibold'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                Configured ({configuredCount})
              </button>
            </div>
          )}

          <select
            aria-label="Sort team leaderboard"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as LeaderboardSort)}
            className="min-h-[40px] px-3 py-1.5 text-xs font-medium bg-white border border-[#CBD5E1] rounded-lg text-[#10233F] focus:outline-none focus:border-[#2E8B84]"
          >
            <option value="attainment">Rank by Achievement %</option>
            <option value="achieved">Rank by Revenue Achieved</option>
            {prevMonth && <option value="mom">Rank by MoM Improvement ({prevMonth})</option>}
          </select>

          {canManageTeams && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="min-h-[40px] px-3 text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] border border-[#DDE3EC] hover:border-[#2E8B84] rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Manage Teams</span>
            </button>
          )}
        </div>
      </div>

      {/* Top 3 Performing Teams / Branches Spotlight */}
      {visibleTeams.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-4 border-b border-[#EDF1F5]">
          {visibleTeams.slice(0, 3).map((team, idx) => {
            const rag = getRagStatus(team.monthlyPct);
            const rankLabels = ['01 · Top Team', '02 · Runner-Up', '03 · Third Place'];
            const barWidth = Math.min(100, Math.max(0, team.monthlyPct));
            return (
              <button
                key={team.teamId}
                type="button"
                onClick={() => onOpenBranchRevenue(team.branchId, activeMonth)}
                className="text-left p-4 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] hover:border-[#2E8B84] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2E8B84]"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#5A6B82]">
                  <span className="font-mono font-semibold text-[#10233F]">
                    {rankLabels[idx] || `#0${idx + 1}`}
                  </span>
                  <span className="truncate">
                    {team.branchName} · {team.regionName}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#10233F] truncate">
                      {team.teamName}
                    </p>
                    <p className="text-xs text-[#5A6B82] truncate mt-0.5">
                      Lead: {team.leadName}
                    </p>
                  </div>
                  <p className={`font-mono tabular-nums text-xl font-bold shrink-0 ${rag.textColor}`}>
                    {team.monthlyPct.toFixed(1)}%
                  </p>
                </div>

                <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full mt-3 overflow-hidden">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: rag.barColor,
                    }}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5A6B82]">
                  <span>
                    {fmtLakhs(team.monthlyAchieved)} / {fmtLakhs(team.monthlyTarget)}
                  </span>
                  <span className={rag.textColor}>{rag.shortLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Full Ranked Leaderboard Table */}
      {visibleTeams.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <p className="text-sm text-[#5A6B82]">
            No configured sales teams match the current region filter.
          </p>
          {scope === 'configured' && (
            <button
              type="button"
              onClick={() => setScope('all')}
              className="min-h-[40px] px-4 text-xs font-medium bg-[#10233F] text-white rounded-lg cursor-pointer"
            >
              Show All Branch Sales Teams
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase tracking-wider">
                <th className="py-2.5 pr-3 text-left font-semibold w-14">Rank</th>
                <th className="py-2.5 px-2 text-left font-semibold">Sales Team &amp; Lead</th>
                <th className="py-2.5 px-2 text-left font-semibold">Branch · Region</th>
                <th className="py-2.5 px-2 text-right font-semibold">Target</th>
                <th className="py-2.5 px-2 text-right font-semibold">Achieved</th>
                <th className="py-2.5 px-2 text-left font-semibold w-48">Achievement %</th>
                <th className="py-2.5 px-2 text-right font-semibold">MoM Delta</th>
                <th className="py-2.5 px-2 text-right font-semibold">Variance</th>
                <th className="py-2.5 pl-2 text-right font-semibold">Branch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {visibleTeams.map((row) => {
                const rag = getRagStatus(row.monthlyPct);
                const isTopBranch = topBranches[0]?.branchId === row.branchId;
                const isSurplus = row.monthlySurplus > 0;
                const momTone =
                  row.momDeltaPp === null
                    ? 'text-[#6B7C93]'
                    : row.momDeltaPp > 0.05
                    ? 'text-[#15803D]'
                    : row.momDeltaPp < -0.05
                    ? 'text-[#B91C1C]'
                    : 'text-[#5A6B82]';

                return (
                  <tr
                    key={row.teamId}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3 pr-3 font-mono tabular-nums font-semibold text-[#10233F]">
                      #{String(row.rank).padStart(2, '0')}
                    </td>

                    <td className="py-3 px-2">
                      <p className="font-medium text-[#10233F]">{row.teamName}</p>
                      <p className="text-xs text-[#5A6B82]">
                        Lead: {row.leadName} · {row.departmentName}
                      </p>
                    </td>

                    <td className="py-3 px-2">
                      <p className="font-medium text-[#10233F]">
                        {row.branchName}
                        {isTopBranch ? ' · #1 Branch' : ''}
                      </p>
                      <p className="text-xs text-[#6B7C93]">
                        {row.regionName} Region · {row.openDealsCount} open deal
                        {row.openDealsCount === 1 ? '' : 's'}
                      </p>
                    </td>

                    <td className="py-3 px-2 text-right font-mono tabular-nums text-[#33465E]">
                      {fmtLakhs(row.monthlyTarget)}
                    </td>

                    <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                      {fmtLakhs(row.monthlyAchieved)}
                    </td>

                    <td className="py-3 px-2">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-sm ${rag.dotColor}`} />
                          <span
                            className={`font-mono tabular-nums text-xs font-semibold ${rag.textColor}`}
                          >
                            {row.monthlyPct.toFixed(1)}%
                          </span>
                        </span>
                        <span className={`text-[11px] ${rag.textColor}`}>{rag.shortLabel}</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#EDF1F5] rounded-full overflow-hidden">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(0, row.monthlyPct))}%`,
                            backgroundColor: rag.barColor,
                          }}
                        />
                      </div>
                    </td>

                    <td className="py-3 px-2 text-right">
                      {row.momDeltaPp === null ? (
                        <span className="inline-flex items-center justify-end gap-0.5 text-xs font-mono tabular-nums text-[#6B7C93]">
                          <Minus className="w-3 h-3" />
                          <span>Baseline</span>
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center justify-end gap-0.5 text-xs font-mono tabular-nums font-semibold ${momTone}`}
                          title={prevMonth ? `Change vs ${prevMonth}` : undefined}
                        >
                          {row.momDeltaPp > 0.05 ? (
                            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                          ) : row.momDeltaPp < -0.05 ? (
                            <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Minus className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {row.momDeltaPp > 0 ? '+' : ''}
                            {row.momDeltaPp.toFixed(1)} pp
                          </span>
                        </span>
                      )}
                    </td>

                    <td
                      className={`py-3 px-2 text-right font-mono tabular-nums text-xs font-medium ${
                        isSurplus ? 'text-[#15803D]' : 'text-[#5A6B82]'
                      }`}
                    >
                      {isSurplus
                        ? `+${fmtLakhs(row.monthlySurplus)}`
                        : row.monthlyGap > 0
                        ? `-${fmtLakhs(row.monthlyGap)}`
                        : '₹0.00L'}
                    </td>

                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenBranchRevenue(row.branchId, activeMonth)}
                        className="min-h-[34px] px-2.5 text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] hover:bg-[#F0FDFA] rounded-md transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>Inspect</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer takeaway line */}
      {topTeam && topBranches.length > 1 && (
        <div className="pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6B82]">
          <span>
            Top-performing branches in {activeMonth}:{' '}
            <span className="font-medium text-[#10233F]">
              {topBranches
                .map((b, i) => `#${i + 1} ${b.branchName} (${b.monthlyPct.toFixed(1)}%)`)
                .join(' · ')}
            </span>
          </span>
          <span className="font-mono tabular-nums">
            Showing {visibleTeams.length} ranked team{visibleTeams.length === 1 ? '' : 's'}
          </span>
        </div>
      )}
    </section>
  );
};
