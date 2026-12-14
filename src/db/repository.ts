import crypto from 'crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  branches,
  branchTargets,
  chatMessages,
  clientRevenues,
  companies,
  dailyEntries,
  departments,
  designations,
  lostClients,
  momAchieved,
  monthlyAchievements,
  notificationDeliveries,
  otpVerifications,
  pipelineDeals,
  regions,
  subscriptionPayments,
  teams,
  users,
} from './schema.ts';
import { INITIAL_APP_STATE } from '../data/seedData.ts';
import { CURRENT_POLICY_VERSION } from '../data/userPolicy.ts';
import {
  generateInviteToken,
  generateOtpCode,
  generateSlug,
  getPlanAmountInr,
  hashOtp,
  hashPassword,
  normalizeMobile,
  PLAN_LIMITS,
  sanitizeLogoUrl,
  verifyOtpHash,
  verifyPassword,
} from '../lib/security.ts';
import {
  CATEGORIES,
  emptyMonth,
  FISCAL_MONTHS,
  monthlyTotalTarget,
  sumMonthlyAchievement,
} from '../utils/formatters.ts';
import type {
  ApprovalStatus,
  BillingCycle,
  BranchRecord,
  ClientRevenueRecord,
  CompanyRecord,
  DailySalesEntry,
  DepartmentRecord,
  DesignationRecord,
  FiscalMonth,
  LostClientRecord,
  MomAchievedEntry,
  MonthlyAchievement,
  NotificationChannel,
  NotificationDeliveryRecord,
  PipelineDeal,
  PlatformCompanyOverview,
  QuarterlyTargets,
  RegionRecord,
  Role,
  SalesAppState,
  SubscriptionPaymentRecord,
  SubscriptionPlan,
  TeamRecord,
  UserAccount,
} from '../types/sales.ts';

const DEFAULT_COMPANY_ID = 'comp-meridian';
const DEMO_COMPANY_ID = 'comp-demo-sandbox';

function mapCompanyRow(c: typeof companies.$inferSelect): CompanyRecord {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    logoUrl: c.logoUrl,
    industry: c.industry,
    gstNumber: c.gstNumber,
    country: c.country,
    state: c.state,
    adminName: c.adminName,
    adminMobile: c.adminMobile,
    adminEmail: c.adminEmail,
    plan: (c.plan as SubscriptionPlan) || 'professional',
    billingCycle: (c.billingCycle as BillingCycle) || 'monthly',
    subscriptionPaid: Boolean(c.subscriptionPaid),
    subscriptionPaidAt: c.subscriptionPaidAt ? c.subscriptionPaidAt.toISOString() : null,
    subscriptionExpiresAt: c.subscriptionExpiresAt ? c.subscriptionExpiresAt.toISOString() : null,
    lastPaymentAmountInr: c.lastPaymentAmountInr || 0,
    lastPaymentMethod: c.lastPaymentMethod || '',
    lastPaymentRef: c.lastPaymentRef || '',
    trialUsed: Boolean(c.trialUsed),
    trialStartedAt: c.trialStartedAt ? c.trialStartedAt.toISOString() : null,
    trialEndsAt: c.trialEndsAt ? c.trialEndsAt.toISOString() : null,
    status: (c.status as CompanyRecord['status']) || 'active',
    mobileVerified: c.mobileVerified,
    activeMonth: (c.activeMonth as FiscalMonth) || 'Jun-26',
    storageUsedKb: c.storageUsedKb,
    inviteToken: c.inviteToken,
    notifyEmail: c.notifyEmail,
    notifyWhatsapp: c.notifyWhatsapp,
    notifySms: c.notifySms,
    apiKeyPreview: c.apiKeyPreview,
    policyAccepted: Boolean(c.policyAccepted),
    policyAcceptedAt: c.policyAcceptedAt ? c.policyAcceptedAt.toISOString() : null,
    policyVersion: c.policyVersion || CURRENT_POLICY_VERSION,
    createdAt: c.createdAt ? c.createdAt.toISOString() : new Date().toISOString(),
  };
}

function hasActivePlanAccess(comp: typeof companies.$inferSelect): boolean {
  const now = Date.now();
  const paidActive =
    Boolean(comp.subscriptionPaid) &&
    (!comp.subscriptionExpiresAt || comp.subscriptionExpiresAt.getTime() > now);
  const trialActive = Boolean(comp.trialEndsAt && comp.trialEndsAt.getTime() > now);
  return paidActive || trialActive;
}

