import type {
  AcquisitionStage,
  FiscalMonth,
  MonthlyAchievement,
  QuarterlyTargets,
  RevenueCategory,
  Role,
  Segment,
} from '../types/sales.ts';

export const FISCAL_MONTHS: FiscalMonth[] = [
  'Apr-26',
  'May-26',
  'Jun-26',
  'Jul-26',
  'Aug-26',
  'Sep-26',
  'Oct-26',
  'Nov-26',
  'Dec-26',
  'Jan-27',
  'Feb-27',
  'Mar-27',
];

export const QUARTERS = ['Q1 (Apr–Jun)', 'Q2 (Jul–Sep)', 'Q3 (Oct–Dec)', 'Q4 (Jan–Mar)'] as const;

export const CATEGORIES: { key: RevenueCategory; label: string; shortLabel: string }[] = [
  { key: 'base', label: 'Base for 2025-2026', shortLabel: 'Base Revenue' },
  { key: 'mmw', label: 'MMW / Annual Revision', shortLabel: 'MMW Revision' },
  { key: 'oneTime', label: 'One Time Revenue', shortLabel: 'One Time' },
  { key: 'newRev', label: 'New Acquisition Revenue', shortLabel: 'New Business' },
  { key: 'mining', label: 'Account Mining Revenue', shortLabel: 'Mining' },
];

export const SEGMENTS: Segment[] = ['CR', 'MR', 'BSS', 'LMD'];

export const ACQUISITION_STAGES: AcquisitionStage[] = [
  'Lead',
  'Proposal Shared',
  'Negotiation',
  'Won',
  'Lost',
];

export const LOST_REASONS = [
  'Pricing',
  'Service SLA / TAT',
  'Client changed FM / Vendor',
  'Site merged / Closed',
  'Cost cutting / Budget freeze',
  'Contract Non-Renewal',
];

export const COMPETITORS = [
  'Delhivery',
  'Blue Dart',
  'Safexpress',
  'Rivigo / Mahindra',
  'Gati KWE',
  'Ecom Express',
  'In-house / Self Managed',
  'Regional FM Vendor',
];

export const LEAD_SOURCES = [
  'Inbound Enterprise RFx',
  'Field Sales Cold Outreach',
  'Existing Account Referral',
  'Partner / Broker Channel',
  'Trade Event / Logistics Summit',
  'Regional Head Direct',
];

export function fmtLakhs(n: number): string {
  return `₹${n.toFixed(2)}L`;
}

export function fmtCrOrLakhs(lakhs: number): string {
  const abs = Math.abs(lakhs);
  const sign = lakhs < 0 ? '-' : '';
  if (abs >= 100) {
    return `${sign}₹ ${(abs / 100).toFixed(2)} Cr`;
  }
  return `${sign}₹ ${abs.toFixed(2)} Lakhs`;
}

export function fmtInrExact(rs: number): string {
  return `₹${Math.round(rs).toLocaleString('en-IN')}`;
}

export function fmtInrToLakhs(rs: number): number {
  return rs / 100000;
}

export function monthQuarterIndex(month: FiscalMonth): number {
  const idx = FISCAL_MONTHS.indexOf(month);
  return idx >= 0 ? Math.floor(idx / 3) : 0;
}

export function emptyMonth(): MonthlyAchievement {
  return { base: 0, mmw: 0, oneTime: 0, newRev: 0, mining: 0 };
}

export function sumMonthlyAchievement(m?: MonthlyAchievement | null): number {
  if (!m) return 0;
  return (m.base || 0) + (m.mmw || 0) + (m.oneTime || 0) + (m.newRev || 0) + (m.mining || 0);
}

export function monthlyCategoryTarget(
  branchTargets: QuarterlyTargets | undefined,
  category: RevenueCategory,
  monthIdx: number
): number {
  if (!branchTargets) return 0;
  const qi = Math.floor(monthIdx / 3);
  return (branchTargets[category]?.[qi] || 0) / 3;
}

export function monthlyTotalTarget(
  branchTargets: QuarterlyTargets | undefined,
  monthIdx: number
): number {
  return CATEGORIES.reduce(
    (sum, c) => sum + monthlyCategoryTarget(branchTargets, c.key, monthIdx),
    0
  );
}

