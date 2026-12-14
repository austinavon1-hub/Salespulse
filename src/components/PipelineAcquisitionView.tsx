import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  Calendar,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AcquisitionStage,
  FiscalMonth,
  MomAchievedEntry,
  PipelineDeal,
  PipelineType,
  RecurrenceType,
  SalesAppState,
  Segment,
  UserAccount,
} from '../types/sales';
import { getScopedContext } from '../utils/calculations';
import {
  evaluateContractStatus,
  formatContractDate,
  parseIsoDate,
  toIsoDateString,
} from '../utils/contractReminders';
import {
  ACQUISITION_STAGES,
  FISCAL_MONTHS,
  fmtLakhs,
  LEAD_SOURCES,
  SEGMENTS,
  stageProbabilityDefault,
} from '../utils/formatters';
import { buildPipelineConversionModel } from '../utils/winProbability';
import { PipelineCsvImportModal } from './PipelineCsvImportModal';

interface PipelineAcquisitionViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
  onAddPipelineDeals: (deals: PipelineDeal[]) => Promise<void> | void;
  onUpdatePipelineDeal: (deal: PipelineDeal) => void;
  onDeletePipelineDeal: (id: number) => void;
  onAddMomAchieved: (entry: MomAchievedEntry) => void;
}

export const PipelineAcquisitionView: React.FC<PipelineAcquisitionViewProps> = ({
  state,
  currentUser,
  onAddPipelineDeals,
  onUpdatePipelineDeal,
  onDeletePipelineDeal,
  onAddMomAchieved,
}) => {
  const ctx = useMemo(() => getScopedContext(state, currentUser), [state, currentUser]);

  const [editId, setEditId] = useState<number | null>(null);
  const [branchId, setBranchId] = useState<string>(ctx.branches[0]?.id || '');

  useEffect(() => {
    if (!ctx.branchIds.includes(branchId) && ctx.branches[0]) {
      setBranchId(ctx.branches[0].id);
    }
  }, [ctx.branchIds, ctx.branches, branchId]);
  const [clientName, setClientName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [leadSource, setLeadSource] = useState(LEAD_SOURCES[0]);
  const [type, setType] = useState<PipelineType>('NEW');
  const [segment, setSegment] = useState<Segment>('LMD');
  const [recurring, setRecurring] = useState<RecurrenceType>('Recurring');
  const [month, setMonth] = useState<FiscalMonth>(state.activeMonth);
  const [amount, setAmount] = useState('');
  const defaultContractStart = useMemo(() => toIsoDateString(new Date()), []);
  const defaultContractEnd = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    d.setDate(d.getDate() - 1);
    return toIsoDateString(d);
  }, []);

  const [stage, setStage] = useState<AcquisitionStage>('Lead');
  const [probabilityPct, setProbabilityPct] = useState<number>(20);
  const [spreadMode, setSpreadMode] = useState<'single' | 'remaining' | 'fullYear'>('single');
  const [contractStartDate, setContractStartDate] = useState(defaultContractStart);
  const [contractEndDate, setContractEndDate] = useState(defaultContractEnd);

  const [stageFilter, setStageFilter] = useState<'ALL' | AcquisitionStage>('ALL');
  const [sortBy, setSortBy] = useState<'win_prob' | 'expected_value' | 'amount' | 'month'>('win_prob');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [dealFormError, setDealFormError] = useState<string | null>(null);
  const [submittingDeal, setSubmittingDeal] = useState(false);

  // MoM Achieved quick logger
  const [momClient, setMomClient] = useState('');
  const [momMonth, setMomMonth] = useState<FiscalMonth>(state.activeMonth);
  const [momAmount, setMomAmount] = useState('');

  const conversionModel = useMemo(
    () =>
      buildPipelineConversionModel(
        state.pipelineDeals,
        state.momAchieved,
        ctx.branchIds,
        state.branches
      ),
    [state.pipelineDeals, state.momAchieved, ctx.branchIds, state.branches]
  );

  const scoredDeals = useMemo(() => {
    const filtered = state.pipelineDeals
      .filter((p) => ctx.branchIds.includes(p.branchId))
      .filter((p) => stageFilter === 'ALL' || p.stage === stageFilter)
      .map((deal) => ({
        deal,
        prediction: conversionModel.scoreDeal(deal),
      }));

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'win_prob') {
        const aClosed = a.deal.stage === 'Won' || a.deal.stage === 'Lost';
        const bClosed = b.deal.stage === 'Won' || b.deal.stage === 'Lost';
        // Rank open prospects by likely success first, then Won, then Lost
        if (aClosed !== bClosed) return aClosed ? 1 : -1;
        if (aClosed && bClosed && a.deal.stage !== b.deal.stage) {
          return a.deal.stage === 'Won' ? -1 : 1;
        }
        if (b.prediction.winProbability !== a.prediction.winProbability) {
          return b.prediction.winProbability - a.prediction.winProbability;
        }
        return b.prediction.expectedValueLakhs - a.prediction.expectedValueLakhs;
      }
      if (sortBy === 'expected_value') {
        return b.prediction.expectedValueLakhs - a.prediction.expectedValueLakhs;
      }
      if (sortBy === 'amount') {
        return b.deal.amount - a.deal.amount;
      }
      return FISCAL_MONTHS.indexOf(a.deal.month) - FISCAL_MONTHS.indexOf(b.deal.month);
    });

    let prospectRank = 0;
    return sorted.map((item) => {
      const isProspect = item.deal.stage !== 'Won' && item.deal.stage !== 'Lost';
      if (isProspect) prospectRank += 1;
      return {
        ...item,
        prospectRank: isProspect ? prospectRank : null,
      };
    });
  }, [state.pipelineDeals, ctx.branchIds, stageFilter, sortBy, conversionModel]);

  const openAvgWinProb = useMemo(() => {
    const open = scoredDeals.filter(
      (s) => s.deal.stage !== 'Won' && s.deal.stage !== 'Lost'
    );
    if (open.length === 0) return 0;
    return (
      open.reduce((sum, s) => sum + s.prediction.winProbability, 0) / open.length
    );
  }, [scoredDeals]);

  const funnelSummary = useMemo(() => {
    const allScoped = state.pipelineDeals.filter((p) => ctx.branchIds.includes(p.branchId));
    return (['Lead', 'Proposal Shared', 'Negotiation', 'Won'] as AcquisitionStage[]).map((st) => {
      const deals = allScoped.filter((d) => d.stage === st);
      return {
        stage: st,
        count: deals.length,
        value: deals.reduce((s, d) => s + d.amount, 0),
      };
    });
  }, [state.pipelineDeals, ctx.branchIds]);

  const uniqueClients = useMemo(() => {
    const names = new Set(
      state.pipelineDeals
        .filter((p) => ctx.branchIds.includes(p.branchId))
        .map((p) => p.clientName)
    );
    return Array.from(names);
  }, [state.pipelineDeals, ctx.branchIds]);

  const handleStageChange = (newStage: AcquisitionStage) => {
    setStage(newStage);
    setProbabilityPct(stageProbabilityDefault(newStage).pct);
  };

  const resetForm = () => {
    setEditId(null);
    setClientName('');
    setContactPerson('');
    setAmount('');
    setStage('Lead');
    setProbabilityPct(20);
    setSpreadMode('single');
    setContractStartDate(defaultContractStart);
    setContractEndDate(defaultContractEnd);
  };

  const draftContractEval = useMemo(
    () => evaluateContractStatus(contractStartDate, contractEndDate),
    [contractStartDate, contractEndDate]
  );

  const handleSubmitDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setDealFormError(null);
    const numAmt = Math.max(0, Number(amount) || 0);
    if (!clientName.trim() || numAmt <= 0) return;

    const startDt = parseIsoDate(contractStartDate);
    const endDt = parseIsoDate(contractEndDate);
    if (!startDt || !endDt) {
      setDealFormError('Please select both Contract Start Date and Contract End Date.');
      return;
    }
    if (endDt.getTime() < startDt.getTime()) {
      setDealFormError('Contract End Date cannot be earlier than Contract Start Date.');
      return;
    }

    const branchObj = state.branches.find((b) => b.id === branchId);
    const band = probabilityPct >= 70 ? 'High' : probabilityPct >= 40 ? 'Medium' : 'Low';

    if (editId !== null) {
      onUpdatePipelineDeal({
        id: editId,
        branchId,
        regionId: branchObj?.regionId || ctx.regions[0]?.id || '',
        clientName: clientName.trim(),
        contactPerson: contactPerson.trim() || 'Procurement Lead',
        leadSource,
        type,
        segment,
        recurring,
        month,
        amount: numAmt,
        probabilityPct,
        probabilityBand: band,
        stage,
        ownerName: currentUser.fullName,
        createdBy: currentUser.fullName,
        contractStartDate,
        contractEndDate,
      });
      resetForm();
      return;
    }

    const months =
      spreadMode === 'fullYear'
        ? FISCAL_MONTHS
        : spreadMode === 'remaining'
        ? FISCAL_MONTHS.slice(FISCAL_MONTHS.indexOf(month))
        : [month];

    const baseId = Date.now();
    const created: PipelineDeal[] = months.map((m, i) => ({
      id: baseId + i,
      branchId,
      regionId: branchObj?.regionId || ctx.regions[0]?.id || '',
      clientName: clientName.trim(),
      contactPerson: contactPerson.trim() || 'Procurement Lead',
      leadSource,
      type,
      segment,
      recurring,
      month: m,
      amount: numAmt,
      probabilityPct,
      probabilityBand: band,
      stage,
      ownerName: currentUser.fullName,
      createdBy: currentUser.fullName,
      contractStartDate,
      contractEndDate,
    }));

    setSubmittingDeal(true);
    try {
      await onAddPipelineDeals(created);
      resetForm();
    } catch (err) {
      setDealFormError(err instanceof Error ? err.message : 'Could not save pipeline opportunity.');
    } finally {
      setSubmittingDeal(false);
    }
  };

  const handleSubmitMom = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, Number(momAmount) || 0);
    const cName = momClient || uniqueClients[0];
    if (!cName || val <= 0) return;
    onAddMomAchieved({
      id: Date.now(),
      branchId,
      clientName: cName,
      month: momMonth,
      amount: val,
      createdBy: currentUser.fullName,
    });
    setMomAmount('');
  };

  const advanceStage = (deal: PipelineDeal) => {
    const order: AcquisitionStage[] = ['Lead', 'Proposal Shared', 'Negotiation', 'Won'];
    const idx = order.indexOf(deal.stage);
    if (idx < 0 || idx === order.length - 1) return;
    const nextStage = order[idx + 1];
    const prob = stageProbabilityDefault(nextStage);
    onUpdatePipelineDeal({
      ...deal,
      stage: nextStage,
      probabilityPct: prob.pct,
      probabilityBand: prob.band,
    });
  };

  const momComparison = useMemo(() => {
    return FISCAL_MONTHS.map((m) => {
      const projected = state.pipelineDeals
        .filter((p) => ctx.branchIds.includes(p.branchId) && p.month === m && p.stage !== 'Lost')
        .reduce((s, p) => s + p.amount, 0);
      const achieved = state.momAchieved
        .filter((mo) => ctx.branchIds.includes(mo.branchId) && mo.month === m)
        .reduce((s, mo) => s + mo.amount, 0);
      return { month: m, projected, achieved };
    });
  }, [state.pipelineDeals, state.momAchieved, ctx.branchIds]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
            New Client Acquisition &amp; Sales Projection
          </h1>
          <p className="text-sm text-[#5A6B82] mt-0.5">
            Track prospect stages (Lead → Proposal Shared → Negotiation → Won), probability %, and MoM
            achieved conversion.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setImportSuccessMsg(null);
            setImportModalOpen(true);
          }}
          className="min-h-[42px] px-4 bg-white hover:bg-[#F8FAFC] text-[#10233F] border border-[#CBD5E1] rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
        >
          <Upload className="w-4 h-4 text-[#2E8B84]" />
          <span>Import CSV Leads</span>
        </button>
      </div>

      {importSuccessMsg && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#065F46] font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            <span>{importSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportSuccessMsg(null)}
            aria-label="Dismiss import notice"
            className="text-[#065F46] hover:text-[#047857] p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Acquisition Funnel Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {funnelSummary.map((item, idx) => (
          <div
            key={item.stage}
            className="bg-white border border-[#DDE3EC] rounded-xl p-4 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-xs text-[#5A6B82]">
              <span className="font-semibold text-[#10233F]">{item.stage}</span>
              {idx < funnelSummary.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />}
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F] mt-2">
              {fmtLakhs(item.value)}
            </p>
            <p className="text-xs text-[#6B7C93] mt-1">
              {item.count} opportunit{item.count === 1 ? 'y' : 'ies'}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* New Opportunity Form */}
        <div className="xl:col-span-4 space-y-6">
          <form
            onSubmit={handleSubmitDeal}
            className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
              <h2 className="text-base font-semibold text-[#10233F]">
                {editId !== null ? 'Edit Opportunity' : 'New Client Entry'}
              </h2>
              <Briefcase className="w-4 h-4 text-[#2E8B84]" />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Prospect / Client Name *
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Nykaa Fulfillment Hub"
                className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Head of Logistics"
                  className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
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
            </div>

            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">Lead Source</label>
              <select
                value={leadSource}
                onChange={(e) => setLeadSource(e.target.value)}
                className="w-full min-h-[42px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {LEAD_SOURCES.map((ls) => (
                  <option key={ls} value={ls}>
                    {ls}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">Type</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as PipelineType)}
                  className="w-full min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  <option value="NEW">NEW</option>
                  <option value="MINING">MINING</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">Segment</label>
                <select
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as Segment)}
                  className="w-full min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  {SEGMENTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">Billing</label>
                <select
                  value={recurring}
                  onChange={(e) => setRecurring(e.target.value as RecurrenceType)}
                  className="w-full min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  <option value="Recurring">Recurring</option>
                  <option value="One Time">One Time</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">
                  Expected Rev (₹L) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="10.50"
                  className="w-full min-h-[42px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">Target Month</label>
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
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">Stage</label>
                <select
                  value={stage}
                  onChange={(e) => handleStageChange(e.target.value as AcquisitionStage)}
                  className="w-full min-h-[42px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  {ACQUISITION_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">
                  Probability %
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={probabilityPct}
                  onChange={(e) =>
                    setProbabilityPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                  }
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
                  className="w-full min-h-[42px] px-2.5 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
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
                  className="w-full min-h-[42px] px-2.5 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>

            {draftContractEval.triggerDateIso && (
              <div className="bg-[#F8FAFC] border border-[#DDE3EC] rounded-lg px-3 py-2 flex items-start gap-2 text-[11px] text-[#33465E]">
                <Calendar className="w-3.5 h-3.5 text-[#2E8B84] shrink-0 mt-0.5" />
                <span>
                  Expiry reminder triggers on{' '}
                  <span className="font-mono font-semibold text-[#10233F]">
                    {formatContractDate(draftContractEval.triggerDateIso)}
                  </span>{' '}
                  (1M 15D before end).
                </span>
              </div>
            )}

            {editId === null && (
              <div>
                <label className="block text-xs font-medium text-[#33465E] mb-1">
                  Projection Schedule
                </label>
                <select
                  value={spreadMode}
                  onChange={(e) =>
                    setSpreadMode(e.target.value as 'single' | 'remaining' | 'fullYear')
                  }
                  className="w-full min-h-[40px] px-2.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  <option value="single">Selected month only ({month})</option>
                  <option value="remaining">Spread from {month} to Mar-27</option>
                  <option value="fullYear">Spread across all 12 months (FY 26-27)</option>
                </select>
              </div>
            )}

            {dealFormError && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 flex items-start gap-2 text-xs text-[#991B1B]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{dealFormError}</span>
              </div>
            )}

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
                disabled={submittingDeal}
                className="flex-1 min-h-[44px] bg-[#10233F] hover:bg-[#19355E] disabled:opacity-60 text-white text-sm font-medium rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {submittingDeal
                    ? 'Saving...'
                    : editId !== null
                    ? 'Update Opportunity'
                    : 'Add Opportunity'}
                </span>
              </button>
            </div>
          </form>

          {/* MoM Achieved Logger */}
          <form
            onSubmit={handleSubmitMom}
            className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-[#10233F]">
              Log Pipeline Realized Revenue (MoM)
            </h3>
            <select
              value={momClient || uniqueClients[0] || ''}
              onChange={(e) => setMomClient(e.target.value)}
              className="w-full min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
            >
              {uniqueClients.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={momMonth}
                onChange={(e) => setMomMonth(e.target.value as FiscalMonth)}
                className="min-h-[40px] px-2.5 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {FISCAL_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={momAmount}
                onChange={(e) => setMomAmount(e.target.value)}
                placeholder="Amt (₹L)"
                className="min-h-[40px] px-2.5 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[40px] bg-[#2E8B84] hover:bg-[#25736D] text-white text-xs font-medium rounded-lg cursor-pointer"
            >
              Record Realized Conversion
            </button>
          </form>
        </div>

        {/* Pipeline List + MoM Table */}
        <div className="xl:col-span-8 space-y-6">
          <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#EEF2F6]">
              <div>
                <h2 className="text-base font-semibold text-[#10233F]">
                  Active Acquisition Pipeline ({scoredDeals.length})
                </h2>
                <p className="text-xs text-[#5A6B82] mt-0.5">
                  Prospects ranked by historical conversion &amp; stage Win Probability
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportSuccessMsg(null);
                    setImportModalOpen(true);
                  }}
                  className="min-h-[38px] px-3 text-xs bg-[#F8FAFC] hover:bg-[#EEF2F6] text-[#10233F] border border-[#CBD5E1] rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#2E8B84]" />
                  <span>Bulk CSV</span>
                </button>
                <select
                  aria-label="Sort pipeline deals"
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(
                      e.target.value as 'win_prob' | 'expected_value' | 'amount' | 'month'
                    )
                  }
                  className="min-h-[38px] px-3 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-medium text-[#10233F]"
                >
                  <option value="win_prob">Rank: Win Probability</option>
                  <option value="expected_value">Sort: Expected Value</option>
                  <option value="amount">Sort: Deal Value</option>
                  <option value="month">Sort: Target Month</option>
                </select>
                <select
                  aria-label="Filter by stage"
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value as 'ALL' | AcquisitionStage)}
                  className="min-h-[38px] px-3 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-medium text-[#10233F]"
                >
                  <option value="ALL">All Stages</option>
                  {ACQUISITION_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Historical Conversion Calibration Strip */}
            <div className="py-2.5 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-[#5A6B82]">
              <span>
                Historical Win Rate:{' '}
                <span className="font-mono tabular-nums font-semibold text-[#10233F]">
                  {conversionModel.overallWinRatePct}%
                </span>{' '}
                ({conversionModel.wonCount} Won / {conversionModel.lostCount} Lost)
              </span>
              {conversionModel.topLeadSource && (
                <span>
                  Top Channel:{' '}
                  <span className="font-medium text-[#10233F]">
                    {conversionModel.topLeadSource.name}
                  </span>{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#2E8B84]">
                    ({Math.round(conversionModel.topLeadSource.winRatePct)}%)
                  </span>
                </span>
              )}
              <span>
                Avg Prospect Win Prob:{' '}
                <span className="font-mono tabular-nums font-semibold text-[#10233F]">
                  {Math.round(openAvgWinProb)}%
                </span>
              </span>
            </div>

            <div className="divide-y divide-[#EEF2F6]">
              {scoredDeals.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#5A6B82]">
                  No opportunities in this stage.
                </div>
              ) : (
                scoredDeals.map(({ deal, prediction, prospectRank }) => {
                  const branchName =
                    state.branches.find((b) => b.id === deal.branchId)?.name || deal.branchId;
                  const stageColor =
                    deal.stage === 'Won'
                      ? 'text-[#15803D]'
                      : deal.stage === 'Negotiation'
                      ? 'text-[#2E8B84]'
                      : deal.stage === 'Proposal Shared'
                      ? 'text-[#B45309]'
                      : deal.stage === 'Lost'
                      ? 'text-[#B91C1C]'
                      : 'text-[#33465E]';

                  const winProbTextColor =
                    prediction.tier === 'Won' || prediction.tier === 'High'
                      ? 'text-[#15803D]'
                      : prediction.tier === 'Moderate'
                      ? 'text-[#0F766E]'
                      : prediction.tier === 'Lost'
                      ? 'text-[#B91C1C]'
                      : 'text-[#B45309]';

                  const winProbBarColor =
                    prediction.tier === 'Won' || prediction.tier === 'High'
                      ? '#16A34A'
                      : prediction.tier === 'Moderate'
                      ? '#2E8B84'
                      : prediction.tier === 'Lost'
                      ? '#DC2626'
                      : '#D97706';

                  return (
                    <div
                      key={deal.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#10233F]">
                          {sortBy === 'win_prob' && prospectRank !== null && (
                            <span className="font-mono tabular-nums text-xs text-[#2E8B84] mr-1.5">
                              #{prospectRank}
                            </span>
                          )}
                          {deal.clientName}{' '}
                          <span className="text-xs font-normal text-[#5A6B82]">
                            · {deal.contactPerson}
                          </span>
                        </p>
                        <p className="text-xs text-[#6B7C93]">
                          {branchName} · {deal.type} · {deal.segment} · {deal.recurring} ·{' '}
                          {deal.leadSource}
                        </p>
                        <p className="text-[11px] text-[#5A6B82] mt-0.5">
                          {prediction.driverSummary}
                        </p>
                        {deal.contractStartDate && deal.contractEndDate && (
                          <p className="text-[11px] text-[#33465E] mt-0.5 font-mono">
                            Contract: {formatContractDate(deal.contractStartDate)} →{' '}
                            {formatContractDate(deal.contractEndDate)}
                            {(() => {
                              const ce = evaluateContractStatus(
                                deal.contractStartDate,
                                deal.contractEndDate
                              );
                              if (ce.status === 'expired' || ce.status === 'reminder_due') {
                                return (
                                  <span
                                    className={`ml-1.5 font-sans font-semibold ${
                                      ce.status === 'expired'
                                        ? 'text-[#B91C1C]'
                                        : 'text-[#B45309]'
                                    }`}
                                  >
                                    · {ce.summary}
                                  </span>
                                );
                              }
                              return null;
                            })()}
                          </p>
                        )}
                        <div className="flex items-center gap-3 mt-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setEditId(deal.id);
                              setBranchId(deal.branchId);
                              setClientName(deal.clientName);
                              setContactPerson(deal.contactPerson);
                              setLeadSource(deal.leadSource);
                              setType(deal.type);
                              setSegment(deal.segment);
                              setRecurring(deal.recurring);
                              setMonth(deal.month);
                              setAmount(String(deal.amount));
                              setStage(deal.stage);
                              setProbabilityPct(deal.probabilityPct);
                              setContractStartDate(
                                deal.contractStartDate || defaultContractStart
                              );
                              setContractEndDate(deal.contractEndDate || defaultContractEnd);
                            }}
                            className="text-[#33465E] hover:text-[#10233F] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>

                          {deal.stage !== 'Won' && deal.stage !== 'Lost' && (
                            <button
                              type="button"
                              onClick={() => advanceStage(deal)}
                              className="text-[#2E8B84] hover:text-[#1F6A64] font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>Advance Stage</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onDeletePipelineDeal(deal.id)}
                            className="text-[#B91C1C] hover:text-[#991B1B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-start sm:items-end justify-between gap-2 shrink-0">
                        <div className="text-left sm:text-right">
                          <p className="font-mono tabular-nums text-base font-bold text-[#10233F]">
                            {fmtLakhs(deal.amount)}
                          </p>
                          <p className={`text-xs font-semibold ${stageColor}`}>
                            {deal.stage} · <span className="font-mono">{deal.month}</span>
                          </p>
                        </div>

                        {/* Win Probability Indicator */}
                        <div
                          className="text-right min-w-[140px]"
                          title={`Historical conversion blend: Source ${prediction.sourceWinRatePct}% · Type ${prediction.typeWinRatePct}% · Segment ${prediction.segmentWinRatePct}% · Branch ${prediction.branchWinRatePct}%`}
                        >
                          <div className="flex items-center justify-between sm:justify-end gap-2 text-[11px]">
                            <span className="text-[#5A6B82]">Win Prob</span>
                            <span className={`font-mono tabular-nums font-bold ${winProbTextColor}`}>
                              {prediction.winProbability}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-[#EEF2F6] rounded-full mt-1 overflow-hidden">
                            <div
                              className="h-full transition-all duration-300"
                              style={{
                                width: `${prediction.winProbability}%`,
                                backgroundColor: winProbBarColor,
                              }}
                            />
                          </div>
                          <p className="text-[10.5px] font-mono tabular-nums text-[#6B7C93] mt-0.5">
                            {prediction.tier === 'Won'
                              ? 'Converted'
                              : prediction.tier === 'Lost'
                              ? 'Closed Lost'
                              : `${prediction.tier} · Exp ${fmtLakhs(prediction.expectedValueLakhs)}`}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
            <h2 className="text-base font-semibold text-[#10233F] mb-3">
              Month-on-Month Projected vs Realized Pipeline (₹ Lakhs)
            </h2>
            <div className="overflow-x-auto thin-scroll">
              <table className="w-full text-xs border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[#DDE3EC] text-[#5A6B82] uppercase">
                    <th className="py-2 text-left font-semibold">Metric</th>
                    {FISCAL_MONTHS.map((m) => (
                      <th key={m} className="py-2 text-right font-mono font-semibold">
                        {m.slice(0, 3)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  <tr>
                    <td className="py-2.5 font-medium text-[#10233F]">Projected Pipeline</td>
                    {momComparison.map((c) => (
                      <td key={c.month} className="py-2.5 text-right font-mono tabular-nums text-[#33465E]">
                        {c.projected > 0 ? c.projected.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 font-medium text-[#2E8B84]">Realized Revenue</td>
                    {momComparison.map((c) => (
                      <td key={c.month} className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#2E8B84]">
                        {c.achieved > 0 ? c.achieved.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      <PipelineCsvImportModal
        isOpen={importModalOpen}
        branches={ctx.branches}
        activeMonth={state.activeMonth}
        currentUser={currentUser}
        onClose={() => setImportModalOpen(false)}
        onImportDeals={async (deals) => {
          await onAddPipelineDeals(deals);
          const totalValue = deals.reduce((s, d) => s + d.amount, 0);
          setImportSuccessMsg(
            `Imported ${deals.length} pipeline lead${deals.length === 1 ? '' : 's'} totaling ${fmtLakhs(totalValue)}.`
          );
        }}
      />
    </div>
  );
};
