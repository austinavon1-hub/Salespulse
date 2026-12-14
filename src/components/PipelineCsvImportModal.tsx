import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type {
  AcquisitionStage,
  BranchRecord,
  FiscalMonth,
  PipelineDeal,
  PipelineType,
  RecurrenceType,
  Segment,
  UserAccount,
} from '../types/sales';
import {
  ACQUISITION_STAGES,
  FISCAL_MONTHS,
  fmtLakhs,
  LEAD_SOURCES,
  SEGMENTS,
  stageProbabilityDefault,
} from '../utils/formatters';

interface PipelineCsvImportModalProps {
  isOpen: boolean;
  branches: BranchRecord[];
  activeMonth: FiscalMonth;
  currentUser: UserAccount;
  onClose: () => void;
  onImportDeals: (deals: PipelineDeal[]) => Promise<void>;
}

type TargetFieldKey =
  | 'clientName'
  | 'amount'
  | 'contactPerson'
  | 'branchId'
  | 'leadSource'
  | 'type'
  | 'segment'
  | 'recurring'
  | 'month'
  | 'stage'
  | 'probabilityPct'
  | 'ownerName';

interface TargetFieldSpec {
  key: TargetFieldKey;
  label: string;
  required: boolean;
  hint: string;
  aliases: string[];
}

const TARGET_FIELDS: TargetFieldSpec[] = [
  {
    key: 'clientName',
    label: 'Client / Prospect Name',
    required: true,
    hint: 'Company or account name',
    aliases: ['clientname', 'client', 'company', 'companyname', 'prospect', 'account', 'accountname', 'leadname', 'organization'],
  },
  {
    key: 'amount',
    label: 'Expected Revenue (₹ Lakhs)',
    required: true,
    hint: 'Numeric value in ₹ Lakhs (e.g. 12.50)',
    aliases: ['amount', 'revenue', 'expectedrevenue', 'expectedrev', 'value', 'dealvalue', 'lakhs', 'rev', 'revenuelakhs'],
  },
  {
    key: 'contactPerson',
    label: 'Contact Person',
    required: false,
    hint: 'Primary buyer / stakeholder',
    aliases: ['contactperson', 'contact', 'contactname', 'poc', 'decisionmaker', 'person'],
  },
  {
    key: 'branchId',
    label: 'Branch / City',
    required: false,
    hint: 'Matches branch name, ID, or city',
    aliases: ['branchid', 'branch', 'branchname', 'city', 'location', 'hub', 'office'],
  },
  {
    key: 'leadSource',
    label: 'Lead Source',
    required: false,
    hint: 'Inbound, Cold Outreach, Referral, etc.',
    aliases: ['leadsource', 'source', 'channel', 'origin'],
  },
  {
    key: 'type',
    label: 'Pipeline Type',
    required: false,
    hint: 'NEW or MINING',
    aliases: ['type', 'pipelinetype', 'dealtype', 'category'],
  },
  {
    key: 'segment',
    label: 'Business Segment',
    required: false,
    hint: 'CR, MR, BSS, or LMD',
    aliases: ['segment', 'vertical', 'sector', 'businessunit'],
  },
  {
    key: 'recurring',
    label: 'Billing Type',
    required: false,
    hint: 'Recurring or One Time',
    aliases: ['recurring', 'billing', 'billingtype', 'recurrence', 'frequency'],
  },
  {
    key: 'month',
    label: 'Target Fiscal Month',
    required: false,
    hint: 'e.g. Jun-26, Jul-26, Mar-27',
    aliases: ['month', 'targetmonth', 'fiscalmonth', 'closingmonth', 'expectedmonth'],
  },
  {
    key: 'stage',
    label: 'Acquisition Stage',
    required: false,
    hint: 'Lead, Proposal Shared, Negotiation, Won, Lost',
    aliases: ['stage', 'dealstage', 'status', 'pipelinestage', 'funnelstage'],
  },
  {
    key: 'probabilityPct',
    label: 'Win Probability %',
    required: false,
    hint: '0 to 100 (auto-set from stage if blank)',
    aliases: ['probabilitypct', 'probability', 'prob', 'winprobability', 'confidence'],
  },
  {
    key: 'ownerName',
    label: 'Deal Owner',
    required: false,
    hint: 'Assigned salesperson name',
    aliases: ['ownername', 'owner', 'salesowner', 'assignee', 'rep', 'accountowner'],
  },
];

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 250;

