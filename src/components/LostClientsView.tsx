import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  FiscalMonth,
  LostClientRecord,
  SalesAppState,
  Segment,
  UserAccount,
} from '../types/sales';
import { getScopedContext } from '../utils/calculations';
import {
  COMPETITORS,
  FISCAL_MONTHS,
  fmtInrExact,
  LOST_REASONS,
  SEGMENTS,
} from '../utils/formatters';

interface LostClientsViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
  onSaveLostClient: (record: LostClientRecord, isEdit: boolean) => void;
  onDeleteLostClient: (id: number) => void;
}

export const LostClientsView: React.FC<LostClientsViewProps> = ({
  state,
  currentUser,
  onSaveLostClient,
  onDeleteLostClient,
}) => {
  const ctx = useMemo(() => getScopedContext(state, currentUser), [state, currentUser]);

  const [editId, setEditId] = useState<number | null>(null);
  const [branchId, setBranchId] = useState<string>(ctx.branches[0]?.id || '');

  useEffect(() => {
    if (!ctx.branchIds.includes(branchId) && ctx.branches[0]) {
      setBranchId(ctx.branches[0].id);
    }
  }, [ctx.branchIds, ctx.branches, branchId]);
  const [segment, setSegment] = useState<Segment>('LMD');
  const [clientName, setClientName] = useState('');
  const [particulars, setParticulars] = useState('');
  const [industry, setIndustry] = useState('E-Commerce Logistics');
  const [monthlyBilling, setMonthlyBilling] = useState('');
  const [month, setMonth] = useState<FiscalMonth>(state.activeMonth);
  const [dateLost, setDateLost] = useState('2026-06-20');
  const [billedTillClose, setBilledTillClose] = useState('');
  const [competitorName, setCompetitorName] = useState(COMPETITORS[0]);
  const [reasonForLoss, setReasonForLoss] = useState(LOST_REASONS[0]);
  const [remark, setRemark] = useState('');
  const [recoveryActionPlan, setRecoveryActionPlan] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const monthlyNum = Math.max(0, Number(monthlyBilling) || 0);
  const billedNum = Math.max(0, Number(billedTillClose) || 0);
  const draftProjectedFY = monthlyNum * 12;
  const draftAnnualLoss = Math.max(0, draftProjectedFY - billedNum);

  const scopedLost = useMemo(() => {
    return state.lostClients
      .filter((l) => ctx.branchIds.includes(l.branchId))
      .filter((l) => regionFilter === 'ALL' || l.regionId === regionFilter)
      .filter((l) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          l.clientName.toLowerCase().includes(q) ||
          l.industry.toLowerCase().includes(q) ||
          l.competitorName.toLowerCase().includes(q) ||
          l.reasonForLoss.toLowerCase().includes(q)
        );
      });
  }, [state.lostClients, ctx.branchIds, regionFilter, searchQuery]);

  const analytics = useMemo(() => {
    const totalMonthly = scopedLost.reduce((s, l) => s + l.monthlyBilling, 0);
    const totalAnnual = scopedLost.reduce((s, l) => s + l.annualLoss, 0);

    const byRegion: Record<string, number> = {};
    const byReason: Record<string, number> = {};
    scopedLost.forEach((l) => {
      const regName = state.regions.find((r) => r.id === l.regionId)?.name || 'Other';
      byRegion[regName] = (byRegion[regName] || 0) + l.annualLoss;
      byReason[l.reasonForLoss] = (byReason[l.reasonForLoss] || 0) + l.annualLoss;
    });

    const regionBreakdown = Object.entries(byRegion)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);

    const reasonBreakdown = Object.entries(byReason)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalMonthly,
      totalAnnual,
      count: scopedLost.length,
      regionBreakdown,
      reasonBreakdown,
    };
  }, [scopedLost, state.regions]);

  const resetForm = () => {
    setEditId(null);
    setClientName('');
    setParticulars('');
    setMonthlyBilling('');
    setBilledTillClose('');
    setRemark('');
    setRecoveryActionPlan('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || monthlyNum <= 0) return;
    const branchObj = state.branches.find((b) => b.id === branchId);
    const record: LostClientRecord = {
      id: editId ?? Date.now(),
      branchId,
      regionId: branchObj?.regionId || ctx.regions[0]?.id || '',
      segment,
      clientName: clientName.trim(),
      particulars: particulars.trim() || clientName.trim(),
      industry: industry.trim() || 'Logistics',
      monthlyBilling: monthlyNum,
      projectedFY: draftProjectedFY,
      month,
      dateLost,
      billedTillClose: billedNum,
      annualLoss: draftAnnualLoss,
      competitorName,
      reasonForLoss,
      remark: remark.trim() || reasonForLoss,
      recoveryActionPlan: recoveryActionPlan.trim() || 'Schedule commercial review with decision maker',
      createdBy: currentUser.fullName,
    };
    onSaveLostClient(record, editId !== null);
    resetForm();
  };

  const startEdit = (item: LostClientRecord) => {
    setEditId(item.id);
    setBranchId(item.branchId);
    setSegment(item.segment);
    setClientName(item.clientName);
    setParticulars(item.particulars);
    setIndustry(item.industry);
    setMonthlyBilling(String(item.monthlyBilling));
    setMonth(item.month);
    setDateLost(item.dateLost);
    setBilledTillClose(String(item.billedTillClose));
    setCompetitorName(item.competitorName);
    setReasonForLoss(item.reasonForLoss);
    setRemark(item.remark);
    setRecoveryActionPlan(item.recoveryActionPlan);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
          Lost Client Tracker &amp; Win-Back Register
        </h1>
        <p className="text-sm text-[#5A6B82] mt-0.5">
          Monitor monthly revenue lost, competitor displacement (Delhivery, Blue Dart, etc.), root
          causes &amp; recovery plans.
        </p>
      </div>

      {/* Lost Client KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Total Annualized Loss (FY 26-27)</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#B91C1C] mt-1">
            {fmtInrExact(analytics.totalAnnual)}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">
            Monthly recurring loss: <span className="font-mono">{fmtInrExact(analytics.totalMonthly)}</span>
          </p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Lost Clients Count</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F] mt-1">
            {analytics.count} Accounts
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">
            Top cause: {analytics.reasonBreakdown[0]?.name || 'None'}
          </p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Highest Impact Region</p>
          <p className="text-xl font-bold text-[#10233F] mt-1">
            {analytics.regionBreakdown[0]?.name || '—'}
          </p>
          <p className="text-xs text-[#6B7C93] font-mono mt-1">
            {analytics.regionBreakdown[0]
              ? `${fmtInrExact(analytics.regionBreakdown[0].amount)} annual impact`
              : 'No lost accounts'}
          </p>
        </div>
      </div>

      {/* Region-wise & Reason-wise Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#10233F] uppercase tracking-wider mb-3">
            Region-Wise Lost Revenue Impact
          </h2>
          <div className="space-y-3">
            {analytics.regionBreakdown.length === 0 ? (
              <p className="text-xs text-[#6B7C93]">No lost client records in scope.</p>
            ) : (
              analytics.regionBreakdown.map((item) => {
                const share =
                  analytics.totalAnnual > 0 ? (item.amount / analytics.totalAnnual) * 100 : 0;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#10233F]">{item.name} Region</span>
                      <span className="font-mono tabular-nums text-[#B91C1C] font-semibold">
                        {fmtInrExact(item.amount)} ({share.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div className="h-full bg-[#C0524A]" style={{ width: `${share}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#10233F] uppercase tracking-wider mb-3">
            Attrition Root-Cause Analysis
          </h2>
          <div className="space-y-3">
            {analytics.reasonBreakdown.length === 0 ? (
              <p className="text-xs text-[#6B7C93]">No attrition reasons logged yet.</p>
            ) : (
              analytics.reasonBreakdown.map((item) => {
                const share =
                  analytics.totalAnnual > 0 ? (item.amount / analytics.totalAnnual) * 100 : 0;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#10233F]">{item.name}</span>
                      <span className="font-mono tabular-nums text-[#33465E] font-medium">
                        {fmtInrExact(item.amount)} ({share.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div className="h-full bg-[#D97706]" style={{ width: `${share}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Entry Form + Lost Client Register */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-4 bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
            <h2 className="text-base font-semibold text-[#10233F]">
              {editId !== null ? 'Edit Lost Client' : 'Add Lost Client'}
            </h2>
            <AlertCircle className="w-4 h-4 text-[#C0524A]" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">Branch</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full min-h-[42px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {ctx.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">Segment</label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value as Segment)}
                className="w-full min-h-[42px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {SEGMENTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#33465E] mb-1">Client Name *</label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="e.g. ABC Technologies"
              className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">Industry</label>
              <input
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g. E-Commerce"
                className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Site / Particulars
              </label>
              <input
                type="text"
                value={particulars}
                onChange={(e) => setParticulars(e.target.value)}
                placeholder="Hub / Unit name"
                className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Monthly Rev Lost (₹) *
              </label>
              <input
                type="number"
                required
                min="1"
                value={monthlyBilling}
                onChange={(e) => setMonthlyBilling(e.target.value)}
                placeholder="250000"
                className="w-full min-h-[42px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Billed Till Close (₹)
              </label>
              <input
                type="number"
                min="0"
                value={billedTillClose}
                onChange={(e) => setBilledTillClose(e.target.value)}
                placeholder="750000"
                className="w-full min-h-[42px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-[#991B1B] font-medium">Auto Annual Loss (12m − Billed)</span>
            <span className="font-mono tabular-nums font-bold text-[#B91C1C]">
              {fmtInrExact(draftAnnualLoss)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Moved To Competitor
              </label>
              <select
                value={competitorName}
                onChange={(e) => setCompetitorName(e.target.value)}
                className="w-full min-h-[42px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {COMPETITORS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Reason For Loss
              </label>
              <select
                value={reasonForLoss}
                onChange={(e) => setReasonForLoss(e.target.value)}
                className="w-full min-h-[42px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {LOST_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">Fiscal Month</label>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value as FiscalMonth)}
                className="w-full min-h-[42px] px-2.5 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {FISCAL_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">Date Lost</label>
              <input
                type="date"
                value={dateLost}
                onChange={(e) => setDateLost(e.target.value)}
                className="w-full min-h-[42px] px-2.5 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#33465E] mb-1">
              Recovery Action Plan
            </label>
            <textarea
              rows={2}
              value={recoveryActionPlan}
              onChange={(e) => setRecoveryActionPlan(e.target.value)}
              placeholder="Steps, pricing slab revision, or executive outreach to win back..."
              className="w-full p-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div className="flex gap-2">
            {editId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="flex-1 min-h-[44px] border border-[#CBD5E1] text-[#33465E] text-sm font-medium rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="flex-1 min-h-[44px] bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{editId !== null ? 'Save Changes' : 'Log Lost Client'}</span>
            </button>
          </div>
        </form>

        <section className="xl:col-span-8 bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#EEF2F6]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B7C93] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search client, Delhivery, pricing, industry..."
                className="w-full min-h-[40px] pl-9 pr-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2E8B84]"
              />
            </div>

            {ctx.regions.length > 1 && (
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                <option value="ALL">All Regions</option>
                {ctx.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="divide-y divide-[#EEF2F6] flex-1">
            {scopedLost.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#5A6B82]">
                No lost clients match your filter.
              </div>
            ) : (
              scopedLost.map((item) => {
                const branchName =
                  state.branches.find((b) => b.id === item.branchId)?.name || item.branchId;
                const regName =
                  state.regions.find((r) => r.id === item.regionId)?.name || 'Region';
                return (
                  <div key={item.id} className="py-4 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#10233F]">
                          {item.clientName}{' '}
                          <span className="text-xs font-normal text-[#5A6B82]">
                            · {item.particulars}
                          </span>
                        </p>
                        <p className="text-xs text-[#6B7C93]">
                          {regName} ({branchName}) · {item.industry} · Seg{' '}
                          <span className="font-mono font-medium">{item.segment}</span> · Lost{' '}
                          <span className="font-mono">{item.month}</span>
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <p className="font-mono tabular-nums text-sm font-bold text-[#B91C1C]">
                          {fmtInrExact(item.monthlyBilling)} / mo
                        </p>
                        <p className="font-mono tabular-nums text-xs text-[#5A6B82]">
                          Annual Loss: {fmtInrExact(item.annualLoss)}
                        </p>
                      </div>
                    </div>

                    <div className="text-xs text-[#33465E] flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        <strong className="text-[#10233F]">Moved To:</strong> {item.competitorName}
                      </span>
                      <span>
                        <strong className="text-[#10233F]">Reason:</strong> {item.reasonForLoss}
                      </span>
                      <span>
                        <strong className="text-[#10233F]">Billed Till Close:</strong>{' '}
                        <span className="font-mono">{fmtInrExact(item.billedTillClose)}</span>
                      </span>
                    </div>

                    <p className="text-xs text-[#2E8B84] bg-[#F0FDFA] border border-[#CCFBF1] rounded-md px-2.5 py-1.5">
                      <span className="font-semibold text-[#0F766E]">Recovery Plan:</span>{' '}
                      {item.recoveryActionPlan}
                    </p>

                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="text-xs font-medium text-[#33465E] hover:text-[#10233F] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {confirmDeleteId === item.id ? (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteLostClient(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="font-semibold text-[#B91C1C] cursor-pointer"
                          >
                            Confirm Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[#5A6B82] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="text-xs font-medium text-[#B91C1C] hover:text-[#991B1B] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
