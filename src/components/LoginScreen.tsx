import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { BillingCycle, SubscriptionPlan } from '../types/sales';
import { PLAN_SPECS } from '../utils/formatters';
import { UserPolicyModal } from './UserPolicyModal';

interface LoginScreenProps {
  authError?: string | null;
  initialInviteToken?: string;
  initialMode?: 'signin' | 'register_company' | 'register_employee';
  deviceId: string;
  onPlatformAuthSuccess: (token: string) => Promise<void>;
}

type PortalMode = 'signin' | 'register_company' | 'register_employee';
type SignInMethod = 'password' | 'otp' | 'reset';

interface PublicInvitePayload {
  company: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string;
    industry: string;
    inviteToken: string;
  };
  regions: { id: string; name: string; code: string }[];
  branches: { id: string; name: string; regionId: string; city: string }[];
  departments: { id: string; name: string; code: string }[];
  designations: { id: string; title: string; level: string }[];
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  authError,
  initialInviteToken = '',
  initialMode = 'signin',
  deviceId,
  onPlatformAuthSuccess,
}) => {
  const [mode, setMode] = useState<PortalMode>(
    initialInviteToken ? 'register_employee' : initialMode
  );
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('password');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [previewOtpHint, setPreviewOtpHint] = useState<string | null>(null);

  // Email + Password & 2FA state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<{
    challengeToken: string;
    maskedMobile: string;
    reason: string;
  } | null>(null);
  const [twoFactorOtp, setTwoFactorOtp] = useState('');
  const [policyOpen, setPolicyOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [generatedDemo, setGeneratedDemo] = useState<{
    email: string;
    password: string;
    companyName: string;
    role: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);

  // Mobile + OTP Login / Reset Password state
  const [otpMobile, setOtpMobile] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resetNewPassword, setResetNewPassword] = useState('');

  // Company Self-Registration state
  const [compName, setCompName] = useState('');
  const [compLogoUrl, setCompLogoUrl] = useState('');
  const [compIndustry, setCompIndustry] = useState('Logistics & Supply Chain');
  const [compGst, setCompGst] = useState('');
  const [compCountry, setCompCountry] = useState('India');
  const [compState, setCompState] = useState('Maharashtra');
  const [compPlan, setCompPlan] = useState<SubscriptionPlan>('professional');
  const [compBillingChoice, setCompBillingChoice] = useState<'trial' | 'monthly' | 'yearly'>('trial');
  const [compAdminName, setCompAdminName] = useState('');
  const [compAdminMobile, setCompAdminMobile] = useState('');
  const [compAdminEmail, setCompAdminEmail] = useState('');
  const [compAdminPassword, setCompAdminPassword] = useState('');
  const [compOtpSent, setCompOtpSent] = useState(false);
  const [compOtpCode, setCompOtpCode] = useState('');
  const [compAcceptedPolicy, setCompAcceptedPolicy] = useState(false);

  // Employee Self-Registration state
  const [inviteCode, setInviteCode] = useState(initialInviteToken);
  const [inviteData, setInviteData] = useState<PublicInvitePayload | null>(null);
  const [empIdCode, setEmpIdCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [empMobile, setEmpMobile] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empRegionId, setEmpRegionId] = useState('');
  const [empBranchId, setEmpBranchId] = useState('');
  const [empDeptId, setEmpDeptId] = useState('');
  const [empDesignation, setEmpDesignation] = useState('');
  const [empOtpSent, setEmpOtpSent] = useState(false);
  const [empOtpCode, setEmpOtpCode] = useState('');
  const [empAcceptedPolicy, setEmpAcceptedPolicy] = useState(false);

  const loadInviteDetails = async (tokenOrSlug: string) => {
    const clean = tokenOrSlug.trim();
    if (!clean) return;
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/public/invite/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invite link not found');
      setInviteData(data);
      const firstReg = data.regions?.[0]?.id || '';
      setEmpRegionId(firstReg);
      const matchingBr = (data.branches || []).find((b: { regionId: string }) => b.regionId === firstReg);
      setEmpBranchId(matchingBr?.id || data.branches?.[0]?.id || '');
      setEmpDeptId(data.departments?.[0]?.id || '');
      setEmpDesignation(data.designations?.[0]?.title || 'Sales Executive');
    } catch (err: unknown) {
      setInviteData(null);
      setLocalError(err instanceof Error ? err.message : 'Unable to verify company link');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialInviteToken) {
      loadInviteDetails(initialInviteToken);
    }
  }, [initialInviteToken]);

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or blocked. Please allow popups and try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = async (mobile: string, purpose: string) => {
    setLocalError(null);
    setInfoNotice(null);
    setPreviewOtpHint(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, purpose }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send OTP');
      setInfoNotice(`6-digit OTP sent to ${data.mobile}. Expires in 10 minutes.`);
      if (data.previewOtp) {
        setPreviewOtpHint(`Verification OTP Code: ${data.previewOtp}`);
      }
      return true;
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Failed to generate OTP');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateDemoCredentials = async () => {
    setLocalError(null);
    setInfoNotice(null);
    setDemoBusy(true);
    try {
      const res = await fetch('/api/public/demo-credentials', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to generate demo credentials');
      setGeneratedDemo({
        email: data.email,
        password: data.password,
        companyName: data.companyName,
        role: data.role,
      });
      setLoginEmail(data.email);
      setLoginPassword(data.password);
      setCopiedField(null);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to generate demo login');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleCopyDemoField = async (field: 'email' | 'password', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid credentials');

      if (data.requiresTwoFactor) {
        setTwoFactorChallenge({
          challengeToken: data.challengeToken,
          maskedMobile: data.maskedMobile,
          reason: data.reason,
        });
        if (data.previewOtp) {
          setPreviewOtpHint(`2FA Security OTP: ${data.previewOtp}`);
        }
        return;
      }

      await onPlatformAuthSuccess(data.token);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorChallenge) return;
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId },
        body: JSON.stringify({
          challengeToken: twoFactorChallenge.challengeToken,
          otpCode: twoFactorOtp,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid 2FA OTP');
      await onPlatformAuthSuccess(data.token);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : '2FA verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleOtpSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSent) {
      const ok = await requestOtp(otpMobile, 'login_otp');
      if (ok) setOtpSent(true);
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId },
        body: JSON.stringify({ mobile: otpMobile, otpCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OTP login failed');
      await onPlatformAuthSuccess(data.token);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSent) {
      const ok = await requestOtp(otpMobile, 'password_reset');
      if (ok) setOtpSent(true);
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: otpMobile,
          otpCode,
          newPassword: resetNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password reset failed');
      setInfoNotice('Password updated! You can now sign in with Email + Password.');
      setSignInMethod('password');
      setOtpSent(false);
      setOtpCode('');
      setPreviewOtpHint(null);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCompanyLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCompLogoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCompanyRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compAcceptedPolicy) {
      setLocalError(
        'Please read and accept the Terms & User Policy agreement before continuing.'
      );
      return;
    }
    if (!compOtpSent) {
      const ok = await requestOtp(compAdminMobile, 'company_register');
      if (ok) setCompOtpSent(true);
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/public/company/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId },
        body: JSON.stringify({
          companyName: compName,
          logoUrl: compLogoUrl,
          industry: compIndustry,
          gstNumber: compGst,
          country: compCountry,
          state: compState,
          plan: compPlan,
          billingCycle: (compBillingChoice === 'yearly' ? 'yearly' : 'monthly') as BillingCycle,
          startTrial: compBillingChoice === 'trial',
          adminName: compAdminName,
          adminMobile: compAdminMobile,
          adminEmail: compAdminEmail,
          password: compAdminPassword,
          otpCode: compOtpCode,
          acceptedPolicy: compAcceptedPolicy,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Company registration failed');
      await onPlatformAuthSuccess(data.token);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEmployeeRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteData) {
      await loadInviteDetails(inviteCode);
      return;
    }
    if (!empAcceptedPolicy) {
      setLocalError(
        'Please read and accept the Terms & User Policy agreement before continuing.'
      );
      return;
    }
    if (!empOtpSent) {
      const ok = await requestOtp(empMobile, 'employee_register');
      if (ok) setEmpOtpSent(true);
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/public/employee/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId },
        body: JSON.stringify({
          inviteToken: inviteData.company.inviteToken,
          employeeId: empIdCode,
          fullName: empName,
          mobile: empMobile,
          email: empEmail,
          password: empPassword,
          regionId: empRegionId,
          branchId: empBranchId,
          designation: empDesignation,
          departmentId: empDeptId,
          otpCode: empOtpCode,
          acceptedPolicy: empAcceptedPolicy,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Employee registration failed');
      await onPlatformAuthSuccess(data.token);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Employee registration failed');
    } finally {
      setBusy(false);
    }
  };

  const displayError = localError || authError;

  const filteredInviteBranches = inviteData
    ? inviteData.branches.filter((b) => b.regionId === empRegionId)
    : [];

  return (
    <div className="min-h-screen bg-[#F3F5F7] flex flex-col lg:flex-row">
      {/* Left Multi-Tenant SaaS Overview Panel */}
      <div className="bg-[#10233F] text-white lg:w-[44%] p-6 sm:p-10 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-16 rounded-xl bg-white p-1.5 border border-white/20 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/SalesPulse_Branding_Concepts_cae00b49.png"
                alt="SalesPulse"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-lg font-semibold tracking-tight text-white">
                Salespulse
              </p>
              <p className="text-xs text-[#9FB3CC]">Multi-Tenant SaaS Revenue &amp; Ops Platform</p>
            </div>
          </div>

          <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-white mt-9 leading-tight">
            Register Your Organization &amp; Launch Regional Operations Immediately
          </h1>
          <p className="text-sm sm:text-base text-[#C7D4E8] mt-4 leading-relaxed max-w-lg">
            Self-service onboarding with mobile OTP activation, unlimited regional hierarchies,
            employee invite links, target vs. achievement tracking, lost client recovery, and AI
            revenue forecasting.
          </p>

          <div className="mt-8 border-t border-white/15 pt-6 grid grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-[#9FB3CC]">Tenant Isolation</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-white mt-1">
                Per-Company
              </p>
            </div>
            <div>
              <p className="text-xs text-[#9FB3CC]">Verification</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#5EEAD4] mt-1">
                OTP + 2FA
              </p>
            </div>
            <div>
              <p className="text-xs text-[#9FB3CC]">Role Tiers</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-white mt-1">
                4-Tier RBAC
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-white/10 text-xs text-[#9FB3CC] hidden lg:flex items-center justify-between">
          <span>Company Self-Registration · Employee Invite Links · Cloud SQL</span>
          <span className="font-mono">FY 2026-27</span>
        </div>
      </div>

      {/* Right Authentication / Onboarding Panel */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-8 lg:p-12 overflow-y-auto">
        <div className="w-full max-w-xl bg-white border border-[#DDE3EC] rounded-xl p-6 sm:p-8 space-y-5">
          {/* Top Mode Switcher */}
          <div className="grid grid-cols-3 bg-[#F3F5F7] p-1 rounded-lg gap-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setLocalError(null);
                setPreviewOtpHint(null);
              }}
              className={`min-h-[40px] px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'signin' ? 'bg-[#10233F] text-white' : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register_company');
                setLocalError(null);
                setPreviewOtpHint(null);
              }}
              className={`min-h-[40px] px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'register_company'
                  ? 'bg-[#10233F] text-white'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Register Company
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register_employee');
                setLocalError(null);
                setPreviewOtpHint(null);
              }}
              className={`min-h-[40px] px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'register_employee'
                  ? 'bg-[#10233F] text-white'
                  : 'text-[#5A6B82] hover:text-[#10233F]'
              }`}
            >
              Employee Join
            </button>
          </div>

          {displayError && (
            <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
              {displayError}
            </div>
          )}

          {infoNotice && (
            <div className="text-xs text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-lg px-3.5 py-2.5">
              {infoNotice}
            </div>
          )}

          {previewOtpHint && (
            <div className="text-xs font-mono text-[#10233F] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
              <span>{previewOtpHint}</span>
              <span className="text-[11px] text-[#92400E]">SMS Preview</span>
            </div>
          )}

          {/* MODE 1: SIGN IN */}
          {mode === 'signin' && (
            <div className="space-y-5">
              {twoFactorChallenge ? (
                <form onSubmit={handleVerify2fa} className="space-y-4">
                  <div className="flex items-center gap-2 text-[#2E8B84]">
                    <ShieldCheck className="w-4 h-4" />
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      {twoFactorChallenge.reason === 'new_device'
                        ? 'New Device Login Verification'
                        : 'Two-Factor Authentication'}
                    </span>
                  </div>
                  <p className="text-sm text-[#5A6B82]">
                    Enter the 6-digit OTP sent to <span className="font-mono">{twoFactorChallenge.maskedMobile}</span> to authorize this device.
                  </p>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={twoFactorOtp}
                    onChange={(e) => setTwoFactorOtp(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="w-full min-h-[44px] px-3.5 font-mono text-base tracking-widest bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTwoFactorChallenge(null);
                        setTwoFactorOtp('');
                      }}
                      className="min-h-[44px] px-4 border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 min-h-[44px] bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg cursor-pointer"
                    >
                      {busy ? 'Verifying...' : 'Verify & Sign In'}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-3">
                    <div className="flex gap-3 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMethod('password');
                          setOtpSent(false);
                          setLocalError(null);
                        }}
                        className={`pb-1 border-b-2 cursor-pointer ${
                          signInMethod === 'password'
                            ? 'border-[#2E8B84] text-[#10233F] font-semibold'
                            : 'border-transparent text-[#5A6B82]'
                        }`}
                      >
                        Email + Password
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMethod('otp');
                          setOtpSent(false);
                          setLocalError(null);
                        }}
                        className={`pb-1 border-b-2 cursor-pointer ${
                          signInMethod === 'otp'
                            ? 'border-[#2E8B84] text-[#10233F] font-semibold'
                            : 'border-transparent text-[#5A6B82]'
                        }`}
                      >
                        Mobile + OTP
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMethod('reset');
                          setOtpSent(false);
                          setLocalError(null);
                        }}
                        className={`pb-1 border-b-2 cursor-pointer ${
                          signInMethod === 'reset'
                            ? 'border-[#2E8B84] text-[#10233F] font-semibold'
                            : 'border-transparent text-[#5A6B82]'
                        }`}
                      >
                        Forgot Password
                      </button>
                    </div>
                  </div>

                  {signInMethod === 'password' && (
                    <form onSubmit={handlePasswordSignIn} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-[#33465E] mb-1">
                          Work Email
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#6B7C93] absolute left-3 top-3.5" />
                          <input
                            type="email"
                            required
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                            placeholder="admin@company.com"
                            className="w-full min-h-[44px] pl-9 pr-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#33465E] mb-1">
                          Password
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#6B7C93] absolute left-3 top-3.5" />
                          <input
                            type="password"
                            required
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Enter your password"
                            className="w-full min-h-[44px] pl-9 pr-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[46px] bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>{busy ? 'Authenticating...' : 'Sign In to Company Workspace'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>

                      {/* Demo Sandbox Generator */}
                      <div className="bg-[#F8FAFC] border border-[#DDE3EC] rounded-lg p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-[#10233F]">
                              Need a Demo Account?
                            </p>
                            <p className="text-[11px] text-[#5A6B82]">
                              Generates a fresh sandbox login with preloaded FY26 revenue data.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={demoBusy || busy}
                            onClick={handleGenerateDemoCredentials}
                            className="min-h-[40px] px-3 bg-[#2E8B84] hover:bg-[#25736D] text-white text-xs font-semibold rounded-md transition-colors cursor-pointer shrink-0"
                          >
                            {demoBusy ? 'Generating...' : 'Generate Demo Login'}
                          </button>
                        </div>

                        {generatedDemo && (
                          <div className="bg-white border border-[#CBD5E1] rounded-md p-3 space-y-2">
                            <div className="flex items-center justify-between text-[11px] text-[#0F766E] font-medium">
                              <span>{generatedDemo.companyName}</span>
                              <span className="font-mono uppercase bg-[#F0FDFA] border border-[#99F6E4] px-1.5 py-0.5 rounded">
                                {generatedDemo.role}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <span className="text-[#5A6B82] mr-1.5">Email:</span>
                                <span className="font-mono text-[#10233F] break-all">
                                  {generatedDemo.email}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyDemoField('email', generatedDemo.email)}
                                className="min-h-[32px] px-2 border border-[#DDE3EC] rounded text-[11px] text-[#33465E] hover:bg-[#F3F5F7] flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                {copiedField === 'email' ? (
                                  <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedField === 'email' ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <span className="text-[#5A6B82] mr-1.5">Password:</span>
                                <span className="font-mono text-[#10233F] break-all">
                                  {generatedDemo.password}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyDemoField('password', generatedDemo.password)
                                }
                                className="min-h-[32px] px-2 border border-[#DDE3EC] rounded text-[11px] text-[#33465E] hover:bg-[#F3F5F7] flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                {copiedField === 'password' ? (
                                  <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedField === 'password' ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                            <p className="text-[11px] text-[#5A6B82]">
                              Credentials above are auto-filled. Click &quot;Sign In to Company
                              Workspace&quot; to enter.
                            </p>
                          </div>
                        )}
                      </div>
                    </form>
                  )}

                  {signInMethod === 'otp' && (
                    <form onSubmit={handleOtpSignIn} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-[#33465E] mb-1">
                          Registered Mobile Number
                        </label>
                        <div className="relative">
                          <Smartphone className="w-4 h-4 text-[#6B7C93] absolute left-3 top-3.5" />
                          <input
                            type="tel"
                            required
                            value={otpMobile}
                            onChange={(e) => setOtpMobile(e.target.value)}
                            placeholder="+91 98201 44100"
                            className="w-full min-h-[44px] pl-9 pr-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                          />
                        </div>
                      </div>
                      {otpSent && (
                        <div>
                          <label className="block text-xs font-medium text-[#33465E] mb-1">
                            6-Digit OTP
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder="Enter 6-digit OTP"
                            className="w-full min-h-[44px] px-3.5 font-mono text-base tracking-widest bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                          />
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[46px] bg-[#10233F] hover:bg-[#19355E] text-white text-sm font-medium rounded-lg cursor-pointer"
                      >
                        {busy ? 'Processing...' : otpSent ? 'Verify OTP & Sign In' : 'Send Login OTP'}
                      </button>
                    </form>
                  )}

                  {signInMethod === 'reset' && (
                    <form onSubmit={handlePasswordReset} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-[#33465E] mb-1">
                          Registered Mobile Number
                        </label>
                        <input
                          type="tel"
                          required
                          value={otpMobile}
                          onChange={(e) => setOtpMobile(e.target.value)}
                          placeholder="+91 98201 44100"
                          className="w-full min-h-[44px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                        />
                      </div>
                      {otpSent && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-[#33465E] mb-1">
                              6-Digit OTP
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={6}
                              value={otpCode}
                              onChange={(e) => setOtpCode(e.target.value)}
                              placeholder="Enter OTP"
                              className="w-full min-h-[44px] px-3 font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#33465E] mb-1">
                              New Password (min 6 chars)
                            </label>
                            <div className="relative">
                              <KeyRound className="w-4 h-4 text-[#6B7C93] absolute left-3 top-3.5" />
                              <input
                                type="password"
                                required
                                minLength={6}
                                value={resetNewPassword}
                                onChange={(e) => setResetNewPassword(e.target.value)}
                                placeholder="Create new password"
                                className="w-full min-h-[44px] pl-9 pr-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                              />
                            </div>
                          </div>
                        </>
                      )}
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[46px] bg-[#2E8B84] hover:bg-[#25736D] text-white text-sm font-medium rounded-lg cursor-pointer"
                      >
                        {busy
                          ? 'Processing...'
                          : otpSent
                          ? 'Verify OTP & Reset Password'
                          : 'Send Reset OTP'}
                      </button>
                    </form>
                  )}

                  <div className="relative py-1">
                    <div className="border-t border-[#E2E8F0]" />
                    <span className="bg-white px-2.5 text-[11px] text-[#6B7C93] absolute -top-2 left-1/2 -translate-x-1/2">
                      OR
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    className="w-full min-h-[44px] px-4 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#10233F] font-medium text-sm rounded-lg flex items-center justify-center gap-3 transition-colors cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 8.9 0 10.9 0 12.3s.6 3.4 1.6 5.3l3.7-2.8z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23.5c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 20.9 7.4 23.5 12 23.5z"
                      />
                    </svg>
                    <span>Continue with Google (Platform &amp; Provisioned Users)</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* MODE 2: COMPANY REGISTRATION + MOBILE OTP */}
          {mode === 'register_company' && (
            <form onSubmit={handleCompanyRegisterSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#10233F]">
                  <Building2 className="w-4 h-4 text-[#2E8B84]" />
                  <h2 className="text-base font-semibold">Register New Company Organization</h2>
                </div>
                <span className="text-xs font-mono text-[#5A6B82]">
                  {compOtpSent ? 'Step 2 / 2 · Verify OTP' : 'Step 1 / 2 · Company Setup'}
                </span>
              </div>

              {!compOtpSent ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Company Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={compName}
                        onChange={(e) => setCompName(e.target.value)}
                        placeholder="e.g. ABC Logistics Pvt Ltd"
                        className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Industry Type *
                      </label>
                      <input
                        type="text"
                        required
                        value={compIndustry}
                        onChange={(e) => setCompIndustry(e.target.value)}
                        placeholder="Logistics / Manufacturing"
                        className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        GST Number
                      </label>
                      <input
                        type="text"
                        value={compGst}
                        onChange={(e) => setCompGst(e.target.value)}
                        placeholder="27AABCU9603R1ZM"
                        className="w-full min-h-[40px] px-2.5 font-mono uppercase text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Country
                      </label>
                      <input
                        type="text"
                        required
                        value={compCountry}
                        onChange={(e) => setCompCountry(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">State</label>
                      <input
                        type="text"
                        required
                        value={compState}
                        onChange={(e) => setCompState(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Company Logo (Optional Image Upload)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCompanyLogoFile}
                      className="w-full text-xs text-[#5A6B82] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#CBD5E1] file:bg-[#F8FAFC] file:text-xs file:font-medium"
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-[#33465E]">
                        Subscription Plan *
                      </label>
                      <div
                        role="group"
                        aria-label="Registration plan billing option"
                        className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
                      >
                        <button
                          type="button"
                          onClick={() => setCompBillingChoice('trial')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                            compBillingChoice === 'trial'
                              ? 'bg-[#2E8B84] text-[#0B1B30] font-semibold'
                              : 'text-[#5A6B82] hover:text-[#10233F]'
                          }`}
                        >
                          7-Day Free Trial
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompBillingChoice('monthly')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                            compBillingChoice === 'monthly'
                              ? 'bg-[#10233F] text-white'
                              : 'text-[#5A6B82] hover:text-[#10233F]'
                          }`}
                        >
                          Monthly
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompBillingChoice('yearly')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                            compBillingChoice === 'yearly'
                              ? 'bg-[#10233F] text-white'
                              : 'text-[#5A6B82] hover:text-[#10233F]'
                          }`}
                        >
                          Yearly (2 Months Free)
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['basic', 'professional', 'enterprise'] as SubscriptionPlan[]).map((p) => {
                        const spec = PLAN_SPECS[p];
                        const active = compPlan === p;
                        const displayedPrice =
                          compBillingChoice === 'trial'
                            ? '7 Days Free (₹0)'
                            : compBillingChoice === 'yearly'
                            ? spec.yearlyPrice
                            : spec.price;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setCompPlan(p)}
                            className={`p-2.5 text-left rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'border-[#2E8B84] bg-[#F0FDFA]'
                                : 'border-[#DDE3EC] bg-white hover:border-[#94A3B8]'
                            }`}
                          >
                            <p className="text-xs font-semibold text-[#10233F]">{spec.name}</p>
                            <p className="text-[11px] font-mono text-[#0F766E] font-semibold mt-0.5">
                              {displayedPrice}
                            </p>
                            {compBillingChoice === 'trial' && (
                              <p className="text-[10px] font-mono text-[#5A6B82]">
                                Then {spec.price}
                              </p>
                            )}
                            <p className="text-[10px] text-[#5A6B82] mt-1">
                              {spec.usersLimit} · {spec.regionsLimit}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-[#5A6B82] mt-1.5">
                      {compBillingChoice === 'trial'
                        ? 'Includes 7 days full access to your chosen plan — Company Name & Logo customization is unlocked immediately during your trial.'
                        : 'After registration, you can start a 7-day free trial or complete Monthly/Yearly payment inside Company Admin → Billing & Branding.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[#EEF2F6]">
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Admin Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={compAdminName}
                        onChange={(e) => setCompAdminName(e.target.value)}
                        placeholder="Rajesh Kulkarni"
                        className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Mobile Number (for OTP) *
                      </label>
                      <input
                        type="tel"
                        required
                        value={compAdminMobile}
                        onChange={(e) => setCompAdminMobile(e.target.value)}
                        placeholder="+91 98200 11223"
                        className="w-full min-h-[40px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Admin Email *
                      </label>
                      <input
                        type="email"
                        required
                        value={compAdminEmail}
                        onChange={(e) => setCompAdminEmail(e.target.value)}
                        placeholder="rajesh@abclogistics.in"
                        className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Admin Password *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={compAdminPassword}
                        onChange={(e) => setCompAdminPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F8FAFC] border border-[#DDE3EC] text-xs text-[#33465E] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={compAcceptedPolicy}
                      onChange={(e) => setCompAcceptedPolicy(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#2E8B84] shrink-0 cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      I have read and accept the{' '}
                      <button
                        type="button"
                        onClick={() => setPolicyOpen(true)}
                        className="font-semibold text-[#2E8B84] hover:text-[#1F6A64] underline underline-offset-2 cursor-pointer"
                      >
                        Terms &amp; User Policy Agreement
                      </button>{' '}
                      on behalf of this organization (required for account activation). *
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy || !compAcceptedPolicy}
                    className="w-full min-h-[46px] bg-[#10233F] hover:bg-[#19355E] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg cursor-pointer"
                  >
                    {busy ? 'Generating OTP...' : 'Generate OTP & Verify Mobile'}
                  </button>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="bg-[#F8FAFC] border border-[#DDE3EC] rounded-lg p-4 text-xs text-[#33465E] space-y-1">
                    <p className="font-semibold text-[#10233F]">{compName}</p>
                    <p>
                      Admin: {compAdminName} ({compAdminEmail}) · Plan: {PLAN_SPECS[compPlan].name}
                    </p>
                    <p className="text-[#0F766E]">
                      Company workspace will only activate after verifying OTP sent to {compAdminMobile} and accepting the policy agreement.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Enter 6-Digit Verification OTP *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={compOtpCode}
                      onChange={(e) => setCompOtpCode(e.target.value)}
                      placeholder="6-digit OTP"
                      className="w-full min-h-[46px] px-3.5 font-mono text-lg tracking-widest bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F8FAFC] border border-[#DDE3EC] text-xs text-[#33465E] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={compAcceptedPolicy}
                      onChange={(e) => setCompAcceptedPolicy(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#2E8B84] shrink-0 cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      Confirmed acceptance of{' '}
                      <button
                        type="button"
                        onClick={() => setPolicyOpen(true)}
                        className="font-semibold text-[#2E8B84] hover:text-[#1F6A64] underline underline-offset-2 cursor-pointer"
                      >
                        Terms &amp; User Policy Agreement
                      </button>{' '}
                      to activate account. *
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCompOtpSent(false)}
                      className="min-h-[44px] px-4 border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
                    >
                      Edit Details
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !compAcceptedPolicy}
                      className="flex-1 min-h-[44px] bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{busy ? 'Creating Organization...' : 'Verify OTP & Launch Workspace'}</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}

          {/* MODE 3: EMPLOYEE SELF-REGISTRATION VIA COMPANY LINK */}
          {mode === 'register_employee' && (
            <form onSubmit={handleEmployeeRegisterSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#10233F]">
                  <UserPlus className="w-4 h-4 text-[#2E8B84]" />
                  <h2 className="text-base font-semibold">Employee Self-Registration</h2>
                </div>
                <span className="text-xs font-mono text-[#5A6B82]">Mobile OTP Activated</span>
              </div>

              {!inviteData ? (
                <div className="space-y-3">
                  <p className="text-xs text-[#5A6B82]">
                    Enter your company&apos;s invite code or use the registration URL shared by your
                    Company Admin (try <span className="font-mono text-[#10233F]">meridian-fy26-join</span> for demo).
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Company Invite Token or Slug"
                      className="flex-1 min-h-[44px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => loadInviteDetails(inviteCode)}
                      className="min-h-[44px] px-4 bg-[#10233F] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      {busy ? 'Loading...' : 'Lookup'}
                    </button>
                  </div>
                </div>
              ) : !empOtpSent ? (
                <div className="space-y-3">
                  <div className="bg-[#F8FAFC] border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[#10233F]">
                        {inviteData.company.name}
                      </p>
                      <p className="text-[11px] text-[#5A6B82]">{inviteData.company.industry}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInviteData(null)}
                      className="text-xs text-[#2E8B84] font-medium cursor-pointer"
                    >
                      Change
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={empIdCode}
                      onChange={(e) => setEmpIdCode(e.target.value)}
                      placeholder="Employee ID (e.g. EMP-104) *"
                      className="min-h-[40px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      value={empName}
                      onChange={(e) => setEmpName(e.target.value)}
                      placeholder="Full Name *"
                      className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                    <input
                      type="tel"
                      required
                      value={empMobile}
                      onChange={(e) => setEmpMobile(e.target.value)}
                      placeholder="Mobile Number *"
                      className="min-h-[40px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                    <input
                      type="email"
                      required
                      value={empEmail}
                      onChange={(e) => setEmpEmail(e.target.value)}
                      placeholder="Email ID *"
                      className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                    <select
                      value={empRegionId}
                      onChange={(e) => {
                        const rId = e.target.value;
                        setEmpRegionId(rId);
                        const firstBr = inviteData.branches.find((b) => b.regionId === rId);
                        if (firstBr) setEmpBranchId(firstBr.id);
                      }}
                      className="min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {inviteData.regions.map((r) => (
                        <option key={r.id} value={r.id}>
                          Region: {r.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={empBranchId}
                      onChange={(e) => setEmpBranchId(e.target.value)}
                      className="min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {(filteredInviteBranches.length > 0
                        ? filteredInviteBranches
                        : inviteData.branches
                      ).map((b) => (
                        <option key={b.id} value={b.id}>
                          Branch: {b.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={empDesignation}
                      onChange={(e) => setEmpDesignation(e.target.value)}
                      className="min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {inviteData.designations.length > 0 ? (
                        inviteData.designations.map((d) => (
                          <option key={d.id} value={d.title}>
                            {d.title}
                          </option>
                        ))
                      ) : (
                        <option value="Sales Executive">Sales Executive</option>
                      )}
                    </select>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={empPassword}
                      onChange={(e) => setEmpPassword(e.target.value)}
                      placeholder="Create Password *"
                      className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F8FAFC] border border-[#DDE3EC] text-xs text-[#33465E] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={empAcceptedPolicy}
                      onChange={(e) => setEmpAcceptedPolicy(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#2E8B84] shrink-0 cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      I have read and accept the{' '}
                      <button
                        type="button"
                        onClick={() => setPolicyOpen(true)}
                        className="font-semibold text-[#2E8B84] hover:text-[#1F6A64] underline underline-offset-2 cursor-pointer"
                      >
                        Terms &amp; User Policy Agreement
                      </button>{' '}
                      to activate my employee account. *
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy || !empAcceptedPolicy}
                    className="w-full min-h-[44px] bg-[#10233F] hover:bg-[#19355E] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg cursor-pointer"
                  >
                    {busy ? 'Sending OTP...' : 'Send Verification OTP'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-[#33465E]">
                    Verify the 6-digit OTP sent to <span className="font-mono">{empMobile}</span> to activate your employee account at{' '}
                    <span className="font-semibold">{inviteData.company.name}</span>.
                  </p>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={empOtpCode}
                    onChange={(e) => setEmpOtpCode(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="w-full min-h-[46px] px-3.5 font-mono text-lg tracking-widest bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  />
                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F8FAFC] border border-[#DDE3EC] text-xs text-[#33465E] cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={empAcceptedPolicy}
                      onChange={(e) => setEmpAcceptedPolicy(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#2E8B84] shrink-0 cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      Confirmed acceptance of{' '}
                      <button
                        type="button"
                        onClick={() => setPolicyOpen(true)}
                        className="font-semibold text-[#2E8B84] hover:text-[#1F6A64] underline underline-offset-2 cursor-pointer"
                      >
                        Terms &amp; User Policy Agreement
                      </button>{' '}
                      to activate account. *
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEmpOtpSent(false)}
                      className="min-h-[44px] px-4 border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={busy || !empAcceptedPolicy}
                      className="flex-1 min-h-[44px] bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg cursor-pointer"
                    >
                      {busy ? 'Activating Account...' : 'Verify OTP & Join Company'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
          <div className="pt-3 border-t border-[#EEF2F6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6B82]">
            <span>Access is governed by tenant isolation &amp; OTP security rules.</span>
            <button
              type="button"
              onClick={() => setPolicyOpen(true)}
              className="font-medium text-[#2E8B84] hover:text-[#1F6A64] underline underline-offset-2 cursor-pointer"
            >
              User Policy &amp; Acceptable Use
            </button>
          </div>
        </div>
      </div>

      <UserPolicyModal
        open={policyOpen}
        organizationName={inviteData?.company.name || compName.trim() || undefined}
        onClose={() => setPolicyOpen(false)}
      />
    </div>
  );
};
