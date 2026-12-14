import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Building2, Database, Globe2, RefreshCw, Users } from 'lucide-react';
import { PlatformCompanyOverview, SubscriptionPlan } from '../types/sales';
import { fmtCrOrLakhs, fmtInrExact, PLAN_SPECS } from '../utils/formatters';

interface PlatformAdminViewProps {
  activeCompanyId: string;
  getToken: () => Promise<string | null>;
  onSwitchCompany: (companyId: string) => void;
}

export const PlatformAdminView: React.FC<PlatformAdminViewProps> = ({
  activeCompanyId,
  getToken,
  onSwitchCompany,
}) => {
  const [companies, setCompanies] = useState<PlatformCompanyOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch('/api/platform/companies', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load SaaS companies');
      setCompanies(data.companies || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch platform overview');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleUpdateCompany = async (
    companyId: string,
    patch: { plan?: SubscriptionPlan; status?: 'active' | 'suspended' }
  ) => {
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch(`/api/platform/companies/${encodeURIComponent(companyId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to update company');
      }
      await loadOverview();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const totalUsers = companies.reduce((s, c) => s + c.userCount, 0);
  const totalRegions = companies.reduce((s, c) => s + c.regionCount, 0);
  const totalStorageMb = (
    companies.reduce((s, c) => s + c.company.storageUsedKb, 0) / 1024
  ).toFixed(2);
  const totalAchievedLakhs = companies.reduce((s, c) => s + c.monthlyAchievedLakhs, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
            Platform Super Admin · Multi-Tenant Control
          </h1>
          <p className="text-sm text-[#5A6B82] mt-0.5">
            Monitor all registered SaaS companies, regional footprints, storage usage, subscription
            tiers, and cross-tenant revenue.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          className="min-h-[40px] px-3.5 bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg text-xs font-medium text-[#10233F] flex items-center gap-2 self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#2E8B84]" />
          <span>Refresh Tenants</span>
        </button>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-4 py-2.5 rounded-lg">
          {error}
        </div>
      )}

      {/* Platform KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Registered Companies</span>
            <Building2 className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F] mt-2">
            {companies.length}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">
            {companies.filter((c) => c.company.status === 'active').length} active subscriptions
          </p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Total Platform Users</span>
            <Users className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F] mt-2">
            {totalUsers}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">Across {totalRegions} active regions</p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Platform Storage Usage</span>
            <Database className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#10233F] mt-2">
            {totalStorageMb} MB
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">PostgreSQL tenant allocation</p>
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#5A6B82]">
            <span>Combined Monthly Revenue</span>
            <Globe2 className="w-4 h-4 text-[#2E8B84]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#2E8B84] mt-2">
            {fmtCrOrLakhs(totalAchievedLakhs)}
          </p>
          <p className="text-xs text-[#6B7C93] mt-1">Active reporting period aggregate</p>
        </div>
      </section>

      {/* Tenant Directory Table */}
      <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#10233F]">
            Registered SaaS Companies &amp; Subscriptions
          </h2>
          <p className="text-xs text-[#5A6B82]">
            Inspect any tenant workspace directly or adjust subscription tiers and account status.
          </p>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            <div className="h-12 bg-[#F1F5F9] rounded-lg animate-pulse" />
            <div className="h-12 bg-[#F1F5F9] rounded-lg animate-pulse" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                  <th className="py-2 text-left font-semibold">Company</th>
                  <th className="py-2 text-left font-semibold">Plan</th>
                  <th className="py-2 text-right font-semibold">Users / Regions</th>
                  <th className="py-2 text-right font-semibold">Storage</th>
                  <th className="py-2 text-right font-semibold">Monthly Revenue</th>
                  <th className="py-2 text-right font-semibold">Status &amp; Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {companies.map((row) => {
                  const c = row.company;
                  const isViewing = c.id === activeCompanyId;
                  return (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#10233F]">{c.name}</p>
                        <p className="text-xs text-[#6B7C93]">
                          {c.industry} · {c.state}, {c.country} · Admin: {c.adminEmail} ·{' '}
                          <span className="font-medium text-[#33465E]">
                            {c.subscriptionPaid
                              ? `Paid (${c.billingCycle})`
                              : c.trialEndsAt && new Date(c.trialEndsAt).getTime() > Date.now()
                              ? `7-Day Trial (${Math.max(
                                  1,
                                  Math.ceil(
                                    (new Date(c.trialEndsAt).getTime() - Date.now()) /
                                      (86400 * 1000)
                                  )
                                )}d left)`
                              : c.trialUsed
                              ? 'Trial Ended'
                              : 'Unpaid'}
                          </span>
                        </p>
                      </td>
                      <td className="py-3">
                        <select
                          aria-label={`Plan for ${c.name}`}
                          value={c.plan}
                          onChange={(e) =>
                            handleUpdateCompany(c.id, { plan: e.target.value as SubscriptionPlan })
                          }
                          className="min-h-[34px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-md font-medium text-[#10233F]"
                        >
                          <option value="basic">{PLAN_SPECS.basic.name}</option>
                          <option value="professional">{PLAN_SPECS.professional.name}</option>
                          <option value="enterprise">{PLAN_SPECS.enterprise.name}</option>
                        </select>
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-xs text-[#33465E]">
                        {row.userCount} users · {row.regionCount} reg · {row.branchCount} br
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-xs text-[#5A6B82]">
                        {(c.storageUsedKb / 1024).toFixed(2)} MB
                      </td>
                      <td className="py-3 text-right">
                        <p className="font-mono tabular-nums font-semibold text-[#2E8B84]">
                          {fmtCrOrLakhs(row.monthlyAchievedLakhs)}
                        </p>
                        <p className="text-[11px] font-mono text-[#6B7C93]">
                          Lost: {fmtInrExact(row.lostAnnualInr)}
                        </p>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCompany(c.id, {
                                status: c.status === 'active' ? 'suspended' : 'active',
                              })
                            }
                            className={`min-h-[32px] px-2.5 text-xs font-medium rounded-md border cursor-pointer ${
                              c.status === 'active'
                                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                            }`}
                          >
                            {c.status === 'active' ? 'Active' : 'Suspended'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onSwitchCompany(c.id)}
                            disabled={isViewing}
                            className={`min-h-[32px] px-3 text-xs font-semibold rounded-md flex items-center gap-1 cursor-pointer ${
                              isViewing
                                ? 'bg-[#EBF4F3] text-[#0F766E] border border-[#99F6E4]'
                                : 'bg-[#10233F] text-white hover:bg-[#19355E]'
                            }`}
                          >
                            <span>{isViewing ? 'Viewing' : 'Inspect'}</span>
                            {!isViewing && <ArrowRight className="w-3 h-3" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
