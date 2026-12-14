import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { companies, users } from '../db/schema.ts';
import { verifyToken } from '../lib/security.ts';

export interface DbUserRow {
  id: number;
  companyId: string;
  employeeId: string;
  uid: string;
  email: string;
  fullName: string;
  designation: string;
  departmentId: string;
  teamId: string;
  role: string;
  regionId: string;
  branchId: string;
  phone: string;
  passwordHash: string;
  mobileVerified: boolean;
  twoFactorEnabled: boolean;
  knownDevices: string[];
  isPlatformOwner: boolean;
  active: boolean;
  policyAccepted: boolean;
  policyAcceptedAt: Date | null;
  policyVersion: string;
  lastLogin: string | null;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRow;
  activeCompanyId?: string;
}

const INITIAL_ADMIN_EMAIL = 'austingv07@gmail.com';

export async function getOrCreateDbUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<DbUserRow> {
  try {
    const existingByUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const nowStr = new Date().toLocaleString('en-IN');

    if (existingByUid.length > 0) {
      const updated = await db
        .update(users)
        .set({ lastLogin: nowStr, email: email.toLowerCase() })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);

    if (existingByEmail.length > 0) {
      const updated = await db
        .update(users)
        .set({
          uid,
          lastLogin: nowStr,
          fullName: existingByEmail[0].fullName || displayName || email.split('@')[0],
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return updated[0];
    }

    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const isFirstOrOwner =
      (countRows[0]?.count ?? 0) === 0 || email.toLowerCase() === INITIAL_ADMIN_EMAIL;

    const assignedRole = isFirstOrOwner ? 'super_admin' : 'regional_head';
    const assignedDesignation = isFirstOrOwner
      ? 'Platform Owner · Super Admin'
      : 'Regional Manager';
    const assignedRegion = isFirstOrOwner ? 'ALL' : 'reg-south';

    const inserted = await db
      .insert(users)
      .values({
        companyId: 'comp-meridian',
        uid,
        email: email.toLowerCase(),
        fullName: displayName || email.split('@')[0],
        designation: assignedDesignation,
        role: assignedRole,
        regionId: assignedRegion,
        branchId: 'ALL',
        phone: '',
        isPlatformOwner: isFirstOrOwner,
        active: true,
        policyAccepted: false,
        policyAcceptedAt: null,
        policyVersion: '',
        lastLogin: nowStr,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: email.toLowerCase(), lastLogin: nowStr },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database user resolution failed:', error);
    throw new Error('Failed to resolve authenticated user account.', { cause: error });
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    let dbUser: DbUserRow | null = null;

    // 1. Check custom platform HMAC session token (Email+Password / Mobile+OTP)
    if (token.startsWith('mrd.')) {
      const payload = verifyToken(token);
      if (!payload || payload.type !== 'session') {
        res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
        return;
      }
      const rows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
      if (rows.length === 0) {
        res.status(401).json({ error: 'Unauthorized: Account no longer exists' });
        return;
      }
      dbUser = rows[0];
    } else {
      // 2. Verify Firebase ID Token (Google Sign-In)
      const decodedToken = await adminAuth.verifyIdToken(token);
      req.user = decodedToken;
      dbUser = await getOrCreateDbUser(
        decodedToken.uid,
        decodedToken.email || `${decodedToken.uid}@meridianops.in`,
        typeof decodedToken.name === 'string' ? decodedToken.name : undefined
      );
    }

    if (!dbUser.active) {
      res.status(403).json({ error: 'Account is deactivated. Contact your Administrator.' });
      return;
    }

    if (
      !dbUser.policyAccepted &&
      req.path !== '/api/workspace' &&
      req.path !== '/api/auth/accept-policy'
    ) {
      res.status(403).json({
        error: 'Account activation pending: Please accept the Terms & User Policy agreement first.',
      });
      return;
    }

    // Tenant resolution: super_admin may inspect any company via x-company-id header;
    // all other roles are strictly locked to their own dbUser.companyId
    let activeCompanyId = dbUser.companyId;
    const requestedCompanyHeader = req.headers['x-company-id'];
    if (
      (dbUser.role === 'super_admin' || dbUser.isPlatformOwner) &&
      typeof requestedCompanyHeader === 'string' &&
      requestedCompanyHeader.trim()
    ) {
      const compRows = await db
        .select({ id: companies.id })
        .from(companies)
        .where(eq(companies.id, requestedCompanyHeader.trim()))
        .limit(1);
      if (compRows.length > 0) {
        activeCompanyId = compRows[0].id;
      }
    }

    // Check tenant status for non-platform owners
    if (dbUser.role !== 'super_admin' && !dbUser.isPlatformOwner) {
      const comp = await db
        .select({ status: companies.status })
        .from(companies)
        .where(eq(companies.id, activeCompanyId))
        .limit(1);
      if (comp[0]?.status === 'suspended') {
        res.status(403).json({ error: 'Company workspace is suspended. Contact platform support.' });
        return;
      }
    }

    req.dbUser = dbUser;
    req.activeCompanyId = activeCompanyId;
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
  }
};