export async function ensureDatabaseSeeded(): Promise<void> {
  try {
    const existingCompany = await db
      .select()
      .from(companies)
      .where(eq(companies.id, DEFAULT_COMPANY_ID))
      .limit(1);

    if (existingCompany.length > 0 && !existingCompany[0].lastPaymentRef) {
      await db
        .update(companies)
        .set({
          billingCycle: 'yearly',
          subscriptionPaid: true,
          subscriptionPaidAt: new Date(),
          subscriptionExpiresAt: new Date(Date.now() + 365 * 86400 * 1000),
          lastPaymentAmountInr: 199990,
          lastPaymentMethod: 'Enterprise Agreement',
          lastPaymentRef: 'PAY-MRD-FY26',
        })
        .where(eq(companies.id, DEFAULT_COMPANY_ID));
    }

    if (existingCompany.length === 0) {
      await db
        .insert(companies)
        .values({
          id: DEFAULT_COMPANY_ID,
          name: 'Salespulse',
          slug: 'salespulse',
          logoUrl: '/assets/aistudio/SalesPulse_Branding_Concepts_cae00b49.png',
          industry: 'Logistics & Supply Chain',
          gstNumber: '27AABCM4821K1Z5',
          country: 'India',
          state: 'Maharashtra',
          adminName: 'Vikramaditya Rao',
          adminMobile: '+919820144100',
          adminEmail: 'austingv07@gmail.com',
          plan: 'enterprise',
          billingCycle: 'yearly',
          subscriptionPaid: true,
          subscriptionPaidAt: new Date(),
          subscriptionExpiresAt: new Date(Date.now() + 365 * 86400 * 1000),
          lastPaymentAmountInr: 199990,
          lastPaymentMethod: 'Enterprise Agreement',
          lastPaymentRef: 'PAY-MRD-FY26',
          status: 'active',
          mobileVerified: true,
          activeMonth: INITIAL_APP_STATE.activeMonth,
          storageUsedKb: 4280,
          inviteToken: 'meridian-fy26-join',
          notifyEmail: true,
          notifyWhatsapp: true,
          notifySms: true,
          apiKeyPreview: 'mrd_live_9f2a••••••84c1',
        })
        .onConflictDoNothing();

      await db
        .insert(departments)
        .values([
          {
            id: 'dept-sales',
            companyId: DEFAULT_COMPANY_ID,
            name: 'Enterprise Revenue & Sales',
            code: 'SLS',
            createdAt: '2026-04-01',
          },
          {
            id: 'dept-ops',
            companyId: DEFAULT_COMPANY_ID,
            name: 'Field Operations & Collections',
            code: 'OPS',
            createdAt: '2026-04-01',
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(designations)
        .values([
          {
            id: 'desig-rm',
            companyId: DEFAULT_COMPANY_ID,
            title: 'Regional Manager',
            level: 'L4',
            createdAt: '2026-04-01',
          },
          {
            id: 'desig-bde',
            companyId: DEFAULT_COMPANY_ID,
            title: 'Business Development Executive',
            level: 'L2',
            createdAt: '2026-04-01',
          },
          {
            id: 'desig-bm',
            companyId: DEFAULT_COMPANY_ID,
            title: 'Branch Operations Manager',
            level: 'L3',
            createdAt: '2026-04-01',
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(teams)
        .values([
          {
            id: 'team-south-alpha',
            companyId: DEFAULT_COMPANY_ID,
            name: 'South Key Accounts',
            departmentId: 'dept-sales',
            regionId: 'reg-south',
            branchId: 'hyd',
            leadName: 'Priya Nair',
            createdAt: '2026-04-01',
          },
          {
            id: 'team-west-alpha',
            companyId: DEFAULT_COMPANY_ID,
            name: 'West Enterprise Desk',
            departmentId: 'dept-ops',
            regionId: 'reg-west',
            branchId: 'mum',
            leadName: 'Rohan Deshmukh',
            createdAt: '2026-04-01',
          },
        ])
        .onConflictDoNothing();
    }

    const existingRegions = await db.select().from(regions).limit(1);
    if (existingRegions.length > 0) return;

    await db
      .insert(regions)
      .values(INITIAL_APP_STATE.regions.map((r) => ({ ...r, companyId: DEFAULT_COMPANY_ID })))
      .onConflictDoNothing();

    await db
      .insert(branches)
      .values(INITIAL_APP_STATE.branches.map((b) => ({ ...b, companyId: DEFAULT_COMPANY_ID })))
      .onConflictDoNothing();

    for (const branch of INITIAL_APP_STATE.branches) {
      const bt = INITIAL_APP_STATE.targets[branch.id];
      if (bt) {
        for (const cat of CATEGORIES) {
          const arr = bt[cat.key];
          await db
            .insert(branchTargets)
            .values({
              companyId: DEFAULT_COMPANY_ID,
              branchId: branch.id,
              category: cat.key,
              q1: arr[0],
              q2: arr[1],
              q3: arr[2],
              q4: arr[3],
            })
            .onConflictDoNothing();
        }
      }

      const achMap = INITIAL_APP_STATE.achieved[branch.id];
      if (achMap) {
        for (const month of FISCAL_MONTHS) {
          const m = achMap[month];
          if (m) {
            await db
              .insert(monthlyAchievements)
              .values({
                companyId: DEFAULT_COMPANY_ID,
                branchId: branch.id,
                month,
                base: m.base,
                mmw: m.mmw,
                oneTime: m.oneTime,
                newRev: m.newRev,
                mining: m.mining,
              })
              .onConflictDoNothing();
          }
        }
      }
    }

    for (const cr of INITIAL_APP_STATE.clientRevenues) {
      await db
        .insert(clientRevenues)
        .values({
          id: cr.id,
          companyId: DEFAULT_COMPANY_ID,
          clientName: cr.clientName,
          regionId: cr.regionId,
          branchId: cr.branchId,
          segment: cr.segment,
          industry: cr.industry,
          monthlyTarget: cr.monthlyTarget,
          achievedByMonth: cr.achievedByMonth as Record<string, number>,
          renewalDueMonth: cr.renewalDueMonth,
          renewalStatus: cr.renewalStatus,
          accountOwner: cr.accountOwner,
          contractStartDate: cr.contractStartDate || '',
          contractEndDate: cr.contractEndDate || '',
        })
        .onConflictDoNothing();
    }

    for (const lc of INITIAL_APP_STATE.lostClients) {
      await db.insert(lostClients).values({
        companyId: DEFAULT_COMPANY_ID,
        branchId: lc.branchId,
        regionId: lc.regionId,
        segment: lc.segment,
        clientName: lc.clientName,
        particulars: lc.particulars,
        industry: lc.industry,
        monthlyBilling: lc.monthlyBilling,
        projectedFY: lc.projectedFY,
        month: lc.month,
        dateLost: lc.dateLost,
        billedTillClose: lc.billedTillClose,
        annualLoss: lc.annualLoss,
        competitorName: lc.competitorName,
        reasonForLoss: lc.reasonForLoss,
        remark: lc.remark,
        recoveryActionPlan: lc.recoveryActionPlan,
        createdBy: lc.createdBy,
      });
    }

    for (const pd of INITIAL_APP_STATE.pipelineDeals) {
      await db.insert(pipelineDeals).values({
        companyId: DEFAULT_COMPANY_ID,
        branchId: pd.branchId,
        regionId: pd.regionId,
        clientName: pd.clientName,
        contactPerson: pd.contactPerson,
        leadSource: pd.leadSource,
        type: pd.type,
        segment: pd.segment,
        recurring: pd.recurring,
        month: pd.month,
        amount: pd.amount,
        probabilityPct: pd.probabilityPct,
        probabilityBand: pd.probabilityBand,
        stage: pd.stage,
        ownerName: pd.ownerName,
        createdBy: pd.createdBy,
      });
    }

    for (const mom of INITIAL_APP_STATE.momAchieved) {
      await db.insert(momAchieved).values({
        companyId: DEFAULT_COMPANY_ID,
        branchId: mom.branchId,
        clientName: mom.clientName,
        month: mom.month,
        amount: mom.amount,
        createdBy: mom.createdBy,
      });
    }

    for (const de of INITIAL_APP_STATE.dailyEntries) {
      await db
        .insert(dailyEntries)
        .values({
          id: de.id,
          companyId: DEFAULT_COMPANY_ID,
          date: de.date,
          month: de.month,
          branchId: de.branchId,
          regionId: de.regionId,
          submittedBy: de.submittedBy,
          newClientRevenue: de.newClientRevenue,
          renewalRevenue: de.renewalRevenue,
          oneTimeBusiness: de.oneTimeBusiness,
          collections: de.collections,
          pendingCollections: de.pendingCollections,
          clientVisits: de.clientVisits,
          visitedAccounts: de.visitedAccounts,
          lostBusinessReason: de.lostBusinessReason,
          notes: de.notes,
          status: de.status,
          reviewedBy: de.reviewedBy ?? null,
          reviewedAt: de.reviewedAt ?? null,
        })
        .onConflictDoNothing();
    }

    for (const act of INITIAL_APP_STATE.activityLog) {
      await db
        .insert(activityLogs)
        .values({
          id: act.id,
          companyId: DEFAULT_COMPANY_ID,
          name: act.name,
          role: act.role,
          action: act.action,
          detail: act.detail,
          time: act.time,
          location: act.location,
        })
        .onConflictDoNothing();
    }
  } catch (error) {
    console.error('Failed to seed Cloud SQL workspace:', error);
    throw new Error('Failed to initialize workspace database.', { cause: error });
  }
}

export async function fetchWorkspaceState(companyId: string): Promise<SalesAppState> {
  try {
    await ensureDatabaseSeeded();

    const [
      compRows,
      deptRows,
      desigRows,
      teamRows,
      regRows,
      brRows,
      userRows,
      targetRows,
      achRows,
      clientRows,
      lostRows,
      pipeRows,
      momRows,
      dailyRows,
      actRows,
      notifRows,
      paymentRows,
    ] = await Promise.all([
      db.select().from(companies).where(eq(companies.id, companyId)).limit(1),
      db.select().from(departments).where(eq(departments.companyId, companyId)),
      db.select().from(designations).where(eq(designations.companyId, companyId)),
      db.select().from(teams).where(eq(teams.companyId, companyId)),
      db.select().from(regions).where(eq(regions.companyId, companyId)),
      db.select().from(branches).where(eq(branches.companyId, companyId)),
      db.select().from(users).where(eq(users.companyId, companyId)),
      db.select().from(branchTargets).where(eq(branchTargets.companyId, companyId)),
      db.select().from(monthlyAchievements).where(eq(monthlyAchievements.companyId, companyId)),
      db.select().from(clientRevenues).where(eq(clientRevenues.companyId, companyId)),
      db
        .select()
        .from(lostClients)
        .where(eq(lostClients.companyId, companyId))
        .orderBy(desc(lostClients.id)),
      db
        .select()
        .from(pipelineDeals)
        .where(eq(pipelineDeals.companyId, companyId))
        .orderBy(desc(pipelineDeals.id)),
      db
        .select()
        .from(momAchieved)
        .where(eq(momAchieved.companyId, companyId))
        .orderBy(desc(momAchieved.id)),
      db
        .select()
        .from(dailyEntries)
        .where(eq(dailyEntries.companyId, companyId))
        .orderBy(desc(dailyEntries.date)),
      db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.companyId, companyId))
        .orderBy(desc(activityLogs.createdAt))
        .limit(80),
      db
        .select()
        .from(notificationDeliveries)
        .where(eq(notificationDeliveries.companyId, companyId))
        .orderBy(desc(notificationDeliveries.id))
        .limit(40),
      db
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.companyId, companyId))
        .orderBy(desc(subscriptionPayments.createdAt))
        .limit(20),
    ]);

    const targets: Record<string, QuarterlyTargets> = {};
    const achieved: Record<string, Record<FiscalMonth, MonthlyAchievement>> = {};

    brRows.forEach((b) => {
      targets[b.id] = {
        base: [0, 0, 0, 0],
        mmw: [0, 0, 0, 0],
        oneTime: [0, 0, 0, 0],
        newRev: [0, 0, 0, 0],
        mining: [0, 0, 0, 0],
      };
      achieved[b.id] = {} as Record<FiscalMonth, MonthlyAchievement>;
      FISCAL_MONTHS.forEach((m) => {
        achieved[b.id][m] = emptyMonth();
      });
    });

    targetRows.forEach((t) => {
      if (!targets[t.branchId]) return;
      const key = t.category as keyof QuarterlyTargets;
      if (targets[t.branchId][key]) {
        targets[t.branchId][key] = [t.q1, t.q2, t.q3, t.q4];
      }
    });

    achRows.forEach((a) => {
      if (!achieved[a.branchId]) return;
      const m = a.month as FiscalMonth;
      if (achieved[a.branchId][m]) {
        achieved[a.branchId][m] = {
          base: a.base,
          mmw: a.mmw,
          oneTime: a.oneTime,
          newRev: a.newRev,
          mining: a.mining,
        };
      }
    });

    const mappedUsers: UserAccount[] = userRows.map((u) => ({
      id: String(u.id),
      companyId: u.companyId,
      employeeId: u.employeeId,
      username: u.email.split('@')[0],
      password: '',
      fullName: u.fullName,
      designation: u.designation,
      departmentId: u.departmentId,
      teamId: u.teamId,
      role: u.role as Role,
      regionId: u.regionId,
      branchId: u.branchId,
      email: u.email,
      phone: u.phone,
      mobileVerified: u.mobileVerified,
      twoFactorEnabled: u.twoFactorEnabled,
      active: u.active,
      policyAccepted: Boolean(u.policyAccepted),
      policyAcceptedAt: u.policyAcceptedAt ? u.policyAcceptedAt.toISOString() : null,
      policyVersion: u.policyVersion || '',
      lastLogin: u.lastLogin ?? undefined,
    }));

    const company = compRows[0] ? mapCompanyRow(compRows[0]) : undefined;

    return {
      company,
      departments: deptRows,
      designations: desigRows,
      teams: teamRows,
      regions: regRows,
      branches: brRows,
      users: mappedUsers,
      targets,
      achieved,
      clientRevenues: clientRows.map((c) => ({
        id: c.id,
        companyId: c.companyId,
        clientName: c.clientName,
        regionId: c.regionId,
        branchId: c.branchId,
        segment: c.segment as ClientRevenueRecord['segment'],
        industry: c.industry,
        monthlyTarget: c.monthlyTarget,
        achievedByMonth: c.achievedByMonth as Partial<Record<FiscalMonth, number>>,
        renewalDueMonth: c.renewalDueMonth as FiscalMonth,
        renewalStatus: c.renewalStatus as ClientRevenueRecord['renewalStatus'],
        accountOwner: c.accountOwner,
        contractStartDate: c.contractStartDate || '',
        contractEndDate: c.contractEndDate || '',
      })),
      lostClients: lostRows.map((l) => ({
        id: l.id,
        companyId: l.companyId,
        branchId: l.branchId,
        regionId: l.regionId,
        segment: l.segment as LostClientRecord['segment'],
        clientName: l.clientName,
        particulars: l.particulars,
        industry: l.industry,
        monthlyBilling: l.monthlyBilling,
        projectedFY: l.projectedFY,
        month: l.month as FiscalMonth,
        dateLost: l.dateLost,
        billedTillClose: l.billedTillClose,
        annualLoss: l.annualLoss,
        competitorName: l.competitorName,
        reasonForLoss: l.reasonForLoss,
        remark: l.remark,
        recoveryActionPlan: l.recoveryActionPlan,
        createdBy: l.createdBy,
      })),
      pipelineDeals: pipeRows.map((p) => ({
        id: p.id,
        companyId: p.companyId,
        branchId: p.branchId,
        regionId: p.regionId,
        clientName: p.clientName,
        contactPerson: p.contactPerson,
        leadSource: p.leadSource,
        type: p.type as PipelineDeal['type'],
        segment: p.segment as PipelineDeal['segment'],
        recurring: p.recurring as PipelineDeal['recurring'],
        month: p.month as FiscalMonth,
        amount: p.amount,
        probabilityPct: p.probabilityPct,
        probabilityBand: p.probabilityBand as PipelineDeal['probabilityBand'],
        stage: p.stage as PipelineDeal['stage'],
        ownerName: p.ownerName,
        createdBy: p.createdBy,
        contractStartDate: p.contractStartDate || '',
        contractEndDate: p.contractEndDate || '',
      })),
      momAchieved: momRows.map((m) => ({
        id: m.id,
        companyId: m.companyId,
        branchId: m.branchId,
        clientName: m.clientName,
        month: m.month as FiscalMonth,
        amount: m.amount,
        createdBy: m.createdBy,
      })),
      dailyEntries: dailyRows.map((d) => ({
        id: d.id,
        companyId: d.companyId,
        date: d.date,
        month: d.month as FiscalMonth,
        branchId: d.branchId,
        regionId: d.regionId,
        submittedBy: d.submittedBy,
        newClientRevenue: d.newClientRevenue,
        renewalRevenue: d.renewalRevenue,
        oneTimeBusiness: d.oneTimeBusiness,
        collections: d.collections,
        pendingCollections: d.pendingCollections,
        clientVisits: d.clientVisits,
        visitedAccounts: d.visitedAccounts,
        lostBusinessReason: d.lostBusinessReason,
        notes: d.notes,
        status: d.status as ApprovalStatus,
        reviewedBy: d.reviewedBy ?? undefined,
        reviewedAt: d.reviewedAt ?? undefined,
      })),
      activityLog: actRows.map((a) => ({
        id: a.id,
        companyId: a.companyId,
        name: a.name,
        role: a.role as Role,
        action: a.action,
        detail: a.detail,
        time: a.time,
        location: a.location,
      })),
      notificationDeliveries: notifRows.map((n) => ({
        id: n.id,
        companyId: n.companyId,
        channel: n.channel as NotificationChannel,
        recipient: n.recipient,
        category: n.category,
        title: n.title,
        message: n.message,
        status: n.status,
        createdAt: n.createdAt ? n.createdAt.toISOString() : '',
      })),
      subscriptionPayments: paymentRows.map((p) => ({
        id: p.id,
        companyId: p.companyId,
        plan: p.plan as SubscriptionPlan,
        billingCycle: p.billingCycle as BillingCycle,
        amountInr: p.amountInr,
        paymentMethod: p.paymentMethod,
        transactionRef: p.transactionRef,
        payerName: p.payerName,
        status: p.status,
        periodStart: p.periodStart.toISOString(),
        periodEnd: p.periodEnd.toISOString(),
        createdAt: p.createdAt ? p.createdAt.toISOString() : new Date().toISOString(),
      })),
      readNotificationIds: [],
      activeMonth: company?.activeMonth || 'Jun-26',
    };
  } catch (error) {
    console.error('Failed to fetch workspace state:', error);
    throw new Error('Failed to load workspace data from database.', { cause: error });
  }
}

export async function createAndStoreOtp(
  mobileRaw: string,
  purpose: string
): Promise<{ mobile: string; previewOtp?: string; expiresInSeconds: number }> {
  const mobile = normalizeMobile(mobileRaw);
  const code = generateOtpCode();
  const codeHash = hashOtp(mobile, purpose, code);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.insert(otpVerifications).values({
    mobile,
    purpose,
    codeHash,
    expiresAt,
    verified: false,
    attempts: 0,
  });

  // If external SMS webhook is configured, dispatch asynchronously
  const smsWebhook = process.env.SMS_WEBHOOK_URL?.trim();
  if (smsWebhook) {
    try {
      await fetch(smsWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, message: `Your verification OTP is ${code}` }),
      });
      return { mobile, expiresInSeconds: 600 };
    } catch (err) {
      console.error('SMS webhook dispatch error:', err);
    }
  }

  return {
    mobile,
    previewOtp: code,
    expiresInSeconds: 600,
  };
}

