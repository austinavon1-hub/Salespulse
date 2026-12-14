import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  History,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  Lock,
  MapPin,
  Receipt,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  BillingCycle,
  BranchRecord,
  DepartmentRecord,
  DesignationRecord,
  RegionRecord,
  Role,
  SalesAppState,
  SubscriptionPaymentRecord,
  SubscriptionPlan,
  TeamRecord,
  UserAccount,
} from '../types/sales';
import { fmtInrExact, PLAN_SPECS, roleLabel } from '../utils/formatters';

interface AdminManagementViewProps {
  state: SalesAppState;
  currentUser: UserAccount;
  onCreateRegionAndBranch: (region: RegionRecord, branch: BranchRecord) => void;
  onCreateBranch: (branch: BranchRecord) => void;
  onCreateDepartment: (dept: DepartmentRecord) => void;
  onCreateDesignation: (desig: DesignationRecord) => void;
  onCreateTeam: (team: TeamRecord) => void;
  onCreateUser: (user: UserAccount & { initialPassword?: string }) => void;
  onResetUserPassword: (userId: string, newPassword: string) => void;
  onToggleUserActive: (userId: string) => void;
  onUpdateCompanySettings: (patch: {
    name?: string;
    plan?: SubscriptionPlan;
    logoUrl?: string;
    notifyEmail?: boolean;
    notifyWhatsapp?: boolean;
    notifySms?: boolean;
    rotateInvite?: boolean;
  }) => Promise<void>;
  onStartTrial: (payload: { plan: SubscriptionPlan; billingCycle: BillingCycle }) => Promise<void>;
  onPaySubscription: (payload: {
    plan: SubscriptionPlan;
    billingCycle: BillingCycle;
    paymentMethod: 'UPI' | 'Card' | 'NetBanking';
    paymentDetails: {
      upiId?: string;
      cardLast4?: string;
      cardHolder?: string;
      bankName?: string;
    };
  }) => Promise<{ payment: SubscriptionPaymentRecord }>;
  initialSubTab?: 'org' | 'users' | 'plan' | 'audit';
}

type AdminSubTab = 'org' | 'users' | 'plan' | 'audit';

