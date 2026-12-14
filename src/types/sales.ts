export type Role = 'super_admin' | 'company_admin' | 'regional_head' | 'branch_user';

export type SubscriptionPlan = 'basic' | 'professional' | 'enterprise';

export type BillingCycle = 'monthly' | 'yearly';

export type FiscalMonth =
  | 'Apr-26'
  | 'May-26'
  | 'Jun-26'
  | 'Jul-26'
  | 'Aug-26'
  | 'Sep-26'
  | 'Oct-26'
  | 'Nov-26'
  | 'Dec-26'
  | 'Jan-27'
  | 'Feb-27'
  | 'Mar-27';

export type RevenueCategory = 'base' | 'mmw' | 'oneTime' | 'newRev' | 'mining';

export type Segment = 'CR' | 'MR' | 'BSS' | 'LMD';

export type PipelineType = 'NEW' | 'MINING';

export type RecurrenceType = 'Recurring' | 'One Time';

export type AcquisitionStage = 'Lead' | 'Proposal Shared' | 'Negotiation' | 'Won' | 'Lost';

export type ProbabilityBand = 'High' | 'Medium' | 'Low';

export type ApprovalStatus = 'Pending Approval' | 'Approved' | 'Changes Requested';

export type ChatPersonaId = 'sales_strategist' | 'recovery_specialist' | 'ops_analyst';

export type NotificationChannel = 'app' | 'email' | 'whatsapp' | 'sms';

export type AppTab =
  | 'dashboard'
  | 'revenue'
  | 'daily'
  | 'lost'
  | 'pipeline'
  | 'reports'
  | 'admin'
  | 'platform'
  | 'profile';

export interface CompanyRecord {
  id: string;
  name: string;
  slug: string;
  logoUrl: string;
  industry: string;
  gstNumber: string;
  country: string;
  state: string;
  adminName: string;
  adminMobile: string;
  adminEmail: string;
  plan: SubscriptionPlan;
  billingCycle: BillingCycle;
  subscriptionPaid: boolean;
  subscriptionPaidAt?: string | null;
  subscriptionExpiresAt?: string | null;
  lastPaymentAmountInr: number;
  lastPaymentMethod: string;
  lastPaymentRef: string;
  trialUsed: boolean;
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  status: 'active' | 'pending_verification' | 'suspended';
  mobileVerified: boolean;
  activeMonth: FiscalMonth;
  storageUsedKb: number;
  inviteToken: string;
  notifyEmail: boolean;
  notifyWhatsapp: boolean;
  notifySms: boolean;
  apiKeyPreview?: string;
  policyAccepted?: boolean;
  policyAcceptedAt?: string | null;
  policyVersion?: string;
  createdAt: string;
}

export interface DepartmentRecord {
  id: string;
  companyId: string;
  name: string;
  code: string;
  createdAt: string;
}

export interface DesignationRecord {
  id: string;
  companyId: string;
  title: string;
  level: string;
  createdAt: string;
}

export interface TeamRecord {
  id: string;
  companyId: string;
  name: string;
  departmentId: string;
  regionId: string;
  branchId: string;
  leadName: string;
  createdAt: string;
}

export interface RegionRecord {
  id: string;
  companyId?: string;
  name: string;
  code: string;
  createdAt: string;
}

export interface BranchRecord {
  id: string;
  companyId?: string;
  name: string;
  regionId: string;
  city: string;
}

export interface UserAccount {
  id: string;
  companyId?: string;
  employeeId?: string;
  username: string;
  password: string;
  fullName: string;
  designation: string;
  departmentId?: string;
  teamId?: string;
  role: Role;
  regionId: string | 'ALL';
  branchId: string | 'ALL';
  email: string;
  phone: string;
  mobileVerified?: boolean;
  twoFactorEnabled?: boolean;
  active: boolean;
  policyAccepted?: boolean;
  policyAcceptedAt?: string | null;
  policyVersion?: string;
  lastLogin?: string;
}

export interface MonthlyAchievement {
  base: number;
  mmw: number;
  oneTime: number;
  newRev: number;
  mining: number;
}

export type QuarterlyTargets = Record<RevenueCategory, [number, number, number, number]>;

