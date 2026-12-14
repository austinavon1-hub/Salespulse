import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const companies = pgTable('companies', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  logoUrl: text('logo_url').notNull().default(''),
  industry: text('industry').notNull().default('Logistics & Supply Chain'),
  gstNumber: text('gst_number').notNull().default(''),
  country: text('country').notNull().default('India'),
  state: text('state').notNull().default('Maharashtra'),
  adminName: text('admin_name').notNull(),
  adminMobile: text('admin_mobile').notNull().default(''),
  adminEmail: text('admin_email').notNull(),
  plan: text('plan').notNull().default('professional'), // basic | professional | enterprise
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | yearly
  subscriptionPaid: boolean('subscription_paid').notNull().default(false),
  subscriptionPaidAt: timestamp('subscription_paid_at'),
  subscriptionExpiresAt: timestamp('subscription_expires_at'),
  lastPaymentAmountInr: integer('last_payment_amount_inr').notNull().default(0),
  lastPaymentMethod: text('last_payment_method').notNull().default(''),
  lastPaymentRef: text('last_payment_ref').notNull().default(''),
  trialUsed: boolean('trial_used').notNull().default(false),
  trialStartedAt: timestamp('trial_started_at'),
  trialEndsAt: timestamp('trial_ends_at'),
  status: text('status').notNull().default('active'), // active | pending_verification | suspended
  mobileVerified: boolean('mobile_verified').notNull().default(true),
  activeMonth: text('active_month').notNull().default('Jun-26'),
  storageUsedKb: integer('storage_used_kb').notNull().default(1240),
  inviteToken: text('invite_token').notNull().unique(),
  notifyEmail: boolean('notify_email').notNull().default(true),
  notifyWhatsapp: boolean('notify_whatsapp').notNull().default(true),
  notifySms: boolean('notify_sms').notNull().default(true),
  apiKeyPreview: text('api_key_preview').notNull().default(''),
  policyAccepted: boolean('policy_accepted').notNull().default(true),
  policyAcceptedAt: timestamp('policy_accepted_at'),
  policyVersion: text('policy_version').notNull().default('2026.12'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const departments = pgTable('departments', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  name: text('name').notNull(),
  code: text('code').notNull(),
  createdAt: text('created_at').notNull(),
});

export const designations = pgTable('designations', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  title: text('title').notNull(),
  level: text('level').notNull().default('L1'),
  createdAt: text('created_at').notNull(),
});

