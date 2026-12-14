import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';
import {
  acceptUserPolicyDb,
  adminResetUserPasswordDb,
  appendChatMessagesDb,
  authenticatePasswordUserDb,
  clearChatHistoryDb,
  createAndStoreOtp,
  createBranchDb,
  createDepartmentDb,
  createDesignationDb,
  createProvisionedUserDb,
  createRegionAndBranchDb,
  createTeamDb,
  deleteLostClientDb,
  deletePipelineDealDb,
  fetchPlatformCompaniesOverviewDb,
  fetchWorkspaceState,
  findUserByIdDb,
  findUserByMobileDb,
  generateDemoCredentialsDb,
  getDailyEntryScopeDb,
  getLostClientScopeDb,
  getPipelineDealScopeDb,
  getPublicInviteDetailsDb,
  getUserChatHistoryDb,
  insertClientRevenueRecord,
  insertDailySalesEntry,
  insertMomAchievedDb,
  insertPipelineDealsDb,
  logAuditEvent,
  payCompanySubscriptionDb,
  recordKnownDeviceAndLoginDb,
  recordNotificationDeliveryDb,
  registerCompanyWithAdminDb,
  resetUserPasswordByMobileDb,
  saveLostClientDb,
  selfRegisterEmployeeDb,
  startCompanyTrialDb,
  toggleUser2faDb,
  toggleUserActiveDb,
  updateActiveMonthSettingDb,
  updateCompanySettingsDb,
  updateDailyEntryStatus,
  updatePipelineDealDb,
  upsertMonthlyAchievement,
  upsertQuarterlyTargets,
  verifyAndConsumeOtp,
} from './src/db/repository.ts';
import { computeRegionSummary } from './src/utils/calculations.ts';
import { parseIsoDate } from './src/utils/contractReminders.ts';
import { fmtCrOrLakhs, fmtInrExact } from './src/utils/formatters.ts';
import { runMultiTurnGeminiChat } from './src/lib/gemini.ts';
import { signToken, verifyToken } from './src/lib/security.ts';
import type {
  ApprovalStatus,
  BillingCycle,
  BranchRecord,
  ChatPersonaId,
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
  PipelineDeal,
  QuarterlyTargets,
  RegionRecord,
  SubscriptionPlan,
  TeamRecord,
  UserAccount,
} from './src/types/sales.ts';

const PORT = Number(process.env.PORT) || 3000;

function canAccessBranch(
  dbUser: NonNullable<AuthRequest['dbUser']>,
  branches: BranchRecord[],
  branchId: string
): boolean {
  const branch = branches.find((b) => b.id === branchId);
  if (!branch) return false;
  if (dbUser.role === 'super_admin' || dbUser.role === 'company_admin') return true;
  if (dbUser.role === 'branch_user') return dbUser.branchId === branchId;
  return branch.regionId === dbUser.regionId;
}

function isAdminRole(role: string): boolean {
  return role === 'super_admin' || role === 'company_admin';
}

