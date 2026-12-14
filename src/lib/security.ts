import crypto from 'crypto';
import type { BillingCycle, SubscriptionPlan } from '../types/sales.ts';

const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || IN_MEMORY_SESSION_SECRET;
}

export const PLAN_LIMITS: Record<
  SubscriptionPlan,
  {
    label: string;
    maxUsers: number | null;
    maxRegions: number | null;
    customBranding: boolean;
    apiIntegration: boolean;
    advancedReports: boolean;
    priceLabel: string;
    monthlyPriceInr: number;
    yearlyPriceInr: number;
  }
> = {
  basic: {
    label: 'Basic Plan',
    maxUsers: 10,
    maxRegions: 5,
    customBranding: true,
    apiIntegration: false,
    advancedReports: false,
    priceLabel: '₹2,999/mo',
    monthlyPriceInr: 2999,
    yearlyPriceInr: 29990,
  },
  professional: {
    label: 'Professional Plan',
    maxUsers: 100,
    maxRegions: null,
    customBranding: true,
    apiIntegration: false,
    advancedReports: true,
    priceLabel: '₹7,999/mo',
    monthlyPriceInr: 7999,
    yearlyPriceInr: 79990,
  },
  enterprise: {
    label: 'Enterprise Plan',
    maxUsers: null,
    maxRegions: null,
    customBranding: true,
    apiIntegration: true,
    advancedReports: true,
    priceLabel: '₹19,999/mo',
    monthlyPriceInr: 19999,
    yearlyPriceInr: 199990,
  },
};

export function getPlanAmountInr(plan: SubscriptionPlan, billingCycle: BillingCycle): number {
  const spec = PLAN_LIMITS[plan];
  return billingCycle === 'yearly' ? spec.yearlyPriceInr : spec.monthlyPriceInr;
}

export function normalizeMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return mobile.trim();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function hashOtp(mobile: string, purpose: string, code: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${normalizeMobile(mobile)}:${purpose}:${code.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(
  mobile: string,
  purpose: string,
  code: string,
  expectedHash: string
): boolean {
  const candidate = Buffer.from(hashOtp(mobile, purpose, code), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export interface SessionTokenPayload {
  sub: string; // user uid
  userId: number;
  companyId: string;
  type: 'session' | '2fa_challenge';
  exp: number;
}

export function signToken(
  payload: Omit<SessionTokenPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `mrd.${encoded}.${sig}`;
}

export function verifyToken(token: string): SessionTokenPayload | null {
  if (!token || !token.startsWith('mrd.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateInviteToken(): string {
  return crypto.randomBytes(8).toString('hex');
}

export function generateSlug(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${clean || 'company'}-${suffix}`;
}

export function sanitizeLogoUrl(raw?: string): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    return val;
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(val)) {
    return val;
  }
  if (/^\/assets\/[A-Za-z0-9_.\-/]+\.(png|jpeg|jpg|webp|gif)$/i.test(val)) {
    return val;
  }
  throw new Error('Invalid company logo format. Upload a PNG, JPG, WEBP, or GIF image.');
}