export async function verifyAndConsumeOtp(
  mobileRaw: string,
  purpose: string,
  code: string
): Promise<boolean> {
  const mobile = normalizeMobile(mobileRaw);
  const rows = await db
    .select()
    .from(otpVerifications)
    .where(and(eq(otpVerifications.mobile, mobile), eq(otpVerifications.purpose, purpose)))
    .orderBy(desc(otpVerifications.id))
    .limit(1);

  const latest = rows[0];
  if (!latest) return false;
  if (latest.verified) return false;
  if (latest.expiresAt.getTime() < Date.now()) return false;
  if (latest.attempts >= 5) return false;

  const isValid = verifyOtpHash(mobile, purpose, code, latest.codeHash);
  await db
    .update(otpVerifications)
    .set({
      attempts: latest.attempts + 1,
      verified: isValid,
    })
    .where(eq(otpVerifications.id, latest.id));

  return isValid;
}

export async function registerCompanyWithAdminDb(params: {
  companyName: string;
  logoUrl: string;
  industry: string;
  gstNumber: string;
  country: string;
  state: string;
  plan: SubscriptionPlan;
  billingCycle?: BillingCycle;
  startTrial?: boolean;
  adminName: string;
  adminMobile: string;
  adminEmail: string;
  password: string;
  acceptedPolicy: boolean;
}) {
  if (!params.acceptedPolicy) {
    throw new Error('You must accept the Terms & User Policy agreement to activate your account.');
  }
  const cleanEmail = params.adminEmail.trim().toLowerCase();
  const cleanMobile = normalizeMobile(params.adminMobile);
  const safeLogoUrl = sanitizeLogoUrl(params.logoUrl);

  const existingEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, cleanEmail))
    .limit(1);
  if (existingEmail.length > 0) {
    throw new Error('An account with this admin email already exists.');
  }

  const existingMobile = await findUserByMobileDb(cleanMobile);
  if (existingMobile) {
    throw new Error('An account with this mobile number already exists.');
  }

  const companyId = `comp-${Date.now()}`;
  const slug = generateSlug(params.companyName);
  const inviteToken = generateInviteToken();
  const today = new Date().toISOString().slice(0, 10);
  const chosenCycle: BillingCycle = params.billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const activateTrial = Boolean(params.startTrial);
  const trialStartedAt = activateTrial ? new Date() : null;
  const trialEndsAt = trialStartedAt
    ? new Date(trialStartedAt.getTime() + 7 * 86400 * 1000)
    : null;

  const createdCompanyRows = await db
    .insert(companies)
    .values({
      id: companyId,
      name: params.companyName.trim(),
      slug,
      logoUrl: safeLogoUrl,
      industry: params.industry.trim() || 'Enterprise B2B',
      gstNumber: params.gstNumber.trim().toUpperCase(),
      country: params.country.trim() || 'India',
      state: params.state.trim() || 'Maharashtra',
      adminName: params.adminName.trim(),
      adminMobile: cleanMobile,
      adminEmail: cleanEmail,
      plan: params.plan,
      billingCycle: chosenCycle,
      subscriptionPaid: false,
      lastPaymentAmountInr: 0,
      lastPaymentMethod: '',
      lastPaymentRef: '',
      trialUsed: activateTrial,
      trialStartedAt,
      trialEndsAt,
      status: 'active',
      mobileVerified: true,
      activeMonth: 'Jun-26',
      storageUsedKb: 256,
      inviteToken,
      notifyEmail: true,
      notifyWhatsapp: true,
      notifySms: true,
      apiKeyPreview: params.plan === 'enterprise' ? `mrd_live_${inviteToken.slice(0, 8)}` : '',
      policyAccepted: true,
      policyAcceptedAt: new Date(),
      policyVersion: CURRENT_POLICY_VERSION,
    })
    .returning();

  // Bootstrap initial region, branch, department, designation so admin can immediately operate
  const regId = `reg-${Date.now()}`;
  const brId = `br-${Date.now()}`;
  const deptId = `dept-${Date.now()}`;
  const desigId = `desig-${Date.now()}`;
  const stateLabel = params.state.trim() || 'Headquarters';

  await db.insert(regions).values({
    id: regId,
    companyId,
    name: `${stateLabel} Zone`,
    code: stateLabel.slice(0, 2).toUpperCase(),
    createdAt: today,
  });

  await createBranchDb(companyId, {
    id: brId,
    name: `${stateLabel} HQ`,
    regionId: regId,
    city: stateLabel,
  });

  await db.insert(departments).values({
    id: deptId,
    companyId,
    name: 'Sales & Account Management',
    code: 'SLS',
    createdAt: today,
  });

  await db.insert(designations).values([
    { id: desigId, companyId, title: 'Regional Manager', level: 'L3', createdAt: today },
    {
      id: `desig-exec-${Date.now()}`,
      companyId,
      title: 'Sales Executive',
      level: 'L1',
      createdAt: today,
    },
  ]);

  const userRows = await db
    .insert(users)
    .values({
      companyId,
      employeeId: 'EMP-001',
      uid: `local:${cleanEmail}`,
      email: cleanEmail,
      fullName: params.adminName.trim(),
      designation: 'Company Administrator',
      departmentId: deptId,
      role: 'company_admin',
      regionId: 'ALL',
      branchId: 'ALL',
      phone: cleanMobile,
      passwordHash: hashPassword(params.password),
      mobileVerified: true,
      twoFactorEnabled: false,
      knownDevices: [],
      active: true,
      policyAccepted: true,
      policyAcceptedAt: new Date(),
      policyVersion: CURRENT_POLICY_VERSION,
      lastLogin: new Date().toLocaleString('en-IN'),
    })
    .returning();

  await logAuditEvent(
    companyId,
    params.adminName.trim(),
    'company_admin',
    'Company Registered',
    `${params.companyName.trim()} (${PLAN_LIMITS[params.plan].label}) activated${
      activateTrial ? ' with 7-day free trial' : ''
    } via Mobile OTP · Policy v${CURRENT_POLICY_VERSION} accepted`
  );

  return {
    company: mapCompanyRow(createdCompanyRows[0]),
    user: userRows[0],
  };
}

