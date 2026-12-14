import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Check, Layers, Plus, Save, Target } from 'lucide-react';
import {
  ClientRevenueRecord,
  FiscalMonth,
  MonthlyAchievement,
  QuarterlyTargets,
  RevenueCategory,
  SalesAppState,
  Segment,
  UserAccount,
} from '../types/sales';
import {
  computeBranchPerformance,
  computeRegionSummary,
  getScopedContext,
} from '../utils/calculations';
import {
  collectContractReminders,
  evaluateContractStatus,
  formatContractDate,
  parseIsoDate,
  toIsoDateString,
} from '../utils/contractReminders';
import {
  CATEGORIES,
  FISCAL_MONTHS,
  fmtLakhs,
  getRagStatus,
  monthlyCategoryTarget,
  monthlyTotalTarget,
  QUARTERS,
  SEGMENTS,
  sumMonthlyAchievement,
} from '../utils/formatters';

interface RevenueTargetsViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
  initialBranchId?: string;
  initialMonth?: FiscalMonth;
  onSaveMonthlyAchievement: (
    branchId: string,
    month: FiscalMonth,
    achievement: MonthlyAchievement
  ) => void;
  onUpdateQuarterlyTargets: (branchId: string, targets: QuarterlyTargets) => void;
  onUpsertClientRevenue: (record: ClientRevenueRecord) => void;
}

type RevenueSubTab = 'monthly' | 'targets' | 'clients';

