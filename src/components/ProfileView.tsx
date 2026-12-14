import React, { useState } from 'react';
import { Building2, Eye, FileText, Lock, LogOut, Mail, Phone, ShieldCheck } from 'lucide-react';
import { Role, SalesAppState, UserAccount } from '../types/sales';
import { getScopedContext } from '../utils/calculations';
import { roleLabel } from '../utils/formatters';
import { UserPolicyModal } from './UserPolicyModal';

interface ProfileViewProps {
  state: SalesAppState;
  actualUser: UserAccount;
  effectiveUser: UserAccount;
  onChangePreviewScope: (preview: { role: Role; regionId: string; branchId: string } | null) => void;
  onToggle2fa: (enabled: boolean) => void;
  onLogout: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  state,
  actualUser,
  effectiveUser,
  onChangePreviewScope,
  onToggle2fa,
  onLogout,
}) => {
  const ctx = getScopedContext(state, effectiveUser);
  const canSimulate = actualUser.role === 'super_admin' || actualUser.role === 'company_admin';
  const [policyOpen, setPolicyOpen] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
          Profile, Scope &amp; Login Security
        </h1>
        <p className="text-sm text-[#5A6B82] mt-0.5">
          Organization membership, Two-Factor Authentication (Mobile OTP), and role scope preview.
        </p>
      </div>

      <section className="bg-white border border-[#DDE3EC] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#EEF2F6]">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl bg-[#10233F] text-white flex items-center justify-center text-xl font-semibold">
              {actualUser.fullName
                .split(' ')
                .map((n) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[#10233F]">{actualUser.fullName}</h2>
              <p className="text-sm text-[#5A6B82]">
                {actualUser.designation}
                {state.company ? ` · ${state.company.name}` : ''}
              </p>
              <p className="text-xs font-medium text-[#2E8B84] mt-0.5">
                {roleLabel(actualUser.role)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[42px] px-4 border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer self-start"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-[#6B7C93] mt-0.5" />
            <div>
              <p className="text-xs text-[#6B7C93]">Account Email</p>
              <p className="font-medium text-[#10233F] break-all">{actualUser.email}</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Phone className="w-4 h-4 text-[#6B7C93] mt-0.5" />
            <div>
              <p className="text-xs text-[#6B7C93]">Verified Mobile / Last Sign-In</p>
              <p className="font-mono text-xs text-[#10233F]">
                {actualUser.phone || 'Not linked'} · {actualUser.lastLogin || 'Active'}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Building2 className="w-4 h-4 text-[#6B7C93] mt-0.5" />
            <div>
              <p className="text-xs text-[#6B7C93]">Active Viewing Scope</p>
              <p className="font-medium text-[#10233F]">
                {ctx.regions.map((r) => r.name).join(', ') || 'No regions'} ({ctx.branches.length}{' '}
                branches)
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Login Security & Two-Factor Authentication */}
      <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#10233F]">
            <Lock className="w-4 h-4 text-[#2E8B84]" />
            <h3 className="text-base font-semibold">Two-Factor Authentication &amp; New Device Guard</h3>
          </div>
          <p className="text-xs text-[#5A6B82]">
            Require a Mobile OTP challenge on every password login in addition to automatic new-device
            verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onToggle2fa(!actualUser.twoFactorEnabled)}
          className={`min-h-[40px] px-4 text-xs font-semibold rounded-lg border cursor-pointer shrink-0 ${
            actualUser.twoFactorEnabled
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#33465E]'
          }`}
        >
          {actualUser.twoFactorEnabled ? '2FA Enabled (Mobile OTP)' : 'Enable 2FA Verification'}
        </button>
      </section>

      {canSimulate && (
        <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#2E8B84]" />
              <h3 className="text-base font-semibold text-[#10233F]">
                Simulate Regional / Employee View Scope
              </h3>
            </div>
            {effectiveUser.role !== actualUser.role && (
              <button
                type="button"
                onClick={() => onChangePreviewScope(null)}
                className="text-xs font-medium text-[#2E8B84] hover:text-[#1F6A64] cursor-pointer"
              >
                Restore Full Admin View
              </button>
            )}
          </div>
          <p className="text-xs text-[#5A6B82]">
            Preview how Regional Managers and Branch Employees experience their scoped dashboard and
            menus.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onChangePreviewScope(null)}
              className={`min-h-[44px] px-3 py-2 text-left rounded-lg border text-xs cursor-pointer ${
                effectiveUser.role === actualUser.role
                  ? 'bg-[#10233F] text-white border-[#10233F]'
                  : 'bg-[#F8FAFC] text-[#10233F] border-[#DDE3EC] hover:border-[#2E8B84]'
              }`}
            >
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{roleLabel(actualUser.role)}</span>
              </p>
              <p className="opacity-75 mt-0.5">All company regions &amp; branches</p>
            </button>

            {state.regions.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() =>
                  onChangePreviewScope({
                    role: 'regional_head',
                    regionId: r.id,
                    branchId: 'ALL',
                  })
                }
                className={`min-h-[44px] px-3 py-2 text-left rounded-lg border text-xs cursor-pointer ${
                  effectiveUser.role === 'regional_head' && effectiveUser.regionId === r.id
                    ? 'bg-[#10233F] text-white border-[#10233F]'
                    : 'bg-[#F8FAFC] text-[#10233F] border-[#DDE3EC] hover:border-[#2E8B84]'
                }`}
              >
                <p className="font-semibold">Regional Manager · {r.name}</p>
                <p className="opacity-75 mt-0.5">Scoped to {r.name} Region</p>
              </button>
            ))}

            {state.branches.slice(0, 2).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  onChangePreviewScope({
                    role: 'branch_user',
                    regionId: b.regionId,
                    branchId: b.id,
                  })
                }
                className={`min-h-[44px] px-3 py-2 text-left rounded-lg border text-xs cursor-pointer ${
                  effectiveUser.role === 'branch_user' && effectiveUser.branchId === b.id
                    ? 'bg-[#10233F] text-white border-[#10233F]'
                    : 'bg-[#F8FAFC] text-[#10233F] border-[#DDE3EC] hover:border-[#2E8B84]'
                }`}
              >
                <p className="font-semibold">Employee · {b.name}</p>
                <p className="opacity-75 mt-0.5">Daily ops &amp; {b.name} only</p>
              </button>
            ))}
          </div>
        </section>
      )}
      {/* Workspace User Policy & Acceptable Use */}
      <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#10233F]">
            <FileText className="w-4 h-4 text-[#2E8B84]" />
            <h3 className="text-base font-semibold">Workspace User Policy &amp; Acceptable Use</h3>
          </div>
          <p className="text-xs text-[#5A6B82]">
            Review or download the organization policy covering credential security, role-scoped
            access, data integrity, and local exports.
          </p>
          {actualUser.policyAccepted !== false && (
            <p className="text-xs font-medium text-[#15803D] pt-0.5">
              Accepted{actualUser.policyVersion ? ` (v${actualUser.policyVersion})` : ''}
              {actualUser.policyAcceptedAt
                ? ` · ${new Date(actualUser.policyAcceptedAt).toLocaleString('en-IN')}`
                : ''}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPolicyOpen(true)}
          className="min-h-[40px] px-4 text-xs font-semibold rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EDF1F5] text-[#10233F] cursor-pointer shrink-0"
        >
          View &amp; Download Policy
        </button>
      </section>

      <UserPolicyModal
        open={policyOpen}
        organizationName={state.company?.name}
        onClose={() => setPolicyOpen(false)}
      />
    </div>
  );
};