export function annualBranchTarget(branchTargets: QuarterlyTargets | undefined): number {
  if (!branchTargets) return 0;
  return CATEGORIES.reduce(
    (sum, c) => sum + (branchTargets[c.key] || [0, 0, 0, 0]).reduce((a, b) => a + b, 0),
    0
  );
}

export interface RagIndicator {
  band: 'green' | 'amber' | 'red';
  label: string;
  shortLabel: string;
  textColor: string;
  dotColor: string;
  barColor: string;
  surfaceClass: string;
}

export function getRagStatus(achievementPct: number): RagIndicator {
  if (achievementPct >= 100) {
    return {
      band: 'green',
      label: 'Above Target (≥100%)',
      shortLabel: 'On / Above Target',
      textColor: 'text-[#15803D]',
      dotColor: 'bg-[#16A34A]',
      barColor: '#16A34A',
      surfaceClass: 'bg-[#F0FDF4] border-[#BBF7D0]',
    };
  }
  if (achievementPct >= 80) {
    return {
      band: 'amber',
      label: 'Watchlist (80%–99%)',
      shortLabel: 'Near Target',
      textColor: 'text-[#B45309]',
      dotColor: 'bg-[#D97706]',
      barColor: '#D97706',
      surfaceClass: 'bg-[#FFFBEB] border-[#FDE68A]',
    };
  }
  return {
    band: 'red',
    label: 'Critical (<80%)',
    shortLabel: 'Below Target',
    textColor: 'text-[#B91C1C]',
    dotColor: 'bg-[#DC2626]',
    barColor: '#DC2626',
    surfaceClass: 'bg-[#FEF2F2] border-[#FECACA]',
  };
}

export const PLAN_SPECS = {
  basic: {
    name: 'Basic Plan',
    audience: 'For early-stage teams',
    price: '₹2,999 / month',
    yearlyPrice: '₹29,990 / year',
    monthlyPriceInr: 2999,
    yearlyPriceInr: 29990,
    usersLimit: '10 Users',
    regionsLimit: '5 Regions',
    highlights: ['Custom Company Name & Logo', 'Mobile OTP Verification', 'Target vs Achievement'],
  },
  professional: {
    name: 'Professional Plan',
    audience: 'For scaling multi-region ops',
    price: '₹7,999 / month',
    yearlyPrice: '₹79,990 / year',
    monthlyPriceInr: 7999,
    yearlyPriceInr: 79990,
    usersLimit: '100 Users',
    regionsLimit: 'Unlimited Regions',
    highlights: ['Custom Company Name & Logo', 'Multi-Channel Alerts & MIS', 'AI Revenue Advisor'],
  },
  enterprise: {
    name: 'Enterprise Plan',
    audience: 'For national enterprises',
    price: '₹19,999 / month',
    yearlyPrice: '₹1,99,990 / year',
    monthlyPriceInr: 19999,
    yearlyPriceInr: 199990,
    usersLimit: 'Unlimited Users',
    regionsLimit: 'Unlimited Regions',
    highlights: ['Custom Company Name & Logo', 'Enterprise API Keys', 'All AI Forecasting Modules'],
  },
} as const;

export function roleLabel(role: Role): string {
  switch (role) {
    case 'super_admin':
      return 'Platform Super Admin';
    case 'company_admin':
      return 'Company Admin';
    case 'regional_head':
      return 'Regional Manager';
    case 'branch_user':
      return 'Employee / Field Rep';
  }
}

export function stageProbabilityDefault(stage: AcquisitionStage): {
  pct: number;
  band: 'High' | 'Medium' | 'Low';
} {
  switch (stage) {
    case 'Won':
      return { pct: 100, band: 'High' };
    case 'Negotiation':
      return { pct: 75, band: 'High' };
    case 'Proposal Shared':
      return { pct: 45, band: 'Medium' };
    case 'Lead':
      return { pct: 20, band: 'Low' };
    case 'Lost':
      return { pct: 0, band: 'Low' };
  }
}
