import type {
  BranchRecord,
  FiscalMonth,
  RegionRecord,
  SalesAppState,
  UserAccount,
} from '../types/sales';
import { getScopedContext } from './calculations';
import { CATEGORIES, FISCAL_MONTHS } from './formatters';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeLogoUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/assets\/[A-Za-z0-9_.\-/]+\.(png|jpeg|jpg|webp|gif)$/i.test(trimmed)) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${trimmed}`;
    }
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function safeJsonForHtml(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface HtmlExportResult {
  filename: string;
  generatedAt: string;
  branchCount: number;
  regionCount: number;
}

export function buildStandaloneAppHtml(
  state: SalesAppState,
  currentUser: UserAccount
): { html: string; filename: string; generatedAt: string; regionCount: number; branchCount: number } {
  const ctx = getScopedContext(state, currentUser);
  const branchSet = new Set(ctx.branchIds);

  const scopedTargets: SalesAppState['targets'] = {};
  const scopedAchieved: SalesAppState['achieved'] = {};
  ctx.branches.forEach((b) => {
    if (state.targets[b.id]) scopedTargets[b.id] = state.targets[b.id];
    if (state.achieved[b.id]) scopedAchieved[b.id] = state.achieved[b.id];
  });

  const companyName = state.company?.name || 'Salespulse';
  const scopeLabel =
    currentUser.role === 'super_admin' || currentUser.role === 'company_admin'
      ? 'All Regions'
      : ctx.regions[0]?.name || ctx.branches[0]?.name || 'Scoped View';

  const generatedAt = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const logo = safeLogoUrl(state.company?.logoUrl);

  // Sanitized operational snapshot — omits credentials, tokens, API keys, and sensitive user fields
  const snapshot = {
    companyName,
    logoUrl: logo,
    scopeLabel,
    preparedBy: currentUser.fullName,
    generatedAt,
    activeMonth: state.activeMonth,
    fiscalMonths: FISCAL_MONTHS,
    categories: CATEGORIES.map((c) => ({ key: c.key, label: c.label, shortLabel: c.shortLabel })),
    regions: ctx.regions.map((r: RegionRecord) => ({
      id: r.id,
      name: r.name,
      code: r.code,
    })),
    branches: ctx.branches.map((b: BranchRecord) => ({
      id: b.id,
      name: b.name,
      regionId: b.regionId,
      city: b.city,
    })),
    targets: scopedTargets,
    achieved: scopedAchieved,
    clientRevenues: state.clientRevenues
      .filter((c) => branchSet.has(c.branchId))
      .map((c) => ({
        clientName: c.clientName,
        branchId: c.branchId,
        regionId: c.regionId,
        segment: c.segment,
        industry: c.industry,
        monthlyTarget: c.monthlyTarget,
        achievedByMonth: c.achievedByMonth,
        renewalDueMonth: c.renewalDueMonth,
        renewalStatus: c.renewalStatus,
      })),
    lostClients: state.lostClients
      .filter((l) => branchSet.has(l.branchId))
      .map((l) => ({
        clientName: l.clientName,
        branchId: l.branchId,
        regionId: l.regionId,
        industry: l.industry,
        segment: l.segment,
        month: l.month,
        monthlyBilling: l.monthlyBilling,
        annualLoss: l.annualLoss,
        competitorName: l.competitorName,
        reasonForLoss: l.reasonForLoss,
      })),
    pipelineDeals: state.pipelineDeals
      .filter((p) => branchSet.has(p.branchId))
      .map((p) => ({
        clientName: p.clientName,
        contactPerson: p.contactPerson,
        leadSource: p.leadSource,
        branchId: p.branchId,
        regionId: p.regionId,
        type: p.type,
        segment: p.segment,
        recurring: p.recurring,
        month: p.month,
        amount: p.amount,
        probabilityPct: p.probabilityPct,
        stage: p.stage,
        ownerName: p.ownerName,
      })),
    dailyEntries: state.dailyEntries
      .filter((d) => branchSet.has(d.branchId))
      .map((d) => ({
        date: d.date,
        month: d.month,
        branchId: d.branchId,
        submittedBy: d.submittedBy,
        newClientRevenue: d.newClientRevenue,
        renewalRevenue: d.renewalRevenue,
        oneTimeBusiness: d.oneTimeBusiness,
        collections: d.collections,
        pendingCollections: d.pendingCollections,
        clientVisits: d.clientVisits,
        status: d.status,
      })),
  };

  const safeTitle = escapeHtml(`${companyName} — Standalone Sales & MIS App (${state.activeMonth})`);
  const safeBrand = escapeHtml(companyName);
  const safeScope = escapeHtml(scopeLabel);
  const safePrep = escapeHtml(currentUser.fullName);
  const safeGen = escapeHtml(generatedAt);
  const serializedJson = safeJsonForHtml(snapshot);

  const initials = escapeHtml(
    companyName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'MS'
  );

  const logoMarkup = logo
    ? `<img src="${escapeHtml(logo)}" alt="${safeBrand}" style="width:36px;height:36px;border-radius:8px;object-fit:cover;background:#fff;flex-shrink:0;" />`
    : `<div style="width:36px;height:36px;border-radius:8px;background:#2E8B84;color:#0B1B30;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;flex-shrink:0;">${initials}</div>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    :root {
      --navy: #10233F;
      --navy-mid: #19355E;
      --teal: #2E8B84;
      --teal-dark: #0F766E;
      --bg: #F3F5F7;
      --card: #FFFFFF;
      --border: #DDE3EC;
      --divider: #EEF2F6;
      --text: #10233F;
      --muted: #5A6B82;
      --subtle: #6B7C93;
      --green: #15803D;
      --amber: #B45309;
      --red: #B91C1C;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .topbar {
      background: var(--navy);
      color: #fff;
      border-bottom: 3px solid var(--teal);
      padding: 14px 24px;
    }
    .topbar-inner {
      max-width: 1240px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand-title { font-size: 16px; font-weight: 700; margin: 0; }
    .brand-sub { font-size: 12px; color: #9FB3CC; margin: 2px 0 0; }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    select, .btn {
      min-height: 36px;
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid rgba(255,255,255,0.2);
      background: rgba(255,255,255,0.1);
      color: #fff;
      cursor: pointer;
    }
    select option { color: var(--navy); background: #fff; }
    .btn-print { background: var(--teal); border-color: var(--teal); color: #0B1B30; }
    .nav-wrap {
      background: #fff;
      border-bottom: 1px solid var(--border);
      padding: 0 24px;
    }
    .nav-inner {
      max-width: 1240px;
      margin: 0 auto;
      display: flex;
      gap: 6px;
      overflow-x: auto;
    }
    .tab-btn {
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      padding: 12px 14px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      cursor: pointer;
      white-space: nowrap;
    }
    .tab-btn.active {
      color: var(--navy);
      border-bottom-color: var(--teal);
    }
    .container {
      max-width: 1240px;
      margin: 0 auto;
      padding: 20px 24px 40px;
    }
    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 18px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
      margin-bottom: 18px;
    }
    @media (max-width: 960px) {
      .grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid-2 { grid-template-columns: 1fr; }
    }
    @media (max-width: 560px) {
      .grid-4 { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
      margin-bottom: 18px;
    }
    .kpi-label { font-size: 12px; color: var(--muted); font-weight: 500; margin: 0; }
    .kpi-value { font-size: 24px; font-weight: 700; margin: 6px 0 4px; color: var(--navy); }
    .kpi-sub { font-size: 11px; color: var(--subtle); margin: 0; }
    .section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--divider);
    }
    .section-title { font-size: 15px; font-weight: 700; margin: 0; }
    .section-sub { font-size: 12px; color: var(--muted); margin: 2px 0 0; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th {
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: var(--muted);
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 9px 10px;
      border-bottom: 1px solid var(--divider);
      vertical-align: middle;
    }
    tr:hover td { background: #F8FAFC; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .c-green { color: var(--green); font-weight: 600; }
    .c-amber { color: var(--amber); font-weight: 600; }
    .c-red { color: var(--red); font-weight: 600; }
    .c-teal { color: var(--teal-dark); font-weight: 600; }
    .bar-track { width: 100%; height: 6px; background: #EDF1F5; border-radius: 99px; overflow: hidden; margin-top: 6px; }
    .bar-fill { height: 100%; border-radius: 99px; }
    .heat-cell {
      display: inline-block;
      min-width: 44px;
      padding: 4px 6px;
      border-radius: 4px;
      font-size: 11px;
      text-align: center;
      border: 1px solid #E2E8F0;
    }
    .heat-g { background: #DCFCE7; color: #166534; border-color: #86EFAC; }
    .heat-a { background: #FEF3C7; color: #92400E; border-color: #FCD34D; }
    .heat-r { background: #FEE2E2; color: #991B1B; border-color: #FCA5A5; }
    .heat-0 { background: #F8FAFC; color: #94A3B8; }
    .footer {
      max-width: 1240px;
      margin: 0 auto;
      padding: 0 24px 28px;
      font-size: 11px;
      color: var(--subtle);
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
    }
    @media print {
      .controls, .nav-wrap { display: none !important; }
      body { background: #fff; }
      .card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        ${logoMarkup}
        <div>
          <h1 class="brand-title">${safeBrand}</h1>
          <p class="brand-sub">FY 2026-27 Standalone HTML Application · Scope: ${safeScope} · Prepared by ${safePrep}</p>
        </div>
      </div>
      <div class="controls">
        <select id="regionSelect" aria-label="Filter by region"></select>
        <select id="monthSelect" aria-label="Active fiscal month"></select>
        <button type="button" class="btn btn-print" id="printBtn">Print / Save PDF</button>
      </div>
    </div>
  </header>

  <nav class="nav-wrap" aria-label="Application sections">
    <div class="nav-inner">
      <button type="button" class="tab-btn active" data-tab="dashboard">Dashboard</button>
      <button type="button" class="tab-btn" data-tab="revenue">Revenue &amp; Targets</button>
      <button type="button" class="tab-btn" data-tab="pipeline">Acquisition Pipeline</button>
      <button type="button" class="tab-btn" data-tab="operations">Lost Clients &amp; Collections</button>
    </div>
  </nav>

  <main class="container" id="appRoot"></main>

  <footer class="footer">
    <span>${safeBrand} · Offline HTML Snapshot (${safeGen})</span>
    <span>All figures in INR Lakhs / Crores · FY 2026-27</span>
  </footer>

  <script id="meridian-app-state" type="application/json">${serializedJson}</script>
  <script>
    (function () {
      var raw = document.getElementById('meridian-app-state').textContent || '{}';
      var DATA = JSON.parse(raw);
      var state = {
        tab: 'dashboard',
        month: DATA.activeMonth || 'Apr-26',
        regionId: 'ALL'
      };

      function esc(v) {
        return String(v == null ? '' : v)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }
      function fmtL(n) { return '₹' + Number(n || 0).toFixed(2) + 'L'; }
      function fmtCr(n) {
        var v = Number(n || 0);
        var abs = Math.abs(v);
        var s = v < 0 ? '-' : '';
        return abs >= 100 ? s + '₹ ' + (abs / 100).toFixed(2) + ' Cr' : s + '₹ ' + abs.toFixed(2) + ' Lakhs';
      }
      function fmtInr(n) { return '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN'); }
      function sumAch(a) {
        if (!a) return 0;
        return (a.base || 0) + (a.mmw || 0) + (a.oneTime || 0) + (a.newRev || 0) + (a.mining || 0);
      }
      function monthTarget(branchId, mIdx) {
        var bt = DATA.targets[branchId];
        if (!bt) return 0;
        var qi = Math.floor(mIdx / 3);
        var total = 0;
        DATA.categories.forEach(function (c) {
          var arr = bt[c.key] || [0, 0, 0, 0];
          total += (arr[qi] || 0) / 3;
        });
        return total;
      }
      function ragClass(pct) { return pct >= 100 ? 'c-green' : pct >= 80 ? 'c-amber' : 'c-red'; }
      function ragColor(pct) { return pct >= 100 ? '#16A34A' : pct >= 80 ? '#D97706' : '#DC2626'; }
      function ragLabel(pct) { return pct >= 100 ? 'On / Above Target' : pct >= 80 ? 'Near Target' : 'Below Target'; }

      function getFilteredBranches() {
        if (state.regionId === 'ALL') return DATA.branches;
        return DATA.branches.filter(function (b) { return b.regionId === state.regionId; });
      }
      function getFilteredRegions() {
        if (state.regionId === 'ALL') return DATA.regions;
        return DATA.regions.filter(function (r) { return r.id === state.regionId; });
      }

      function initControls() {
        var rSel = document.getElementById('regionSelect');
        var rOpts = '<option value="ALL">All Regions (' + DATA.regions.length + ')</option>';
        DATA.regions.forEach(function (r) {
          rOpts += '<option value="' + esc(r.id) + '">' + esc(r.name) + ' Region</option>';
        });
        rSel.innerHTML = rOpts;
        rSel.value = state.regionId;
        rSel.addEventListener('change', function (e) {
          state.regionId = e.target.value;
          render();
        });

        var mSel = document.getElementById('monthSelect');
        mSel.innerHTML = DATA.fiscalMonths.map(function (m) {
          return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
        }).join('');
        mSel.value = state.month;
        mSel.addEventListener('change', function (e) {
          state.month = e.target.value;
          render();
        });

        document.getElementById('printBtn').addEventListener('click', function () {
          window.print();
        });

        document.querySelectorAll('.tab-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            state.tab = btn.getAttribute('data-tab');
            document.querySelectorAll('.tab-btn').forEach(function (b) {
              b.classList.toggle('active', b === btn);
            });
            render();
          });
        });
      }

      function computeContext() {
        var mIdx = Math.max(0, DATA.fiscalMonths.indexOf(state.month));
        var branches = getFilteredBranches();
        var regions = getFilteredRegions();
        var bIds = {};
        branches.forEach(function (b) { bIds[b.id] = true; });

        var mTarget = 0, mAch = 0, ytdTarget = 0, ytdAch = 0;
        var branchPerf = branches.map(function (b) {
          var bt = monthTarget(b.id, mIdx);
          var ba = sumAch((DATA.achieved[b.id] || {})[state.month]);
          var bYtdT = 0, bYtdA = 0;
          DATA.fiscalMonths.forEach(function (fm, idx) {
            if (idx <= mIdx) bYtdT += monthTarget(b.id, idx);
            bYtdA += sumAch((DATA.achieved[b.id] || {})[fm]);
          });
          mTarget += bt;
          mAch += ba;
          ytdTarget += bYtdT;
          ytdAch += bYtdA;
          var rObj = DATA.regions.find(function (r) { return r.id === b.regionId; });
          return {
            id: b.id,
            name: b.name,
            regionName: rObj ? rObj.name : 'Region',
            target: bt,
            achieved: ba,
            gap: Math.max(0, bt - ba),
            pct: bt > 0 ? (ba / bt) * 100 : 0,
            ytdAch: bYtdA
          };
        }).sort(function (a, b) { return b.pct - a.pct; });

        var regionPerf = regions.map(function (r) {
          var rBranches = branches.filter(function (b) { return b.regionId === r.id; });
          var rt = 0, ra = 0, rYtd = 0;
          rBranches.forEach(function (b) {
            rt += monthTarget(b.id, mIdx);
            ra += sumAch((DATA.achieved[b.id] || {})[state.month]);
            DATA.fiscalMonths.forEach(function (fm) {
              rYtd += sumAch((DATA.achieved[b.id] || {})[fm]);
            });
          });
          return {
            name: r.name,
            code: r.code,
            branchCount: rBranches.length,
            target: rt,
            achieved: ra,
            gap: Math.max(0, rt - ra),
            pct: rt > 0 ? (ra / rt) * 100 : 0,
            ytdAch: rYtd
          };
        }).sort(function (a, b) { return b.pct - a.pct; });

        var deals = DATA.pipelineDeals.filter(function (p) { return bIds[p.branchId]; });
        var activeDeals = deals.filter(function (p) { return p.stage !== 'Lost'; });
        var pipeVal = activeDeals.reduce(function (s, p) { return s + p.amount; }, 0);
        var weightedPipe = activeDeals.reduce(function (s, p) { return s + p.amount * (p.probabilityPct / 100); }, 0);

        var lost = DATA.lostClients.filter(function (l) { return bIds[l.branchId]; });
        var lostAnnual = lost.reduce(function (s, l) { return s + l.annualLoss; }, 0);

        var daily = DATA.dailyEntries.filter(function (d) { return bIds[d.branchId]; });
        var collections = daily.reduce(function (s, d) { return s + d.collections; }, 0);
        var pendingColl = daily.reduce(function (s, d) { return s + d.pendingCollections; }, 0);

        return {
          mIdx: mIdx,
          branches: branches,
          branchPerf: branchPerf,
          regionPerf: regionPerf,
          mTarget: mTarget,
          mAch: mAch,
          mPct: mTarget > 0 ? (mAch / mTarget) * 100 : 0,
          balance: Math.max(0, mTarget - mAch),
          ytdTarget: ytdTarget,
          ytdAch: ytdAch,
          ytdPct: ytdTarget > 0 ? (ytdAch / ytdTarget) * 100 : 0,
          deals: deals,
          pipeVal: pipeVal,
          weightedPipe: weightedPipe,
          lost: lost,
          lostAnnual: lostAnnual,
          daily: daily,
          collections: collections,
          pendingColl: pendingColl
        };
      }

      function renderDashboard(ctx) {
        var html = '<div class="grid-4">' +
          '<div class="card" style="margin:0"><p class="kpi-label">Monthly Target (' + esc(state.month) + ')</p><p class="kpi-value mono">' + fmtCr(ctx.mTarget) + '</p><p class="kpi-sub">YTD Quota to Date: ' + fmtCr(ctx.ytdTarget) + '</p></div>' +
          '<div class="card" style="margin:0"><p class="kpi-label">Monthly Achieved</p><p class="kpi-value mono c-teal">' + fmtCr(ctx.mAch) + '</p><p class="kpi-sub">FY Cumulative: ' + fmtCr(ctx.ytdAch) + '</p></div>' +
          '<div class="card" style="margin:0"><p class="kpi-label">Achievement %</p><p class="kpi-value mono ' + ragClass(ctx.mPct) + '">' + ctx.mPct.toFixed(2) + '%</p><div class="bar-track"><div class="bar-fill" style="width:' + Math.min(100, ctx.mPct) + '%;background:' + ragColor(ctx.mPct) + '"></div></div></div>' +
          '<div class="card" style="margin:0"><p class="kpi-label">Balance Required</p><p class="kpi-value mono">' + fmtCr(ctx.balance) + '</p><p class="kpi-sub">' + esc(ragLabel(ctx.mPct)) + '</p></div>' +
          '</div>';

        html += '<div class="grid-4">' +
          '<div class="card" style="margin:0"><p class="kpi-label">Collections Logged</p><p class="kpi-value mono" style="font-size:19px">' + fmtInr(ctx.collections) + '</p><p class="kpi-sub">Pending: ' + fmtInr(ctx.pendingColl) + '</p></div>' +
          '<div class="card" style="margin:0"><p class="kpi-label">Acquisition Pipeline</p><p class="kpi-value mono" style="font-size:19px">' + fmtL(ctx.pipeVal) + '</p><p class="kpi-sub">Weighted: ' + fmtL(ctx.weightedPipe) + '</p></div>' +
          '<div class="card" style="margin:0"><p class="kpi-label">YTD Quota Attainment</p><p class="kpi-value mono ' + ragClass(ctx.ytdPct) + '" style="font-size:19px">' + ctx.ytdPct.toFixed(1) + '%</p><p class="kpi-sub">Through ' + esc(state.month) + '</p></div>' +
          '<div class="card" style="margin:0"><p class="kpi-label">Annual Attrition Impact</p><p class="kpi-value mono c-red" style="font-size:19px">' + fmtInr(ctx.lostAnnual) + '</p><p class="kpi-sub">' + ctx.lost.length + ' lost client record(s)</p></div>' +
          '</div>';

        html += '<div class="card"><div class="section-head"><div><h2 class="section-title">Region-Wise Target Ranking (' + esc(state.month) + ')</h2><p class="section-sub">Ranked by monthly quota attainment</p></div></div><div class="table-wrap"><table><thead><tr><th>Rank</th><th>Region</th><th class="num">Branches</th><th class="num">Target</th><th class="num">Achieved</th><th class="num">Gap</th><th class="num">Ach %</th><th class="num">FY Achieved</th></tr></thead><tbody>';
        ctx.regionPerf.forEach(function (r, idx) {
          html += '<tr><td class="mono">#' + (idx + 1) + '</td><td><strong>' + esc(r.name) + '</strong> (' + esc(r.code) + ')</td><td class="num">' + r.branchCount + '</td><td class="num">' + fmtL(r.target) + '</td><td class="num c-teal">' + fmtL(r.achieved) + '</td><td class="num">' + fmtL(r.gap) + '</td><td class="num ' + ragClass(r.pct) + '">' + r.pct.toFixed(1) + '%</td><td class="num">' + fmtL(r.ytdAch) + '</td></tr>';
        });
        html += '</tbody></table></div></div>';

        html += '<div class="card"><div class="section-head"><div><h2 class="section-title">Branch × Month Attainment Heatmap</h2><p class="section-sub">Monthly percentage achieved against branch target across FY 2026-27</p></div></div><div class="table-wrap"><table><thead><tr><th>Branch</th>';
        DATA.fiscalMonths.forEach(function (m) {
          html += '<th class="num">' + esc(m.slice(0, 3)) + '</th>';
        });
        html += '</tr></thead><tbody>';
        ctx.branches.forEach(function (b) {
          html += '<tr><td><strong>' + esc(b.name) + '</strong></td>';
          DATA.fiscalMonths.forEach(function (m, idx) {
            var tgt = monthTarget(b.id, idx);
            var ach = sumAch((DATA.achieved[b.id] || {})[m]);
            var pct = tgt > 0 ? (ach / tgt) * 100 : 0;
            var cls = ach <= 0 ? 'heat-0' : pct >= 100 ? 'heat-g' : pct >= 80 ? 'heat-a' : 'heat-r';
            html += '<td class="num"><span class="heat-cell mono ' + cls + '">' + (ach > 0 ? pct.toFixed(0) + '%' : '—') + '</span></td>';
          });
          html += '</tr>';
        });
        html += '</tbody></table></div></div>';
        return html;
      }

      function renderRevenue(ctx) {
        var catRows = DATA.categories.map(function (c) {
          var ct = 0, ca = 0;
          var qi = Math.floor(ctx.mIdx / 3);
          ctx.branches.forEach(function (b) {
            var bt = DATA.targets[b.id];
            if (bt && bt[c.key]) ct += (bt[c.key][qi] || 0) / 3;
            var ba = (DATA.achieved[b.id] || {})[state.month];
            if (ba) ca += ba[c.key] || 0;
          });
          return { label: c.label, target: ct, achieved: ca, pct: ct > 0 ? (ca / ct) * 100 : 0 };
        });

        var html = '<div class="card"><div class="section-head"><div><h2 class="section-title">Category Revenue Mix (' + esc(state.month) + ')</h2><p class="section-sub">Target vs. Achieved across the 5 revenue streams</p></div></div><div class="table-wrap"><table><thead><tr><th>Category</th><th class="num">Target</th><th class="num">Achieved</th><th class="num">Gap</th><th class="num">Ach %</th></tr></thead><tbody>';
        catRows.forEach(function (c) {
          html += '<tr><td><strong>' + esc(c.label) + '</strong></td><td class="num">' + fmtL(c.target) + '</td><td class="num c-teal">' + fmtL(c.achieved) + '</td><td class="num">' + fmtL(Math.max(0, c.target - c.achieved)) + '</td><td class="num ' + ragClass(c.pct) + '">' + c.pct.toFixed(1) + '%</td></tr>';
        });
        html += '</tbody></table></div></div>';

        html += '<div class="card"><div class="section-head"><div><h2 class="section-title">Branch-Wise Variance (' + esc(state.month) + ')</h2><p class="section-sub">Detailed branch quota attainment and shortfall breakdown</p></div></div><div class="table-wrap"><table><thead><tr><th>Branch</th><th>Region</th><th class="num">Target</th><th class="num">Achieved</th><th class="num">Gap</th><th class="num">Ach %</th><th>Status</th></tr></thead><tbody>';
        ctx.branchPerf.forEach(function (b) {
          html += '<tr><td><strong>' + esc(b.name) + '</strong></td><td>' + esc(b.regionName) + '</td><td class="num">' + fmtL(b.target) + '</td><td class="num">' + fmtL(b.achieved) + '</td><td class="num">' + fmtL(b.gap) + '</td><td class="num ' + ragClass(b.pct) + '">' + b.pct.toFixed(1) + '%</td><td class="' + ragClass(b.pct) + '">' + esc(ragLabel(b.pct)) + '</td></tr>';
        });
        html += '</tbody></table></div></div>';
        return html;
      }

      function renderPipeline(ctx) {
        var stages = ['Lead', 'Proposal Shared', 'Negotiation', 'Won'];
        var funnelHtml = '<div class="grid-4">';
        stages.forEach(function (st) {
          var list = ctx.deals.filter(function (d) { return d.stage === st; });
          var val = list.reduce(function (s, d) { return s + d.amount; }, 0);
          funnelHtml += '<div class="card" style="margin:0"><p class="kpi-label">' + esc(st) + '</p><p class="kpi-value mono">' + fmtL(val) + '</p><p class="kpi-sub">' + list.length + ' deal(s)</p></div>';
        });
        funnelHtml += '</div>';

        var sorted = ctx.deals.slice().sort(function (a, b) {
          return b.probabilityPct - a.probabilityPct || b.amount - a.amount;
        });
        var tbl = '<div class="card"><div class="section-head"><div><h2 class="section-title">Acquisition Pipeline Opportunities (' + sorted.length + ')</h2><p class="section-sub">Sorted by win probability and expected deal value</p></div></div><div class="table-wrap"><table><thead><tr><th>Client</th><th>Branch · Type</th><th>Lead Source</th><th>Stage</th><th>Month</th><th class="num">Value</th><th class="num">Prob %</th></tr></thead><tbody>';
        sorted.forEach(function (d) {
          var br = DATA.branches.find(function (b) { return b.id === d.branchId; });
          tbl += '<tr><td><strong>' + esc(d.clientName) + '</strong><br><span style="font-size:11px;color:#5A6B82">' + esc(d.contactPerson) + '</span></td><td>' + esc(br ? br.name : d.branchId) + ' · ' + esc(d.type) + ' · ' + esc(d.segment) + '</td><td>' + esc(d.leadSource) + '</td><td><strong>' + esc(d.stage) + '</strong></td><td class="mono">' + esc(d.month) + '</td><td class="num">' + fmtL(d.amount) + '</td><td class="num ' + (d.probabilityPct >= 70 ? 'c-green' : d.probabilityPct >= 40 ? 'c-amber' : 'c-red') + '">' + d.probabilityPct + '%</td></tr>';
        });
        if (sorted.length === 0) {
          tbl += '<tr><td colspan="7" style="text-align:center;color:#5A6B82;padding:24px">No pipeline deals in current scope.</td></tr>';
        }
        tbl += '</tbody></table></div></div>';
        return funnelHtml + tbl;
      }

      function renderOperations(ctx) {
        var lostTbl = '<div class="card"><div class="section-head"><div><h2 class="section-title">Lost Clients &amp; Attrition Impact (' + ctx.lost.length + ')</h2><p class="section-sub">Total annualized attrition: ' + fmtInr(ctx.lostAnnual) + '</p></div></div><div class="table-wrap"><table><thead><tr><th>Client</th><th>Industry · Competitor</th><th>Month</th><th class="num">Monthly Lost</th><th class="num">Annual Impact</th><th>Reason</th></tr></thead><tbody>';
        ctx.lost.forEach(function (l) {
          lostTbl += '<tr><td><strong>' + esc(l.clientName) + '</strong></td><td>' + esc(l.industry) + ' · ' + esc(l.competitorName) + '</td><td class="mono">' + esc(l.month) + '</td><td class="num c-red">' + fmtInr(l.monthlyBilling) + '</td><td class="num c-red">' + fmtInr(l.annualLoss) + '</td><td>' + esc(l.reasonForLoss) + '</td></tr>';
        });
        if (ctx.lost.length === 0) {
          lostTbl += '<tr><td colspan="6" style="text-align:center;color:#5A6B82;padding:24px">No lost client records in current scope.</td></tr>';
        }
        lostTbl += '</tbody></table></div></div>';

        var dailyTbl = '<div class="card"><div class="section-head"><div><h2 class="section-title">Daily Sales &amp; Collections Log (' + ctx.daily.length + ')</h2><p class="section-sub">Collected: ' + fmtInr(ctx.collections) + ' · Pending: ' + fmtInr(ctx.pendingColl) + '</p></div></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Branch</th><th>Submitted By</th><th class="num">Sales (INR)</th><th class="num">Collections</th><th class="num">Pending</th><th>Status</th></tr></thead><tbody>';
        ctx.daily.slice(0, 60).forEach(function (d) {
          var br = DATA.branches.find(function (b) { return b.id === d.branchId; });
          var totalSales = (d.newClientRevenue || 0) + (d.renewalRevenue || 0) + (d.oneTimeBusiness || 0);
          dailyTbl += '<tr><td class="mono">' + esc(d.date) + '</td><td>' + esc(br ? br.name : d.branchId) + '</td><td>' + esc(d.submittedBy) + '</td><td class="num">' + fmtInr(totalSales) + '</td><td class="num c-green">' + fmtInr(d.collections) + '</td><td class="num c-amber">' + fmtInr(d.pendingCollections) + '</td><td>' + esc(d.status) + '</td></tr>';
        });
        if (ctx.daily.length === 0) {
          dailyTbl += '<tr><td colspan="7" style="text-align:center;color:#5A6B82;padding:24px">No daily field entries in current scope.</td></tr>';
        }
        dailyTbl += '</tbody></table></div></div>';
        return lostTbl + dailyTbl;
      }

      function render() {
        var ctx = computeContext();
        var root = document.getElementById('appRoot');
        if (state.tab === 'dashboard') root.innerHTML = renderDashboard(ctx);
        else if (state.tab === 'revenue') root.innerHTML = renderRevenue(ctx);
        else if (state.tab === 'pipeline') root.innerHTML = renderPipeline(ctx);
        else root.innerHTML = renderOperations(ctx);
      }

      initControls();
      render();
    })();
  </script>
</body>
</html>`;

  const safeSlug = (state.company?.slug || 'salespulse').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const filename = `${safeSlug}_sales_ops_app_${state.activeMonth}.html`;

  return {
    html,
    filename,
    generatedAt,
    regionCount: ctx.regions.length,
    branchCount: ctx.branches.length,
  };
}

export interface HtmlExportResult {
  filename: string;
  generatedAt: string;
  regionCount: number;
  branchCount: number;
  sizeKb: number;
  html: string;
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export function triggerHtmlDownload(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 10000);
}

export function canUseFilePicker(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as SaveFilePickerWindow).showSaveFilePicker === 'function';
}

export async function saveHtmlWithPicker(
  html: string,
  filename: string
): Promise<'saved' | 'cancelled' | 'unsupported'> {
  const picker = (window as SaveFilePickerWindow).showSaveFilePicker;
  if (typeof picker !== 'function') return 'unsupported';
  try {
    const handle = await picker({
      suggestedName: filename,
      types: [
        {
          description: 'HTML Web Application',
          accept: { 'text/html': ['.html', '.htm'] },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(new Blob([html], { type: 'text/html;charset=utf-8' }));
    await writable.close();
    return 'saved';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function canShareHtmlOnDevice(filename: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    const probe = new File([''], filename, { type: 'text/html' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareHtmlOnDevice(
  html: string,
  filename: string,
  title: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  try {
    const file = new File([html], filename, { type: 'text/html;charset=utf-8' });
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      title,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function downloadApplicationHtml(
  state: SalesAppState,
  currentUser: UserAccount
): HtmlExportResult {
  const result = buildStandaloneAppHtml(state, currentUser);
  triggerHtmlDownload(result.html, result.filename);
  const sizeKb = Math.max(1, Math.round(new Blob([result.html]).size / 1024));
  return {
    filename: result.filename,
    generatedAt: result.generatedAt,
    regionCount: result.regionCount,
    branchCount: result.branchCount,
    sizeKb,
    html: result.html,
  };
}