export const teams = pgTable('teams', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  name: text('name').notNull(),
  departmentId: text('department_id').notNull().default(''),
  regionId: text('region_id').notNull().default(''),
  branchId: text('branch_id').notNull().default(''),
  leadName: text('lead_name').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  employeeId: text('employee_id').notNull().default(''),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  designation: text('designation').notNull().default('Regional Manager'),
  departmentId: text('department_id').notNull().default(''),
  teamId: text('team_id').notNull().default(''),
  role: text('role').notNull().default('regional_head'),
  regionId: text('region_id').notNull().default('ALL'),
  branchId: text('branch_id').notNull().default('ALL'),
  phone: text('phone').notNull().default(''),
  passwordHash: text('password_hash').notNull().default(''),
  mobileVerified: boolean('mobile_verified').notNull().default(false),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  knownDevices: jsonb('known_devices').$type<string[]>().notNull().default([]),
  isPlatformOwner: boolean('is_platform_owner').notNull().default(false),
  active: boolean('active').notNull().default(true),
  policyAccepted: boolean('policy_accepted').notNull().default(true),
  policyAcceptedAt: timestamp('policy_accepted_at'),
  policyVersion: text('policy_version').notNull().default('2026.12'),
  lastLogin: text('last_login'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const otpVerifications = pgTable('otp_verifications', {
  id: serial('id').primaryKey(),
  mobile: text('mobile').notNull(),
  purpose: text('purpose').notNull(), // company_register | employee_register | login_otp | password_reset | two_factor
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  verified: boolean('verified').notNull().default(false),
  attempts: integer('attempts').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

export const notificationDeliveries = pgTable('notification_deliveries', {
  id: serial('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  channel: text('channel').notNull(), // app | email | whatsapp | sms
  recipient: text('recipient').notNull(),
  category: text('category').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('sent'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const regions = pgTable('regions', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  name: text('name').notNull(),
  code: text('code').notNull(),
  createdAt: text('created_at').notNull(),
});

export const branches = pgTable('branches', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  name: text('name').notNull(),
  regionId: text('region_id')
    .notNull()
    .references(() => regions.id, { onDelete: 'cascade' }),
  city: text('city').notNull(),
});

export const branchTargets = pgTable(
  'branch_targets',
  {
    id: serial('id').primaryKey(),
    companyId: text('company_id').notNull().default('comp-meridian'),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    q1: doublePrecision('q1').notNull().default(0),
    q2: doublePrecision('q2').notNull().default(0),
    q3: doublePrecision('q3').notNull().default(0),
    q4: doublePrecision('q4').notNull().default(0),
  },
  (t) => [uniqueIndex('branch_targets_branch_cat_idx').on(t.branchId, t.category)]
);

export const monthlyAchievements = pgTable(
  'monthly_achievements',
  {
    id: serial('id').primaryKey(),
    companyId: text('company_id').notNull().default('comp-meridian'),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    month: text('month').notNull(),
    base: doublePrecision('base').notNull().default(0),
    mmw: doublePrecision('mmw').notNull().default(0),
    oneTime: doublePrecision('one_time').notNull().default(0),
    newRev: doublePrecision('new_rev').notNull().default(0),
    mining: doublePrecision('mining').notNull().default(0),
  },
  (t) => [uniqueIndex('monthly_ach_branch_month_idx').on(t.branchId, t.month)]
);

export const clientRevenues = pgTable('client_revenues', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  clientName: text('client_name').notNull(),
  regionId: text('region_id').notNull(),
  branchId: text('branch_id').notNull(),
  segment: text('segment').notNull(),
  industry: text('industry').notNull(),
  monthlyTarget: doublePrecision('monthly_target').notNull().default(0),
  achievedByMonth: jsonb('achieved_by_month').$type<Record<string, number>>().notNull().default({}),
  renewalDueMonth: text('renewal_due_month').notNull(),
  renewalStatus: text('renewal_status').notNull(),
  accountOwner: text('account_owner').notNull(),
  contractStartDate: text('contract_start_date').notNull().default(''),
  contractEndDate: text('contract_end_date').notNull().default(''),
});

export const lostClients = pgTable('lost_clients', {
  id: serial('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  branchId: text('branch_id').notNull(),
  regionId: text('region_id').notNull(),
  segment: text('segment').notNull(),
  clientName: text('client_name').notNull(),
  particulars: text('particulars').notNull(),
  industry: text('industry').notNull(),
  monthlyBilling: doublePrecision('monthly_billing').notNull(),
  projectedFY: doublePrecision('projected_fy').notNull(),
  month: text('month').notNull(),
  dateLost: text('date_lost').notNull(),
  billedTillClose: doublePrecision('billed_till_close').notNull().default(0),
  annualLoss: doublePrecision('annual_loss').notNull(),
  competitorName: text('competitor_name').notNull(),
  reasonForLoss: text('reason_for_loss').notNull(),
  remark: text('remark').notNull().default(''),
  recoveryActionPlan: text('recovery_action_plan').notNull().default(''),
  createdBy: text('created_by').notNull(),
});

export const pipelineDeals = pgTable('pipeline_deals', {
  id: serial('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  branchId: text('branch_id').notNull(),
  regionId: text('region_id').notNull(),
  clientName: text('client_name').notNull(),
  contactPerson: text('contact_person').notNull(),
  leadSource: text('lead_source').notNull(),
  type: text('type').notNull(),
  segment: text('segment').notNull(),
  recurring: text('recurring').notNull(),
  month: text('month').notNull(),
  amount: doublePrecision('amount').notNull(),
  probabilityPct: integer('probability_pct').notNull(),
  probabilityBand: text('probability_band').notNull(),
  stage: text('stage').notNull(),
  ownerName: text('owner_name').notNull(),
  createdBy: text('created_by').notNull(),
  contractStartDate: text('contract_start_date').notNull().default(''),
  contractEndDate: text('contract_end_date').notNull().default(''),
});

export const momAchieved = pgTable('mom_achieved', {
  id: serial('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  branchId: text('branch_id').notNull(),
  clientName: text('client_name').notNull(),
  month: text('month').notNull(),
  amount: doublePrecision('amount').notNull(),
  createdBy: text('created_by').notNull(),
});

export const dailyEntries = pgTable('daily_entries', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  date: text('date').notNull(),
  month: text('month').notNull(),
  branchId: text('branch_id').notNull(),
  regionId: text('region_id').notNull(),
  submittedBy: text('submitted_by').notNull(),
  newClientRevenue: doublePrecision('new_client_revenue').notNull().default(0),
  renewalRevenue: doublePrecision('renewal_revenue').notNull().default(0),
  oneTimeBusiness: doublePrecision('one_time_business').notNull().default(0),
  collections: doublePrecision('collections').notNull().default(0),
  pendingCollections: doublePrecision('pending_collections').notNull().default(0),
  clientVisits: integer('client_visits').notNull().default(0),
  visitedAccounts: text('visited_accounts').notNull().default(''),
  lostBusinessReason: text('lost_business_reason').notNull().default('None reported today'),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('Pending Approval'),
  reviewedBy: text('reviewed_by'),
  reviewedAt: text('reviewed_at'),
});

export const activityLogs = pgTable('activity_logs', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  name: text('name').notNull(),
  role: text('role').notNull(),
  action: text('action').notNull(),
  detail: text('detail').notNull(),
  time: text('time').notNull(),
  location: text('location').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  companyId: text('company_id').notNull().default('comp-meridian'),
  userUid: text('user_uid')
    .notNull()
    .references(() => users.uid, { onDelete: 'cascade' }),
  role: text('role').notNull(),
  persona: text('persona').notNull().default('sales_strategist'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const subscriptionPayments = pgTable('subscription_payments', {
  id: text('id').primaryKey(),
  companyId: text('company_id').notNull(),
  plan: text('plan').notNull(), // basic | professional | enterprise
  billingCycle: text('billing_cycle').notNull(), // monthly | yearly
  amountInr: integer('amount_inr').notNull(),
  paymentMethod: text('payment_method').notNull(),
  transactionRef: text('transaction_ref').notNull(),
  payerName: text('payer_name').notNull(),
  status: text('status').notNull().default('paid'),
  periodStart: timestamp('period_start').notNull(),
  periodEnd: timestamp('period_end').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