export async function getPublicInviteDetailsDb(tokenOrSlug: string) {
  await ensureDatabaseSeeded();
  const rows = await db
    .select()
    .from(companies)
    .where(eq(companies.inviteToken, tokenOrSlug))
    .limit(1);

  const comp =
    rows[0] ||
    (await db.select().from(companies).where(eq(companies.slug, tokenOrSlug)).limit(1))[0];

  if (!comp || comp.status !== 'active') return null;

  const [compRegions, compBranches, compDepartments, compDesignations] = await Promise.all([
    db.select().from(regions).where(eq(regions.companyId, comp.id)),
    db.select().from(branches).where(eq(branches.companyId, comp.id)),
    db.select().from(departments).where(eq(departments.companyId, comp.id)),
    db.select().from(designations).where(eq(designations.companyId, comp.id)),
  ]);

  return {
    company: {
      id: comp.id,
      name: comp.name,
      slug: comp.slug,
      logoUrl: comp.logoUrl,
      industry: comp.industry,
      inviteToken: comp.inviteToken,
    },
    regions: compRegions,
    branches: compBranches,
    departments: compDepartments,
    designations: compDesignations,
  };
}

export async function enforcePlanQuotaDb(
  companyId: string,
  resource: 'users' | 'regions'
): Promise<void> {
  const compRows = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
  const comp = compRows[0];
  if (!comp) throw new Error('Company workspace not found.');
  const limits = PLAN_LIMITS[(comp.plan as SubscriptionPlan) || 'basic'];

  if (resource === 'users' && limits.maxUsers !== null) {
    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.companyId, companyId));
    if ((countRows[0]?.count ?? 0) >= limits.maxUsers) {
      throw new Error(
        `User limit reached (${limits.maxUsers} users on ${limits.label}). Upgrade your subscription plan.`
      );
    }
  }

  if (resource === 'regions' && limits.maxRegions !== null) {
    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(regions)
      .where(eq(regions.companyId, companyId));
    if ((countRows[0]?.count ?? 0) >= limits.maxRegions) {
      throw new Error(
        `Region limit reached (${limits.maxRegions} regions on ${limits.label}). Upgrade to Professional or Enterprise for unlimited regions.`
      );
    }
  }
}

export async function selfRegisterEmployeeDb(params: {
  inviteToken: string;
  employeeId: string;
  fullName: string;
  mobile: string;
  email: string;
  password: string;
  regionId: string;
  branchId: string;
  designation: string;
  departmentId: string;
  acceptedPolicy: boolean;
}) {
  if (!params.acceptedPolicy) {
    throw new Error('You must accept the Terms & User Policy agreement to activate your account.');
  }
  const invite = await getPublicInviteDetailsDb(params.inviteToken);
  if (!invite) {
    throw new Error('Invalid or expired company registration link.');
  }

  const companyId = invite.company.id;
  await enforcePlanQuotaDb(companyId, 'users');

  const validRegion = invite.regions.some((r) => r.id === params.regionId);
  const validBranch = invite.branches.some((b) => b.id === params.branchId);
  if (!validRegion || !validBranch) {
    throw new Error('Selected region or branch does not belong to this organization.');
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanMobile = normalizeMobile(params.mobile);

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, cleanEmail))
    .limit(1);
  if (existing.length > 0) {
    throw new Error('An account with this email already exists.');
  }

  const existingMobile = await findUserByMobileDb(cleanMobile);
  if (existingMobile) {
    throw new Error('An account with this mobile number already exists.');
  }

  const inserted = await db
    .insert(users)
    .values({
      companyId,
      employeeId: params.employeeId.trim(),
      uid: `local:${cleanEmail}`,
      email: cleanEmail,
      fullName: params.fullName.trim(),
      designation: params.designation.trim() || 'Field Sales Executive',
      departmentId: params.departmentId,
      role: 'branch_user',
      regionId: params.regionId,
      branchId: params.branchId,
      phone: cleanMobile,
      passwordHash: hashPassword(params.password),
      mobileVerified: true,
      twoFactorEnabled: false,
      knownDevices: [],
      active: true,
      policyAccepted: true,
      policyAcceptedAt: new Date(),
      policyVersion: CURRENT_POLICY_VERSION,
      lastLogin: new Date().toLocaleString('en-IN'),
    })
    .returning();

  await logAuditEvent(
    companyId,
    params.fullName.trim(),
    'branch_user',
    'Employee Self-Registered',
    `${params.employeeId.trim()} · ${params.designation} joined via invite link · Policy v${CURRENT_POLICY_VERSION} accepted`
  );

  return inserted[0];
}

export async function findUserByEmailDb(email: string) {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return rows[0] ?? null;
}

export async function findUserByIdDb(id: number) {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function findUserByMobileDb(mobileRaw: string) {
  const mobile = normalizeMobile(mobileRaw);
  const rows = await db.select().from(users).where(eq(users.phone, mobile)).limit(1);
  return rows[0] ?? null;
}

export async function authenticatePasswordUserDb(email: string, password: string) {
  const user = await findUserByEmailDb(email);
  if (!user || !user.passwordHash) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  return user;
}

export async function resetUserPasswordByMobileDb(mobileRaw: string, newPassword: string) {
  const user = await findUserByMobileDb(mobileRaw);
  if (!user) throw new Error('No user registered with this mobile number.');
  await db
    .update(users)
    .set({ passwordHash: hashPassword(newPassword) })
    .where(eq(users.id, user.id));
  await logAuditEvent(
    user.companyId,
    user.fullName,
    user.role,
    'Password Reset',
    `Password reset via Mobile OTP verification`
  );
  return user;
}

export async function recordKnownDeviceAndLoginDb(userId: number, deviceId?: string) {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!rows[0]) return;
  const currentDevices = Array.isArray(rows[0].knownDevices) ? rows[0].knownDevices : [];
  const nextDevices =
    deviceId && !currentDevices.includes(deviceId)
      ? [...currentDevices.slice(-9), deviceId]
      : currentDevices;
  await db
    .update(users)
    .set({
      lastLogin: new Date().toLocaleString('en-IN'),
      knownDevices: nextDevices,
    })
    .where(eq(users.id, userId));
}