export const RevenueTargetsView: React.FC<RevenueTargetsViewProps> = ({
  state,
  currentUser,
  initialBranchId,
  initialMonth,
  onSaveMonthlyAchievement,
  onUpdateQuarterlyTargets,
  onUpsertClientRevenue,
}) => {
  const ctx = useMemo(() => getScopedContext(state, currentUser), [state, currentUser]);
  const [subTab, setSubTab] = useState<RevenueSubTab>('monthly');

  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    initialBranchId && ctx.branchIds.includes(initialBranchId)
      ? initialBranchId
      : ctx.branches[0]?.id || ''
  );
  const [selectedMonth, setSelectedMonth] = useState<FiscalMonth>(
    initialMonth || state.activeMonth
  );

  useEffect(() => {
    if (initialBranchId && ctx.branchIds.includes(initialBranchId)) {
      setSelectedBranchId(initialBranchId);
    } else if (!ctx.branchIds.includes(selectedBranchId) && ctx.branches[0]) {
      setSelectedBranchId(ctx.branches[0].id);
    }
  }, [initialBranchId, ctx.branchIds, ctx.branches, selectedBranchId]);

  useEffect(() => {
    if (initialMonth) setSelectedMonth(initialMonth);
  }, [initialMonth]);

  const currentAchieved = state.achieved[selectedBranchId]?.[selectedMonth] || {
    base: 0,
    mmw: 0,
    oneTime: 0,
    newRev: 0,
    mining: 0,
  };

  const [draftAch, setDraftAch] = useState<MonthlyAchievement>(currentAchieved);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDraftAch(
      state.achieved[selectedBranchId]?.[selectedMonth] || {
        base: 0,
        mmw: 0,
        oneTime: 0,
        newRev: 0,
        mining: 0,
      }
    );
  }, [selectedBranchId, selectedMonth, state.achieved]);

  const monthIdx = FISCAL_MONTHS.indexOf(selectedMonth);
  const branchTargets = state.targets[selectedBranchId];
  const monthTargetTotal = monthlyTotalTarget(branchTargets, monthIdx);
  const draftTotal = sumMonthlyAchievement(draftAch);
  const draftPct = monthTargetTotal > 0 ? (draftTotal / monthTargetTotal) * 100 : 0;
  const draftRag = getRagStatus(draftPct);

  const handleSaveAchievement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId) return;
    onSaveMonthlyAchievement(selectedBranchId, selectedMonth, draftAch);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2400);
  };

  // Quarterly Target Editor
  const canEditTargets = currentUser.role !== 'branch_user';
  const [draftTargets, setDraftTargets] = useState<QuarterlyTargets>(
    state.targets[selectedBranchId] || {
      base: [0, 0, 0, 0],
      mmw: [0, 0, 0, 0],
      oneTime: [0, 0, 0, 0],
      newRev: [0, 0, 0, 0],
      mining: [0, 0, 0, 0],
    }
  );
  const [targetSavedToast, setTargetSavedToast] = useState(false);

  useEffect(() => {
    if (state.targets[selectedBranchId]) {
      const src = state.targets[selectedBranchId];
      setDraftTargets({
        base: [...src.base] as [number, number, number, number],
        mmw: [...src.mmw] as [number, number, number, number],
        oneTime: [...src.oneTime] as [number, number, number, number],
        newRev: [...src.newRev] as [number, number, number, number],
        mining: [...src.mining] as [number, number, number, number],
      });
    }
  }, [selectedBranchId, state.targets]);

  const handleTargetCellChange = (
    cat: RevenueCategory,
    qIndex: number,
    value: string
  ) => {
    const num = Math.max(0, parseFloat(value) || 0);
    setDraftTargets((prev) => {
      const next = [...prev[cat]] as [number, number, number, number];
      next[qIndex] = num;
      return { ...prev, [cat]: next };
    });
  };

  const handleSaveTargets = () => {
    onUpdateQuarterlyTargets(selectedBranchId, draftTargets);
    setTargetSavedToast(true);
    setTimeout(() => setTargetSavedToast(false), 2400);
  };

  // Client-wise revenue form
  const defaultContractStart = useMemo(() => toIsoDateString(new Date()), []);
  const defaultContractEnd = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    d.setDate(d.getDate() - 1);
    return toIsoDateString(d);
  }, []);

  const [clientName, setClientName] = useState('');
  const [clientIndustry, setClientIndustry] = useState('E-Commerce & Retail');
  const [clientSegment, setClientSegment] = useState<Segment>('LMD');
  const [clientMonthlyTarget, setClientMonthlyTarget] = useState('15.0');
  const [clientMonthlyAchieved, setClientMonthlyAchieved] = useState('14.2');
  const [clientRenewalMonth, setClientRenewalMonth] = useState<FiscalMonth>('Dec-26');
  const [clientRenewalStatus, setClientRenewalStatus] =
    useState<ClientRevenueRecord['renewalStatus']>('Renewed');
  const [contractStartDate, setContractStartDate] = useState(defaultContractStart);
  const [contractEndDate, setContractEndDate] = useState(defaultContractEnd);
  const [clientFormError, setClientFormError] = useState<string | null>(null);
  const [clientSavedNotice, setClientSavedNotice] = useState<string | null>(null);

  const scopedClients = useMemo(
    () => state.clientRevenues.filter((c) => ctx.branchIds.includes(c.branchId)),
    [state.clientRevenues, ctx.branchIds]
  );

  const scopedContractReminders = useMemo(
    () => collectContractReminders(state, ctx.branchIds),
    [state, ctx.branchIds]
  );

  const draftContractEval = useMemo(
    () => evaluateContractStatus(contractStartDate, contractEndDate),
    [contractStartDate, contractEndDate]
  );

  const handleAddClientRevenue = (e: React.FormEvent) => {
    e.preventDefault();
    setClientFormError(null);
    setClientSavedNotice(null);
    if (!clientName.trim() || !selectedBranchId) return;

    const startDt = parseIsoDate(contractStartDate);
    const endDt = parseIsoDate(contractEndDate);
    if (!startDt || !endDt) {
      setClientFormError('Please select both Contract Start Date and Contract End Date.');
      return;
    }
    if (endDt.getTime() < startDt.getTime()) {
      setClientFormError('Contract End Date cannot be earlier than Contract Start Date.');
      return;
    }

    const branchObj = state.branches.find((b) => b.id === selectedBranchId);
    const derivedStatus: ClientRevenueRecord['renewalStatus'] =
      draftContractEval.status === 'expired'
        ? 'At Risk'
        : draftContractEval.status === 'reminder_due'
        ? 'Due Soon'
        : clientRenewalStatus;

    const newRec: ClientRevenueRecord = {
      id: `cr-${Date.now()}`,
      clientName: clientName.trim(),
      branchId: selectedBranchId,
      regionId: branchObj?.regionId || ctx.regions[0]?.id || '',
      segment: clientSegment,
      industry: clientIndustry.trim() || 'Logistics',
      monthlyTarget: Math.max(0, parseFloat(clientMonthlyTarget) || 0),
      achievedByMonth: {
        [selectedMonth]: Math.max(0, parseFloat(clientMonthlyAchieved) || 0),
      },
      renewalDueMonth: clientRenewalMonth,
      renewalStatus: derivedStatus,
      accountOwner: currentUser.fullName,
      contractStartDate,
      contractEndDate,
    };
    onUpsertClientRevenue(newRec);
    setClientSavedNotice(
      draftContractEval.triggerDateIso
        ? `Added ${newRec.clientName}. Reminder scheduled for ${formatContractDate(draftContractEval.triggerDateIso)} (1 month 15 days before expiry).`
        : `Added ${newRec.clientName}.`
    );
    setClientName('');
  };

  // Quarterly rollup for selected branch
  const quarterlySummary = useMemo(() => {
    const bt = state.targets[selectedBranchId];
    const achMap = state.achieved[selectedBranchId];
    return [0, 1, 2, 3].map((qi) => {
      const months = FISCAL_MONTHS.slice(qi * 3, qi * 3 + 3);
      const target = CATEGORIES.reduce((s, c) => s + (bt?.[c.key]?.[qi] || 0), 0);
      const achieved = months.reduce(
        (s, m) => s + (achMap?.[m] ? sumMonthlyAchievement(achMap[m]) : 0),
        0
      );
      const pct = target > 0 ? (achieved / target) * 100 : 0;
      return {
        quarter: QUARTERS[qi],
        target,
        achieved,
        gap: Math.max(0, target - achieved),
        pct,
      };
    });
  }, [selectedBranchId, state.targets, state.achieved]);

  const regionPerformanceRows = useMemo(
    () => ctx.regions.map((r) => computeRegionSummary(state, r, selectedMonth)),
    [ctx.regions, state, selectedMonth]
  );

  const branchPerformanceRows = useMemo(
    () => ctx.branches.map((b) => computeBranchPerformance(state, b, selectedMonth)),
    [ctx.branches, state, selectedMonth]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
            Revenue &amp; Target Management
          </h1>
          <p className="text-sm text-[#5A6B82] mt-0.5">
            Update monthly &amp; client revenue figures, monitor quarterly rollups, and calibrate
            targets (₹ Lakhs).
          </p>
        </div>

        {/* Sub-view switcher */}
        <div className="inline-flex bg-white border border-[#DDE3EC] rounded-lg p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('monthly')}
            className={`min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'monthly'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Revenue Update
          </button>
          <button
            type="button"
            onClick={() => setSubTab('targets')}
            className={`min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'targets'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Target Achievement
          </button>
          <button
            type="button"
            onClick={() => setSubTab('clients')}
            className={`min-h-[38px] px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'clients'
                ? 'bg-[#10233F] text-white'
                : 'text-[#5A6B82] hover:text-[#10233F]'
            }`}
          >
            Client Revenue &amp; Renewals
          </button>
        </div>
      </div>

      {/* Shared Branch & Month Selector */}
      <div className="bg-white border border-[#DDE3EC] rounded-xl p-4 flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs font-medium text-[#5A6B82] mb-1">Active Branch</label>
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F] font-medium focus:outline-none focus:border-[#2E8B84]"
          >
            {ctx.branches.map((b) => {
              const reg = state.regions.find((r) => r.id === b.regionId)?.name;
              return (
                <option key={b.id} value={b.id}>
                  {b.name} ({reg})
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex-1 min-w-[160px]">
          <label className="block text-xs font-medium text-[#5A6B82] mb-1">Fiscal Month</label>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value as FiscalMonth)}
            className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F] font-mono font-medium focus:outline-none focus:border-[#2E8B84]"
          >
            {FISCAL_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-6 px-2">
          <div>
            <p className="text-xs text-[#5A6B82]">Month Target</p>
            <p className="font-mono tabular-nums text-base font-semibold text-[#10233F]">
              {fmtLakhs(monthTargetTotal)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5A6B82]">Current Achieved</p>
            <p className="font-mono tabular-nums text-base font-semibold text-[#2E8B84]">
              {fmtLakhs(draftTotal)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5A6B82]">Status</p>
            <p className={`font-mono tabular-nums text-sm font-semibold ${draftRag.textColor}`}>
              {draftPct.toFixed(1)}% · {draftRag.shortLabel}
            </p>
          </div>
        </div>
      </div>

      {subTab === 'monthly' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Monthly Category Entry Form */}
          <form
            onSubmit={handleSaveAchievement}
            className="xl:col-span-5 bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EEF2F6]">
              <div>
                <h2 className="text-base font-semibold text-[#10233F]">
                  Update Monthly Revenue ({selectedMonth})
                </h2>
                <p className="text-xs text-[#5A6B82]">
                  Values in ₹ Lakhs · Compared against {selectedMonth} category quota
                </p>
              </div>
              <Layers className="w-4 h-4 text-[#2E8B84]" />
            </div>

            <div className="space-y-3">
              {CATEGORIES.map((cat) => {
                const catTarget = monthlyCategoryTarget(branchTargets, cat.key, monthIdx);
                const val = draftAch[cat.key];
                const catPct = catTarget > 0 ? (val / catTarget) * 100 : 0;
                return (
                  <div key={cat.key} className="grid grid-cols-12 items-center gap-3">
                    <div className="col-span-7">
                      <label
                        htmlFor={`rev-${cat.key}`}
                        className="block text-sm font-medium text-[#10233F]"
                      >
                        {cat.label}
                      </label>
                      <p className="text-xs text-[#6B7C93] font-mono tabular-nums">
                        Target: {fmtLakhs(catTarget)} ({catPct.toFixed(0)}%)
                      </p>
                    </div>
                    <div className="col-span-5">
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#6B7C93] font-mono">
                          ₹L
                        </span>
                        <input
                          id={`rev-${cat.key}`}
                          type="number"
                          step="0.01"
                          min="0"
                          value={val}
                          onChange={(e) =>
                            setDraftAch((prev) => ({
                              ...prev,
                              [cat.key]: Math.max(0, parseFloat(e.target.value) || 0),
                            }))
                          }
                          className="w-full min-h-[42px] pl-8 pr-3 py-1.5 text-right font-mono tabular-nums text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2E8B84] focus:bg-white"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[#EEF2F6] flex items-center justify-between">
              <div>
                <p className="text-xs text-[#5A6B82]">Total {selectedMonth} Revenue</p>
                <p className="font-mono tabular-nums text-lg font-bold text-[#10233F]">
                  {fmtLakhs(draftTotal)}{' '}
                  <span className={`text-xs font-semibold ${draftRag.textColor}`}>
                    ({draftPct.toFixed(1)}%)
                  </span>
                </p>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg flex items-center gap-2 cursor-pointer"
              >
                {savedToast ? <Check className="w-4 h-4 text-[#5EEAD4]" /> : <Save className="w-4 h-4" />}
                <span>{savedToast ? 'Saved' : 'Save Revenue'}</span>
              </button>
            </div>
          </form>

          {/* Monthly & Quarterly Ledger */}
          <div className="xl:col-span-7 space-y-6">
            <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
              <h2 className="text-base font-semibold text-[#10233F] mb-3">
                Quarterly &amp; Yearly Revenue Rollup
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                      <th className="py-2 text-left font-semibold">Quarter</th>
                      <th className="py-2 text-right font-semibold">Target</th>
                      <th className="py-2 text-right font-semibold">Achieved</th>
                      <th className="py-2 text-right font-semibold">Gap</th>
                      <th className="py-2 text-right font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {quarterlySummary.map((q) => {
                      const st = getRagStatus(q.pct);
                      return (
                        <tr key={q.quarter}>
                          <td className="py-2.5 font-medium text-[#10233F]">{q.quarter}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#33465E]">
                            {fmtLakhs(q.target)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums font-medium text-[#10233F]">
                            {fmtLakhs(q.achieved)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#5A6B82]">
                            {fmtLakhs(q.gap)}
                          </td>
                          <td className={`py-2.5 text-right font-mono text-xs font-semibold ${st.textColor}`}>
                            {q.pct.toFixed(1)}% · {st.shortLabel}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-[#F8FAFC] font-semibold">
                      <td className="py-2.5 text-[#10233F]">Full Year FY 2026-27</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        {fmtLakhs(quarterlySummary.reduce((s, q) => s + q.target, 0))}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#2E8B84]">
                        {fmtLakhs(quarterlySummary.reduce((s, q) => s + q.achieved, 0))}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        {fmtLakhs(quarterlySummary.reduce((s, q) => s + q.gap, 0))}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs text-[#10233F]">
                        {(
                          (quarterlySummary.reduce((s, q) => s + q.achieved, 0) /
                            Math.max(
                              1,
                              quarterlySummary.reduce((s, q) => s + q.target, 0)
                            )) *
                          100
                        ).toFixed(1)}
                        % YTD
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
              <h2 className="text-base font-semibold text-[#10233F] mb-3">
                12-Month Branch Schedule (Click row to edit month)
              </h2>
              <div className="overflow-x-auto thin-scroll max-h-72">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-[#DDE3EC] text-[#5A6B82] uppercase">
                      <th className="py-2 text-left font-semibold">Month</th>
                      <th className="py-2 text-right font-semibold">Target</th>
                      <th className="py-2 text-right font-semibold">Achieved</th>
                      <th className="py-2 text-right font-semibold">Ach %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {FISCAL_MONTHS.map((m, idx) => {
                      const tgt = monthlyTotalTarget(branchTargets, idx);
                      const ach = state.achieved[selectedBranchId]?.[m]
                        ? sumMonthlyAchievement(state.achieved[selectedBranchId][m])
                        : 0;
                      const pct = tgt > 0 ? (ach / tgt) * 100 : 0;
                      const st = getRagStatus(pct);
                      return (
                        <tr
                          key={m}
                          onClick={() => setSelectedMonth(m)}
                          className={`cursor-pointer hover:bg-[#F3F5F7] ${
                            m === selectedMonth ? 'bg-[#EBF4F3]' : ''
                          }`}
                        >
                          <td className="py-2 font-mono font-medium text-[#10233F]">{m}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-[#33465E]">
                            {fmtLakhs(tgt)}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                            {fmtLakhs(ach)}
                          </td>
                          <td className={`py-2 text-right font-mono tabular-nums font-semibold ${ach > 0 ? st.textColor : 'text-[#94A3B8]'}`}>
                            {ach > 0 ? `${pct.toFixed(1)}%` : 'Pending'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {subTab === 'targets' && (
        <div className="space-y-6">
          {/* Region & Branch Target vs Achievement Table */}
          <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#10233F]">
                  Target Management — Region &amp; Branch Attainment ({selectedMonth})
                </h2>
                <p className="text-xs text-[#5A6B82]">
                  Green = Above Target (≥100%) · Amber = 80%–99% · Red = Below 80%
                </p>
              </div>
              <Target className="w-4 h-4 text-[#2E8B84] hidden sm:block" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                    <th className="py-2 text-left font-semibold">Region / Branch</th>
                    <th className="py-2 text-right font-semibold">Target</th>
                    <th className="py-2 text-right font-semibold">Achievement</th>
                    <th className="py-2 text-right font-semibold">Gap</th>
                    <th className="py-2 text-right font-semibold">Indicator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {regionPerformanceRows.map((r) => {
                    const st = getRagStatus(r.monthlyPct);
                    return (
                      <tr key={r.regionId} className="bg-[#F8FAFC] font-medium">
                        <td className="py-2.5 text-[#10233F]">
                          {r.regionName} Region (All Branches)
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">
                          {fmtLakhs(r.monthlyTarget)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#2E8B84]">
                          {fmtLakhs(r.monthlyAchieved)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">
                          {fmtLakhs(r.monthlyGap)}
                        </td>
                        <td className="py-2.5 text-right">
                          <span className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold ${st.textColor}`}>
                            <span className={`w-2 h-2 rounded-sm ${st.dotColor}`} />
                            {r.monthlyPct.toFixed(2)}% · {st.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {branchPerformanceRows.map((b) => {
                    const st = getRagStatus(b.monthlyPct);
                    return (
                      <tr key={b.branchId} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 pl-4 text-[#33465E]">
                          {b.branchName} · <span className="text-xs text-[#6B7C93]">{b.regionName}</span>
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#33465E]">
                          {fmtLakhs(b.monthlyTarget)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#10233F]">
                          {fmtLakhs(b.monthlyAchieved)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#5A6B82]">
                          {fmtLakhs(b.monthlyGap)}
                        </td>
                        <td className="py-2.5 text-right">
                          <span className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold ${st.textColor}`}>
                            <span className={`w-2 h-2 rounded-sm ${st.dotColor}`} />
                            {b.monthlyPct.toFixed(1)}% · {st.shortLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Quarterly Target Setup Matrix */}
          <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#10233F]">
                  Quarterly Target Allocation (₹ Lakhs) —{' '}
                  {state.branches.find((b) => b.id === selectedBranchId)?.name}
                </h2>
                <p className="text-xs text-[#5A6B82]">
                  {canEditTargets
                    ? 'Edit Q1–Q4 category quotas and save to update monthly branch targets.'
                    : 'Read-only view for Employees. Company Admin or Regional Manager updates targets.'}
                </p>
              </div>
              {canEditTargets && (
                <button
                  type="button"
                  onClick={handleSaveTargets}
                  className="min-h-[42px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg flex items-center gap-2 cursor-pointer self-start"
                >
                  {targetSavedToast ? (
                    <Check className="w-4 h-4 text-[#5EEAD4]" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{targetSavedToast ? 'Targets Updated' : 'Save Branch Targets'}</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                    <th className="py-2 text-left font-semibold">Revenue Stream</th>
                    {QUARTERS.map((q) => (
                      <th key={q} className="py-2 text-right font-semibold">
                        {q}
                      </th>
                    ))}
                    <th className="py-2 text-right font-semibold">Annual FY26-27</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {CATEGORIES.map((cat) => {
                    const row = draftTargets[cat.key];
                    const annual = row.reduce((a, b) => a + b, 0);
                    return (
                      <tr key={cat.key}>
                        <td className="py-2.5 font-medium text-[#10233F]">{cat.label}</td>
                        {[0, 1, 2, 3].map((qi) => (
                          <td key={qi} className="py-2 pl-3 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!canEditTargets}
                              value={row[qi]}
                              onChange={(e) =>
                                handleTargetCellChange(cat.key, qi, e.target.value)
                              }
                              className="w-24 min-h-[38px] px-2.5 py-1 text-right font-mono tabular-nums text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-md disabled:opacity-70 focus:outline-none focus:border-[#2E8B84] focus:bg-white"
                            />
                          </td>
                        ))}
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                          {fmtLakhs(annual)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {subTab === 'clients' && (
        <div className="space-y-6">
          {scopedContractReminders.length > 0 && (
            <section
              aria-label="Contract Expiry Reminders"
              className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2 text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                  <h2 className="text-sm font-semibold">
                    Agreement Expiry Reminders ({scopedContractReminders.length}) · 1 Month 15 Days
                    Notice
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#B45309]">
                  Auto-triggered 1M 15D prior to contract end date
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {scopedContractReminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="bg-white border border-[#FDE68A] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#10233F] truncate">{rem.clientName}</p>
                      <p className="text-[#5A6B82]">
                        {rem.branchName} · Ends{' '}
                        <span className="font-mono text-[#10233F]">
                          {formatContractDate(rem.contractEndDate)}
                        </span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono font-semibold ${
                          rem.status === 'expired' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      >
                        {rem.status === 'expired'
                          ? `Expired ${Math.abs(rem.daysRemaining)}d ago`
                          : rem.daysRemaining === 0
                          ? 'Expires today'
                          : `${rem.daysRemaining}d left`}
                      </p>
                      <p className="text-[11px] text-[#6B7C93]">Owner: {rem.ownerName}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <form
              onSubmit={handleAddClientRevenue}
              className="xl:col-span-4 bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-base font-semibold text-[#10233F]">
                  Add Client Revenue Account
                </h2>
                <Plus className="w-4 h-4 text-[#2E8B84]" />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">Client Name</label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. BigBasket Dark Stores"
                  className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2E8B84]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">Segment</label>
                  <select
                    value={clientSegment}
                    onChange={(e) => setClientSegment(e.target.value as Segment)}
                    className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  >
                    {SEGMENTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">Industry</label>
                  <input
                    type="text"
                    value={clientIndustry}
                    onChange={(e) => setClientIndustry(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">
                    Monthly Target (₹L)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={clientMonthlyTarget}
                    onChange={(e) => setClientMonthlyTarget(e.target.value)}
                    className="w-full min-h-[42px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">
                    {selectedMonth} Rev (₹L)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={clientMonthlyAchieved}
                    onChange={(e) => setClientMonthlyAchieved(e.target.value)}
                    className="w-full min-h-[42px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">
                    Contract Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={contractStartDate}
                    onChange={(e) => setContractStartDate(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2E8B84]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">
                    Contract End Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={contractStartDate || undefined}
                    value={contractEndDate}
                    onChange={(e) => setContractEndDate(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2E8B84]"
                  />
                </div>
              </div>

              {draftContractEval.triggerDateIso && (
                <div className="bg-[#F8FAFC] border border-[#DDE3EC] rounded-lg px-3 py-2 flex items-start gap-2 text-[11px] text-[#33465E]">
                  <Calendar className="w-3.5 h-3.5 text-[#2E8B84] shrink-0 mt-0.5" />
                  <span>
                    Renewal alert activates on{' '}
                    <span className="font-mono font-semibold text-[#10233F]">
                      {formatContractDate(draftContractEval.triggerDateIso)}
                    </span>{' '}
                    (1 month 15 days before expiry).
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">
                    Renewal Due Month
                  </label>
                  <select
                    value={clientRenewalMonth}
                    onChange={(e) => setClientRenewalMonth(e.target.value as FiscalMonth)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  >
                    {FISCAL_MONTHS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1">
                    Renewal Status
                  </label>
                  <select
                    value={clientRenewalStatus}
                    onChange={(e) =>
                      setClientRenewalStatus(e.target.value as ClientRevenueRecord['renewalStatus'])
                    }
                    className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  >
                    <option value="Renewed">Renewed</option>
                    <option value="Due Soon">Due Soon</option>
                    <option value="At Risk">At Risk</option>
                  </select>
                </div>
              </div>

              {clientFormError && (
                <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                  {clientFormError}
                </p>
              )}
              {clientSavedNotice && (
                <p className="text-xs text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-lg px-3 py-2">
                  {clientSavedNotice}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                Add Client Revenue Record
              </button>
            </form>

            <section className="xl:col-span-8 bg-white border border-[#DDE3EC] rounded-xl p-5">
              <h2 className="text-base font-semibold text-[#10233F] mb-3">
                Client-Wise Revenue &amp; Renewal Register ({selectedMonth})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                      <th className="py-2 text-left font-semibold">Client &amp; Industry</th>
                      <th className="py-2 text-left font-semibold">Contract Term</th>
                      <th className="py-2 text-right font-semibold">Target</th>
                      <th className="py-2 text-right font-semibold">{selectedMonth}</th>
                      <th className="py-2 text-right font-semibold">Renewal &amp; Alert</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {scopedClients.map((c) => {
                      const branchName =
                        state.branches.find((b) => b.id === c.branchId)?.name || c.branchId;
                      const monthVal = c.achievedByMonth[selectedMonth] || 0;
                      const pct = c.monthlyTarget > 0 ? (monthVal / c.monthlyTarget) * 100 : 0;
                      const rag = getRagStatus(pct);
                      const contractEval = evaluateContractStatus(
                        c.contractStartDate,
                        c.contractEndDate
                      );
                      const renColor =
                        contractEval.status === 'expired'
                          ? 'text-[#B91C1C]'
                          : contractEval.status === 'reminder_due'
                          ? 'text-[#B45309]'
                          : c.renewalStatus === 'Renewed'
                          ? 'text-[#15803D]'
                          : c.renewalStatus === 'Due Soon'
                          ? 'text-[#B45309]'
                          : 'text-[#B91C1C]';
                      return (
                        <tr key={c.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-[#10233F]">{c.clientName}</p>
                            <p className="text-xs text-[#6B7C93]">
                              {branchName} · <span className="font-mono">{c.segment}</span> ·{' '}
                              {c.industry} · {c.accountOwner}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 text-xs text-[#33465E]">
                            {c.contractStartDate && c.contractEndDate ? (
                              <div>
                                <p className="font-mono text-[#10233F]">
                                  {formatContractDate(c.contractStartDate)} →{' '}
                                  {formatContractDate(c.contractEndDate)}
                                </p>
                                <p className="text-[11px] text-[#6B7C93]">
                                  {contractEval.summary}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[#6B7C93]">Not recorded</span>
                            )}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#33465E]">
                            {fmtLakhs(c.monthlyTarget)}
                          </td>
                          <td className="py-2.5 text-right">
                            <p className="font-mono tabular-nums font-semibold text-[#10233F]">
                              {fmtLakhs(monthVal)}
                            </p>
                            <p className={`text-[11px] font-mono ${rag.textColor}`}>
                              {pct.toFixed(1)}%
                            </p>
                          </td>
                          <td className="py-2.5 text-right">
                            <p className={`text-xs font-semibold ${renColor}`}>
                              {contractEval.status === 'expired'
                                ? 'Expired'
                                : contractEval.status === 'reminder_due'
                                ? 'Reminder Active'
                                : c.renewalStatus}
                            </p>
                            <p className="text-[11px] text-[#6B7C93] font-mono">
                              {c.contractEndDate
                                ? `End ${formatContractDate(c.contractEndDate)}`
                                : `Due ${c.renewalDueMonth}`}
                            </p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