export const AdminManagementView: React.FC<AdminManagementViewProps> = ({
  state,
  currentUser,
  onCreateRegionAndBranch,
  onCreateBranch,
  onCreateDepartment,
  onCreateDesignation,
  onCreateTeam,
  onCreateUser,
  onResetUserPassword,
  onToggleUserActive,
  onUpdateCompanySettings,
  onStartTrial,
  onPaySubscription,
  initialSubTab,
}) => {
  const isCompanyAdmin = currentUser.role === 'super_admin' || currentUser.role === 'company_admin';
  const [subTab, setSubTab] = useState<AdminSubTab>(
    isCompanyAdmin ? initialSubTab || 'org' : 'audit'
  );
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (initialSubTab && isCompanyAdmin) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, isCompanyAdmin]);

  // Region & Branch state
  const [regionName, setRegionName] = useState('');
  const [regionCode, setRegionCode] = useState('');
  const [initialBranchName, setInitialBranchName] = useState('');
  const [branchRegionId, setBranchRegionId] = useState(state.regions[0]?.id || '');
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('');

  // Department, Designation, Team state
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [desigTitle, setDesigTitle] = useState('');
  const [desigLevel, setDesigLevel] = useState('L2');
  const [teamName, setTeamName] = useState('');
  const [teamDeptId, setTeamDeptId] = useState(state.departments[0]?.id || '');
  const [teamRegionId, setTeamRegionId] = useState(state.regions[0]?.id || '');
  const [teamBranchId, setTeamBranchId] = useState(state.branches[0]?.id || '');
  const [teamLead, setTeamLead] = useState('');

  // User provisioning state
  const [employeeId, setEmployeeId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [initialPassword, setInitialPassword] = useState('');
  const [designation, setDesignation] = useState(
    state.designations[0]?.title || 'Regional Manager'
  );
  const [role, setRole] = useState<Role>('regional_head');
  const [assignRegionId, setAssignRegionId] = useState(state.regions[0]?.id || '');
  const [assignBranchId, setAssignBranchId] = useState(state.branches[0]?.id || '');
  const [resetTargetUser, setResetTargetUser] = useState<UserAccount | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');

  const company = state.company;
  const companyId = company?.id || 'comp-meridian';
  const currentPlan = company?.plan || 'professional';
  const currentCycle: BillingCycle = company?.billingCycle || 'monthly';
  const isPaidActive = Boolean(
    company?.subscriptionPaid &&
      (!company.subscriptionExpiresAt ||
        new Date(company.subscriptionExpiresAt).getTime() > Date.now())
  );
  const trialEndsMs = company?.trialEndsAt ? new Date(company.trialEndsAt).getTime() : 0;
  const isTrialActive = Boolean(!isPaidActive && trialEndsMs > Date.now());
  const trialDaysLeft = isTrialActive
    ? Math.max(1, Math.ceil((trialEndsMs - Date.now()) / (86400 * 1000)))
    : 0;
  const isTrialExpired = Boolean(!isPaidActive && company?.trialUsed && !isTrialActive);
  const canUseTrial = Boolean(!isPaidActive && !company?.trialUsed);
  const isSubscriptionActive = isPaidActive || isTrialActive;
  const userMax = currentPlan === 'basic' ? 10 : currentPlan === 'professional' ? 100 : null;
  const regionMax = currentPlan === 'basic' ? 5 : null;

  // Subscription Billing & Checkout state
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(currentCycle);
  const [checkoutPlan, setCheckoutPlan] = useState<SubscriptionPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card' | 'NetBanking'>('UPI');
  const [upiId, setUpiId] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [bankName, setBankName] = useState('HDFC Bank Corporate');
  const [paying, setPaying] = useState(false);
  const [startingTrialPlan, setStartingTrialPlan] = useState<SubscriptionPlan | null>(null);
  const checkoutSectionRef = useRef<HTMLDivElement | null>(null);

  // Company Branding (Name & Logo) state
  const [brandName, setBrandName] = useState(company?.name || '');
  const [brandLogoUrl, setBrandLogoUrl] = useState(company?.logoUrl || '');
  const [savingBrand, setSavingBrand] = useState(false);

  useEffect(() => {
    setBrandName(company?.name || '');
    setBrandLogoUrl(company?.logoUrl || '');
    if (company?.billingCycle) {
      setBillingCycle(company.billingCycle);
    }
  }, [company?.id, company?.name, company?.logoUrl, company?.billingCycle]);

  const inviteUrl = company
    ? `${window.location.origin}/?register=${company.inviteToken}`
    : `${window.location.origin}/?register=meridian-fy26-join`;

  const notify = (msg: string) => {
    setAdminError(null);
    setAdminMessage(msg);
    setTimeout(() => setAdminMessage(null), 4000);
  };

  const notifyError = (msg: string) => {
    setAdminMessage(null);
    setAdminError(msg);
  };

  const handleBrandLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      notifyError('Logo image must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBrandLogoUrl(reader.result);
        setAdminError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = brandName.trim();
    if (cleanName.length < 2) {
      notifyError('Company name must be at least 2 characters.');
      return;
    }
    setSavingBrand(true);
    setAdminError(null);
    try {
      await onUpdateCompanySettings({
        name: cleanName,
        logoUrl: brandLogoUrl.trim(),
      });
      notify(`Updated company branding for "${cleanName}".`);
    } catch (err: unknown) {
      notifyError(err instanceof Error ? err.message : 'Unable to save branding.');
    } finally {
      setSavingBrand(false);
    }
  };

  const handleOpenCheckout = (plan: SubscriptionPlan) => {
    setCheckoutPlan(plan);
    setAdminError(null);
    setTimeout(() => {
      checkoutSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleActivateTrial = async (plan: SubscriptionPlan) => {
    setStartingTrialPlan(plan);
    setAdminError(null);
    try {
      await onStartTrial({ plan, billingCycle });
      notify(
        `7-day free trial activated on ${PLAN_SPECS[plan].name}! Company Name & Logo customization is now unlocked.`
      );
    } catch (err: unknown) {
      notifyError(err instanceof Error ? err.message : 'Unable to start 7-day free trial.');
    } finally {
      setStartingTrialPlan(null);
    }
  };

  const handleCompletePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setPaying(true);
    setAdminError(null);
    try {
      const cleanCardDigits = cardNumber.replace(/\D/g, '');
      const { payment } = await onPaySubscription({
        plan: checkoutPlan,
        billingCycle,
        paymentMethod,
        paymentDetails:
          paymentMethod === 'UPI'
            ? { upiId }
            : paymentMethod === 'Card'
            ? {
                cardHolder,
                cardLast4: cleanCardDigits.slice(-4),
              }
            : { bankName },
      });
      setCheckoutPlan(null);
      setUpiId('');
      setCardHolder('');
      setCardNumber('');
      notify(
        `Payment confirmed (${payment.transactionRef})! Company Name & Logo customization is now unlocked.`
      );
    } catch (err: unknown) {
      notifyError(err instanceof Error ? err.message : 'Payment could not be processed.');
    } finally {
      setPaying(false);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      notify('Copy the registration URL directly from the box.');
    }
  };

  const handleCreateRegion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regionName.trim()) return;
    const regId = `reg-${Date.now()}`;
    const reg: RegionRecord = {
      id: regId,
      name: regionName.trim(),
      code: (regionCode.trim() || regionName.slice(0, 2)).toUpperCase(),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const bName = initialBranchName.trim() || `${regionName.trim()} Hub`;
    const branch: BranchRecord = {
      id: `br-${Date.now()}`,
      name: bName,
      regionId: regId,
      city: bName,
    };
    onCreateRegionAndBranch(reg, branch);
    setRegionName('');
    setRegionCode('');
    setInitialBranchName('');
    notify(`Created ${reg.name} Region with branch ${bName}.`);
  };

  const handleAddBranch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim() || !branchRegionId) return;
    const branch: BranchRecord = {
      id: `br-${Date.now()}`,
      name: branchName.trim(),
      regionId: branchRegionId,
      city: branchCity.trim() || branchName.trim(),
    };
    onCreateBranch(branch);
    setBranchName('');
    setBranchCity('');
    notify(`Added branch ${branch.name}.`);
  };

  const handleAddDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    onCreateDepartment({
      id: `dept-${Date.now()}`,
      companyId,
      name: deptName.trim(),
      code: (deptCode.trim() || deptName.slice(0, 3)).toUpperCase(),
      createdAt: new Date().toISOString().slice(0, 10),
    });
    setDeptName('');
    setDeptCode('');
    notify('Department added.');
  };

  const handleAddDesignation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desigTitle.trim()) return;
    onCreateDesignation({
      id: `desig-${Date.now()}`,
      companyId,
      title: desigTitle.trim(),
      level: desigLevel.trim() || 'L2',
      createdAt: new Date().toISOString().slice(0, 10),
    });
    setDesigTitle('');
    notify('Designation added.');
  };

  const handleAddTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    onCreateTeam({
      id: `team-${Date.now()}`,
      companyId,
      name: teamName.trim(),
      departmentId: teamDeptId,
      regionId: teamRegionId,
      branchId: teamBranchId,
      leadName: teamLead.trim() || currentUser.fullName,
      createdAt: new Date().toISOString().slice(0, 10),
    });
    setTeamName('');
    setTeamLead('');
    notify('Sales team created.');
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) return;
    const cleanEmail = email.trim().toLowerCase();
    const isAdminLevel = role === 'company_admin' || role === 'super_admin';
    onCreateUser({
      id: `u-${Date.now()}`,
      employeeId: employeeId.trim() || `EMP-${Math.floor(100 + Math.random() * 900)}`,
      username: cleanEmail.split('@')[0],
      password: '',
      initialPassword: initialPassword.trim() || undefined,
      fullName: fullName.trim(),
      designation: designation.trim() || 'Sales Executive',
      role,
      regionId: isAdminLevel ? 'ALL' : assignRegionId,
      branchId: role === 'branch_user' ? assignBranchId : 'ALL',
      email: cleanEmail,
      phone: phone.trim(),
      active: true,
    });
    setEmployeeId('');
    setFullName('');
    setEmail('');
    setInitialPassword('');
    notify(`Provisioned ${fullName.trim()} (${cleanEmail}).`);
  };

  const handleResetPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser || resetPwdValue.length < 6) return;
    onResetUserPassword(resetTargetUser.id, resetPwdValue);
    notify(`Password reset for ${resetTargetUser.fullName}.`);
    setResetTargetUser(null);
    setResetPwdValue('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#10233F] tracking-tight">
            {isCompanyAdmin ? 'Company Admin & Organization Portal' : 'Operational Audit Log'}
          </h1>
          <p className="text-sm text-[#5A6B82] mt-0.5">
            {isCompanyAdmin
              ? `${company?.name || 'Workspace'} · Manage regions, departments, branches, teams, employee onboarding links, and plan limits.`
              : 'Company-scoped operational activity trail.'}
          </p>
        </div>

        {isCompanyAdmin && (
          <div className="inline-flex bg-white border border-[#DDE3EC] p-1 rounded-lg gap-1 self-start">
            {(
              [
                { id: 'org', label: 'Organization' },
                { id: 'users', label: 'Users & Link' },
                { id: 'plan', label: 'Billing & Branding' },
                { id: 'audit', label: 'Audit Log' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[36px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                  subTab === t.id
                    ? 'bg-[#10233F] text-white'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {adminMessage && (
        <div className="bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs px-4 py-2.5 rounded-lg">
          {adminMessage}
        </div>
      )}

      {adminError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs px-4 py-2.5 rounded-lg">
          {adminError}
        </div>
      )}

      {/* SUBTAB 1: ORGANIZATION STRUCTURE */}
      {isCompanyAdmin && subTab === 'org' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Create Region */}
            <form
              onSubmit={handleCreateRegion}
              className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-sm font-semibold text-[#10233F]">
                  Create Region ({state.regions.length}
                  {regionMax ? ` / ${regionMax}` : ''})
                </h2>
                <MapPin className="w-4 h-4 text-[#2E8B84]" />
              </div>
              <input
                type="text"
                required
                value={regionName}
                onChange={(e) => setRegionName(e.target.value)}
                placeholder="Region Name (e.g. Central) *"
                className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={4}
                  value={regionCode}
                  onChange={(e) => setRegionCode(e.target.value)}
                  placeholder="Code (CR)"
                  className="min-h-[40px] px-3 font-mono uppercase text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  value={initialBranchName}
                  onChange={(e) => setInitialBranchName(e.target.value)}
                  placeholder="Primary Branch"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Add Region &amp; Hub
              </button>
            </form>

            {/* Create Branch */}
            <form
              onSubmit={handleAddBranch}
              className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-sm font-semibold text-[#10233F]">
                  Create Branch ({state.branches.length})
                </h2>
                <Building2 className="w-4 h-4 text-[#2E8B84]" />
              </div>
              <select
                value={branchRegionId}
                onChange={(e) => setBranchRegionId(e.target.value)}
                className="w-full min-h-[40px] px-2.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              >
                {state.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder="Branch Name *"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  value={branchCity}
                  onChange={(e) => setBranchCity(e.target.value)}
                  placeholder="City"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Add Branch to Region
              </button>
            </form>

            {/* Create Department */}
            <form
              onSubmit={handleAddDepartment}
              className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-sm font-semibold text-[#10233F]">
                  Create Department ({state.departments.length})
                </h2>
                <Layers className="w-4 h-4 text-[#2E8B84]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="Department Name *"
                  className="col-span-2 min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  maxLength={4}
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  placeholder="Code"
                  className="min-h-[40px] px-2.5 font-mono uppercase text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="text-xs text-[#6B7C93] min-h-[38px]">
                {state.departments.map((d) => d.name).join(' · ') || 'No departments created yet.'}
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] bg-[#2E8B84] hover:bg-[#25736D] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Add Department
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Designations */}
            <form
              onSubmit={handleAddDesignation}
              className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-sm font-semibold text-[#10233F]">
                  Designations ({state.designations.length})
                </h2>
                <Briefcase className="w-4 h-4 text-[#2E8B84]" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={desigTitle}
                  onChange={(e) => setDesigTitle(e.target.value)}
                  placeholder="Title (e.g. Area Sales Manager) *"
                  className="col-span-2 min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  value={desigLevel}
                  onChange={(e) => setDesigLevel(e.target.value)}
                  placeholder="Level (L2)"
                  className="min-h-[40px] px-3 font-mono text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[40px] bg-[#10233F] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Add Designation
              </button>
              <div className="divide-y divide-[#EEF2F6] text-xs pt-1">
                {state.designations.map((d) => (
                  <div key={d.id} className="py-1.5 flex items-center justify-between">
                    <span className="font-medium text-[#10233F]">{d.title}</span>
                    <span className="font-mono text-[#6B7C93]">{d.level}</span>
                  </div>
                ))}
              </div>
            </form>

            {/* Teams */}
            <form
              onSubmit={handleAddTeam}
              className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-sm font-semibold text-[#10233F]">
                  Sales Teams ({state.teams.length})
                </h2>
                <Users className="w-4 h-4 text-[#2E8B84]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Team Name *"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  value={teamLead}
                  onChange={(e) => setTeamLead(e.target.value)}
                  placeholder="Team Lead Name"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <select
                  value={teamDeptId}
                  onChange={(e) => setTeamDeptId(e.target.value)}
                  className="min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  <option value="">Department (Optional)</option>
                  {state.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={teamBranchId}
                  onChange={(e) => {
                    const brId = e.target.value;
                    setTeamBranchId(brId);
                    const br = state.branches.find((b) => b.id === brId);
                    if (br) setTeamRegionId(br.regionId);
                  }}
                  className="min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  {state.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      Branch: {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full min-h-[40px] bg-[#10233F] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Create Team
              </button>
              <div className="divide-y divide-[#EEF2F6] text-xs pt-1">
                {state.teams.map((t) => (
                  <div key={t.id} className="py-1.5 flex items-center justify-between">
                    <span className="font-medium text-[#10233F]">{t.name}</span>
                    <span className="text-[#6B7C93]">Lead: {t.leadName}</span>
                  </div>
                ))}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUBTAB 2: USERS & SHAREABLE EMPLOYEE LINK */}
      {isCompanyAdmin && subTab === 'users' && (
        <div className="space-y-6">
          {/* Employee Self-Registration Link Card */}
          <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#10233F]">
                <Link2 className="w-4 h-4 text-[#2E8B84]" />
                <h2 className="text-sm font-semibold">
                  Option 2 · Shareable Employee Self-Registration Link
                </h2>
              </div>
              <p className="text-xs text-[#5A6B82]">
                Employees open this link, choose their Region, Branch &amp; Designation, and
                activate via Mobile OTP.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                aria-label="Employee registration invite link"
                className="min-w-[260px] sm:min-w-[340px] min-h-[40px] px-3 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F]"
              />
              <button
                type="button"
                onClick={handleCopyInvite}
                className="min-h-[40px] px-3.5 bg-[#10233F] text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#5EEAD4]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateCompanySettings({ rotateInvite: true });
                  notify('Generated a fresh employee registration link.');
                }}
                className="min-h-[40px] px-3 bg-white border border-[#CBD5E1] text-xs font-medium text-[#33465E] rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rotate</span>
              </button>
            </div>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Option 1: Manual User Provisioning */}
            <form
              onSubmit={handleCreateUser}
              className="xl:col-span-5 bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#EEF2F6]">
                <h2 className="text-sm font-semibold text-[#10233F]">
                  Option 1 · Add User Manually ({state.users.length}
                  {userMax ? ` / ${userMax}` : ''})
                </h2>
                <UserPlus className="w-4 h-4 text-[#2E8B84]" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  placeholder="Employee ID (EMP-105)"
                  className="min-h-[40px] px-3 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name *"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Work Email *"
                  className="min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mobile (+91...)"
                  className="min-h-[40px] px-3 font-mono text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className="min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                >
                  <option value="regional_head">Regional Manager</option>
                  <option value="branch_user">Employee / Field Rep</option>
                  <option value="company_admin">Company Admin</option>
                </select>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Designation"
                  className="min-h-[40px] px-2.5 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                />
              </div>

              {role !== 'company_admin' && role !== 'super_admin' && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={assignRegionId}
                    onChange={(e) => setAssignRegionId(e.target.value)}
                    className="min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                  >
                    {state.regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  {role === 'branch_user' && (
                    <select
                      value={assignBranchId}
                      onChange={(e) => setAssignBranchId(e.target.value)}
                      className="min-h-[40px] px-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      {state.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <input
                type="password"
                value={initialPassword}
                onChange={(e) => setInitialPassword(e.target.value)}
                placeholder="Initial Login Password (optional for Google SSO)"
                className="w-full min-h-[40px] px-3 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
              />

              <button
                type="submit"
                className="w-full min-h-[42px] bg-[#2E8B84] hover:bg-[#25736D] text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Create User Account
              </button>
            </form>

            {/* User Directory + Reset Password */}
            <section className="xl:col-span-7 bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#2E8B84]" />
                  <h2 className="text-base font-semibold text-[#10233F]">
                    Company Users Directory ({state.users.length})
                  </h2>
                </div>
              </div>

              {resetTargetUser && (
                <form
                  onSubmit={handleResetPasswordSubmit}
                  className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-3 flex flex-wrap items-center gap-2"
                >
                  <span className="text-xs font-medium text-[#92400E]">
                    Reset password for {resetTargetUser.fullName}:
                  </span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={resetPwdValue}
                    onChange={(e) => setResetPwdValue(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    className="flex-1 min-w-[160px] min-h-[34px] px-2.5 text-xs bg-white border border-[#FCD34D] rounded-md"
                  />
                  <button
                    type="submit"
                    className="min-h-[34px] px-3 bg-[#10233F] text-white text-xs font-medium rounded-md cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetTargetUser(null)}
                    className="min-h-[34px] px-2 text-xs text-[#5A6B82] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse min-w-[540px]">
                  <thead>
                    <tr className="border-b border-[#DDE3EC] text-xs text-[#5A6B82] uppercase">
                      <th className="py-2 text-left font-semibold">Employee</th>
                      <th className="py-2 text-left font-semibold">Role &amp; Scope</th>
                      <th className="py-2 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {state.users.map((u) => {
                      const regName =
                        u.regionId === 'ALL'
                          ? 'All Regions'
                          : state.regions.find((r) => r.id === u.regionId)?.name || 'Region';
                      const brName =
                        u.branchId === 'ALL'
                          ? 'All Branches'
                          : state.branches.find((b) => b.id === u.branchId)?.name || 'Branch';
                      return (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-2">
                            <p className="font-medium text-[#10233F]">
                              {u.fullName}{' '}
                              {u.employeeId && (
                                <span className="font-mono text-[11px] text-[#6B7C93]">
                                  ({u.employeeId})
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[#6B7C93] font-mono">
                              {u.email} {u.phone ? `· ${u.phone}` : ''}
                            </p>
                          </td>
                          <td className="py-2.5 text-xs text-[#33465E]">
                            <p className="font-medium text-[#10233F]">{roleLabel(u.role)}</p>
                            <p className="text-[#6B7C93]">
                              {regName} · {brName}
                            </p>
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTargetUser(u);
                                  setResetPwdValue('');
                                }}
                                title="Reset user password"
                                className="min-h-[32px] px-2.5 text-xs font-medium rounded-md border border-[#CBD5E1] text-[#33465E] hover:bg-[#F8FAFC] flex items-center gap-1 cursor-pointer"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Reset</span>
                              </button>
                              {u.id !== currentUser.id && (
                                <button
                                  type="button"
                                  onClick={() => onToggleUserActive(u.id)}
                                  className={`min-h-[32px] px-2.5 text-xs font-medium rounded-md border cursor-pointer ${
                                    u.active
                                      ? 'border-[#BBF7D0] text-[#15803D] bg-[#F0FDF4]'
                                      : 'border-[#FECACA] text-[#B91C1C] bg-[#FEF2F2]'
                                  }`}
                                >
                                  {u.active ? 'Active' : 'Suspended'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SUBTAB 3: SUBSCRIPTION PAYMENT (MONTHLY/YEARLY), COMPANY BRANDING & CHANNELS */}
      {isCompanyAdmin && subTab === 'plan' && (
        <div className="space-y-6">
          {/* Subscription Status Banner */}
          <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {isSubscriptionActive ? (
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                ) : (
                  <Lock className="w-4 h-4 text-[#D97706]" />
                )}
                <h2 className="text-base font-semibold text-[#10233F]">
                  {isPaidActive
                    ? `${PLAN_SPECS[currentPlan].name} Active (${currentCycle === 'yearly' ? 'Yearly' : 'Monthly'})`
                    : isTrialActive
                    ? `7-Day Free Trial Active · ${PLAN_SPECS[currentPlan].name} (${trialDaysLeft} day${trialDaysLeft === 1 ? '' : 's'} left)`
                    : isTrialExpired
                    ? '7-Day Free Trial Ended — Subscription Payment Required'
                    : 'Start a 7-Day Free Trial or Subscribe Monthly / Yearly'}
                </h2>
              </div>
              <p className="text-xs text-[#5A6B82]">
                {isPaidActive
                  ? `Company Name & Logo customization unlocked${
                      company?.subscriptionExpiresAt
                        ? ` · Valid until ${new Date(company.subscriptionExpiresAt).toLocaleDateString('en-IN')}`
                        : ''
                    }${company?.lastPaymentRef ? ` · Last Ref ${company.lastPaymentRef}` : ''}`
                  : isTrialActive
                  ? `Full ${PLAN_SPECS[currentPlan].name} access & Company Branding unlocked until ${new Date(
                      trialEndsMs
                    ).toLocaleDateString('en-IN')}. Complete Monthly or Yearly payment anytime to continue.`
                  : isTrialExpired
                  ? 'Your 7-day free trial has ended. Choose a Monthly or Yearly plan below and complete payment to continue editing your company name and logo.'
                  : 'All newly registered companies can activate a 7-day free trial (₹0) on any plan or pay Monthly / Yearly directly.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
              {canUseTrial && (
                <button
                  type="button"
                  disabled={startingTrialPlan !== null}
                  onClick={() => handleActivateTrial(currentPlan)}
                  className="min-h-[36px] px-3.5 bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-60 text-[#0B1B30] text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {startingTrialPlan === currentPlan
                    ? 'Activating Trial...'
                    : `Start 7-Day Free Trial (${PLAN_SPECS[currentPlan].name})`}
                </button>
              )}

              <div
                role="group"
                aria-label="Subscription billing cycle"
                className="inline-flex items-center border border-[#DDE3EC] rounded-lg p-1 bg-[#F8FAFC]"
              >
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    billingCycle === 'monthly'
                      ? 'bg-[#10233F] text-white'
                      : 'text-[#5A6B82] hover:text-[#10233F]'
                  }`}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    billingCycle === 'yearly'
                      ? 'bg-[#10233F] text-white'
                      : 'text-[#5A6B82] hover:text-[#10233F]'
                  }`}
                >
                  Yearly Billing (2 Months Free)
                </button>
              </div>
            </div>
          </section>

          {/* Monthly & Yearly Plan Tier Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(['basic', 'professional', 'enterprise'] as SubscriptionPlan[]).map((p) => {
              const spec = PLAN_SPECS[p];
              const isCurrentPaid = currentPlan === p && isPaidActive;
              const isCurrentTrial = currentPlan === p && isTrialActive;
              const isSelectedForCheckout = checkoutPlan === p;
              const chargeAmount =
                billingCycle === 'yearly' ? spec.yearlyPriceInr : spec.monthlyPriceInr;
              const monthlyEquivalent = Math.round(spec.yearlyPriceInr / 12);
              const annualSavings = spec.monthlyPriceInr * 12 - spec.yearlyPriceInr;

              return (
                <div
                  key={p}
                  className={`bg-white rounded-xl p-5 border flex flex-col justify-between space-y-4 ${
                    isSelectedForCheckout
                      ? 'border-[#10233F]'
                      : isCurrentPaid || isCurrentTrial
                      ? 'border-[#2E8B84]'
                      : 'border-[#DDE3EC]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-[#10233F]">{spec.name}</h3>
                      {isCurrentPaid ? (
                        <span className="text-xs font-semibold text-[#2E8B84]">
                          Active ({currentCycle === 'yearly' ? 'Yearly' : 'Monthly'})
                        </span>
                      ) : isCurrentTrial ? (
                        <span className="text-xs font-semibold text-[#0F766E]">
                          7-Day Trial ({trialDaysLeft}d left)
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-[#6B7C93] mt-0.5">{spec.audience}</p>
                    <div className="mt-3">
                      <p className="font-mono tabular-nums text-xl font-bold text-[#10233F]">
                        {fmtInrExact(chargeAmount)}
                        <span className="text-xs font-normal text-[#5A6B82]">
                          {' '}
                          / {billingCycle === 'yearly' ? 'year' : 'month'}
                        </span>
                      </p>
                      <p className="text-[11px] font-mono text-[#2E8B84] mt-0.5">
                        {billingCycle === 'yearly'
                          ? `${fmtInrExact(monthlyEquivalent)}/mo effective · Save ${fmtInrExact(annualSavings)}/yr`
                          : `Or ${fmtInrExact(spec.yearlyPriceInr)}/yr (2 months free)`}
                      </p>
                    </div>
                    <p className="text-xs font-mono text-[#33465E] mt-2">
                      {spec.usersLimit} · {spec.regionsLimit}
                    </p>
                    <ul className="mt-3 space-y-1.5 text-xs text-[#33465E]">
                      {spec.highlights.map((h) => (
                        <li key={h}>· {h}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    {canUseTrial && (
                      <button
                        type="button"
                        disabled={startingTrialPlan !== null}
                        onClick={() => handleActivateTrial(p)}
                        className="w-full min-h-[40px] bg-[#EBF4F3] hover:bg-[#D7ECEA] border border-[#99F6E4] disabled:opacity-60 text-[#0F766E] text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                      >
                        {startingTrialPlan === p ? 'Starting 7-Day Trial...' : 'Try Free for 7 Days (₹0)'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenCheckout(p)}
                      className={`w-full min-h-[42px] text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                        isSelectedForCheckout
                          ? 'bg-[#2E8B84] text-[#0B1B30]'
                          : isCurrentPaid
                          ? 'bg-[#EBF4F3] hover:bg-[#D7ECEA] text-[#0F766E]'
                          : 'bg-[#10233F] hover:bg-[#19355E] text-white'
                      }`}
                    >
                      {isCurrentPaid
                        ? billingCycle !== currentCycle
                          ? `Switch to ${billingCycle === 'yearly' ? 'Yearly' : 'Monthly'} & Pay`
                          : 'Renew / Extend Subscription'
                        : `Pay ${fmtInrExact(chargeAmount)} (${billingCycle === 'yearly' ? 'Yearly' : 'Monthly'})`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Subscription Checkout Panel */}
          {checkoutPlan && (
            <section
              ref={checkoutSectionRef}
              aria-label="Subscription Payment Checkout"
              className="bg-white border border-[#10233F] rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#EEF2F6]">
                <div>
                  <h2 className="text-base font-semibold text-[#10233F]">
                    Complete Subscription Payment · {PLAN_SPECS[checkoutPlan].name}
                  </h2>
                  <p className="text-xs text-[#5A6B82]">
                    {billingCycle === 'yearly' ? 'Annual (365 days)' : 'Monthly (30 days)'} billing
                    cycle · Unlocks Company Name &amp; Logo customization immediately
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[11px] text-[#5A6B82]">Total Payable</p>
                  <p className="font-mono tabular-nums text-xl font-bold text-[#10233F]">
                    {fmtInrExact(
                      billingCycle === 'yearly'
                        ? PLAN_SPECS[checkoutPlan].yearlyPriceInr
                        : PLAN_SPECS[checkoutPlan].monthlyPriceInr
                    )}
                  </p>
                </div>
              </div>

              <form onSubmit={handleCompletePayment} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#33465E] mb-1.5">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['UPI', 'Card', 'NetBanking'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg border cursor-pointer ${
                          paymentMethod === m
                            ? 'border-[#2E8B84] bg-[#F0FDFA] text-[#0F766E]'
                            : 'border-[#DDE3EC] bg-[#F8FAFC] text-[#33465E] hover:border-[#94A3B8]'
                        }`}
                      >
                        {m === 'Card' ? 'Credit / Debit Card' : m}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethod === 'UPI' && (
                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Corporate / Business UPI ID *
                    </label>
                    <input
                      type="text"
                      required
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="accounts@okicici"
                      className="w-full sm:max-w-md min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                )}

                {paymentMethod === 'Card' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Cardholder Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="Vikramaditya Rao"
                        className="w-full min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#33465E] mb-1">
                        Card Number (16 digits or last 4) *
                      </label>
                      <input
                        type="text"
                        required
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="4532 •••• •••• 8842"
                        className="w-full min-h-[42px] px-3 text-sm font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  </div>
                )}

                {paymentMethod === 'NetBanking' && (
                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Select Corporate Bank *
                    </label>
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full sm:max-w-md min-h-[42px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    >
                      <option value="HDFC Bank Corporate">HDFC Bank Corporate</option>
                      <option value="ICICI Bank CIB">ICICI Bank Corporate</option>
                      <option value="State Bank of India">State Bank of India</option>
                      <option value="Axis Bank Corporate">Axis Bank Corporate</option>
                      <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
                    </select>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EEF2F6]">
                  <button
                    type="button"
                    onClick={() => setCheckoutPlan(null)}
                    className="min-h-[40px] px-4 border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#33465E] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={paying}
                    className="min-h-[40px] px-5 bg-[#10233F] hover:bg-[#19355E] disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {paying
                        ? 'Processing Payment...'
                        : `Pay ${fmtInrExact(
                            billingCycle === 'yearly'
                              ? PLAN_SPECS[checkoutPlan].yearlyPriceInr
                              : PLAN_SPECS[checkoutPlan].monthlyPriceInr
                          )} & Unlock Branding`}
                    </span>
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Company Name & Logo Branding + Notification Channels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Company Name & Logo Customization Card */}
            <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#2E8B84]" />
                  <h2 className="text-base font-semibold text-[#10233F]">
                    Company Name &amp; Logo Branding
                  </h2>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    isSubscriptionActive ? 'text-[#15803D]' : 'text-[#B45309]'
                  }`}
                >
                  {isPaidActive
                    ? 'Unlocked'
                    : isTrialActive
                    ? 'Unlocked (7-Day Trial)'
                    : isTrialExpired
                    ? 'Trial Ended'
                    : 'Trial or Payment Required'}
                </span>
              </div>

              {/* Live Brand Preview */}
              <div className="p-3.5 bg-[#10233F] text-white rounded-lg flex items-center gap-3">
                {brandLogoUrl ? (
                  <img
                    src={brandLogoUrl}
                    alt={brandName || 'Company Logo'}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover bg-white shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-[#2E8B84] flex items-center justify-center text-[#0B1B30] font-bold shrink-0">
                    {(brandName || 'CO')
                      .split(' ')
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {brandName.trim() || company?.name || 'Your Company Name'}
                  </p>
                  <p className="text-[11px] text-[#9FB3CC] font-mono">
                    Sidebar &amp; Workspace Header Preview
                  </p>
                </div>
              </div>

              {!isSubscriptionActive ? (
                <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-4 space-y-3">
                  <p className="text-xs text-[#92400E] leading-relaxed">
                    {isTrialExpired ? (
                      <>
                        Your 7-day free trial has ended. Pay for a{' '}
                        <span className="font-semibold">Monthly</span> or{' '}
                        <span className="font-semibold">Yearly</span> subscription plan above to
                        continue updating your <span className="font-semibold">Company Name</span>{' '}
                        and <span className="font-semibold">Company Logo</span>.
                      </>
                    ) : (
                      <>
                        Your organization workspace is registered. Activate your{' '}
                        <span className="font-semibold">7-Day Free Trial</span> or pay a{' '}
                        <span className="font-semibold">Monthly</span> /{' '}
                        <span className="font-semibold">Yearly</span> subscription plan above to
                        change your <span className="font-semibold">Company Name</span> and upload
                        your <span className="font-semibold">Company Logo</span>.
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {canUseTrial && (
                      <button
                        type="button"
                        disabled={startingTrialPlan !== null}
                        onClick={() => handleActivateTrial(currentPlan)}
                        className="min-h-[40px] px-4 bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-60 text-[#0B1B30] text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                      >
                        <span>
                          {startingTrialPlan === currentPlan
                            ? 'Activating Trial...'
                            : 'Start 7-Day Free Trial (₹0)'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenCheckout(currentPlan)}
                      className="min-h-[40px] px-4 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Pay Subscription to Unlock Branding</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveBranding} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Company Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="Enter official company name"
                      className="w-full min-h-[40px] px-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Upload Company Logo (PNG, JPG, WEBP, GIF · max 1.5 MB)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="min-h-[38px] px-3 bg-[#F8FAFC] hover:bg-[#EDF1F5] border border-[#CBD5E1] rounded-lg text-xs font-medium text-[#10233F] inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#2E8B84]" />
                        <span>Choose Logo Image</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleBrandLogoUpload}
                          className="hidden"
                        />
                      </label>
                      {brandLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setBrandLogoUrl('')}
                          className="min-h-[38px] px-3 border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove Logo</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#33465E] mb-1">
                      Or HTTPS Logo Image URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={brandLogoUrl.startsWith('data:') ? '' : brandLogoUrl}
                      onChange={(e) => setBrandLogoUrl(e.target.value)}
                      placeholder="https://example.com/logo.png"
                      className="w-full min-h-[40px] px-3 text-xs font-mono bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingBrand}
                    className="w-full min-h-[42px] bg-[#10233F] hover:bg-[#19355E] disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {savingBrand ? 'Saving Company Branding...' : 'Save Company Name & Logo'}
                  </button>
                </form>
              )}
            </section>

            {/* Multi-Channel Alert Settings & Plan Quotas */}
            <div className="space-y-6">
              <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#10233F]">
                    Automated Notification Channels
                  </h2>
                  <CreditCard className="w-4 h-4 text-[#2E8B84]" />
                </div>
                <p className="text-xs text-[#5A6B82]">
                  Choose how Target Achieved, Below Target, Client Lost, Follow-up Due, and Pending
                  Collection alerts are delivered.
                </p>
                <div className="space-y-2.5 text-sm">
                  {[
                    {
                      key: 'notifyEmail' as const,
                      label: 'Email Notifications',
                      checked: company?.notifyEmail ?? true,
                    },
                    {
                      key: 'notifyWhatsapp' as const,
                      label: 'WhatsApp Business Alerts',
                      checked: company?.notifyWhatsapp ?? true,
                    },
                    {
                      key: 'notifySms' as const,
                      label: 'SMS Notifications',
                      checked: company?.notifySms ?? true,
                    },
                  ].map((ch) => (
                    <label
                      key={ch.key}
                      className="flex items-center justify-between p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg cursor-pointer"
                    >
                      <span className="font-medium text-[#10233F] text-xs">{ch.label}</span>
                      <input
                        type="checkbox"
                        checked={ch.checked}
                        onChange={(e) =>
                          onUpdateCompanySettings({ [ch.key]: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#2E8B84]"
                      />
                    </label>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3">
                <h2 className="text-base font-semibold text-[#10233F]">
                  Workspace Quotas &amp; API Access
                </h2>
                <div className="space-y-2 text-xs text-[#5A6B82]">
                  <div className="flex items-center justify-between py-1.5 border-b border-[#EEF2F6]">
                    <span>Users Allocation</span>
                    <span className="font-mono font-semibold text-[#10233F]">
                      {state.users.length} / {userMax ?? 'Unlimited'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-[#EEF2F6]">
                    <span>Regions Allocation</span>
                    <span className="font-mono font-semibold text-[#10233F]">
                      {state.regions.length} / {regionMax ?? 'Unlimited'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-[#EEF2F6]">
                    <span>Company Storage Used</span>
                    <span className="font-mono font-semibold text-[#10233F]">
                      {((company?.storageUsedKb || 256) / 1024).toFixed(2)} MB
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span>Enterprise API Integration Key</span>
                    <span className="font-mono font-semibold text-[#2E8B84]">
                      {currentPlan === 'enterprise' && isSubscriptionActive
                        ? company?.apiKeyPreview || 'mrd_live_enterprise'
                        : 'Enterprise Plan Required'}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Subscription Payment Receipts Ledger */}
          {state.subscriptionPayments && state.subscriptionPayments.length > 0 && (
            <section className="bg-white border border-[#DDE3EC] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#2E8B84]" />
                <h2 className="text-base font-semibold text-[#10233F]">
                  Subscription Payment Receipts
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[640px]">
                  <thead>
                    <tr className="border-b border-[#DDE3EC] text-[#5A6B82] uppercase tracking-wider">
                      <th className="py-2 text-left font-semibold">Date</th>
                      <th className="py-2 text-left font-semibold">Reference</th>
                      <th className="py-2 text-left font-semibold">Plan &amp; Cycle</th>
                      <th className="py-2 text-left font-semibold">Method</th>
                      <th className="py-2 text-left font-semibold">Valid Until</th>
                      <th className="py-2 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {state.subscriptionPayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-2.5 font-mono text-[#5A6B82]">
                          {new Date(pay.createdAt).toLocaleDateString('en-IN')}
                        </td>
                        <td className="py-2.5 font-mono font-medium text-[#10233F]">
                          {pay.transactionRef}
                        </td>
                        <td className="py-2.5 text-[#10233F]">
                          {PLAN_SPECS[pay.plan].name} ·{' '}
                          <span className="capitalize text-[#2E8B84] font-medium">
                            {pay.billingCycle}
                          </span>
                        </td>
                        <td className="py-2.5 text-[#5A6B82]">{pay.paymentMethod}</td>
                        <td className="py-2.5 font-mono text-[#5A6B82]">
                          {new Date(pay.periodEnd).toLocaleDateString('en-IN')}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                          {fmtInrExact(pay.amountInr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* SUBTAB 4: AUDIT LOG */}
      {(!isCompanyAdmin || subTab === 'audit') && (
        <section className="bg-white border border-[#DDE3EC] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4 text-[#2E8B84]" />
            <h2 className="text-base font-semibold text-[#10233F]">
              Operational Audit &amp; Activity Log
            </h2>
          </div>
          <div className="divide-y divide-[#EEF2F6] max-h-96 overflow-y-auto thin-scroll">
            {state.activityLog.map((log) => (
              <div key={log.id} className="py-3 space-y-0.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#10233F]">
                    {log.name} · <span className="text-[#2E8B84]">{log.action}</span>
                  </span>
                  <span className="font-mono text-[#6B7C93]">{log.time}</span>
                </div>
                <p className="text-xs text-[#33465E]">{log.detail}</p>
                <p className="text-[11px] text-[#6B7C93]">{log.location}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