export async function toggleUser2faDb(userId: number, enabled: boolean) {
  await db.update(users).set({ twoFactorEnabled: enabled }).where(eq(users.id, userId));
}

export async function acceptUserPolicyDb(userId: number) {
  const now = new Date();
  const updated = await db
    .update(users)
    .set({
      policyAccepted: true,
      policyAcceptedAt: now,
      policyVersion: CURRENT_POLICY_VERSION,
    })
    .where(eq(users.id, userId))
    .returning();

  const row = updated[0];
  if (!row) throw new Error('Account not found.');

  await logAuditEvent(
    row.companyId,
    row.fullName,
    row.role,
    'Policy Accepted & Activated',
    `Accepted User Access, Acceptable Use & Data Policy (v${CURRENT_POLICY_VERSION})`
  );

  return row;
}

function generateStrongDemoPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
  const body = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
    ...Array.from({ length: 6 }, () => pick(all)),
  ];
  for (let i = body.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [body[i], body[j]] = [body[j], body[i]];
  }
  return `Mrd-${body.join('')}`;
}

async function ensureDemoSandboxSeeded(): Promise<void> {
  const existingComp = await db
    .select({ id: companies.id })
    .from(companies)
    .where(eq(companies.id, DEMO_COMPANY_ID))
    .limit(1);

  if (existingComp.length === 0) {
    const now = new Date();
    await db
      .insert(companies)
      .values({
        id: DEMO_COMPANY_ID,
        name: 'Salespulse Demo Sandbox',
        slug: 'salespulse-demo-sandbox',
        logoUrl: '/assets/aistudio/SalesPulse_Branding_Concepts_cae00b49.png',
        industry: 'Logistics & Supply Chain (Demo)',
        gstNumber: '27AABCD1234E1Z9',
        country: 'India',
        state: 'Maharashtra',
        adminName: 'Demo Sales Director',
        adminMobile: '',
        adminEmail: 'demo-sandbox@meridian-demo.in',
        plan: 'enterprise',
        billingCycle: 'yearly',
        subscriptionPaid: true,
        subscriptionPaidAt: now,
        subscriptionExpiresAt: new Date(now.getTime() + 365 * 86400 * 1000),
        lastPaymentAmountInr: 0,
        lastPaymentMethod: 'Demo Sandbox',
        lastPaymentRef: 'DEMO-SANDBOX',
        trialUsed: true,
        trialStartedAt: now,
        trialEndsAt: new Date(now.getTime() + 7 * 86400 * 1000),
        status: 'active',
        mobileVerified: true,
        activeMonth: INITIAL_APP_STATE.activeMonth,
        storageUsedKb: 2840,
        inviteToken: 'meridian-demo-join',
        notifyEmail: true,
        notifyWhatsapp: true,
        notifySms: false,
        apiKeyPreview: 'mrd_demo_••••••2026',
      })
      .onConflictDoNothing();

    await db
      .insert(departments)
      .values([
        {
          id: 'demo-dept-sales',
          companyId: DEMO_COMPANY_ID,
          name: 'Enterprise Revenue & Sales',
          code: 'SLS',
          createdAt: '2026-04-01',
        },
        {
          id: 'demo-dept-ops',
          companyId: DEMO_COMPANY_ID,
          name: 'Field Operations & Collections',
          code: 'OPS',
          createdAt: '2026-04-01',
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(designations)
      .values([
        {
          id: 'demo-desig-rm',
          companyId: DEMO_COMPANY_ID,
          title: 'Regional Manager',
          level: 'L4',
          createdAt: '2026-04-01',
        },
        {
          id: 'demo-desig-bde',
          companyId: DEMO_COMPANY_ID,
          title: 'Business Development Executive',
          level: 'L2',
          createdAt: '2026-04-01',
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(teams)
      .values([
        {
          id: 'demo-team-south-alpha',
          companyId: DEMO_COMPANY_ID,
          name: 'South Key Accounts',
          departmentId: 'demo-dept-sales',
          regionId: 'demo-reg-south',
          branchId: 'demo-hyd',
          leadName: 'Priya Nair',
          createdAt: '2026-04-01',
        },
      ])
      .onConflictDoNothing();
  }

  const existingRegions = await db
    .select({ id: regions.id })
    .from(regions)
    .where(eq(regions.companyId, DEMO_COMPANY_ID))
    .limit(1);
  if (existingRegions.length > 0) return;

  await db
    .insert(regions)
    .values(
      INITIAL_APP_STATE.regions.map((r) => ({
        ...r,
        id: `demo-${r.id}`,
        companyId: DEMO_COMPANY_ID,
      }))
    )
    .onConflictDoNothing();

  await db
    .insert(branches)
    .values(
      INITIAL_APP_STATE.branches.map((b) => ({
        ...b,
        id: `demo-${b.id}`,
        regionId: `demo-${b.regionId}`,
        companyId: DEMO_COMPANY_ID,
      }))
    )
    .onConflictDoNothing();

  for (const branch of INITIAL_APP_STATE.branches) {
    const demoBranchId = `demo-${branch.id}`;
    const bt = INITIAL_APP_STATE.targets[branch.id];
    if (bt) {
      for (const cat of CATEGORIES) {
        const arr = bt[cat.key];
        await db
          .insert(branchTargets)
          .values({
            companyId: DEMO_COMPANY_ID,
            branchId: demoBranchId,
            category: cat.key,
            q1: arr[0],
            q2: arr[1],
            q3: arr[2],
            q4: arr[3],
          })
          .onConflictDoNothing();
      }
    }

    const achMap = INITIAL_APP_STATE.achieved[branch.id];
    if (achMap) {
      for (const month of FISCAL_MONTHS) {
        const m = achMap[month];
        if (m) {
          await db
            .insert(monthlyAchievements)
            .values({
              companyId: DEMO_COMPANY_ID,
              branchId: demoBranchId,
              month,
              base: m.base,
              mmw: m.mmw,
              oneTime: m.oneTime,
              newRev: m.newRev,
              mining: m.mining,
            })
            .onConflictDoNothing();
        }
      }
    }
  }

  for (const cr of INITIAL_APP_STATE.clientRevenues) {
    await db
      .insert(clientRevenues)
      .values({
        id: `demo-${cr.id}`,
        companyId: DEMO_COMPANY_ID,
        clientName: cr.clientName,
        regionId: `demo-${cr.regionId}`,
        branchId: `demo-${cr.branchId}`,
        segment: cr.segment,
        industry: cr.industry,
        monthlyTarget: cr.monthlyTarget,
        achievedByMonth: cr.achievedByMonth as Record<string, number>,
        renewalDueMonth: cr.renewalDueMonth,
        renewalStatus: cr.renewalStatus,
        accountOwner: cr.accountOwner,
        contractStartDate: cr.contractStartDate || '',
        contractEndDate: cr.contractEndDate || '',
      })
      .onConflictDoNothing();
  }

  for (const lc of INITIAL_APP_STATE.lostClients) {
    await db.insert(lostClients).values({
      companyId: DEMO_COMPANY_ID,
      branchId: `demo-${lc.branchId}`,
      regionId: `demo-${lc.regionId}`,
      segment: lc.segment,
      clientName: lc.clientName,
      particulars: lc.particulars,
      industry: lc.industry,
      monthlyBilling: lc.monthlyBilling,
      projectedFY: lc.projectedFY,
      month: lc.month,
      dateLost: lc.dateLost,
      billedTillClose: lc.billedTillClose,
      annualLoss: lc.annualLoss,
      competitorName: lc.competitorName,
      reasonForLoss: lc.reasonForLoss,
      remark: lc.remark,
      recoveryActionPlan: lc.recoveryActionPlan,
      createdBy: lc.createdBy,
    });
  }

  for (const pd of INITIAL_APP_STATE.pipelineDeals) {
    await db.insert(pipelineDeals).values({
      companyId: DEMO_COMPANY_ID,
      branchId: `demo-${pd.branchId}`,
      regionId: `demo-${pd.regionId}`,
      clientName: pd.clientName,
      contactPerson: pd.contactPerson,
      leadSource: pd.leadSource,
      type: pd.type,
      segment: pd.segment,
      recurring: pd.recurring,
      month: pd.month,
      amount: pd.amount,
      probabilityPct: pd.probabilityPct,
      probabilityBand: pd.probabilityBand,
      stage: pd.stage,
      ownerName: pd.ownerName,
      createdBy: pd.createdBy,
    });
  }

  for (const mom of INITIAL_APP_STATE.momAchieved) {
    await db.insert(momAchieved).values({
      companyId: DEMO_COMPANY_ID,
      branchId: `demo-${mom.branchId}`,
      clientName: mom.clientName,
      month: mom.month,
      amount: mom.amount,
      createdBy: mom.createdBy,
    });
  }

  for (const de of INITIAL_APP_STATE.dailyEntries) {
    await db
      .insert(dailyEntries)
      .values({
        id: `demo-${de.id}`,
        companyId: DEMO_COMPANY_ID,
        date: de.date,
        month: de.month,
        branchId: `demo-${de.branchId}`,
        regionId: `demo-${de.regionId}`,
        submittedBy: de.submittedBy,
        newClientRevenue: de.newClientRevenue,
        renewalRevenue: de.renewalRevenue,
        oneTimeBusiness: de.oneTimeBusiness,
        collections: de.collections,
        pendingCollections: de.pendingCollections,
        clientVisits: de.clientVisits,
        visitedAccounts: de.visitedAccounts,
        lostBusinessReason: de.lostBusinessReason,
        notes: de.notes,
        status: de.status,
        reviewedBy: de.reviewedBy ?? null,
        reviewedAt: de.reviewedAt ?? null,
      })
      .onConflictDoNothing();
  }

  for (const act of INITIAL_APP_STATE.activityLog) {
    await db
      .insert(activityLogs)
      .values({
        id: `demo-${act.id}`,
        companyId: DEMO_COMPANY_ID,
        name: act.name,
        role: act.role,
        action: act.action,
        detail: act.detail,
        time: act.time,
        location: act.location,
      })
      .onConflictDoNothing();
  }
}

export async function generateDemoCredentialsDb(): Promise<{
  email: string;
  password: string;
  role: Role;
  companyName: string;
  inviteToken: string;
}> {
  await ensureDatabaseSeeded();
  await ensureDemoSandboxSeeded();

  const suffix = crypto.randomBytes(3).toString('hex');
  const email = `demo.${suffix}@meridian-demo.in`;
  const password = generateStrongDemoPassword();

  // Keep demo user pool bounded to the 12 most recent generated accounts
  const existingDemoUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.companyId, DEMO_COMPANY_ID))
    .orderBy(desc(users.id));

  if (existingDemoUsers.length >= 12) {
    const idsToDelete = existingDemoUsers.slice(11).map((u) => u.id);
    if (idsToDelete.length > 0) {
      await db.delete(users).where(inArray(users.id, idsToDelete));
    }
  }

  await db.insert(users).values({
    companyId: DEMO_COMPANY_ID,
    employeeId: `DEMO-${suffix.toUpperCase()}`,
    uid: `demo:${email}`,
    email,
    fullName: 'Demo Sales Director',
    designation: 'Company Administrator (Demo)',
    departmentId: 'demo-dept-sales',
    role: 'company_admin',
    regionId: 'ALL',
    branchId: 'ALL',
    phone: '',
    passwordHash: hashPassword(password),
    mobileVerified: true,
    twoFactorEnabled: false,
    knownDevices: [],
    isPlatformOwner: false,
    active: true,
    lastLogin: new Date().toLocaleString('en-IN'),
  });

  await logAuditEvent(
    DEMO_COMPANY_ID,
    'Demo Provisioner',
    'company_admin',
    'Demo Login Generated',
    `Issued sandbox credentials for ${email}`
  );

  return {
    email,
    password,
    role: 'company_admin',
    companyName: 'Salespulse Demo Sandbox',
    inviteToken: 'meridian-demo-join',
  };
}

export async function logAuditEvent(
  companyId: string,
  name: string,
  role: string,
  action: string,
  detail: string
): Promise<void> {
  try {
    await db.insert(activityLogs).values({
      id: `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      companyId,
      name,
      role,
      action,
      detail,
      time: new Date().toLocaleString('en-IN'),
      location: 'Cloud SQL · Multi-Tenant Ledger',
    });
  } catch (error) {
    console.error('Failed to write activity log:', error);
  }
}

export async function upsertMonthlyAchievement(
  companyId: string,
  branchId: string,
  month: FiscalMonth,
  ach: MonthlyAchievement
): Promise<void> {
  await db
    .insert(monthlyAchievements)
    .values({
      companyId,
      branchId,
      month,
      base: ach.base,
      mmw: ach.mmw,
      oneTime: ach.oneTime,
      newRev: ach.newRev,
      mining: ach.mining,
    })
    .onConflictDoUpdate({
      target: [monthlyAchievements.branchId, monthlyAchievements.month],
      set: {
        base: ach.base,
        mmw: ach.mmw,
        oneTime: ach.oneTime,
        newRev: ach.newRev,
        mining: ach.mining,
      },
    });
}

export async function upsertQuarterlyTargets(
  companyId: string,
  branchId: string,
  qt: QuarterlyTargets
): Promise<void> {
  for (const cat of CATEGORIES) {
    const arr = qt[cat.key];
    await db
      .insert(branchTargets)
      .values({
        companyId,
        branchId,
        category: cat.key,
        q1: arr[0],
        q2: arr[1],
        q3: arr[2],
        q4: arr[3],
      })
      .onConflictDoUpdate({
        target: [branchTargets.branchId, branchTargets.category],
        set: {
          q1: arr[0],
          q2: arr[1],
          q3: arr[2],
          q4: arr[3],
        },
      });
  }
}

export async function insertClientRevenueRecord(
  companyId: string,
  rec: ClientRevenueRecord
): Promise<void> {
  await db
    .insert(clientRevenues)
    .values({
      id: rec.id,
      companyId,
      clientName: rec.clientName,
      regionId: rec.regionId,
      branchId: rec.branchId,
      segment: rec.segment,
      industry: rec.industry,
      monthlyTarget: rec.monthlyTarget,
      achievedByMonth: rec.achievedByMonth as Record<string, number>,
      renewalDueMonth: rec.renewalDueMonth,
      renewalStatus: rec.renewalStatus,
      accountOwner: rec.accountOwner,
      contractStartDate: rec.contractStartDate || '',
      contractEndDate: rec.contractEndDate || '',
    })
    .onConflictDoUpdate({
      target: clientRevenues.id,
      set: {
        monthlyTarget: rec.monthlyTarget,
        achievedByMonth: rec.achievedByMonth as Record<string, number>,
        renewalDueMonth: rec.renewalDueMonth,
        renewalStatus: rec.renewalStatus,
        contractStartDate: rec.contractStartDate || '',
        contractEndDate: rec.contractEndDate || '',
      },
    });
}

export async function insertDailySalesEntry(
  companyId: string,
  entry: DailySalesEntry
): Promise<void> {
  await db.insert(dailyEntries).values({
    id: entry.id,
    companyId,
    date: entry.date,
    month: entry.month,
    branchId: entry.branchId,
    regionId: entry.regionId,
    submittedBy: entry.submittedBy,
    newClientRevenue: entry.newClientRevenue,
    renewalRevenue: entry.renewalRevenue,
    oneTimeBusiness: entry.oneTimeBusiness,
    collections: entry.collections,
    pendingCollections: entry.pendingCollections,
    clientVisits: entry.clientVisits,
    visitedAccounts: entry.visitedAccounts,
    lostBusinessReason: entry.lostBusinessReason,
    notes: entry.notes,
    status: entry.status,
    reviewedBy: entry.reviewedBy ?? null,
    reviewedAt: entry.reviewedAt ?? null,
  });
}

export async function updateDailyEntryStatus(
  companyId: string,
  entryId: string,
  status: ApprovalStatus,
  reviewedBy: string
): Promise<void> {
  await db
    .update(dailyEntries)
    .set({
      status,
      reviewedBy,
      reviewedAt: new Date().toLocaleString('en-IN'),
    })
    .where(and(eq(dailyEntries.id, entryId), eq(dailyEntries.companyId, companyId)));
}

export async function saveLostClientDb(
  companyId: string,
  record: LostClientRecord,
  isEdit: boolean
): Promise<LostClientRecord> {
  if (isEdit) {
    const updated = await db
      .update(lostClients)
      .set({
        branchId: record.branchId,
        regionId: record.regionId,
        segment: record.segment,
        clientName: record.clientName,
        particulars: record.particulars,
        industry: record.industry,
        monthlyBilling: record.monthlyBilling,
        projectedFY: record.projectedFY,
        month: record.month,
        dateLost: record.dateLost,
        billedTillClose: record.billedTillClose,
        annualLoss: record.annualLoss,
        competitorName: record.competitorName,
        reasonForLoss: record.reasonForLoss,
        remark: record.remark,
        recoveryActionPlan: record.recoveryActionPlan,
      })
      .where(and(eq(lostClients.id, record.id), eq(lostClients.companyId, companyId)))
      .returning();
    return { ...record, id: updated[0]?.id ?? record.id };
  }
  const inserted = await db
    .insert(lostClients)
    .values({
      companyId,
      branchId: record.branchId,
      regionId: record.regionId,
      segment: record.segment,
      clientName: record.clientName,
      particulars: record.particulars,
      industry: record.industry,
      monthlyBilling: record.monthlyBilling,
      projectedFY: record.projectedFY,
      month: record.month,
      dateLost: record.dateLost,
      billedTillClose: record.billedTillClose,
      annualLoss: record.annualLoss,
      competitorName: record.competitorName,
      reasonForLoss: record.reasonForLoss,
      remark: record.remark,
      recoveryActionPlan: record.recoveryActionPlan,
      createdBy: record.createdBy,
    })
    .returning();
  return { ...record, id: inserted[0].id };
}

export async function deleteLostClientDb(companyId: string, id: number): Promise<void> {
  await db
    .delete(lostClients)
    .where(and(eq(lostClients.id, id), eq(lostClients.companyId, companyId)));
}

export async function insertPipelineDealsDb(
  companyId: string,
  deals: PipelineDeal[]
): Promise<PipelineDeal[]> {
  if (deals.length === 0) return [];
  const inserted = await db
    .insert(pipelineDeals)
    .values(
      deals.map((d) => ({
        companyId,
        branchId: d.branchId,
        regionId: d.regionId,
        clientName: d.clientName,
        contactPerson: d.contactPerson,
        leadSource: d.leadSource,
        type: d.type,
        segment: d.segment,
        recurring: d.recurring,
        month: d.month,
        amount: d.amount,
        probabilityPct: d.probabilityPct,
        probabilityBand: d.probabilityBand,
        stage: d.stage,
        ownerName: d.ownerName,
        createdBy: d.createdBy,
        contractStartDate: d.contractStartDate || '',
        contractEndDate: d.contractEndDate || '',
      }))
    )
    .returning();

  return inserted.map((row, idx) => ({
    ...deals[idx],
    id: row.id,
  }));
}

export async function updatePipelineDealDb(
  companyId: string,
  deal: PipelineDeal
): Promise<void> {
  await db
    .update(pipelineDeals)
    .set({
      branchId: deal.branchId,
      regionId: deal.regionId,
      clientName: deal.clientName,
      contactPerson: deal.contactPerson,
      leadSource: deal.leadSource,
      type: deal.type,
      segment: deal.segment,
      recurring: deal.recurring,
      month: deal.month,
      amount: deal.amount,
      probabilityPct: deal.probabilityPct,
      probabilityBand: deal.probabilityBand,
      stage: deal.stage,
      contractStartDate: deal.contractStartDate || '',
      contractEndDate: deal.contractEndDate || '',
    })
    .where(and(eq(pipelineDeals.id, deal.id), eq(pipelineDeals.companyId, companyId)));
}

export async function deletePipelineDealDb(companyId: string, id: number): Promise<void> {
  await db
    .delete(pipelineDeals)
    .where(and(eq(pipelineDeals.id, id), eq(pipelineDeals.companyId, companyId)));
}

export async function insertMomAchievedDb(
  companyId: string,
  entry: MomAchievedEntry
): Promise<MomAchievedEntry> {
  const inserted = await db
    .insert(momAchieved)
    .values({
      companyId,
      branchId: entry.branchId,
      clientName: entry.clientName,
      month: entry.month,
      amount: entry.amount,
      createdBy: entry.createdBy,
    })
    .returning();
  return { ...entry, id: inserted[0].id };
}

export async function createRegionAndBranchDb(
  companyId: string,
  region: RegionRecord,
  branch: BranchRecord
): Promise<void> {
  await enforcePlanQuotaDb(companyId, 'regions');
  await db.insert(regions).values({ ...region, companyId });
  await createBranchDb(companyId, branch);
}

export async function createBranchDb(companyId: string, branch: BranchRecord): Promise<void> {
  await db.insert(branches).values({ ...branch, companyId });
  for (const cat of CATEGORIES) {
    await db.insert(branchTargets).values({
      companyId,
      branchId: branch.id,
      category: cat.key,
      q1: 0,
      q2: 0,
      q3: 0,
      q4: 0,
    });
  }
  for (const m of FISCAL_MONTHS) {
    await db.insert(monthlyAchievements).values({
      companyId,
      branchId: branch.id,
      month: m,
      base: 0,
      mmw: 0,
      oneTime: 0,
      newRev: 0,
      mining: 0,
    });
  }
}

export async function createDepartmentDb(dept: DepartmentRecord): Promise<void> {
  await db.insert(departments).values(dept);
}

export async function createDesignationDb(desig: DesignationRecord): Promise<void> {
  await db.insert(designations).values(desig);
}

export async function createTeamDb(team: TeamRecord): Promise<void> {
  await db.insert(teams).values(team);
}

export async function createProvisionedUserDb(
  companyId: string,
  user: UserAccount & { initialPassword?: string }
): Promise<void> {
  const cleanEmail = user.email.trim().toLowerCase();
  const cleanPhone = user.phone ? normalizeMobile(user.phone) : '';
  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, cleanEmail))
    .limit(1);

  if (existingByEmail.length > 0) {
    const existing = existingByEmail[0];
    if (existing.companyId !== companyId) {
      throw new Error('This email address is already registered to another organization.');
    }
    const updates: Record<string, unknown> = {
      fullName: user.fullName,
      designation: user.designation,
      departmentId: user.departmentId || '',
      teamId: user.teamId || '',
      role: user.role,
      regionId: user.regionId,
      branchId: user.branchId,
      active: user.active,
    };
    if (cleanPhone) updates.phone = cleanPhone;
    if (user.initialPassword) updates.passwordHash = hashPassword(user.initialPassword);
    await db
      .update(users)
      .set(updates)
      .where(and(eq(users.id, existing.id), eq(users.companyId, companyId)));
    return;
  }

  if (cleanPhone) {
    const existingMobile = await findUserByMobileDb(cleanPhone);
    if (existingMobile && existingMobile.companyId !== companyId) {
      throw new Error('This mobile number is already registered to another organization.');
    }
  }

  await enforcePlanQuotaDb(companyId, 'users');
  const passwordHash = user.initialPassword ? hashPassword(user.initialPassword) : '';

  await db.insert(users).values({
    companyId,
    employeeId: user.employeeId || `EMP-${Math.floor(100 + Math.random() * 900)}`,
    uid: `pending:${cleanEmail}`,
    email: cleanEmail,
    fullName: user.fullName,
    designation: user.designation,
    departmentId: user.departmentId || '',
    teamId: user.teamId || '',
    role: user.role,
    regionId: user.regionId,
    branchId: user.branchId,
    phone: cleanPhone,
    passwordHash,
    active: user.active,
    policyAccepted: false,
    policyAcceptedAt: null,
    policyVersion: '',
  });
}

export async function adminResetUserPasswordDb(
  companyId: string,
  userId: number,
  newPassword: string
): Promise<void> {
  await db
    .update(users)
    .set({ passwordHash: hashPassword(newPassword) })
    .where(and(eq(users.id, userId), eq(users.companyId, companyId)));
}

export async function toggleUserActiveDb(companyId: string, userId: number): Promise<void> {
  const existing = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.companyId, companyId)))
    .limit(1);
  if (existing.length === 0) return;
  await db
    .update(users)
    .set({ active: !existing[0].active })
    .where(and(eq(users.id, userId), eq(users.companyId, companyId)));
}

export async function updateCompanySettingsDb(
  companyId: string,
  patch: Partial<{
    name: string;
    plan: SubscriptionPlan;
    logoUrl: string;
    notifyEmail: boolean;
    notifyWhatsapp: boolean;
    notifySms: boolean;
    rotateInvite: boolean;
    status: CompanyRecord['status'];
  }>
) {
  const updates: Record<string, unknown> = {};
  const wantsBrandingChange = patch.name !== undefined || patch.logoUrl !== undefined;

  if (wantsBrandingChange) {
    const compRows = await db
      .select()
      .from(companies)
      .where(eq(companies.id, companyId))
      .limit(1);
    const comp = compRows[0];
    if (!comp) {
      throw new Error('Company workspace not found.');
    }
    if (!hasActivePlanAccess(comp)) {
      const err = new Error(
        comp.trialUsed
          ? 'Your 7-day free trial has ended. Pay for a Monthly or Yearly subscription before updating your company name or logo.'
          : 'Start your 7-day free trial or pay for a Monthly or Yearly subscription before updating your company name or logo.'
      ) as Error & { statusCode?: number };
      err.statusCode = 402;
      throw err;
    }
  }

  if (patch.name !== undefined) {
    const cleanName = patch.name.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new Error('Company name must be between 2 and 80 characters.');
    }
    updates.name = cleanName;
  }

  if (patch.plan !== undefined) {
    updates.plan = patch.plan;
    if (patch.plan === 'enterprise') {
      updates.apiKeyPreview = `mrd_live_${generateInviteToken().slice(0, 8)}`;
    }
  }
  if (patch.logoUrl !== undefined) updates.logoUrl = sanitizeLogoUrl(patch.logoUrl);
  if (patch.notifyEmail !== undefined) updates.notifyEmail = patch.notifyEmail;
  if (patch.notifyWhatsapp !== undefined) updates.notifyWhatsapp = patch.notifyWhatsapp;
  if (patch.notifySms !== undefined) updates.notifySms = patch.notifySms;
  if (patch.rotateInvite) updates.inviteToken = generateInviteToken();
  if (patch.status !== undefined) updates.status = patch.status;

  if (Object.keys(updates).length > 0) {
    await db.update(companies).set(updates).where(eq(companies.id, companyId));
  }
}

export async function startCompanyTrialDb(params: {
  companyId: string;
  plan: SubscriptionPlan;
  billingCycle: BillingCycle;
}): Promise<CompanyRecord> {
  const existingRows = await db
    .select()
    .from(companies)
    .where(eq(companies.id, params.companyId))
    .limit(1);
  const comp = existingRows[0];
  if (!comp) {
    const err = new Error('Company workspace not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const paidActive =
    Boolean(comp.subscriptionPaid) &&
    (!comp.subscriptionExpiresAt || comp.subscriptionExpiresAt.getTime() > Date.now());
  if (paidActive) {
    const err = new Error('Your workspace already has an active paid subscription.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 409;
    throw err;
  }

  if (comp.trialUsed) {
    const err = new Error(
      'The 7-day free trial has already been used for this company. Choose Monthly or Yearly payment to continue.'
    ) as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  const trialStartedAt = new Date();
  const trialEndsAt = new Date(trialStartedAt.getTime() + 7 * 86400 * 1000);
  const apiKeyPreview =
    params.plan === 'enterprise'
      ? comp.apiKeyPreview || `mrd_live_${generateInviteToken().slice(0, 8)}`
      : comp.apiKeyPreview || '';

  const updated = await db
    .update(companies)
    .set({
      plan: params.plan,
      billingCycle: params.billingCycle,
      trialUsed: true,
      trialStartedAt,
      trialEndsAt,
      apiKeyPreview,
    })
    .where(
      and(
        eq(companies.id, params.companyId),
        eq(companies.trialUsed, false),
        eq(companies.subscriptionPaid, false)
      )
    )
    .returning();

  if (updated.length === 0) {
    const err = new Error('Unable to activate 7-day free trial.') as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  return mapCompanyRow(updated[0]);
}

export async function payCompanySubscriptionDb(params: {
  companyId: string;
  plan: SubscriptionPlan;
  billingCycle: BillingCycle;
  paymentMethod: string;
  payerName: string;
}): Promise<{ company: CompanyRecord; payment: SubscriptionPaymentRecord }> {
  const amountInr = getPlanAmountInr(params.plan, params.billingCycle);
  const periodStart = new Date();
  const durationDays = params.billingCycle === 'yearly' ? 365 : 30;
  const periodEnd = new Date(periodStart.getTime() + durationDays * 86400 * 1000);
  const transactionRef = `PAY-${Date.now().toString(36).toUpperCase()}-${Math.floor(
    1000 + Math.random() * 9000
  )}`;
  const paymentId = `subpay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

  const insertedPaymentRows = await db
    .insert(subscriptionPayments)
    .values({
      id: paymentId,
      companyId: params.companyId,
      plan: params.plan,
      billingCycle: params.billingCycle,
      amountInr,
      paymentMethod: params.paymentMethod,
      transactionRef,
      payerName: params.payerName,
      status: 'paid',
      periodStart,
      periodEnd,
    })
    .returning();

  const existingRows = await db
    .select({ apiKeyPreview: companies.apiKeyPreview })
    .from(companies)
    .where(eq(companies.id, params.companyId))
    .limit(1);

  const apiKeyPreview =
    params.plan === 'enterprise'
      ? existingRows[0]?.apiKeyPreview || `mrd_live_${generateInviteToken().slice(0, 8)}`
      : existingRows[0]?.apiKeyPreview || '';

  const updatedCompRows = await db
    .update(companies)
    .set({
      plan: params.plan,
      billingCycle: params.billingCycle,
      subscriptionPaid: true,
      subscriptionPaidAt: periodStart,
      subscriptionExpiresAt: periodEnd,
      lastPaymentAmountInr: amountInr,
      lastPaymentMethod: params.paymentMethod,
      lastPaymentRef: transactionRef,
      apiKeyPreview,
    })
    .where(eq(companies.id, params.companyId))
    .returning();

  const p = insertedPaymentRows[0];
  return {
    company: mapCompanyRow(updatedCompRows[0]),
    payment: {
      id: p.id,
      companyId: p.companyId,
      plan: p.plan as SubscriptionPlan,
      billingCycle: p.billingCycle as BillingCycle,
      amountInr: p.amountInr,
      paymentMethod: p.paymentMethod,
      transactionRef: p.transactionRef,
      payerName: p.payerName,
      status: p.status,
      periodStart: p.periodStart.toISOString(),
      periodEnd: p.periodEnd.toISOString(),
      createdAt: p.createdAt ? p.createdAt.toISOString() : periodStart.toISOString(),
    },
  };
}

export async function updateActiveMonthSettingDb(
  companyId: string,
  month: FiscalMonth
): Promise<void> {
  await db.update(companies).set({ activeMonth: month }).where(eq(companies.id, companyId));
}

export async function recordNotificationDeliveryDb(params: {
  companyId: string;
  channel: NotificationChannel;
  recipient: string;
  category: string;
  title: string;
  message: string;
}): Promise<NotificationDeliveryRecord> {
  const inserted = await db
    .insert(notificationDeliveries)
    .values({
      companyId: params.companyId,
      channel: params.channel,
      recipient: params.recipient,
      category: params.category,
      title: params.title,
      message: params.message,
      status: 'sent',
    })
    .returning();
  const r = inserted[0];
  return {
    id: r.id,
    companyId: r.companyId,
    channel: r.channel as NotificationChannel,
    recipient: r.recipient,
    category: r.category,
    title: r.title,
    message: r.message,
    status: r.status,
    createdAt: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
  };
}

export async function fetchPlatformCompaniesOverviewDb(): Promise<PlatformCompanyOverview[]> {
  await ensureDatabaseSeeded();
  const [allCompanies, allUsers, allRegions, allBranches, allTargets, allAchieved, allLost] =
    await Promise.all([
      db.select().from(companies).orderBy(desc(companies.createdAt)),
      db.select().from(users),
      db.select().from(regions),
      db.select().from(branches),
      db.select().from(branchTargets),
      db.select().from(monthlyAchievements),
      db.select().from(lostClients),
    ]);

  return allCompanies.map((c) => {
    const compBranches = allBranches.filter((b) => b.companyId === c.id);
    const activeMonth = (c.activeMonth as FiscalMonth) || 'Jun-26';
    const mIdx = Math.max(0, FISCAL_MONTHS.indexOf(activeMonth));

    let monthlyTargetLakhs = 0;
    let monthlyAchievedLakhs = 0;

    compBranches.forEach((b) => {
      const bTargetRows = allTargets.filter((t) => t.branchId === b.id);
      const qt: QuarterlyTargets = {
        base: [0, 0, 0, 0],
        mmw: [0, 0, 0, 0],
        oneTime: [0, 0, 0, 0],
        newRev: [0, 0, 0, 0],
        mining: [0, 0, 0, 0],
      };
      bTargetRows.forEach((t) => {
        const k = t.category as keyof QuarterlyTargets;
        if (qt[k]) qt[k] = [t.q1, t.q2, t.q3, t.q4];
      });
      monthlyTargetLakhs += monthlyTotalTarget(qt, mIdx);

      const achRow = allAchieved.find(
        (a) => a.branchId === b.id && a.month === activeMonth
      );
      if (achRow) {
        monthlyAchievedLakhs += sumMonthlyAchievement({
          base: achRow.base,
          mmw: achRow.mmw,
          oneTime: achRow.oneTime,
          newRev: achRow.newRev,
          mining: achRow.mining,
        });
      }
    });

    const lostAnnualInr = allLost
      .filter((l) => l.companyId === c.id)
      .reduce((s, l) => s + l.annualLoss, 0);

    return {
      company: mapCompanyRow(c),
      userCount: allUsers.filter((u) => u.companyId === c.id).length,
      regionCount: allRegions.filter((r) => r.companyId === c.id).length,
      branchCount: compBranches.length,
      monthlyTargetLakhs,
      monthlyAchievedLakhs,
      lostAnnualInr,
    };
  });
}

export async function getUserChatHistoryDb(
  companyId: string,
  userUid: string,
  persona: string
) {
  return await db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.companyId, companyId),
        eq(chatMessages.userUid, userUid),
        eq(chatMessages.persona, persona)
      )
    )
    .orderBy(chatMessages.id)
    .limit(40);
}

export async function appendChatMessagesDb(
  companyId: string,
  userUid: string,
  persona: string,
  userText: string,
  modelText: string
): Promise<void> {
  await db.insert(chatMessages).values([
    { companyId, userUid, role: 'user', persona, content: userText },
    { companyId, userUid, role: 'model', persona, content: modelText },
  ]);
}

export async function clearChatHistoryDb(
  companyId: string,
  userUid: string,
  persona: string
): Promise<void> {
  await db
    .delete(chatMessages)
    .where(
      and(
        eq(chatMessages.companyId, companyId),
        eq(chatMessages.userUid, userUid),
        eq(chatMessages.persona, persona)
      )
    );
}

export async function getDailyEntryScopeDb(
  entryId: string
): Promise<{ companyId: string; branchId: string } | null> {
  const rows = await db
    .select({ companyId: dailyEntries.companyId, branchId: dailyEntries.branchId })
    .from(dailyEntries)
    .where(eq(dailyEntries.id, entryId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getLostClientScopeDb(
  id: number
): Promise<{ companyId: string; branchId: string } | null> {
  const rows = await db
    .select({ companyId: lostClients.companyId, branchId: lostClients.branchId })
    .from(lostClients)
    .where(eq(lostClients.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function getPipelineDealScopeDb(
  id: number
): Promise<{ companyId: string; branchId: string } | null> {
  const rows = await db
    .select({ companyId: pipelineDeals.companyId, branchId: pipelineDeals.branchId })
    .from(pipelineDeals)
    .where(eq(pipelineDeals.id, id))
    .limit(1);
  return rows[0] ?? null;
}