function detectDelimiter(sampleText: string): string {
  const firstLine = sampleText.split(/\r?\n/)[0] || '';
  const candidates = [',', ';', '\t'];
  let best = ',';
  let maxCount = 0;
  for (const delim of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === delim) count++;
    }
    if (count > maxCount) {
      maxCount = count;
      best = delim;
    }
  }
  return best;
}

function parseCsvText(rawText: string): { headers: string[]; rows: string[][] } {
  const text = rawText.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const parsedRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) parsedRows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) parsedRows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== '')) parsedRows.push(row);

  if (parsedRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = parsedRows[0].map((h, idx) => h || `Column ${idx + 1}`);
  const dataRows = parsedRows.slice(1).map((r) => {
    const padded = [...r];
    while (padded.length < headers.length) padded.push('');
    return padded.slice(0, headers.length);
  });

  return { headers, rows: dataRows };
}

function normalizeHeaderKey(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function autoMapColumns(headers: string[]): Record<TargetFieldKey, number | null> {
  const mapping = {} as Record<TargetFieldKey, number | null>;
  const claimed = new Set<number>();

  TARGET_FIELDS.forEach((field) => {
    mapping[field.key] = null;
    const normalizedHeaders = headers.map(normalizeHeaderKey);
    // Exact alias pass first
    let matchIdx = normalizedHeaders.findIndex(
      (nh, idx) => !claimed.has(idx) && field.aliases.includes(nh)
    );
    // Substring fallback pass
    if (matchIdx === -1) {
      matchIdx = normalizedHeaders.findIndex(
        (nh, idx) =>
          !claimed.has(idx) &&
          field.aliases.some((alias) => alias.length >= 4 && nh.includes(alias))
      );
    }
    if (matchIdx !== -1) {
      mapping[field.key] = matchIdx;
      claimed.add(matchIdx);
    }
  });

  return mapping;
}

function normalizeBranch(raw: string, branches: BranchRecord[], fallbackId: string): BranchRecord | undefined {
  const clean = raw.trim().toLowerCase();
  if (clean) {
    const match = branches.find(
      (b) =>
        b.id.toLowerCase() === clean ||
        b.name.toLowerCase() === clean ||
        b.city.toLowerCase() === clean ||
        b.name.toLowerCase().includes(clean) ||
        clean.includes(b.name.toLowerCase())
    );
    if (match) return match;
  }
  return branches.find((b) => b.id === fallbackId) || branches[0];
}

function normalizeMonth(raw: string, fallback: FiscalMonth): FiscalMonth {
  const clean = raw.trim().toLowerCase();
  if (!clean) return fallback;
  const exact = FISCAL_MONTHS.find((m) => m.toLowerCase() === clean);
  if (exact) return exact;
  const shortPrefix = clean.slice(0, 3);
  const byPrefix = FISCAL_MONTHS.find((m) => m.toLowerCase().startsWith(shortPrefix));
  if (byPrefix) return byPrefix;
  // Support YYYY-MM like 2026-06
  const isoMatch = clean.match(/^20(26|27)-(\d{2})$/);
  if (isoMatch) {
    const mm = Number(isoMatch[2]);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const name = monthNames[mm - 1];
    if (name) {
      const found = FISCAL_MONTHS.find((m) => m.startsWith(name));
      if (found) return found;
    }
  }
  return fallback;
}

function normalizeStage(raw: string, fallback: AcquisitionStage): AcquisitionStage {
  const clean = raw.trim().toLowerCase();
  if (!clean) return fallback;
  if (clean.includes('won')) return 'Won';
  if (clean.includes('lost') || clean.includes('drop')) return 'Lost';
  if (clean.includes('neg')) return 'Negotiation';
  if (clean.includes('prop') || clean.includes('quote')) return 'Proposal Shared';
  if (clean.includes('lead') || clean.includes('new') || clean.includes('qual')) return 'Lead';
  const exact = ACQUISITION_STAGES.find((s) => s.toLowerCase() === clean);
  return exact || fallback;
}

function normalizeType(raw: string, fallback: PipelineType): PipelineType {
  const clean = raw.trim().toLowerCase();
  if (!clean) return fallback;
  if (clean.includes('min') || clean.includes('upsell') || clean.includes('expan')) return 'MINING';
  if (clean.includes('new')) return 'NEW';
  return fallback;
}

function normalizeSegment(raw: string, fallback: Segment): Segment {
  const clean = raw.trim().toUpperCase();
  if ((SEGMENTS as string[]).includes(clean)) return clean as Segment;
  return fallback;
}

function normalizeRecurrence(raw: string, fallback: RecurrenceType): RecurrenceType {
  const clean = raw.trim().toLowerCase();
  if (!clean) return fallback;
  if (clean.includes('one')) return 'One Time';
  if (clean.includes('rec') || clean.includes('month')) return 'Recurring';
  return fallback;
}

function parseNumericAmount(raw: string): number {
  const cleaned = raw.replace(/[₹$,\s]/g, '').replace(/(lakhs?|l)$/i, '');
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : NaN;
}

interface ParsedPreviewRow {
  rowNumber: number;
  valid: boolean;
  errors: string[];
  deal: PipelineDeal | null;
}

export const PipelineCsvImportModal: React.FC<PipelineCsvImportModalProps> = ({
  isOpen,
  branches,
  activeMonth,
  currentUser,
  onClose,
  onImportDeals,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<'upload' | 'map' | 'preview'>('upload');
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [columnMap, setColumnMap] = useState<Record<TargetFieldKey, number | null>>({
    clientName: null,
    amount: null,
    contactPerson: null,
    branchId: null,
    leadSource: null,
    type: null,
    segment: null,
    recurring: null,
    month: null,
    stage: null,
    probabilityPct: null,
    ownerName: null,
  });

  // Fallback defaults for unmapped or empty cells
  const [defaultBranchId, setDefaultBranchId] = useState<string>(branches[0]?.id || '');
  const [defaultMonth, setDefaultMonth] = useState<FiscalMonth>(activeMonth);
  const [defaultStage, setDefaultStage] = useState<AcquisitionStage>('Lead');
  const [defaultType, setDefaultType] = useState<PipelineType>('NEW');
  const [defaultSegment, setDefaultSegment] = useState<Segment>('LMD');
  const [defaultRecurring, setDefaultRecurring] = useState<RecurrenceType>('Recurring');
  const [defaultLeadSource, setDefaultLeadSource] = useState<string>(LEAD_SOURCES[0]);

  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!branches.some((b) => b.id === defaultBranchId) && branches[0]) {
      setDefaultBranchId(branches[0].id);
    }
  }, [branches, defaultBranchId]);

  useEffect(() => {
    setDefaultMonth(activeMonth);
  }, [activeMonth]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, importing, onClose]);

  const resetState = () => {
    setStep('upload');
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setParseError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    setParseError(null);
    if (file.size > MAX_FILE_BYTES) {
      setParseError('CSV file exceeds 2 MB limit. Split into smaller batches and retry.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const { headers: parsedHeaders, rows: parsedData } = parseCsvText(content);
      if (parsedHeaders.length === 0 || parsedData.length === 0) {
        setParseError('No data rows found. Ensure your CSV has a header row and at least one lead.');
        return;
      }
      if (parsedData.length > MAX_IMPORT_ROWS) {
        setParseError(
          `CSV has ${parsedData.length} rows. Maximum ${MAX_IMPORT_ROWS} leads can be imported per batch.`
        );
        return;
      }
      setFileName(file.name);
      setHeaders(parsedHeaders);
      setRawRows(parsedData);
      setColumnMap(autoMapColumns(parsedHeaders));
      setStep('map');
    };
    reader.onerror = () => {
      setParseError('Unable to read the selected CSV file.');
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const sampleBranchA = branches[0]?.name || 'Mumbai';
    const sampleBranchB = branches[1]?.name || sampleBranchA;
    const csvLines = [
      'Client Name,Contact Person,Branch,Lead Source,Type,Segment,Billing,Target Month,Expected Revenue (Lakhs),Stage,Probability %,Owner Name',
      `"BlueDart Express Hub","Rohan Mehta","${sampleBranchA}","Inbound Enterprise RFx","NEW","LMD","Recurring","${activeMonth}",18.50,"Proposal Shared",45,"${currentUser.fullName}"`,
      `"Zepto Dark Store Ops","Ananya Iyer","${sampleBranchB}","Field Sales Cold Outreach","MINING","BSS","Recurring","${activeMonth}",12.00,"Negotiation",75,"${currentUser.fullName}"`,
      `"Tata Croma Fulfillment","Vikram Joshi","${sampleBranchA}","Existing Account Referral","NEW","CR","One Time","${activeMonth}",8.75,"Lead",20,"${currentUser.fullName}"`,
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pipeline_leads_template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const previewRows = useMemo<ParsedPreviewRow[]>(() => {
    const baseId = Date.now();
    return rawRows.map((row, idx) => {
      const readVal = (key: TargetFieldKey) => {
        const colIdx = columnMap[key];
        return colIdx !== null && colIdx >= 0 ? (row[colIdx] ?? '').trim() : '';
      };

      const errors: string[] = [];
      const clientName = readVal('clientName');
      if (!clientName) errors.push('Missing Client Name');

      const rawAmount = readVal('amount');
      const parsedAmount = parseNumericAmount(rawAmount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        errors.push('Invalid Revenue (> 0 required)');
      }

      const branchObj = normalizeBranch(readVal('branchId'), branches, defaultBranchId);
      if (!branchObj) errors.push('No valid branch available');

      const stage = normalizeStage(readVal('stage'), defaultStage);
      const rawProb = readVal('probabilityPct').replace(/%/g, '').trim();
      const parsedProb = rawProb ? Number(rawProb) : stageProbabilityDefault(stage).pct;
      const probabilityPct = Number.isFinite(parsedProb)
        ? Math.min(100, Math.max(0, Math.round(parsedProb)))
        : stageProbabilityDefault(stage).pct;
      const probabilityBand =
        probabilityPct >= 70 ? 'High' : probabilityPct >= 40 ? 'Medium' : 'Low';

      if (errors.length > 0 || !branchObj) {
        return { rowNumber: idx + 2, valid: false, errors, deal: null };
      }

      const deal: PipelineDeal = {
        id: baseId + idx,
        branchId: branchObj.id,
        regionId: branchObj.regionId,
        clientName,
        contactPerson: readVal('contactPerson') || 'Procurement Lead',
        leadSource: readVal('leadSource') || defaultLeadSource,
        type: normalizeType(readVal('type'), defaultType),
        segment: normalizeSegment(readVal('segment'), defaultSegment),
        recurring: normalizeRecurrence(readVal('recurring'), defaultRecurring),
        month: normalizeMonth(readVal('month'), defaultMonth),
        amount: Number(parsedAmount.toFixed(2)),
        probabilityPct,
        probabilityBand,
        stage,
        ownerName: readVal('ownerName') || currentUser.fullName,
        createdBy: currentUser.fullName,
      };

      return { rowNumber: idx + 2, valid: true, errors: [], deal };
    });
  }, [
    rawRows,
    columnMap,
    branches,
    defaultBranchId,
    defaultMonth,
    defaultStage,
    defaultType,
    defaultSegment,
    defaultRecurring,
    defaultLeadSource,
    currentUser.fullName,
  ]);

  const validDeals = useMemo(
    () => previewRows.filter((r) => r.valid && r.deal).map((r) => r.deal!),
    [previewRows]
  );
  const invalidRows = useMemo(() => previewRows.filter((r) => !r.valid), [previewRows]);
  const totalImportValue = useMemo(
    () => validDeals.reduce((sum, d) => sum + d.amount, 0),
    [validDeals]
  );

  const requiredMapped = columnMap.clientName !== null && columnMap.amount !== null;

  const handleConfirmImport = async () => {
    if (validDeals.length === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      await onImportDeals(validDeals);
      resetState();
      onClose();
    } catch (err: unknown) {
      setParseError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EEF2F6] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-[#2E8B84] shrink-0" />
            <div className="min-w-0">
              <h2 id="csv-import-title" className="text-base font-semibold text-[#10233F] truncate">
                Bulk Import Pipeline Leads (CSV)
              </h2>
              <p className="text-xs text-[#5A6B82]">
                {step === 'upload'
                  ? 'Step 1 of 3 · Upload your CSV file or download a sample template'
                  : step === 'map'
                  ? `Step 2 of 3 · Map CSV columns to PipelineDeal fields (${rawRows.length} rows detected)`
                  : `Step 3 of 3 · Review ${validDeals.length} ready leads before saving`}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={importing}
            onClick={() => {
              resetState();
              onClose();
            }}
            aria-label="Close CSV import dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#5A6B82] hover:bg-[#F3F5F7] hover:text-[#10233F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-[#EEF2F6] flex items-center gap-4 text-xs">
          {[
            { id: 'upload', label: '01. Upload CSV' },
            { id: 'map', label: '02. Map Columns' },
            { id: 'preview', label: '03. Validate & Import' },
          ].map((s) => (
            <span
              key={s.id}
              className={`font-medium ${
                step === s.id ? 'text-[#10233F] font-semibold' : 'text-[#6B7C93]'
              }`}
            >
              {s.label}
            </span>
          ))}
          {fileName && (
            <span className="ml-auto font-mono text-[11px] text-[#5A6B82] truncate max-w-[240px]">
              {fileName}
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {parseError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg px-4 py-2.5 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* STEP 1: UPLOAD */}
          {step === 'upload' && (
            <div className="space-y-5">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                className="border-2 border-dashed border-[#CBD5E1] hover:border-[#2E8B84] bg-[#F8FAFC] rounded-xl p-8 text-center space-y-3 transition-colors"
              >
                <Upload className="w-8 h-8 text-[#2E8B84] mx-auto" />
                <div>
                  <p className="text-sm font-semibold text-[#10233F]">
                    Drop your leads CSV file here, or browse from disk
                  </p>
                  <p className="text-xs text-[#5A6B82] mt-1">
                    Supports comma, semicolon, or tab-separated `.csv` files up to 2 MB (max{' '}
                    {MAX_IMPORT_ROWS} rows per batch).
                  </p>
                </div>
                <div>
                  <label className="min-h-[42px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Select CSV File</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => handleFileSelected(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="border border-[#DDE3EC] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#10233F]">
                    Need a formatted spreadsheet to start?
                  </p>
                  <p className="text-xs text-[#5A6B82] mt-0.5">
                    Download a sample CSV pre-populated with your branch names and PipelineDeal
                    columns.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="min-h-[40px] px-4 border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#10233F] text-xs font-semibold rounded-lg inline-flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#2E8B84]" />
                  <span>Download Sample CSV</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: MAP COLUMNS */}
          {step === 'map' && (
            <div className="space-y-5">
              <div className="overflow-x-auto border border-[#DDE3EC] rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#DDE3EC] text-[#5A6B82]">
                      <th className="py-2.5 px-3 text-left font-semibold">PipelineDeal Field</th>
                      <th className="py-2.5 px-3 text-left font-semibold">CSV Source Column</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Row 1 Sample</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {TARGET_FIELDS.map((field) => {
                      const mappedIdx = columnMap[field.key];
                      const sampleVal =
                        mappedIdx !== null && rawRows[0] ? rawRows[0][mappedIdx] || '—' : 'Default';
                      return (
                        <tr key={field.key}>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[#10233F]">
                              {field.label}
                              {field.required && <span className="text-[#DC2626] ml-0.5">*</span>}
                            </p>
                            <p className="text-[11px] text-[#6B7C93]">{field.hint}</p>
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              aria-label={`Map column for ${field.label}`}
                              value={mappedIdx === null ? '' : String(mappedIdx)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setColumnMap((prev) => ({
                                  ...prev,
                                  [field.key]: val === '' ? null : Number(val),
                                }));
                              }}
                              className="w-full min-h-[38px] px-2.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F]"
                            >
                              <option value="">
                                {field.required
                                  ? '— Select Required Column —'
                                  : '— Use Default Fallback —'}
                              </option>
                              {headers.map((h, idx) => (
                                <option key={`${h}-${idx}`} value={String(idx)}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-[#33465E] max-w-[200px] truncate">
                            {sampleVal}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Fallback Defaults for Unmapped / Blank Cells */}
              <div className="border border-[#DDE3EC] rounded-xl p-4 space-y-3">
                <p className="text-xs font-semibold text-[#10233F]">
                  Fallback Defaults (used when a column is unmapped or blank)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Default Branch
                    </label>
                    <select
                      value={defaultBranchId}
                      onChange={(e) => setDefaultBranchId(e.target.value)}
                      className="w-full min-h-[38px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Target Month
                    </label>
                    <select
                      value={defaultMonth}
                      onChange={(e) => setDefaultMonth(e.target.value as FiscalMonth)}
                      className="w-full min-h-[38px] px-2 text-xs font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {FISCAL_MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Default Stage
                    </label>
                    <select
                      value={defaultStage}
                      onChange={(e) => setDefaultStage(e.target.value as AcquisitionStage)}
                      className="w-full min-h-[38px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {ACQUISITION_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Default Type
                    </label>
                    <select
                      value={defaultType}
                      onChange={(e) => setDefaultType(e.target.value as PipelineType)}
                      className="w-full min-h-[38px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      <option value="NEW">NEW</option>
                      <option value="MINING">MINING</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Default Segment
                    </label>
                    <select
                      value={defaultSegment}
                      onChange={(e) => setDefaultSegment(e.target.value as Segment)}
                      className="w-full min-h-[38px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {SEGMENTS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Default Billing
                    </label>
                    <select
                      value={defaultRecurring}
                      onChange={(e) => setDefaultRecurring(e.target.value as RecurrenceType)}
                      className="w-full min-h-[38px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      <option value="Recurring">Recurring</option>
                      <option value="One Time">One Time</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-medium text-[#5A6B82] mb-1">
                      Default Lead Source
                    </label>
                    <select
                      value={defaultLeadSource}
                      onChange={(e) => setDefaultLeadSource(e.target.value)}
                      className="w-full min-h-[38px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {LEAD_SOURCES.map((ls) => (
                        <option key={ls} value={ls}>
                          {ls}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: PREVIEW & VALIDATE */}
          {step === 'preview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="border border-[#DDE3EC] rounded-lg p-3">
                  <p className="text-[11px] text-[#5A6B82]">Ready to Import</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-[#15803D] mt-0.5">
                    {validDeals.length} leads
                  </p>
                </div>
                <div className="border border-[#DDE3EC] rounded-lg p-3">
                  <p className="text-[11px] text-[#5A6B82]">Total Pipeline Value</p>
                  <p className="font-mono tabular-nums text-lg font-bold text-[#10233F] mt-0.5">
                    {fmtLakhs(totalImportValue)}
                  </p>
                </div>
                <div className="border border-[#DDE3EC] rounded-lg p-3">
                  <p className="text-[11px] text-[#5A6B82]">Skipped Rows</p>
                  <p
                    className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                      invalidRows.length > 0 ? 'text-[#B45309]' : 'text-[#5A6B82]'
                    }`}
                  >
                    {invalidRows.length}
                  </p>
                </div>
              </div>

              {invalidRows.length > 0 && (
                <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-3 text-xs text-[#92400E] space-y-1">
                  <p className="font-semibold">
                    {invalidRows.length} row{invalidRows.length === 1 ? '' : 's'} will be skipped
                    due to missing or invalid required fields:
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
                    {invalidRows.slice(0, 5).map((r) => (
                      <li key={r.rowNumber}>
                        CSV Row {r.rowNumber}: {r.errors.join(', ')}
                      </li>
                    ))}
                    {invalidRows.length > 5 && <li>…and {invalidRows.length - 5} more</li>}
                  </ul>
                </div>
              )}

              <div className="overflow-x-auto border border-[#DDE3EC] rounded-xl">
                <table className="w-full text-xs border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#DDE3EC] text-[#5A6B82]">
                      <th className="py-2 px-3 text-left font-semibold">Row</th>
                      <th className="py-2 px-3 text-left font-semibold">Client</th>
                      <th className="py-2 px-3 text-left font-semibold">Branch</th>
                      <th className="py-2 px-3 text-left font-semibold">Stage · Prob</th>
                      <th className="py-2 px-3 text-left font-semibold">Month</th>
                      <th className="py-2 px-3 text-right font-semibold">Expected Rev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {previewRows.slice(0, 50).map((r) => {
                      if (!r.valid || !r.deal) {
                        return (
                          <tr key={r.rowNumber} className="bg-[#FEF2F2]/60 text-[#B91C1C]">
                            <td className="py-2 px-3 font-mono">#{r.rowNumber}</td>
                            <td colSpan={5} className="py-2 px-3">
                              Skipped: {r.errors.join(' · ')}
                            </td>
                          </tr>
                        );
                      }
                      const d = r.deal;
                      const brName = branches.find((b) => b.id === d.branchId)?.name || d.branchId;
                      return (
                        <tr key={r.rowNumber} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 px-3 font-mono text-[#6B7C93]">#{r.rowNumber}</td>
                          <td className="py-2 px-3">
                            <p className="font-medium text-[#10233F]">{d.clientName}</p>
                            <p className="text-[11px] text-[#6B7C93]">
                              {d.contactPerson} · {d.type} · {d.segment}
                            </p>
                          </td>
                          <td className="py-2 px-3 text-[#33465E]">{brName}</td>
                          <td className="py-2 px-3 text-[#33465E]">
                            {d.stage} · <span className="font-mono">{d.probabilityPct}%</span>
                          </td>
                          <td className="py-2 px-3 font-mono text-[#33465E]">{d.month}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#10233F]">
                            {fmtLakhs(d.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {previewRows.length > 50 && (
                <p className="text-[11px] text-[#6B7C93]">
                  Showing first 50 rows of {previewRows.length}. All {validDeals.length} valid leads
                  will be imported.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#EEF2F6] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {step === 'map' && (
              <button
                type="button"
                onClick={resetState}
                className="min-h-[40px] px-3.5 border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
              >
                Choose Different File
              </button>
            )}
            {step === 'preview' && (
              <button
                type="button"
                disabled={importing}
                onClick={() => setStep('map')}
                className="min-h-[40px] px-3.5 border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
              >
                Back to Mapping
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={importing}
              onClick={() => {
                resetState();
                onClose();
              }}
              className="min-h-[40px] px-4 border border-[#CBD5E1] bg-white rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
            >
              Cancel
            </button>

            {step === 'map' && (
              <button
                type="button"
                disabled={!requiredMapped}
                onClick={() => setStep('preview')}
                className="min-h-[40px] px-4 bg-[#10233F] hover:bg-[#19355E] disabled:opacity-50 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Preview {rawRows.length} Rows
              </button>
            )}

            {step === 'preview' && (
              <button
                type="button"
                disabled={importing || validDeals.length === 0}
                onClick={handleConfirmImport}
                className="min-h-[40px] px-4 bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-50 text-[#0B1B30] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {importing
                    ? 'Importing Leads...'
                    : `Import ${validDeals.length} Lead${validDeals.length === 1 ? '' : 's'}`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