export interface ClientRevenueRecord {
  id: string;
  companyId?: string;
  clientName: string;
  regionId: string;
  branchId: string;
  segment: Segment;
  industry: string;
  monthlyTarget: number; // in Lakhs
  achievedByMonth: Partial<Record<FiscalMonth, number>>; // in Lakhs
  renewalDueMonth: FiscalMonth;
  renewalStatus: 'Renewed' | 'Due Soon' | 'At Risk';
  accountOwner: string;
  contractStartDate?: string;
  contractEndDate?: string;
}

export interface LostClientRecord {
  id: number;
  companyId?: string;
  branchId: string;
  regionId: string;
  segment: Segment;
  clientName: string;
  particulars: string;
  industry: string;
  monthlyBilling: number; // in exact INR
  projectedFY: number; // in exact INR
  month: FiscalMonth;
  dateLost: string;
  billedTillClose: number; // in exact INR
  annualLoss: number; // in exact INR
  competitorName: string;
  reasonForLoss: string;
  remark: string;
  recoveryActionPlan: string;
  createdBy: string;
}

export interface PipelineDeal {
  id: number;
  companyId?: string;
  branchId: string;
  regionId: string;
  clientName: string;
  contactPerson: string;
  leadSource: string;
  type: PipelineType;
  segment: Segment;
  recurring: RecurrenceType;
  month: FiscalMonth;
  amount: number; // Expected monthly/deal revenue in Lakhs
  probabilityPct: number;
  probabilityBand: ProbabilityBand;
  stage: AcquisitionStage;
  ownerName: string;
  createdBy: string;
  contractStartDate?: string;
  contractEndDate?: string;
}

export interface MomAchievedEntry {
  id: number;
  companyId?: string;
  branchId: string;
  clientName: string;
  month: FiscalMonth;
  amount: number; // in Lakhs
  createdBy: string;
}

export interface DailySalesEntry {
  id: string;
  companyId?: string;
  date: string;
  month: FiscalMonth;
  branchId: string;
  regionId: string;
  submittedBy: string;
  newClientRevenue: number; // in INR
  renewalRevenue: number; // in INR
  oneTimeBusiness: number; // in INR
  collections: number; // in INR
  pendingCollections: number; // in INR
  clientVisits: number;
  visitedAccounts: string;
  lostBusinessReason: string;
  notes: string;
  status: ApprovalStatus;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface ActivityLogEntry {
  id: string;
  companyId?: string;
  name: string;
  role: Role;
  action: string;
  detail: string;
  time: string;
  location: string;
}

export interface NotificationDeliveryRecord {
  id: number;
  companyId: string;
  channel: NotificationChannel;
  recipient: string;
  category: string;
  title: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface PlatformCompanyOverview {
  company: CompanyRecord;
  userCount: number;
  regionCount: number;
  branchCount: number;
  monthlyTargetLakhs: number;
  monthlyAchievedLakhs: number;
  lostAnnualInr: number;
}

export interface SubscriptionPaymentRecord {
  id: string;
  companyId: string;
  plan: SubscriptionPlan;
  billingCycle: BillingCycle;
  amountInr: number;
  paymentMethod: string;
  transactionRef: string;
  payerName: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
}

export interface SalesAppState {
  company?: CompanyRecord;
  departments: DepartmentRecord[];
  designations: DesignationRecord[];
  teams: TeamRecord[];
  regions: RegionRecord[];
  branches: BranchRecord[];
  users: UserAccount[];
  targets: Record<string, QuarterlyTargets>; // keyed by branchId
  achieved: Record<string, Record<FiscalMonth, MonthlyAchievement>>; // keyed by branchId
  clientRevenues: ClientRevenueRecord[];
  lostClients: LostClientRecord[];
  pipelineDeals: PipelineDeal[];
  momAchieved: MomAchievedEntry[];
  dailyEntries: DailySalesEntry[];
  activityLog: ActivityLogEntry[];
  notificationDeliveries?: NotificationDeliveryRecord[];
  subscriptionPayments?: SubscriptionPaymentRecord[];
  readNotificationIds: string[];
  activeMonth: FiscalMonth;
}

export interface AppAlert {
  id: string;
  severity: 'critical' | 'warning' | 'success' | 'info';
  category:
    | 'Target Gap'
    | 'Large Client Lost'
    | 'Target Achieved'
    | 'New Acquisition'
    | 'Report Pending'
    | 'Approval Queue'
    | 'Follow-up Due'
    | 'Collection Pending'
    | 'Contract Renewal';
  title: string;
  message: string;
  regionName: string;
  targetTab: AppTab;
}
