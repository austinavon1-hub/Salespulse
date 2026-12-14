import React, { useMemo, useState } from 'react';
import { CheckCircle2, LogOut, ShieldCheck } from 'lucide-react';
import {
  buildUserPolicySections,
  CURRENT_POLICY_VERSION,
  USER_POLICY_EFFECTIVE_DATE,
} from '../data/userPolicy';
import type { UserAccount } from '../types/sales';

interface PolicyAcceptanceGateProps {
  user: UserAccount;
  organizationName?: string;
  onAcceptPolicy: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const PolicyAcceptanceGate: React.FC<PolicyAcceptanceGateProps> = ({
  user,
  organizationName,
  onAcceptPolicy,
  onSignOut,
}) => {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sections = useMemo(
    () => buildUserPolicySections(organizationName),
    [organizationName]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checked) {
      setError('Please check the box below to accept the Terms & User Policy agreement.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onAcceptPolicy();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to activate account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F5F7] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-3xl bg-white border border-[#DDE3EC] rounded-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-5 bg-[#10233F] text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-12 w-14 rounded-xl bg-white p-1 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/SalesPulse_Branding_Concepts_cae00b49.png"
                alt="SalesPulse"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#5EEAD4] shrink-0" />
                <h1 className="text-lg font-semibold">
                  Account Activation · Terms &amp; User Policy Agreement
                </h1>
              </div>
              <p className="text-xs text-[#C7D4E8] mt-1">
                Welcome, {user.fullName} ({user.email}) · Review and accept policy v
                {CURRENT_POLICY_VERSION} ({USER_POLICY_EFFECTIVE_DATE}) to activate your workspace
                access.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] px-3.5 rounded-lg border border-white/20 hover:bg-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Scrollable Terms */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {sections.map((section) => (
            <section
              key={section.id}
              className="pb-4 border-b border-[#EDF1F5] last:border-b-0 last:pb-0 space-y-2"
            >
              <div>
                <h2 className="text-sm font-semibold text-[#10233F]">
                  {section.number}. {section.title}
                </h2>
                <p className="text-xs text-[#5A6B82] mt-0.5">{section.summary}</p>
              </div>
              <ul className="space-y-1.5 text-xs sm:text-sm text-[#33465E] leading-relaxed list-disc pl-5">
                {section.clauses.map((clause, idx) => (
                  <li key={idx}>{clause}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Acceptance Form */}
        <form
          onSubmit={handleSubmit}
          className="px-6 py-4 border-t border-[#DDE3EC] bg-[#F8FAFC] space-y-3"
        >
          {error && (
            <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2">
              {error}
            </div>
          )}

          <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#10233F] cursor-pointer">
            <input
              type="checkbox"
              required
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#2E8B84] shrink-0 cursor-pointer"
            />
            <span className="leading-relaxed">
              I have read and accept the{' '}
              <span className="font-semibold">
                {organizationName || 'Salespulse'} Terms &amp; User Policy Agreement
              </span>{' '}
              and acknowledge that my workspace access is governed by these terms.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="submit"
              disabled={busy || !checked}
              className="min-h-[44px] px-5 bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{busy ? 'Activating Account...' : 'Accept & Activate Account'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
