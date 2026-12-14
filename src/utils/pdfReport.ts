import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  BranchRecord,
  FiscalMonth,
  RegionRecord,
  SalesAppState,
  UserAccount,
} from '../types/sales';
import {
  computeBranchPerformance,
  computeRegionSummary,
  type BranchPerformanceRow,
  type RegionPerformanceRow,
} from './calculations';
import {
  CATEGORIES,
  FISCAL_MONTHS,
  getRagStatus,
  monthlyCategoryTarget,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from './formatters';

export interface PdfReportSummary {
  filename: string;
  activeMonth: FiscalMonth;
  generatedAt: string;
  monthlyTarget: number;
  monthlyAchieved: number;
  monthlyPct: number;
  balanceRequired: number;
  ytdTargetToDate: number;
  ytdAchieved: number;
  ytdPct: number;
  momGrowthPct: number | null;
  topRegion: RegionPerformanceRow | null;
  topRegions: RegionPerformanceRow[];
  collectionsInr: number;
  pendingCollectionsInr: number;
  pipelineLakhs: number;
  weightedPipelineLakhs: number;
  lostAnnualInr: number;
}

function pdfLakhs(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}Rs. ${Math.abs(n).toFixed(2)}L`;
}

function pdfCrOrLakhs(lakhs: number): string {
  const abs = Math.abs(lakhs);
  const sign = lakhs < 0 ? '-' : '';
  if (abs >= 100) {
    return `${sign}Rs. ${(abs / 100).toFixed(2)} Cr`;
  }
  return `${sign}Rs. ${abs.toFixed(2)} Lakhs`;
}

function pdfInr(rs: number): string {
  const sign = rs < 0 ? '-' : '';
  return `${sign}INR ${Math.round(Math.abs(rs)).toLocaleString('en-IN')}`;
}

function sanitizePdfText(val: string): string {
  // Replace characters outside basic WinAnsi (like ₹ or em-dash if needed) safely
  return val
    .replace(/₹/g, 'Rs. ')
    .replace(/→/g, '->')
    .replace(/—|–/g, '-');
}

function getLastAutoTableY(doc: jsPDF, fallback: number): number {
  const d = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return d.lastAutoTable?.finalY ?? fallback;
}

export function buildActiveMonthSummaryData(
  state: SalesAppState,
  scopedRegions: RegionRecord[],
  scopedBranches: BranchRecord[]
): Omit<PdfReportSummary, 'filename' | 'generatedAt'> {
  const activeMonth = state.activeMonth;
  const activeIdx = Math.max(0, FISCAL_MONTHS.indexOf(activeMonth));
  const prevMonth = activeIdx > 0 ? FISCAL_MONTHS[activeIdx - 1] : null;
  const branchIds = new Set(scopedBranches.map((b) => b.id));

  const topRegions = scopedRegions
    .map((r) => computeRegionSummary(state, r, activeMonth))
    .sort((a, b) => b.monthlyPct - a.monthlyPct || b.monthlyAchieved - a.monthlyAchieved);

  let monthlyTarget = 0;
  let monthlyAchieved = 0;
  let prevMonthlyAchieved = 0;
  let ytdTargetToDate = 0;
  let ytdAchieved = 0;

  scopedBranches.forEach((b) => {
    monthlyTarget += monthlyTotalTarget(state.targets[b.id], activeIdx);
    const currAch = state.achieved[b.id]?.[activeMonth];
    if (currAch) monthlyAchieved += sumMonthlyAchievement(currAch);

    if (prevMonth) {
      const prevAch = state.achieved[b.id]?.[prevMonth];
      if (prevAch) prevMonthlyAchieved += sumMonthlyAchievement(prevAch);
    }

    for (let i = 0; i <= activeIdx; i++) {
      ytdTargetToDate += monthlyTotalTarget(state.targets[b.id], i);
      const ach = state.achieved[b.id]?.[FISCAL_MONTHS[i]];
      if (ach) ytdAchieved += sumMonthlyAchievement(ach);
    }
  });

  const monthlyPct = monthlyTarget > 0 ? (monthlyAchieved / monthlyTarget) * 100 : 0;
  const balanceRequired = Math.max(0, monthlyTarget - monthlyAchieved);
  const ytdPct = ytdTargetToDate > 0 ? (ytdAchieved / ytdTargetToDate) * 100 : 0;

  let momGrowthPct: number | null = null;
  if (prevMonth && prevMonthlyAchieved > 0) {
    momGrowthPct = ((monthlyAchieved - prevMonthlyAchieved) / prevMonthlyAchieved) * 100;
  }

  const activeDaily = state.dailyEntries.filter(
    (d) => branchIds.has(d.branchId) && d.month === activeMonth
  );
  const collectionsInr = activeDaily.reduce((s, d) => s + d.collections, 0);
  const pendingCollectionsInr = activeDaily.reduce((s, d) => s + d.pendingCollections, 0);

  const activePipe = state.pipelineDeals.filter(
    (p) => branchIds.has(p.branchId) && p.stage !== 'Lost'
  );
  const pipelineLakhs = activePipe.reduce((s, p) => s + p.amount, 0);
  const weightedPipelineLakhs = activePipe.reduce(
    (s, p) => s + p.amount * (p.probabilityPct / 100),
    0
  );

  const lostAnnualInr = state.lostClients
    .filter((l) => branchIds.has(l.branchId))
    .reduce((s, l) => s + l.annualLoss, 0);

  return {
    activeMonth,
    monthlyTarget,
    monthlyAchieved,
    monthlyPct,
    balanceRequired,
    ytdTargetToDate,
    ytdAchieved,
    ytdPct,
    momGrowthPct,
    topRegion: topRegions[0] ?? null,
    topRegions,
    collectionsInr,
    pendingCollectionsInr,
    pipelineLakhs,
    weightedPipelineLakhs,
    lostAnnualInr,
  };
}

export function generateMonthlyMisPdfReport(params: {
  state: SalesAppState;
  currentUser: UserAccount;
  scopedRegions: RegionRecord[];
  scopedBranches: BranchRecord[];
  scopeLabel: string;
}): PdfReportSummary {
  const { state, currentUser, scopedRegions, scopedBranches, scopeLabel } = params;
  const summaryData = buildActiveMonthSummaryData(state, scopedRegions, scopedBranches);
  const branchRows: BranchPerformanceRow[] = scopedBranches
    .map((b) => computeBranchPerformance(state, b, state.activeMonth))
    .sort((a, b) => b.monthlyPct - a.monthlyPct || b.monthlyAchieved - a.monthlyAchieved);

  const activeIdx = Math.max(0, FISCAL_MONTHS.indexOf(state.activeMonth));
  const companyName = sanitizePdfText(state.company?.name || 'Salespulse');
  const preparedBy = sanitizePdfText(currentUser.fullName || currentUser.email);
  const generatedAt = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // --- Header Band ---
  doc.setFillColor(16, 35, 63); // #10233F
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(46, 139, 132); // #2E8B84 teal accent strip
  doc.rect(0, 34, pageWidth, 1.5, 'F');

  let titleStartX = margin;
  const logoUrl = state.company?.logoUrl;
  if (
    logoUrl &&
    (logoUrl.startsWith('data:image/png;base64,') ||
      logoUrl.startsWith('data:image/jpeg;base64,') ||
      logoUrl.startsWith('data:image/jpg;base64,'))
  ) {
    try {
      const imgFormat = logoUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 7, 18, 18, 2, 2, 'F');
      doc.addImage(logoUrl, imgFormat, margin + 1.5, 8.5, 15, 15);
      titleStartX = margin + 22;
    } catch {
      titleStartX = margin;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(companyName, titleStartX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(`Monthly MIS Executive Summary - ${state.activeMonth} (FY 2026-27)`, titleStartX, 20.5);

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Scope: ${sanitizePdfText(scopeLabel)} (${scopedRegions.length} region${
      scopedRegions.length === 1 ? '' : 's'
    }, ${scopedBranches.length} branch${scopedBranches.length === 1 ? '' : 'es'})`,
    titleStartX,
    27
  );

  doc.setTextColor(203, 213, 225);
  doc.text(`Prepared by: ${preparedBy}`, pageWidth - margin, 14, { align: 'right' });
  doc.text(`Generated: ${sanitizePdfText(generatedAt)}`, pageWidth - margin, 19.5, { align: 'right' });

  // --- Key Revenue Metrics Grid ---
  let cursorY = 43;
  doc.setTextColor(16, 35, 63);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Key Revenue Metrics (${state.activeMonth})`, margin, cursorY);

  cursorY += 4;
  const rag = getRagStatus(summaryData.monthlyPct);
  const kpiCards = [
    {
      label: `${state.activeMonth} Target`,
      value: pdfCrOrLakhs(summaryData.monthlyTarget),
      sub: `YTD Target: ${pdfCrOrLakhs(summaryData.ytdTargetToDate)}`,
      accent: [16, 35, 63] as [number, number, number],
    },
    {
      label: `${state.activeMonth} Achieved`,
      value: pdfCrOrLakhs(summaryData.monthlyAchieved),
      sub:
        summaryData.momGrowthPct !== null
          ? `MoM Growth: ${summaryData.momGrowthPct >= 0 ? '+' : ''}${summaryData.momGrowthPct.toFixed(1)}%`
          : `YTD Achieved: ${pdfCrOrLakhs(summaryData.ytdAchieved)}`,
      accent: [46, 139, 132] as [number, number, number],
    },
    {
      label: 'Quota Attainment %',
      value: `${summaryData.monthlyPct.toFixed(2)}%`,
      sub: sanitizePdfText(rag.shortLabel),
      accent:
        rag.band === 'green'
          ? ([21, 128, 61] as [number, number, number])
          : rag.band === 'amber'
          ? ([180, 83, 9] as [number, number, number])
          : ([185, 28, 28] as [number, number, number]),
    },
    {
      label: summaryData.balanceRequired > 0 ? 'Balance Required' : 'Target Surplus',
      value:
        summaryData.balanceRequired > 0
          ? pdfCrOrLakhs(summaryData.balanceRequired)
          : pdfCrOrLakhs(summaryData.monthlyAchieved - summaryData.monthlyTarget),
      sub: `YTD Attainment: ${summaryData.ytdPct.toFixed(1)}%`,
      accent: [16, 35, 63] as [number, number, number],
    },
  ];

  const cardGap = 3;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 21;

  kpiCards.forEach((card, idx) => {
    const x = margin + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(221, 227, 236);
    doc.roundedRect(x, cursorY, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(90, 107, 130);
    doc.text(card.label, x + 3, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...card.accent);
    doc.text(card.value, x + 3, cursorY + 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(107, 124, 147);
    doc.text(card.sub, x + 3, cursorY + 17.8);
  });

  cursorY += cardH + 5;

  // Secondary Operational Metrics Strip
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(221, 227, 236);
  doc.roundedRect(margin, cursorY, contentWidth, 12, 1.5, 1.5, 'FD');

  const opCols = [
    `${state.activeMonth} Collections: ${pdfInr(summaryData.collectionsInr)}`,
    `Pending Collections: ${pdfInr(summaryData.pendingCollectionsInr)}`,
    `Active Pipeline: ${pdfLakhs(summaryData.pipelineLakhs)} (Wtd ${pdfLakhs(summaryData.weightedPipelineLakhs)})`,
    `Annual Attrition Impact: ${pdfInr(summaryData.lostAnnualInr)}`,
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 70, 94);
  opCols.forEach((text, i) => {
    const colX = margin + 3 + i * (contentWidth / 4);
    doc.text(text, colX, cursorY + 7.2);
  });

  cursorY += 19;

  // --- Section 1: Top-Performing Regions ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(16, 35, 63);
  doc.text(`Top-Performing Regions (${state.activeMonth})`, margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 2.5,
    margin: { left: margin, right: margin },
    head: [
      [
        'Rank',
        'Region',
        'Branches',
        `${state.activeMonth} Target`,
        `${state.activeMonth} Achieved`,
        'Ach %',
        'Gap / Surplus',
        'YTD Achieved',
        'Pipeline',
      ],
    ],
    body: summaryData.topRegions.map((r, i) => {
      const variance = r.monthlyAchieved - r.monthlyTarget;
      return [
        `#${i + 1}`,
        `${sanitizePdfText(r.regionName)} (${r.regionCode})`,
        String(r.branchCount),
        pdfLakhs(r.monthlyTarget),
        pdfLakhs(r.monthlyAchieved),
        `${r.monthlyPct.toFixed(1)}%`,
        variance >= 0 ? `+${pdfLakhs(variance)}` : pdfLakhs(variance),
        pdfLakhs(r.ytdAchieved),
        pdfLakhs(r.pipelineLakhs),
      ];
    }),
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [16, 35, 63],
      lineColor: [238, 242, 246],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [16, 35, 63],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 16 },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 0) {
        data.cell.styles.fillColor = [236, 253, 245];
      }
      if (data.section === 'body' && data.column.index === 5) {
        const reg = summaryData.topRegions[data.row.index];
        if (reg) {
          data.cell.styles.textColor =
            reg.monthlyPct >= 100
              ? [21, 128, 61]
              : reg.monthlyPct >= 80
              ? [180, 83, 9]
              : [185, 28, 28];
        }
      }
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 35) + 8;

  // --- Section 2: Category Revenue Mix ---
  if (cursorY > pageHeight - 58) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(16, 35, 63);
  doc.text(`Revenue Mix by Category (${state.activeMonth})`, margin, cursorY);

  const categoryRows = CATEGORIES.map((cat) => {
    let target = 0;
    let achieved = 0;
    scopedBranches.forEach((b) => {
      target += monthlyCategoryTarget(state.targets[b.id], cat.key, activeIdx);
      achieved += state.achieved[b.id]?.[state.activeMonth]?.[cat.key] || 0;
    });
    const pct = target > 0 ? (achieved / target) * 100 : 0;
    const share =
      summaryData.monthlyAchieved > 0 ? (achieved / summaryData.monthlyAchieved) * 100 : 0;
    return [
      sanitizePdfText(cat.label),
      pdfLakhs(target),
      pdfLakhs(achieved),
      `${pct.toFixed(1)}%`,
      `${share.toFixed(1)}%`,
    ];
  });

  autoTable(doc, {
    startY: cursorY + 2.5,
    margin: { left: margin, right: margin },
    head: [['Revenue Category', `${state.activeMonth} Target`, `${state.activeMonth} Achieved`, 'Ach %', 'Mix Share %']],
    body: categoryRows,
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [16, 35, 63],
      lineColor: [238, 242, 246],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [46, 139, 132],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 35) + 8;

  // --- Section 3: Branch-Wise Performance Breakdown ---
  if (cursorY > pageHeight - 55) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(16, 35, 63);
  doc.text(`Branch-Wise Performance Breakdown (${state.activeMonth})`, margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 2.5,
    margin: { left: margin, right: margin },
    head: [
      [
        'Branch',
        'Region',
        `${state.activeMonth} Target`,
        `${state.activeMonth} Achieved`,
        'Gap (L)',
        'Ach %',
        'Status',
      ],
    ],
    body: branchRows.map((b) => {
      const st = getRagStatus(b.monthlyPct);
      return [
        sanitizePdfText(b.branchName),
        sanitizePdfText(b.regionName),
        pdfLakhs(b.monthlyTarget),
        pdfLakhs(b.monthlyAchieved),
        pdfLakhs(b.monthlyGap),
        `${b.monthlyPct.toFixed(1)}%`,
        sanitizePdfText(st.shortLabel),
      ];
    }),
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2.1,
      textColor: [16, 35, 63],
      lineColor: [238, 242, 246],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [16, 35, 63],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && (data.column.index === 5 || data.column.index === 6)) {
        const branch = branchRows[data.row.index];
        if (branch) {
          data.cell.styles.textColor =
            branch.monthlyPct >= 100
              ? [21, 128, 61]
              : branch.monthlyPct >= 80
              ? [180, 83, 9]
              : [185, 28, 28];
        }
      }
    },
  });

  cursorY = getLastAutoTableY(doc, cursorY + 35) + 8;

  // --- Executive Highlights Box ---
  const underperformingBranches = branchRows.filter(
    (b) => b.monthlyTarget > 0 && b.monthlyPct < 80
  );
  const topBranch = branchRows[0];
  const notes: string[] = [];

  if (summaryData.topRegion) {
    notes.push(
      `Top-Performing Region: ${sanitizePdfText(summaryData.topRegion.regionName)} Region led ${state.activeMonth} at ${summaryData.topRegion.monthlyPct.toFixed(1)}% quota attainment (${pdfLakhs(summaryData.topRegion.monthlyAchieved)} vs ${pdfLakhs(summaryData.topRegion.monthlyTarget)} target).`
    );
  }
  if (topBranch) {
    notes.push(
      `Leading Branch: ${sanitizePdfText(topBranch.branchName)} (${sanitizePdfText(topBranch.regionName)}) achieved ${topBranch.monthlyPct.toFixed(1)}% (${pdfLakhs(topBranch.monthlyAchieved)}).`
    );
  }
  if (underperformingBranches.length > 0) {
    notes.push(
      `Focus Branches (<80% Target): ${underperformingBranches
        .slice(0, 4)
        .map((b) => `${sanitizePdfText(b.branchName)} (${b.monthlyPct.toFixed(1)}%)`)
        .join(', ')}${underperformingBranches.length > 4 ? ` +${underperformingBranches.length - 4} more` : ''}.`
    );
  } else if (branchRows.length > 0) {
    notes.push(`All ${branchRows.length} active branches are tracking at or above 80% quota attainment in ${state.activeMonth}.`);
  }
  notes.push(
    `Pipeline & Collections: Weighted acquisition pipeline stands at ${pdfLakhs(summaryData.weightedPipelineLakhs)} (${pdfLakhs(summaryData.pipelineLakhs)} total), with ${pdfInr(summaryData.collectionsInr)} collected in ${state.activeMonth}.`
  );

  if (cursorY > pageHeight - 40) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(16, 35, 63);
  doc.text('Executive Summary Notes', margin, cursorY);

  cursorY += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 70, 94);
  notes.forEach((note) => {
    const lines = doc.splitTextToSize(`- ${note}`, contentWidth - 4);
    doc.text(lines, margin + 2, cursorY);
    cursorY += lines.length * 4 + 1.5;
  });

  // --- Footer on All Pages ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(221, 227, 236);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 124, 147);
    doc.text(
      `${companyName} · MIS Executive Summary (${state.activeMonth})`,
      margin,
      pageHeight - 6.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, {
      align: 'right',
    });
  }

  const safeCompany = (state.company?.slug || 'salespulse')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  const safeScope = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const filename = `${safeCompany}_MIS_Summary_${safeScope}_${state.activeMonth}.pdf`;
  doc.save(filename);

  return {
    ...summaryData,
    filename,
    generatedAt,
  };
}
