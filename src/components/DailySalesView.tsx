import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, ClipboardCheck, RotateCcw, Send } from 'lucide-react';
import {
  ApprovalStatus,
  DailySalesEntry,
  FiscalMonth,
  SalesAppState,
  UserAccount,
} from '../types/sales';
import { getScopedContext } from '../utils/calculations';
import { FISCAL_MONTHS, fmtInrExact, LOST_REASONS } from '../utils/formatters';

interface DailySalesViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
  onAddDailyEntry: (entry: DailySalesEntry) => void;
  onReviewDailyEntry: (entryId: string, status: ApprovalStatus) => void;
}

export const DailySalesView: React.FC<DailySalesViewProps> = ({
  state,
  currentUser,
  onAddDailyEntry,
  onReviewDailyEntry,
}) => {
  const ctx = useMemo(() => getScopedContext(state, currentUser), [state, currentUser]);
  const [branchId, setBranchId] = useState(ctx.branches[0]?.id || '');

  useEffect(() => {
    if (!ctx.branchIds.includes(branchId) && ctx.branches[0]) {
      setBranchId(ctx.branches[0].id);
    }
  }, [ctx.branchIds, ctx.branches, branchId]);
  const [month, setMonth] = useState<FiscalMonth>(state.activeMonth);
  const [date, setDate] = useState('2026-06-29');
  const [newClientRevenue, setNewClientRevenue] = useState('325000');
  const [renewalRevenue, setRenewalRevenue] = useState('1450000');
  const [oneTimeBusiness, setOneTimeBusiness] = useState('180000');
  const [collections, setCollections] = useState('1720000');
  const [pendingCollections, setPendingCollections] = useState('420000');
  const [clientVisits, setClientVisits] = useState('5');
  const [visitedAccounts, setVisitedAccounts] = useState('');
  const [lostBusinessReason, setLostBusinessReason] = useState('None reported today');
  const [notes, setNotes] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApprovalStatus>('ALL');
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const canApprove = currentUser.role !== 'branch_user';

  const scopedEntries = useMemo(() => {
    return state.dailyEntries
      .filter((d) => ctx.branchIds.includes(d.branchId))
      .filter((d) => statusFilter === 'ALL' || d.status === statusFilter);
  }, [state.dailyEntries, ctx.branchIds, statusFilter]);

  const totals = useMemo(() => {
    return scopedEntries.reduce(
      (acc, d) => {
        acc.newRev += d.newClientRevenue;
        acc.renewal += d.renewalRevenue;
        acc.oneTime += d.oneTimeBusiness;
        acc.collections += d.collections;
        acc.pending += d.pendingCollections;
        acc.visits += d.clientVisits;
        if (d.status === 'Pending Approval') acc.pendingApproval += 1;
        return acc;
      },
      {
        newRev: 0,
        renewal: 0,
        oneTime: 0,
        collections: 0,
        pending: 0,
        visits: 0,
        pendingApproval: 0,
      }
    );
  }, [scopedEntries]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bObj = state.branches.find((b) => b.id === branchId);
    const entry: DailySalesEntry = {
      id: `ds-${Date.now()}`,
      date,
      month,
      branchId,
      regionId: bObj?.regionId || ctx.regions[0]?.id || '',
      submittedBy: currentUser.fullName,
      newClientRevenue: Math.max(0, Number(newClientRevenue) || 0),
      renewalRevenue: Math.max(0, Number(renewalRevenue) || 0),
      oneTimeBusiness: Math.max(0, Number(oneTimeBusiness) || 0),
      collections: Math.max(0, Number(collections) || 0),
      pendingCollections: Math.max(0, Number(pendingCollections) || 0),
      clientVisits: Math.max(0, Number(clientVisits) || 0),
      visitedAccounts: visitedAccounts.trim() || 'Routine branch field beat',
      lostBusinessReason,
      notes: notes.trim(),
      status: canApprove ? 'Approved' : 'Pending Approval',
      reviewedBy: canApprove ? currentUser.fullName : undefined,
      reviewedAt: canApprove ? new Date().toLocaleString('en-IN') : undefined,
    };
    onAddDailyEntry(entry);
    setVisitedAccounts('');
    setNotes('');
    setSubmittedNotice(true);
    setTimeout(() => setSubmittedNotice(false), 2600);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
          Daily Sales, Visits &amp; Collections
        </h1>
        <p className="text-sm text-[#5A6B82] mt-0.5">
          Log daily New Client Revenue, Renewals, One-Time business, Collections, Client Visits &amp;
          Approval Workflow.
        </p>
      </div>

      {/* Collection & Field KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Total Sales Logged</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#10233F] mt-1">
            {fmtInrExact(totals.newRev + totals.renewal + totals.oneTime)}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">
            New {fmtInrExact(totals.newRev)} · Renewal {fmtInrExact(totals.renewal)}
          </p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Collections Realized</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#15803D] mt-1">
            {fmtInrExact(totals.collections)}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">Confirmed branch receipts</p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Pending Collections</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#B45309] mt-1">
            {fmtInrExact(totals.pending)}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">Outstanding receivables follow-up</p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <p className="text-xs text-[#5A6B82]">Field Client Visits</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#10233F] mt-1">
            {totals.visits} Visits
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">
            {totals.pendingApproval} pending admin approval
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Daily Sales Submission Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#EEF2F6]">
            <div>
              <h2 className="text-base font-semibold text-[#10233F]">Log Daily Field Update</h2>
              <p className="text-xs text-[#5A6B82]">
                {canApprove
                  ? 'Auto-approved upon submission by leadership'
                  : 'Submits to Regional Manager / Company Admin approval queue'}
              </p>
            </div>
            <ClipboardCheck className="w-4 h-4 text-[#2E8B84]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <label className="block text-xs font-medium text-[#33465E] mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[42px] px-2.5 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                New Client Revenue (₹)
              </label>
              <input
                type="number"
                min="0"
                value={newClientRevenue}
                onChange={(e) => setNewClientRevenue(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Renewal Revenue (₹)
              </label>
              <input
                type="number"
                min="0"
                value={renewalRevenue}
                onChange={(e) => setRenewalRevenue(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                One-Time Business (₹)
              </label>
              <input
                type="number"
                min="0"
                value={oneTimeBusiness}
                onChange={(e) => setOneTimeBusiness(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Collections Received (₹)
              </label>
              <input
                type="number"
                min="0"
                value={collections}
                onChange={(e) => setCollections(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Pending Collections (₹)
              </label>
              <input
                type="number"
                min="0"
                value={pendingCollections}
                onChange={(e) => setPendingCollections(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#33465E] mb-1">
                Client Visits Completed
              </label>
              <input
                type="number"
                min="0"
                value={clientVisits}
                onChange={(e) => setClientVisits(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#33465E] mb-1">
              Visited Client Accounts
            </label>
            <input
              type="text"
              value={visitedAccounts}
              onChange={(e) => setVisitedAccounts(e.target.value)}
              placeholder="e.g. Delhivery Hub Audit, Amazon FC, Reliance DC"
              className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#33465E] mb-1">
              Lost Business Reason (if any)
            </label>
            <select
              value={lostBusinessReason}
              onChange={(e) => setLostBusinessReason(e.target.value)}
              className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
            >
              <option value="None reported today">None reported today</option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#33465E] mb-1">
              Field Remarks / Escalations
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Collection commitments, renewal status, competitor pricing alerts..."
              className="w-full p-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            {submittedNotice ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#5EEAD4]" />
                <span>Daily Log Recorded</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Submit Daily Report</span>
              </>
            )}
          </button>
        </form>

        {/* Daily Ledger & Approval Workflow */}
        <section className="xl:col-span-7 bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#EEF2F6]">
            <div>
              <h2 className="text-base font-semibold text-[#10233F]">
                Field Submissions &amp; Admin Approval Queue
              </h2>
              <p className="text-xs text-[#5A6B82]">
                Review daily branch sales, collections &amp; field visit compliance
              </p>
            </div>
            <select
              aria-label="Filter submissions by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ApprovalStatus)}
              className="min-h-[38px] px-3 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="Pending Approval">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="Changes Requested">Changes Requested</option>
            </select>
          </div>

          <div className="divide-y divide-[#EEF2F6] flex-1">
            {scopedEntries.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#5A6B82]">
                No daily sales submissions match this filter.
              </div>
            ) : (
              scopedEntries.map((entry) => {
                const branchName =
                  state.branches.find((b) => b.id === entry.branchId)?.name || entry.branchId;
                const statusColor =
                  entry.status === 'Approved'
                    ? 'text-[#15803D]'
                    : entry.status === 'Pending Approval'
                    ? 'text-[#B45309]'
                    : 'text-[#B91C1C]';

                return (
                  <div key={entry.id} className="py-4 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <div>
                        <p className="text-sm font-semibold text-[#10233F]">
                          {branchName} · {entry.submittedBy}
                        </p>
                        <p className="text-xs text-[#6B7C93] font-mono">
                          {entry.date} ({entry.month}) · {entry.clientVisits} client visits
                        </p>
                      </div>
                      <span className={`text-xs font-semibold ${statusColor}`}>
                        {entry.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-[#F8FAFC] border border-[#EEF2F6] rounded-lg p-2.5">
                      <div>
                        <span className="text-[#6B7C93] block">New + One-Time</span>
                        <span className="font-mono tabular-nums font-medium text-[#10233F]">
                          {fmtInrExact(entry.newClientRevenue + entry.oneTimeBusiness)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6B7C93] block">Renewal Rev</span>
                        <span className="font-mono tabular-nums font-medium text-[#10233F]">
                          {fmtInrExact(entry.renewalRevenue)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6B7C93] block">Collected</span>
                        <span className="font-mono tabular-nums font-semibold text-[#15803D]">
                          {fmtInrExact(entry.collections)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#6B7C93] block">Pending</span>
                        <span className="font-mono tabular-nums font-semibold text-[#B45309]">
                          {fmtInrExact(entry.pendingCollections)}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-[#33465E]">
                      <span className="font-medium text-[#10233F]">Accounts:</span>{' '}
                      {entry.visitedAccounts}
                      {entry.lostBusinessReason !== 'None reported today' && (
                        <>
                          {' '}
                          · <span className="text-[#B91C1C]">Loss Reason: {entry.lostBusinessReason}</span>
                        </>
                      )}
                    </p>
                    {entry.notes && <p className="text-xs text-[#5A6B82]">{entry.notes}</p>}

                    {canApprove && entry.status === 'Pending Approval' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onReviewDailyEntry(entry.id, 'Approved')}
                          className="min-h-[36px] px-3 bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onReviewDailyEntry(entry.id, 'Changes Requested')}
                          className="min-h-[36px] px-3 border border-[#CBD5E1] hover:bg-[#F3F5F7] text-[#33465E] text-xs font-medium rounded-md flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Request Changes</span>
                        </button>
                      </div>
                    )}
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