function mapDbUserForClient(u: NonNullable<AuthRequest['dbUser']>) {
  return {
    id: u.id,
    companyId: u.companyId,
    employeeId: u.employeeId,
    email: u.email,
    fullName: u.fullName,
    designation: u.designation,
    departmentId: u.departmentId,
    teamId: u.teamId,
    role: u.role,
    regionId: u.regionId,
    branchId: u.branchId,
    phone: u.phone,
    mobileVerified: u.mobileVerified,
    twoFactorEnabled: u.twoFactorEnabled,
    isPlatformOwner: u.isPlatformOwner,
    active: u.active,
    policyAccepted: u.policyAccepted,
    policyAcceptedAt: u.policyAcceptedAt ? u.policyAcceptedAt.toISOString() : null,
    policyVersion: u.policyVersion,
    lastLogin: u.lastLogin,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'healthy' });
  });

  // ============================================================================
  // PUBLIC AUTH, OTP & SELF-REGISTRATION ROUTES
  // ============================================================================

  const demoGenRateMap = new Map<string, { count: number; resetAt: number }>();

  app.post('/api/public/demo-credentials', async (req, res) => {
    try {
      const ip = req.ip || 'unknown';
      const now = Date.now();
      const entry = demoGenRateMap.get(ip);
      if (entry && entry.resetAt > now) {
        if (entry.count >= 12) {
          res.status(429).json({
            error: 'Too many demo credential requests. Please wait a few minutes and try again.',
          });
          return;
        }
        entry.count += 1;
      } else {
        demoGenRateMap.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
      }

      const creds = await generateDemoCredentialsDb();
      res.setHeader('Cache-Control', 'no-store');
      res.json(creds);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to generate demo credentials';
      res.status(500).json({ error: msg });
    }
  });

  // Generate & store hashed 6-digit OTP in Cloud SQL
  app.post('/api/auth/otp/send', async (req, res) => {
    try {
      const { mobile, purpose } = req.body as { mobile?: string; purpose?: string };
      if (!mobile || mobile.replace(/\D/g, '').length < 10) {
        res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
        return;
      }
      const allowedPurposes = [
        'company_register',
        'employee_register',
        'login_otp',
        'password_reset',
        'two_factor',
      ];
      const safePurpose = allowedPurposes.includes(purpose || '')
        ? (purpose as string)
        : 'login_otp';

      if (safePurpose === 'login_otp' || safePurpose === 'password_reset') {
        const existing = await findUserByMobileDb(mobile);
        if (!existing) {
          res.status(404).json({ error: 'No account found with this mobile number.' });
          return;
        }
      }

      const result = await createAndStoreOtp(mobile, safePurpose);
      res.json({ ok: true, ...result });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to send OTP';
      res.status(500).json({ error: msg });
    }
  });

  // Step 2 of Company Registration: Verify OTP -> Create Company + Admin Account -> Return Session Token
  app.post('/api/public/company/register', async (req, res) => {
    try {
      const {
        companyName,
        logoUrl = '',
        industry,
        gstNumber = '',
        country = 'India',
        state = 'Maharashtra',
        plan = 'professional',
        billingCycle = 'monthly',
        startTrial = false,
        adminName,
        adminMobile,
        adminEmail,
        password,
        otpCode,
        acceptedPolicy,
      } = req.body as {
        companyName?: string;
        logoUrl?: string;
        industry?: string;
        gstNumber?: string;
        country?: string;
        state?: string;
        plan?: SubscriptionPlan;
        billingCycle?: BillingCycle;
        startTrial?: boolean;
        adminName?: string;
        adminMobile?: string;
        adminEmail?: string;
        password?: string;
        otpCode?: string;
        acceptedPolicy?: boolean;
      };

      if (!companyName?.trim() || !adminName?.trim() || !adminMobile?.trim() || !adminEmail?.trim()) {
        res.status(400).json({ error: 'All mandatory company and admin details are required.' });
        return;
      }
      if (!password || password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (acceptedPolicy !== true) {
        res.status(400).json({
          error: 'You must read and accept the Terms & User Policy agreement before your company account can be activated.',
        });
        return;
      }
      if (!otpCode?.trim()) {
        res.status(400).json({ error: 'Mobile OTP verification is required to activate your company.' });
        return;
      }

      const validOtp = await verifyAndConsumeOtp(adminMobile, 'company_register', otpCode);
      if (!validOtp) {
        res.status(400).json({ error: 'Invalid or expired OTP. Please request a new code.' });
        return;
      }

      const validPlans: SubscriptionPlan[] = ['basic', 'professional', 'enterprise'];
      const chosenPlan = validPlans.includes(plan) ? plan : 'professional';
      const chosenCycle: BillingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';

      const { company, user } = await registerCompanyWithAdminDb({
        companyName,
        logoUrl,
        industry: industry || 'Logistics & Supply Chain',
        gstNumber,
        country,
        state,
        plan: chosenPlan,
        billingCycle: chosenCycle,
        startTrial: Boolean(startTrial),
        adminName,
        adminMobile,
        adminEmail,
        password,
        acceptedPolicy: true,
      });

      const deviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : undefined;
      await recordKnownDeviceAndLoginDb(user.id, deviceId);

      const token = signToken({
        sub: user.uid,
        userId: user.id,
        companyId: company.id,
        type: 'session',
      });

      res.json({
        token,
        company,
        user: mapDbUserForClient(user),
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to register company';
      res.status(400).json({ error: msg });
    }
  });

  // Fetch company metadata & org lists for shareable employee registration link
  app.get('/api/public/invite/:token', async (req, res) => {
    try {
      const details = await getPublicInviteDetailsDb(req.params.token);
      if (!details) {
        res.status(404).json({ error: 'Company registration link not found or inactive.' });
        return;
      }
      res.json(details);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to load registration link';
      res.status(500).json({ error: msg });
    }
  });

  // Employee self-registration via company shareable link + Mobile OTP
  app.post('/api/public/employee/register', async (req, res) => {
    try {
      const {
        inviteToken,
        employeeId,
        fullName,
        mobile,
        email,
        password,
        regionId,
        branchId,
        designation,
        departmentId = '',
        otpCode,
        acceptedPolicy,
      } = req.body as {
        inviteToken?: string;
        employeeId?: string;
        fullName?: string;
        mobile?: string;
        email?: string;
        password?: string;
        regionId?: string;
        branchId?: string;
        designation?: string;
        departmentId?: string;
        otpCode?: string;
        acceptedPolicy?: boolean;
      };

      if (
        !inviteToken?.trim() ||
        !fullName?.trim() ||
        !mobile?.trim() ||
        !email?.trim() ||
        !regionId?.trim() ||
        !branchId?.trim()
      ) {
        res.status(400).json({ error: 'All employee registration fields are required.' });
        return;
      }
      if (!password || password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (acceptedPolicy !== true) {
        res.status(400).json({
          error: 'You must read and accept the Terms & User Policy agreement before your account can be activated.',
        });
        return;
      }
      if (!otpCode?.trim()) {
        res.status(400).json({ error: 'Mobile OTP verification is required to activate your account.' });
        return;
      }

      const validOtp = await verifyAndConsumeOtp(mobile, 'employee_register', otpCode);
      if (!validOtp) {
        res.status(400).json({ error: 'Invalid or expired OTP code.' });
        return;
      }

      const user = await selfRegisterEmployeeDb({
        inviteToken,
        employeeId: employeeId || `EMP-${Math.floor(100 + Math.random() * 900)}`,
        fullName,
        mobile,
        email,
        password,
        regionId,
        branchId,
        designation: designation || 'Sales Executive',
        departmentId,
        acceptedPolicy: true,
      });

      const deviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : undefined;
      await recordKnownDeviceAndLoginDb(user.id, deviceId);

      const token = signToken({
        sub: user.uid,
        userId: user.id,
        companyId: user.companyId,
        type: 'session',
      });

      res.json({ token, user: mapDbUserForClient(user) });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to complete registration';
      res.status(400).json({ error: msg });
    }
  });

  // Email + Password login (with New-Device / 2FA OTP challenge)
  app.post('/api/auth/login-password', async (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!email?.trim() || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const user = await authenticatePasswordUserDb(email, password);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (!user.active) {
        res.status(403).json({ error: 'Account is deactivated. Contact your Company Admin.' });
        return;
      }

      const deviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : '';
      const known = Array.isArray(user.knownDevices) ? user.knownDevices : [];
      const isNewDevice =
        Boolean(deviceId) && known.length > 0 && !known.includes(deviceId) && Boolean(user.phone);

      if ((user.twoFactorEnabled || isNewDevice) && user.phone) {
        const otpInfo = await createAndStoreOtp(user.phone, 'two_factor');
        const challengeToken = signToken(
          {
            sub: user.uid,
            userId: user.id,
            companyId: user.companyId,
            type: '2fa_challenge',
          },
          600
        );
        res.json({
          requiresTwoFactor: true,
          reason: isNewDevice ? 'new_device' : 'two_factor_enabled',
          maskedMobile: user.phone.replace(/.(?=.{4})/g, '*'),
          challengeToken,
          previewOtp: otpInfo.previewOtp,
        });
        return;
      }

      await recordKnownDeviceAndLoginDb(user.id, deviceId || undefined);
      const token = signToken({
        sub: user.uid,
        userId: user.id,
        companyId: user.companyId,
        type: 'session',
      });
      res.json({ token, user: mapDbUserForClient(user) });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Sign-in failed';
      res.status(500).json({ error: msg });
    }
  });

  // Verify 2FA or New-Device OTP challenge
  app.post('/api/auth/verify-2fa', async (req, res) => {
    try {
      const { challengeToken, otpCode } = req.body as {
        challengeToken?: string;
        otpCode?: string;
      };
      const payload = verifyToken(challengeToken || '');
      if (!payload || payload.type !== '2fa_challenge') {
        res.status(401).json({ error: '2FA challenge expired. Please sign in again.' });
        return;
      }

      const user = await findUserByIdDb(payload.userId);
      if (!user || !user.phone) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const valid = await verifyAndConsumeOtp(user.phone, 'two_factor', otpCode || '');
      if (!valid) {
        res.status(400).json({ error: 'Invalid or expired 2FA OTP code.' });
        return;
      }

      const deviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : undefined;
      await recordKnownDeviceAndLoginDb(user.id, deviceId);
      const token = signToken({
        sub: user.uid,
        userId: user.id,
        companyId: user.companyId,
        type: 'session',
      });
      res.json({ token, user: mapDbUserForClient(user) });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : '2FA verification failed';
      res.status(500).json({ error: msg });
    }
  });

  // Mobile + OTP Login
  app.post('/api/auth/login-otp', async (req, res) => {
    try {
      const { mobile, otpCode } = req.body as { mobile?: string; otpCode?: string };
      if (!mobile?.trim() || !otpCode?.trim()) {
        res.status(400).json({ error: 'Mobile number and OTP code are required.' });
        return;
      }

      const valid = await verifyAndConsumeOtp(mobile, 'login_otp', otpCode);
      if (!valid) {
        res.status(400).json({ error: 'Invalid or expired OTP code.' });
        return;
      }

      const user = await findUserByMobileDb(mobile);
      if (!user) {
        res.status(404).json({ error: 'No user registered with this mobile number.' });
        return;
      }
      if (!user.active) {
        res.status(403).json({ error: 'Account is deactivated. Contact your Company Admin.' });
        return;
      }

      const deviceId = typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : undefined;
      await recordKnownDeviceAndLoginDb(user.id, deviceId);
      const token = signToken({
        sub: user.uid,
        userId: user.id,
        companyId: user.companyId,
        type: 'session',
      });
      res.json({ token, user: mapDbUserForClient(user) });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'OTP login failed';
      res.status(500).json({ error: msg });
    }
  });

  // Password Reset via Mobile OTP
  app.post('/api/auth/password-reset', async (req, res) => {
    try {
      const { mobile, otpCode, newPassword } = req.body as {
        mobile?: string;
        otpCode?: string;
        newPassword?: string;
      };
      if (!mobile?.trim() || !otpCode?.trim() || !newPassword || newPassword.length < 6) {
        res.status(400).json({ error: 'Mobile number, OTP, and password (min 6 chars) are required.' });
        return;
      }

      const valid = await verifyAndConsumeOtp(mobile, 'password_reset', otpCode);
      if (!valid) {
        res.status(400).json({ error: 'Invalid or expired OTP code.' });
        return;
      }

      await resetUserPasswordByMobileDb(mobile, newPassword);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Password reset failed';
      res.status(400).json({ error: msg });
    }
  });

  // ============================================================================
  // AUTHENTICATED MULTI-TENANT WORKSPACE & OPERATIONS ROUTES
  // ============================================================================

  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const workspace = await fetchWorkspaceState(companyId);
      res.json({
        currentUser: mapDbUserForClient(req.dbUser!),
        workspace,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load workspace';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/auth/security/2fa', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { enabled } = req.body as { enabled: boolean };
      if (enabled && !req.dbUser!.phone) {
        res.status(400).json({ error: 'Add a verified mobile number before enabling 2FA.' });
        return;
      }
      await toggleUser2faDb(req.dbUser!.id, Boolean(enabled));
      res.json({ ok: true, twoFactorEnabled: Boolean(enabled) });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update 2FA setting';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/auth/accept-policy', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { acceptedPolicy } = req.body as { acceptedPolicy?: boolean };
      if (acceptedPolicy !== true) {
        res.status(400).json({
          error: 'Please confirm acceptance of the Terms & User Policy agreement.',
        });
        return;
      }
      const updatedUser = await acceptUserPolicyDb(req.dbUser!.id);
      res.json({ ok: true, user: mapDbUserForClient(updatedUser) });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to record policy acceptance';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/settings/active-month', requireAuth, async (req: AuthRequest, res) => {
    try {
      const month = req.body?.month as FiscalMonth;
      if (!month) {
        res.status(400).json({ error: 'Fiscal month is required' });
        return;
      }
      await updateActiveMonthSettingDb(req.activeCompanyId!, month);
      res.json({ ok: true, month });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update active month';
      res.status(500).json({ error: msg });
    }
  });

  app.put('/api/revenue/monthly', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const { branchId, month, achievement } = req.body as {
        branchId: string;
        month: FiscalMonth;
        achievement: MonthlyAchievement;
      };
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, branchId)) {
        res.status(403).json({ error: 'Forbidden: branch outside your assigned scope' });
        return;
      }
      await upsertMonthlyAchievement(companyId, branchId, month, achievement);
      const total =
        achievement.base +
        achievement.mmw +
        achievement.oneTime +
        achievement.newRev +
        achievement.mining;
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Revenue Updated',
        `${branchId} · ${month} updated to ₹${total.toFixed(2)}L`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save monthly revenue';
      res.status(500).json({ error: msg });
    }
  });

  app.put('/api/targets/quarterly', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      if (req.dbUser!.role === 'branch_user') {
        res.status(403).json({ error: 'Forbidden: Employees cannot modify branch targets' });
        return;
      }
      const { branchId, targets } = req.body as { branchId: string; targets: QuarterlyTargets };
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, branchId)) {
        res.status(403).json({ error: 'Forbidden: branch outside your assigned region' });
        return;
      }
      await upsertQuarterlyTargets(companyId, branchId, targets);
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Targets Modified',
        `Updated Q1-Q4 targets for ${branchId}`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save quarterly targets';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/clients/revenue', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const rec = req.body as ClientRevenueRecord;
      const startStr = typeof rec.contractStartDate === 'string' ? rec.contractStartDate.trim() : '';
      const endStr = typeof rec.contractEndDate === 'string' ? rec.contractEndDate.trim() : '';
      const parsedStart = parseIsoDate(startStr);
      const parsedEnd = parseIsoDate(endStr);
      if (!parsedStart || !parsedEnd) {
        res.status(400).json({
          error: 'Valid Contract Start Date and Contract End Date (YYYY-MM-DD) are required.',
        });
        return;
      }
      if (parsedEnd.getTime() < parsedStart.getTime()) {
        res.status(400).json({
          error: 'Contract End Date must be on or after the Contract Start Date.',
        });
        return;
      }

      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, rec.branchId)) {
        res.status(403).json({ error: 'Forbidden: branch outside your assigned scope' });
        return;
      }
      await insertClientRevenueRecord(companyId, {
        ...rec,
        contractStartDate: startStr,
        contractEndDate: endStr,
      });
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Client Revenue Added',
        `${rec.clientName} (${rec.segment}) · Contract ${startStr} to ${endStr}`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save client revenue';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/daily-entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const entry = req.body as DailySalesEntry;
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, entry.branchId)) {
        res.status(403).json({ error: 'Forbidden: branch outside your assigned scope' });
        return;
      }
      await insertDailySalesEntry(companyId, entry);
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Daily Sales Logged',
        `${entry.branchId} (${entry.date}) · Collections ${fmtInrExact(entry.collections)}`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save daily entry';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/daily-entries/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      if (req.dbUser!.role === 'branch_user') {
        res.status(403).json({ error: 'Forbidden: Approval requires Manager or Admin access' });
        return;
      }
      const { status } = req.body as { status: ApprovalStatus };
      const validStatuses: ApprovalStatus[] = ['Pending Approval', 'Approved', 'Changes Requested'];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid approval status' });
        return;
      }
      const scope = await getDailyEntryScopeDb(req.params.id);
      if (!scope || scope.companyId !== companyId) {
        res.status(404).json({ error: 'Daily entry not found' });
        return;
      }
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, scope.branchId)) {
        res.status(403).json({ error: 'Forbidden: entry outside your assigned region' });
        return;
      }
      await updateDailyEntryStatus(companyId, req.params.id, status, req.dbUser!.fullName);
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        `Submission ${status}`,
        `Reviewed field entry ${req.params.id}`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update approval status';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/lost-clients', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const { record, isEdit } = req.body as { record: LostClientRecord; isEdit: boolean };
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, record.branchId)) {
        res.status(403).json({ error: 'Forbidden: branch outside your assigned scope' });
        return;
      }
      const saved = await saveLostClientDb(companyId, record, Boolean(isEdit));
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        isEdit ? 'Lost Client Updated' : 'Lost Client Logged',
        `${record.clientName} · ${fmtInrExact(record.monthlyBilling)}/mo`
      );
      res.json({ record: saved });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save lost client';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/lost-clients/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid record id' });
        return;
      }
      const scope = await getLostClientScopeDb(id);
      if (!scope || scope.companyId !== companyId) {
        res.status(404).json({ error: 'Lost client record not found' });
        return;
      }
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, scope.branchId)) {
        res.status(403).json({ error: 'Forbidden: record outside your assigned scope' });
        return;
      }
      await deleteLostClientDb(companyId, id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to delete lost client';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/pipeline-deals', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const { deals } = req.body as { deals: PipelineDeal[] };
      if (!Array.isArray(deals) || deals.length === 0) {
        res.status(400).json({ error: 'Deals array is required' });
        return;
      }
      if (deals.length > 250) {
        res.status(400).json({ error: 'Maximum 250 deals can be imported in a single batch.' });
        return;
      }

      const workspace = await fetchWorkspaceState(companyId);
      const branchMap = new Map(workspace.branches.map((b) => [b.id, b]));
      const validStages = new Set(['Lead', 'Proposal Shared', 'Negotiation', 'Won', 'Lost']);
      const validTypes = new Set(['NEW', 'MINING']);
      const validSegments = new Set(['CR', 'MR', 'BSS', 'LMD']);
      const validMonths = new Set([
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
      ]);

      const normalizedDeals: PipelineDeal[] = [];
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i];
        if (!d || typeof d !== 'object') {
          res.status(400).json({ error: `Invalid deal entry at row ${i + 1}.` });
          return;
        }
        const branchObj = branchMap.get(d.branchId);
        if (!branchObj || !canAccessBranch(req.dbUser!, workspace.branches, d.branchId)) {
          res.status(403).json({
            error: `Forbidden: row ${i + 1} targets a branch outside your assigned scope.`,
          });
          return;
        }
        const clientName = typeof d.clientName === 'string' ? d.clientName.trim() : '';
        const amount = Number(d.amount);
        if (!clientName || !Number.isFinite(amount) || amount <= 0) {
          res.status(400).json({
            error: `Row ${i + 1} requires a valid Client Name and positive Expected Revenue.`,
          });
          return;
        }
        const prob = Math.min(100, Math.max(0, Math.round(Number(d.probabilityPct) || 0)));
        const probabilityBand: PipelineDeal['probabilityBand'] =
          prob >= 70 ? 'High' : prob >= 40 ? 'Medium' : 'Low';
        const stage = validStages.has(d.stage) ? d.stage : 'Lead';
        const type = validTypes.has(d.type) ? d.type : 'NEW';
        const segment = validSegments.has(d.segment) ? d.segment : 'LMD';
        const recurring: PipelineDeal['recurring'] =
          d.recurring === 'One Time' ? 'One Time' : 'Recurring';
        const month = validMonths.has(d.month) ? d.month : workspace.activeMonth;

        const startStr = typeof d.contractStartDate === 'string' ? d.contractStartDate.trim() : '';
        const endStr = typeof d.contractEndDate === 'string' ? d.contractEndDate.trim() : '';
        if (startStr || endStr) {
          const parsedStart = parseIsoDate(startStr);
          const parsedEnd = parseIsoDate(endStr);
          if (!parsedStart || !parsedEnd) {
            res.status(400).json({
              error: `Row ${i + 1}: Provide both valid Contract Start Date and Contract End Date.`,
            });
            return;
          }
          if (parsedEnd.getTime() < parsedStart.getTime()) {
            res.status(400).json({
              error: `Row ${i + 1}: Contract End Date must be on or after the Contract Start Date.`,
            });
            return;
          }
        }

        normalizedDeals.push({
          ...d,
          branchId: branchObj.id,
          regionId: branchObj.regionId,
          clientName: clientName.slice(0, 120),
          contactPerson: (typeof d.contactPerson === 'string' && d.contactPerson.trim()
            ? d.contactPerson.trim()
            : 'Procurement Lead'
          ).slice(0, 120),
          leadSource: (typeof d.leadSource === 'string' && d.leadSource.trim()
            ? d.leadSource.trim()
            : 'CSV Bulk Import'
          ).slice(0, 120),
          type,
          segment,
          recurring,
          month,
          amount: Number(amount.toFixed(2)),
          probabilityPct: prob,
          probabilityBand,
          stage,
          ownerName: (typeof d.ownerName === 'string' && d.ownerName.trim()
            ? d.ownerName.trim()
            : req.dbUser!.fullName
          ).slice(0, 120),
          createdBy: req.dbUser!.fullName,
          contractStartDate: startStr,
          contractEndDate: endStr,
        });
      }

      const saved = await insertPipelineDealsDb(companyId, normalizedDeals);
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        normalizedDeals.length > 1 ? 'Pipeline Bulk Imported' : 'Opportunity Added',
        normalizedDeals.length > 1
          ? `${normalizedDeals.length} pipeline opportunities imported`
          : `${normalizedDeals[0].clientName} (${normalizedDeals[0].stage})`
      );
      res.json({ deals: saved });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to save pipeline deals';
      res.status(500).json({ error: msg });
    }
  });

  app.put('/api/pipeline-deals/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid deal id' });
        return;
      }
      const scope = await getPipelineDealScopeDb(id);
      if (!scope || scope.companyId !== companyId) {
        res.status(404).json({ error: 'Pipeline deal not found' });
        return;
      }
      const workspace = await fetchWorkspaceState(companyId);
      const deal = req.body as PipelineDeal;
      if (
        !canAccessBranch(req.dbUser!, workspace.branches, scope.branchId) ||
        (deal.branchId && !canAccessBranch(req.dbUser!, workspace.branches, deal.branchId))
      ) {
        res.status(403).json({ error: 'Forbidden: deal outside your assigned scope' });
        return;
      }
      const startStr = typeof deal.contractStartDate === 'string' ? deal.contractStartDate.trim() : '';
      const endStr = typeof deal.contractEndDate === 'string' ? deal.contractEndDate.trim() : '';
      if (startStr || endStr) {
        const parsedStart = parseIsoDate(startStr);
        const parsedEnd = parseIsoDate(endStr);
        if (!parsedStart || !parsedEnd) {
          res.status(400).json({
            error: 'Provide both valid Contract Start Date and Contract End Date.',
          });
          return;
        }
        if (parsedEnd.getTime() < parsedStart.getTime()) {
          res.status(400).json({
            error: 'Contract End Date must be on or after the Contract Start Date.',
          });
          return;
        }
      }

      await updatePipelineDealDb(companyId, {
        ...deal,
        id,
        contractStartDate: startStr,
        contractEndDate: endStr,
      });
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update deal';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/pipeline-deals/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid deal id' });
        return;
      }
      const scope = await getPipelineDealScopeDb(id);
      if (!scope || scope.companyId !== companyId) {
        res.status(404).json({ error: 'Pipeline deal not found' });
        return;
      }
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, scope.branchId)) {
        res.status(403).json({ error: 'Forbidden: deal outside your assigned scope' });
        return;
      }
      await deletePipelineDealDb(companyId, id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to delete deal';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/mom-achieved', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const entry = req.body as MomAchievedEntry;
      const workspace = await fetchWorkspaceState(companyId);
      if (!canAccessBranch(req.dbUser!, workspace.branches, entry.branchId)) {
        res.status(403).json({ error: 'Forbidden: branch outside your assigned scope' });
        return;
      }
      const saved = await insertMomAchievedDb(companyId, entry);
      res.json({ entry: saved });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to log realized pipeline';
      res.status(500).json({ error: msg });
    }
  });

  // ============================================================================
  // COMPANY ADMIN GOVERNANCE ROUTES (REGIONS, BRANCHES, DEPTS, TEAMS, USERS)
  // ============================================================================

  app.post('/api/admin/regions', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const { region, branch } = req.body as { region: RegionRecord; branch: BranchRecord };
      await createRegionAndBranchDb(companyId, region, branch);
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Region Created',
        `${region.name} (${region.code}) + ${branch.name}`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create region';
      res.status(403).json({ error: msg });
    }
  });

  app.post('/api/admin/branches', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const branch = req.body as BranchRecord;
      const workspace = await fetchWorkspaceState(companyId);
      if (!workspace.regions.some((r) => r.id === branch.regionId)) {
        res.status(400).json({ error: 'Selected region does not belong to this company.' });
        return;
      }
      await createBranchDb(companyId, branch);
      await logAuditEvent(companyId, req.dbUser!.fullName, req.dbUser!.role, 'Branch Created', branch.name);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create branch';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/departments', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const dept = req.body as DepartmentRecord;
      await createDepartmentDb({ ...dept, companyId });
      await logAuditEvent(companyId, req.dbUser!.fullName, req.dbUser!.role, 'Department Created', dept.name);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create department';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/designations', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const desig = req.body as DesignationRecord;
      await createDesignationDb({ ...desig, companyId });
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Designation Created',
        desig.title
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create designation';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/teams', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const team = req.body as TeamRecord;
      await createTeamDb({ ...team, companyId });
      await logAuditEvent(companyId, req.dbUser!.fullName, req.dbUser!.role, 'Team Created', team.name);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create team';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/users', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const user = req.body as UserAccount & { initialPassword?: string };
      // Prevent non-platform owners from assigning super_admin role
      if (user.role === 'super_admin' && !req.dbUser!.isPlatformOwner) {
        res.status(403).json({ error: 'Only Platform Super Admin can create platform owners.' });
        return;
      }
      await createProvisionedUserDb(companyId, user);
      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'User Provisioned',
        `${user.fullName} (${user.email} · ${user.role})`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to provision user';
      res.status(403).json({ error: msg });
    }
  });

  app.patch('/api/admin/users/:id/reset-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const userId = Number(req.params.id);
      const { newPassword } = req.body as { newPassword?: string };
      if (!Number.isInteger(userId) || !newPassword || newPassword.length < 6) {
        res.status(400).json({ error: 'Valid user ID and password (min 6 chars) required.' });
        return;
      }
      await adminResetUserPasswordDb(req.activeCompanyId!, userId, newPassword);
      await logAuditEvent(
        req.activeCompanyId!,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Admin Reset Password',
        `Reset credentials for user #${userId}`
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to reset user password';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/admin/users/:id/toggle', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const userId = Number(req.params.id);
      if (!Number.isInteger(userId)) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      await toggleUserActiveDb(req.activeCompanyId!, userId);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to toggle user access';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/company/subscription/trial', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const { plan, billingCycle } = req.body as {
        plan?: SubscriptionPlan;
        billingCycle?: BillingCycle;
      };
      const validPlans: SubscriptionPlan[] = ['basic', 'professional', 'enterprise'];
      if (!plan || !validPlans.includes(plan)) {
        res.status(400).json({ error: 'Select a valid subscription plan for the 7-day trial.' });
        return;
      }
      const chosenCycle: BillingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';

      const company = await startCompanyTrialDb({
        companyId,
        plan,
        billingCycle: chosenCycle,
      });

      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        '7-Day Trial Activated',
        `${plan.toUpperCase()} plan 7-day free trial activated (ends ${
          company.trialEndsAt ? new Date(company.trialEndsAt).toLocaleDateString('en-IN') : 'in 7 days'
        })`
      );

      res.json({ ok: true, company });
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error !== null && 'statusCode' in error
          ? Number((error as { statusCode?: number }).statusCode) || 500
          : 400;
      const msg = error instanceof Error ? error.message : 'Unable to start 7-day free trial';
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/company/subscription/pay', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const { plan, billingCycle, paymentMethod, paymentDetails } = req.body as {
        plan?: SubscriptionPlan;
        billingCycle?: BillingCycle;
        paymentMethod?: 'UPI' | 'Card' | 'NetBanking';
        paymentDetails?: {
          upiId?: string;
          cardLast4?: string;
          cardHolder?: string;
          bankName?: string;
        };
      };

      const validPlans: SubscriptionPlan[] = ['basic', 'professional', 'enterprise'];
      if (!plan || !validPlans.includes(plan)) {
        res.status(400).json({ error: 'Select a valid subscription plan.' });
        return;
      }
      const chosenCycle: BillingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
      const validMethods = ['UPI', 'Card', 'NetBanking'] as const;
      if (!paymentMethod || !validMethods.includes(paymentMethod)) {
        res.status(400).json({ error: 'Select a valid payment method (UPI, Card, or NetBanking).' });
        return;
      }

      if (paymentMethod === 'UPI') {
        const upi = paymentDetails?.upiId?.trim() || '';
        if (!/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) {
          res.status(400).json({ error: 'Enter a valid UPI ID (e.g., finance@okicici).' });
          return;
        }
      } else if (paymentMethod === 'Card') {
        const last4 = (paymentDetails?.cardLast4 || '').replace(/\D/g, '');
        const holder = paymentDetails?.cardHolder?.trim() || '';
        if (last4.length !== 4 || holder.length < 2) {
          res.status(400).json({ error: 'Enter valid cardholder name and last 4 card digits.' });
          return;
        }
      } else if (paymentMethod === 'NetBanking') {
        if (!paymentDetails?.bankName?.trim()) {
          res.status(400).json({ error: 'Select a bank for NetBanking payment.' });
          return;
        }
      }

      const methodSummary =
        paymentMethod === 'UPI'
          ? `UPI (${paymentDetails?.upiId?.trim()})`
          : paymentMethod === 'Card'
          ? `Card •••• ${(paymentDetails?.cardLast4 || '').replace(/\D/g, '')}`
          : `NetBanking (${paymentDetails?.bankName?.trim()})`;

      const { company, payment } = await payCompanySubscriptionDb({
        companyId,
        plan,
        billingCycle: chosenCycle,
        paymentMethod: methodSummary,
        payerName: req.dbUser!.fullName,
      });

      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Subscription Paid',
        `${plan.toUpperCase()} (${chosenCycle}) paid ₹${payment.amountInr.toLocaleString('en-IN')} via ${methodSummary} · Ref ${payment.transactionRef}`
      );

      res.json({ ok: true, company, payment });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Subscription payment failed';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/company/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!isAdminRole(req.dbUser!.role)) {
        res.status(403).json({ error: 'Forbidden: Company Admin access required' });
        return;
      }
      const companyId = req.activeCompanyId!;
      const body = req.body as Partial<{
        name: string;
        logoUrl: string;
        notifyEmail: boolean;
        notifyWhatsapp: boolean;
        notifySms: boolean;
        rotateInvite: boolean;
      }>;
      await updateCompanySettingsDb(companyId, {
        name: body.name,
        logoUrl: body.logoUrl,
        notifyEmail: body.notifyEmail,
        notifyWhatsapp: body.notifyWhatsapp,
        notifySms: body.notifySms,
        rotateInvite: body.rotateInvite,
      });
      const changedParts: string[] = [];
      if (body.name !== undefined) changedParts.push(`company name updated to "${body.name.trim()}"`);
      if (body.logoUrl !== undefined) {
        changedParts.push(body.logoUrl ? 'company logo updated' : 'company logo removed');
      }
      if (body.rotateInvite) changedParts.push('employee self-registration link rotated');
      if (
        body.notifyEmail !== undefined ||
        body.notifyWhatsapp !== undefined ||
        body.notifySms !== undefined
      ) {
        changedParts.push('notification channels updated');
      }

      await logAuditEvent(
        companyId,
        req.dbUser!.fullName,
        req.dbUser!.role,
        'Company Settings Updated',
        changedParts.join(' · ') || 'Updated company settings'
      );
      res.json({ ok: true });
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error !== null && 'statusCode' in error
          ? Number((error as { statusCode?: number }).statusCode) || 500
          : 400;
      const msg = error instanceof Error ? error.message : 'Failed to update company settings';
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/notifications/dispatch', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const { channel, recipient, category, title, message } = req.body as {
        channel: NotificationChannel;
        recipient: string;
        category: string;
        title: string;
        message: string;
      };
      const record = await recordNotificationDeliveryDb({
        companyId,
        channel,
        recipient: recipient || req.dbUser!.email,
        category: category || 'Operational Alert',
        title,
        message,
      });
      res.json({ delivery: record });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to record notification dispatch';
      res.status(500).json({ error: msg });
    }
  });

  // ============================================================================
  // PLATFORM SUPER ADMIN CONSOLE ROUTES
  // ============================================================================

  app.get('/api/platform/companies', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (req.dbUser!.role !== 'super_admin' && !req.dbUser!.isPlatformOwner) {
        res.status(403).json({ error: 'Forbidden: Platform Super Admin access required' });
        return;
      }
      const overview = await fetchPlatformCompaniesOverviewDb();
      res.json({ companies: overview });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load platform overview';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/platform/companies/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (req.dbUser!.role !== 'super_admin' && !req.dbUser!.isPlatformOwner) {
        res.status(403).json({ error: 'Forbidden: Platform Super Admin access required' });
        return;
      }
      const { plan, status } = req.body as {
        plan?: SubscriptionPlan;
        status?: CompanyRecord['status'];
      };
      const validPlans: SubscriptionPlan[] = ['basic', 'professional', 'enterprise'];
      const validStatuses: CompanyRecord['status'][] = ['active', 'suspended', 'pending_verification'];
      await updateCompanySettingsDb(req.params.id, {
        plan: plan && validPlans.includes(plan) ? plan : undefined,
        status: status && validStatuses.includes(status) ? status : undefined,
      });
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update tenant company';
      res.status(500).json({ error: msg });
    }
  });

  // ============================================================================
  // MULTI-TURN GEMINI CHAT & AI FORECASTING ROUTES
  // ============================================================================

  app.get('/api/chat/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const persona = (req.query.persona as string) || 'sales_strategist';
      const rows = await getUserChatHistoryDb(req.activeCompanyId!, req.dbUser!.uid, persona);
      res.json({ messages: rows });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load chat history';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/chat/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const persona = (req.query.persona as string) || 'sales_strategist';
      await clearChatHistoryDb(req.activeCompanyId!, req.dbUser!.uid, persona);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to clear chat history';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/chat/message', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = req.activeCompanyId!;
      const { message, persona = 'sales_strategist' } = req.body as {
        message: string;
        persona?: ChatPersonaId;
      };
      const validPersonas: ChatPersonaId[] = [
        'sales_strategist',
        'recovery_specialist',
        'ops_analyst',
      ];
      if (!validPersonas.includes(persona)) {
        res.status(400).json({ error: 'Invalid advisor persona' });
        return;
      }
      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message text is required' });
        return;
      }

      const [historyRows, workspace] = await Promise.all([
        getUserChatHistoryDb(companyId, req.dbUser!.uid, persona),
        fetchWorkspaceState(companyId),
      ]);

      const visibleRegions = isAdminRole(req.dbUser!.role)
        ? workspace.regions
        : workspace.regions.filter((r) => r.id === req.dbUser!.regionId);

      const regionLines = visibleRegions
        .map((r) => {
          const s = computeRegionSummary(workspace, r, workspace.activeMonth);
          return `- ${s.regionName}: ${workspace.activeMonth} Target ${fmtCrOrLakhs(
            s.monthlyTarget
          )}, Achieved ${fmtCrOrLakhs(s.monthlyAchieved)} (${s.monthlyPct.toFixed(
            2
          )}%), Gap ${fmtCrOrLakhs(s.monthlyGap)}, Lost Annual ${fmtInrExact(
            s.lostAnnualInr
          )}, Pipeline ₹${s.pipelineLakhs.toFixed(2)}L, Collections ${fmtInrExact(
            s.collectionsInr
          )}, Pending ${fmtInrExact(s.pendingCollectionsInr)}`;
        })
        .join('\n');

      const lostSummary = workspace.lostClients
        .filter((l) => isAdminRole(req.dbUser!.role) || l.regionId === req.dbUser!.regionId)
        .slice(0, 6)
        .map(
          (l) =>
            `- ${l.clientName}: ${fmtInrExact(l.monthlyBilling)}/mo lost to ${l.competitorName} (${l.reasonForLoss})`
        )
        .join('\n');

      const contextSummary = `Company: ${workspace.company?.name || 'Workspace'} (${
        workspace.company?.plan || 'professional'
      } plan)\nUser: ${req.dbUser!.fullName} (${req.dbUser!.role})\nActive Fiscal Month: ${
        workspace.activeMonth
      }\nRegional Summary:\n${regionLines || 'No regions configured yet.'}\nTop Lost Clients:\n${
        lostSummary || 'No lost clients logged.'
      }`;

      const reply = await runMultiTurnGeminiChat({
        persona,
        history: historyRows.map((h) => ({
          role: h.role === 'model' ? 'model' : 'user',
          content: h.content,
        })),
        message: message.trim(),
        contextSummary,
      });

      await appendChatMessagesDb(companyId, req.dbUser!.uid, persona, message.trim(), reply);
      res.json({ reply });
    } catch (error: unknown) {
      console.error('Gemini chat endpoint failed:', error);
      const msg = error instanceof Error ? error.message : 'Failed to generate Gemini response';
      res.status(500).json({ error: msg });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const localDist = path.resolve(import.meta.dirname, 'dist');
    const distDir = fs.existsSync(localDist) ? localDist : path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtml)) {
        res.status(503).json({ error: 'Production frontend build not found. Run npm run build.' });
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Multi-Tenant SaaS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
