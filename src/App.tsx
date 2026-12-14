import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  ClipboardCheck,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe2,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Shield,
  User as UserIcon,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth } from './lib/firebase';
import { AdminManagementView } from './components/AdminManagementView';
import { DailySalesView } from './components/DailySalesView';
import { DashboardView } from './components/DashboardView';
import { GeminiChatDrawer } from './components/GeminiChatDrawer';
import { HtmlDownloadModal } from './components/HtmlDownloadModal';
import { LoginScreen } from './components/LoginScreen';
import { LostClientsView } from './components/LostClientsView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { PipelineAcquisitionView } from './components/PipelineAcquisitionView';
import { PlatformAdminView } from './components/PlatformAdminView';
import { PolicyAcceptanceGate } from './components/PolicyAcceptanceGate';
import { ProfileView } from './components/ProfileView';
import { ReportsView } from './components/ReportsView';
import { RevenueTargetsView } from './components/RevenueTargetsView';
import { UserPolicyModal } from './components/UserPolicyModal';
import { DEFAULT_QTR_TEMPLATE, INITIAL_APP_STATE } from './data/seedData';
import {
  AppAlert,
  ApprovalStatus,
  AppTab,
  BillingCycle,
  BranchRecord,
  ClientRevenueRecord,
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
  Role,
  SalesAppState,
  SubscriptionPaymentRecord,
  SubscriptionPlan,
  TeamRecord,
  UserAccount,
} from './types/sales';
import { generateScopedAlerts, getScopedContext } from './utils/calculations';
import { exportWorkbookXlsx } from './utils/exportUtils';
import { downloadApplicationHtml, type HtmlExportResult } from './utils/htmlExport';
import { emptyMonth, FISCAL_MONTHS, roleLabel } from './utils/formatters';

function getOrCreateDeviceId(): string {
  const key = 'mrd_device_id';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const created = `dev-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return 'dev-browser';
  }
}

function getInitialUrlIntent(): {
  inviteToken: string;
  mode: 'signin' | 'register_company' | 'register_employee';
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const queryToken = (
      params.get('register') ||
      params.get('invite') ||
      params.get('company') ||
      ''
    ).trim();
    if (queryToken) {
      return { inviteToken: queryToken, mode: 'register_employee' };
    }

    const pathMatch = window.location.pathname.match(/^\/(?:register|join)\/([^/?#]+)/i);
    if (pathMatch?.[1]) {
      return {
        inviteToken: decodeURIComponent(pathMatch[1]).trim(),
        mode: 'register_employee',
      };
    }

    const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (cleanPath === '/register' || cleanPath === '/signup' || cleanPath === '/register-company') {
      return { inviteToken: '', mode: 'register_company' };
    }

    return { inviteToken: '', mode: 'signin' };
  } catch {
    return { inviteToken: '', mode: 'signin' };
  }
}

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [initialUrlIntent] = useState(() => getInitialUrlIntent());
  const initialInviteToken = initialUrlIntent.inviteToken;
  const [htmlExportModal, setHtmlExportModal] = useState<HtmlExportResult | null>(null);

  // Tokens held strictly in JS/React memory (never localStorage)
  const idTokenRef = useRef<string | null>(null);
  const platformTokenRef = useRef<string | null>(null);

  const [state, setState] = useState<SalesAppState>(INITIAL_APP_STATE);
  const [actualUser, setActualUser] = useState<UserAccount | null>(null);
  const [activeCompanyId, setActiveCompanyId] = useState<string>('comp-meridian');
  const [previewScope, setPreviewScope] = useState<{
    role: Role;
    regionId: string;
    branchId: string;
  } | null>(null);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [adminInitialSubTab, setAdminInitialSubTab] = useState<
    'org' | 'users' | 'plan' | 'audit' | undefined
  >(undefined);
  const [deepLinkBranchId, setDeepLinkBranchId] = useState<string | undefined>(undefined);
  const [deepLinkMonth, setDeepLinkMonth] = useState<FiscalMonth | undefined>(undefined);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const getFreshToken = useCallback(async (): Promise<string | null> => {
    if (platformTokenRef.current) return platformTokenRef.current;
    if (!auth.currentUser) return idTokenRef.current;
    const token = await auth.currentUser.getIdToken();
    idTokenRef.current = token;
    return token;
  }, []);

  const authedFetch = useCallback(
    async (url: string, options: RequestInit = {}, overrideCompanyId?: string) => {
      const token = await getFreshToken();
      if (!token) throw new Error('Authentication required.');
      const targetCompany = overrideCompanyId || activeCompanyId;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-device-id': deviceId,
        ...(options.headers as Record<string, string> | undefined),
        Authorization: `Bearer ${token}`,
      };
      if (targetCompany) {
        headers['x-company-id'] = targetCompany;
      }

      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [getFreshToken, activeCompanyId, deviceId]
  );

  const loadWorkspace = useCallback(
    async (overrideCompanyId?: string) => {
      setLoadingWorkspace(true);
      setSyncError(null);
      try {
        const data = await authedFetch('/api/workspace', {}, overrideCompanyId);
        const dbUser = data.currentUser;
        setActualUser({
          id: String(dbUser.id),
          companyId: dbUser.companyId,
          employeeId: dbUser.employeeId,
          username: dbUser.email.split('@')[0],
          password: '',
          fullName: dbUser.fullName,
          designation: dbUser.designation,
          departmentId: dbUser.departmentId,
          teamId: dbUser.teamId,
          role: dbUser.role as Role,
          regionId: dbUser.regionId,
          branchId: dbUser.branchId,
          email: dbUser.email,
          phone: dbUser.phone || '',
          mobileVerified: dbUser.mobileVerified,
          twoFactorEnabled: dbUser.twoFactorEnabled,
          active: dbUser.active,
          policyAccepted: dbUser.policyAccepted ?? true,
          policyAcceptedAt: dbUser.policyAcceptedAt ?? null,
          policyVersion: dbUser.policyVersion ?? '',
          lastLogin: dbUser.lastLogin ?? undefined,
        });
        const resolvedCompId = data.workspace?.company?.id || dbUser.companyId || 'comp-meridian';
        setActiveCompanyId(resolvedCompId);
        setState(data.workspace);
      } catch (err: unknown) {
        setSyncError(err instanceof Error ? err.message : 'Unable to load workspace');
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [authedFetch]
  );

  const handlePlatformAuthSuccess = useCallback(
    async (token: string) => {
      platformTokenRef.current = token;
      setAuthError(null);
      await loadWorkspace();
    },
    [loadWorkspace]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        try {
          platformTokenRef.current = null;
          idTokenRef.current = await user.getIdToken();
          setAuthError(null);
          await loadWorkspace();
        } catch (err: unknown) {
          setAuthError(err instanceof Error ? err.message : 'Failed to initialize session.');
        }
      } else if (!platformTokenRef.current) {
        idTokenRef.current = null;
        setActualUser(null);
        setPreviewScope(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [loadWorkspace]);

  const effectiveUser = useMemo<UserAccount | null>(() => {
    if (!actualUser) return null;
    if (
      (actualUser.role === 'super_admin' || actualUser.role === 'company_admin') &&
      previewScope
    ) {
      return {
        ...actualUser,
        role: previewScope.role,
        regionId: previewScope.regionId,
        branchId: previewScope.branchId,
      };
    }
    return actualUser;
  }, [actualUser, previewScope]);

  const ctx = useMemo(
    () => (effectiveUser ? getScopedContext(state, effectiveUser) : null),
    [state, effectiveUser]
  );

  const alerts = useMemo(
    () => (effectiveUser ? generateScopedAlerts(state, effectiveUser) : []),
    [state, effectiveUser]
  );

  const unreadCount = useMemo(
    () => alerts.filter((a) => !state.readNotificationIds.includes(a.id)).length,
    [alerts, state.readNotificationIds]
  );

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    setAlertsOpen(false);
    setChatOpen(false);
    platformTokenRef.current = null;
    idTokenRef.current = null;
    setActualUser(null);
    setPreviewScope(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  const navigateTo = (tab: AppTab, branchId?: string, month?: FiscalMonth) => {
    setActiveTab(tab);
    if (tab !== 'admin') {
      setAdminInitialSubTab(undefined);
    }
    setDeepLinkBranchId(branchId);
    setDeepLinkMonth(month);
    setMobileMenuOpen(false);
  };

  const openBillingAndBranding = () => {
    setAdminInitialSubTab('plan');
    setActiveTab('admin');
    setMobileMenuOpen(false);
  };

  const handleSelectMonth = async (month: FiscalMonth) => {
    setState((prev) => ({ ...prev, activeMonth: month }));
    try {
      await authedFetch('/api/settings/active-month', {
        method: 'POST',
        body: JSON.stringify({ month }),
      });
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to update active month');
    }
  };

  const handleSaveMonthlyAchievement = async (
    branchId: string,
    month: FiscalMonth,
    achievement: MonthlyAchievement
  ) => {
    setState((prev) => ({
      ...prev,
      achieved: {
        ...prev.achieved,
        [branchId]: {
          ...prev.achieved[branchId],
          [month]: achievement,
        },
      },
    }));
    try {
      await authedFetch('/api/revenue/monthly', {
        method: 'PUT',
        body: JSON.stringify({ branchId, month, achievement }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to save monthly revenue');
    }
  };

  const handleUpdateQuarterlyTargets = async (branchId: string, targets: QuarterlyTargets) => {
    setState((prev) => ({
      ...prev,
      targets: { ...prev.targets, [branchId]: targets },
    }));
    try {
      await authedFetch('/api/targets/quarterly', {
        method: 'PUT',
        body: JSON.stringify({ branchId, targets }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to update quarterly targets');
    }
  };

  const handleUpsertClientRevenue = async (record: ClientRevenueRecord) => {
    setState((prev) => ({
      ...prev,
      clientRevenues: [record, ...prev.clientRevenues],
    }));
    try {
      await authedFetch('/api/clients/revenue', {
        method: 'POST',
        body: JSON.stringify(record),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to save client revenue');
    }
  };

  const handleAddDailyEntry = async (entry: DailySalesEntry) => {
    setState((prev) => ({
      ...prev,
      dailyEntries: [entry, ...prev.dailyEntries],
    }));
    try {
      await authedFetch('/api/daily-entries', {
        method: 'POST',
        body: JSON.stringify(entry),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to submit daily sales report');
    }
  };

  const handleReviewDailyEntry = async (entryId: string, status: ApprovalStatus) => {
    if (!effectiveUser) return;
    setState((prev) => ({
      ...prev,
      dailyEntries: prev.dailyEntries.map((d) =>
        d.id === entryId
          ? {
              ...d,
              status,
              reviewedBy: effectiveUser.fullName,
              reviewedAt: new Date().toLocaleString('en-IN'),
            }
          : d
      ),
    }));
    try {
      await authedFetch(`/api/daily-entries/${encodeURIComponent(entryId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to update approval status');
    }
  };

  const handleSaveLostClient = async (record: LostClientRecord, isEdit: boolean) => {
    try {
      await authedFetch('/api/lost-clients', {
        method: 'POST',
        body: JSON.stringify({ record, isEdit }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to save lost client record');
    }
  };

  const handleDeleteLostClient = async (id: number) => {
    setState((prev) => ({
      ...prev,
      lostClients: prev.lostClients.filter((l) => l.id !== id),
    }));
    try {
      await authedFetch(`/api/lost-clients/${id}`, { method: 'DELETE' });
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to remove lost client');
    }
  };

  const handleAddPipelineDeals = async (deals: PipelineDeal[]): Promise<void> => {
    if (deals.length === 0) return;
    try {
      await authedFetch('/api/pipeline-deals', {
        method: 'POST',
        body: JSON.stringify({ deals }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save pipeline deals';
      setSyncError(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleUpdatePipelineDeal = async (deal: PipelineDeal) => {
    setState((prev) => ({
      ...prev,
      pipelineDeals: prev.pipelineDeals.map((d) => (d.id === deal.id ? deal : d)),
    }));
    try {
      await authedFetch(`/api/pipeline-deals/${deal.id}`, {
        method: 'PUT',
        body: JSON.stringify(deal),
      });
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to update opportunity');
    }
  };

  const handleDeletePipelineDeal = async (id: number) => {
    setState((prev) => ({
      ...prev,
      pipelineDeals: prev.pipelineDeals.filter((d) => d.id !== id),
    }));
    try {
      await authedFetch(`/api/pipeline-deals/${id}`, { method: 'DELETE' });
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to delete opportunity');
    }
  };

  const handleAddMomAchieved = async (entry: MomAchievedEntry) => {
    try {
      await authedFetch('/api/mom-achieved', {
        method: 'POST',
        body: JSON.stringify(entry),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to record realized pipeline');
    }
  };

  const handleCreateRegionAndBranch = async (region: RegionRecord, branch: BranchRecord) => {
    const monthMap = {} as Record<FiscalMonth, MonthlyAchievement>;
    FISCAL_MONTHS.forEach((m) => {
      monthMap[m] = emptyMonth();
    });
    setState((prev) => ({
      ...prev,
      regions: [...prev.regions, region],
      branches: [...prev.branches, branch],
      targets: {
        ...prev.targets,
        [branch.id]: {
          base: [...DEFAULT_QTR_TEMPLATE.base],
          mmw: [...DEFAULT_QTR_TEMPLATE.mmw],
          oneTime: [...DEFAULT_QTR_TEMPLATE.oneTime],
          newRev: [...DEFAULT_QTR_TEMPLATE.newRev],
          mining: [...DEFAULT_QTR_TEMPLATE.mining],
        },
      },
      achieved: { ...prev.achieved, [branch.id]: monthMap },
    }));
    try {
      await authedFetch('/api/admin/regions', {
        method: 'POST',
        body: JSON.stringify({ region, branch }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to create region');
      await loadWorkspace();
    }
  };

  const handleCreateBranch = async (branch: BranchRecord) => {
    try {
      await authedFetch('/api/admin/branches', {
        method: 'POST',
        body: JSON.stringify(branch),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to create branch');
    }
  };

  const handleCreateDepartment = async (dept: DepartmentRecord) => {
    try {
      await authedFetch('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify(dept),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to create department');
    }
  };

  const handleCreateDesignation = async (desig: DesignationRecord) => {
    try {
      await authedFetch('/api/admin/designations', {
        method: 'POST',
        body: JSON.stringify(desig),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to create designation');
    }
  };

  const handleCreateTeam = async (team: TeamRecord) => {
    try {
      await authedFetch('/api/admin/teams', {
        method: 'POST',
        body: JSON.stringify(team),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to create team');
    }
  };

  const handleCreateUser = async (user: UserAccount & { initialPassword?: string }) => {
    try {
      await authedFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(user),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to provision user');
    }
  };

  const handleResetUserPassword = async (userId: string, newPassword: string) => {
    try {
      await authedFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
        method: 'PATCH',
        body: JSON.stringify({ newPassword }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to reset user password');
    }
  };

  const handleToggleUserActive = async (userId: string) => {
    try {
      await authedFetch(`/api/admin/users/${encodeURIComponent(userId)}/toggle`, {
        method: 'PATCH',
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to update user access');
    }
  };

  const handleUpdateCompanySettings = async (patch: {
    name?: string;
    plan?: SubscriptionPlan;
    logoUrl?: string;
    notifyEmail?: boolean;
    notifyWhatsapp?: boolean;
    notifySms?: boolean;
    rotateInvite?: boolean;
  }): Promise<void> => {
    try {
      await authedFetch('/api/company/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update company settings';
      setSyncError(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleStartTrial = async (payload: {
    plan: SubscriptionPlan;
    billingCycle: BillingCycle;
  }): Promise<void> => {
    try {
      await authedFetch('/api/company/subscription/trial', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to activate 7-day free trial';
      setSyncError(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handlePaySubscription = async (payload: {
    plan: SubscriptionPlan;
    billingCycle: BillingCycle;
    paymentMethod: 'UPI' | 'Card' | 'NetBanking';
    paymentDetails: {
      upiId?: string;
      cardLast4?: string;
      cardHolder?: string;
      bankName?: string;
    };
  }): Promise<{ payment: SubscriptionPaymentRecord }> => {
    try {
      const data = await authedFetch('/api/company/subscription/pay', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadWorkspace();
      return { payment: data.payment as SubscriptionPaymentRecord };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Subscription payment failed';
      setSyncError(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleToggle2fa = async (enabled: boolean) => {
    try {
      await authedFetch('/api/auth/security/2fa', {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to update 2FA');
    }
  };

  const handleAcceptPolicy = async () => {
    const data = await authedFetch('/api/auth/accept-policy', {
      method: 'POST',
      body: JSON.stringify({ acceptedPolicy: true }),
    });
    if (data?.user) {
      setActualUser((prev) =>
        prev
          ? {
              ...prev,
              policyAccepted: Boolean(data.user.policyAccepted),
              policyAcceptedAt: data.user.policyAcceptedAt ?? null,
              policyVersion: data.user.policyVersion ?? '',
            }
          : prev
      );
    }
    await loadWorkspace();
  };

  const handleDispatchNotification = async (channel: NotificationChannel, alert: AppAlert) => {
    try {
      await authedFetch('/api/notifications/dispatch', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          recipient: actualUser?.phone || actualUser?.email || 'Admin',
          category: alert.category,
          title: alert.title,
          message: alert.message,
        }),
      });
      await loadWorkspace();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'Failed to dispatch alert');
    }
  };

  const handleSwitchCompany = async (companyId: string) => {
    setActiveCompanyId(companyId);
    setPreviewScope(null);
    await loadWorkspace(companyId);
    setActiveTab('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3F5F7] flex items-center justify-center p-6">
        <div className="bg-white border border-[#DDE3EC] rounded-xl px-6 py-5 text-sm text-[#33465E]">
          Initializing Salespulse workspace...
        </div>
      </div>
    );
  }

  const isAuthenticated = Boolean(fbUser || platformTokenRef.current);

  if (!isAuthenticated || !actualUser || !effectiveUser || !ctx) {
    return (
      <LoginScreen
        authError={authError}
        initialInviteToken={initialInviteToken}
        initialMode={initialUrlIntent.mode}
        deviceId={deviceId}
        onPlatformAuthSuccess={handlePlatformAuthSuccess}
      />
    );
  }

  if (actualUser.policyAccepted === false) {
    return (
      <PolicyAcceptanceGate
        user={actualUser}
        organizationName={state.company?.name}
        onAcceptPolicy={handleAcceptPolicy}
        onSignOut={handleLogout}
      />
    );
  }

  const isAdmin = effectiveUser.role === 'super_admin' || effectiveUser.role === 'company_admin';
  const navItems: { id: AppTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Home',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'revenue',
      label: 'Revenue & Targets',
      shortLabel: 'Revenue',
      icon: <IndianRupee className="w-4 h-4" />,
    },
    {
      id: 'daily',
      label: 'Daily Sales & Ops',
      shortLabel: 'Daily',
      icon: <ClipboardCheck className="w-4 h-4" />,
    },
    {
      id: 'lost',
      label: 'Lost Clients',
      shortLabel: 'Lost',
      icon: <AlertTriangle className="w-4 h-4" />,
    },
    {
      id: 'pipeline',
      label: 'Acquisition Pipeline',
      shortLabel: 'Pipeline',
      icon: <Briefcase className="w-4 h-4" />,
    },
    {
      id: 'reports',
      label: 'MIS Reports',
      shortLabel: 'Reports',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'admin',
      label: isAdmin ? 'Company Admin' : 'Activity Log',
      shortLabel: 'Admin',
      icon: <Shield className="w-4 h-4" />,
    },
    ...(actualUser.role === 'super_admin'
      ? [
          {
            id: 'platform' as AppTab,
            label: 'Platform SaaS',
            shortLabel: 'Platform',
            icon: <Globe2 className="w-4 h-4" />,
          },
        ]
      : []),
    {
      id: 'profile',
      label: 'Profile & Security',
      shortLabel: 'Profile',
      icon: <UserIcon className="w-4 h-4" />,
    },
  ];

  const mobileBottomItems = navItems.slice(0, 5);
  const companyDisplayName = state.company?.name || 'Salespulse';
  const activeLogoUrl =
    state.company?.logoUrl || '/assets/aistudio/SalesPulse_Branding_Concepts_cae00b49.png';

  const scopeBreadcrumb =
    effectiveUser.role === 'super_admin' || effectiveUser.role === 'company_admin'
      ? `${companyDisplayName} · All Regions`
      : effectiveUser.role === 'regional_head'
      ? `${companyDisplayName} · ${ctx.regions[0]?.name || 'Region'}`
      : `${companyDisplayName} · ${ctx.branches[0]?.name || 'Branch'}`;

  const currentTabLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F3F5F7] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#10233F] text-white border-r border-[#19355E]">
        <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3">
          <div className="w-12 h-11 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
            <img
              src={activeLogoUrl}
              alt={companyDisplayName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{companyDisplayName}</p>
            <p className="text-[11px] text-[#9FB3CC] font-mono uppercase">
              {state.company?.plan || 'professional'} · FY 26-27
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2E8B84] text-[#0B1B30] font-semibold'
                    : 'text-[#C7D4E8] hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{actualUser.fullName}</p>
            <p className="text-[#9FB3CC] truncate">{roleLabel(effectiveUser.role)}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPolicyOpen(true)}
              className="min-h-[38px] px-2.5 rounded-lg border border-white/15 hover:bg-white/10 text-xs font-medium text-[#C7D4E8] flex items-center justify-center gap-1.5 cursor-pointer"
              title="View User Policy"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Policy</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 min-h-[38px] px-3 rounded-lg border border-white/15 hover:bg-white/10 text-xs font-medium text-[#C7D4E8] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-[52px] lg:h-[56px] bg-white/95 backdrop-blur-sm border-b border-[#DDE3EC] px-4 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center text-[#10233F]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <img
              src={activeLogoUrl}
              alt={companyDisplayName}
              referrerPolicy="no-referrer"
              className="lg:hidden h-8 w-9 rounded-md object-contain bg-white border border-[#DDE3EC] p-0.5 shrink-0"
            />

            <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm">
              <span className="hidden sm:inline text-[#5A6B82] truncate">{scopeBreadcrumb}</span>
              <span className="hidden sm:inline text-[#CBD5E1]">/</span>
              <span className="font-semibold text-[#10233F] truncate">{currentTabLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              aria-label="Open AI Revenue Advisor"
              className="min-h-[40px] px-2.5 sm:px-3 bg-[#EBF4F3] hover:bg-[#D7ECEA] border border-[#99F6E4] rounded-lg flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] cursor-pointer whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden sm:inline">AI Advisor</span>
            </button>

            <button
              type="button"
              onClick={() => setAlertsOpen(true)}
              aria-label="Open notifications"
              className="min-h-[40px] px-2.5 sm:px-3 bg-[#F8FAFC] hover:bg-[#EDF1F5] border border-[#DDE3EC] rounded-lg flex items-center gap-2 text-xs font-medium text-[#10233F] cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-4 h-4 text-[#2E8B84]" />
              <span className="hidden sm:inline">Alerts</span>
              <span className="font-mono font-semibold text-[#10233F]">{unreadCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setHtmlExportModal(downloadApplicationHtml(state, effectiveUser))}
              title="Download standalone interactive HTML application on this device"
              className="hidden md:inline-flex min-h-[40px] px-3 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#10233F] text-xs font-medium rounded-lg items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#2E8B84]" />
              <span>Download HTML</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportWorkbookXlsx(
                  state,
                  ctx.branches,
                  isAdmin ? state.company?.slug || 'Company_All' : ctx.regions[0]?.name || 'Regional'
                )
              }
              className="hidden sm:inline-flex min-h-[40px] px-3.5 bg-[#10233F] hover:bg-[#19355E] text-white text-xs font-medium rounded-lg items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#5EEAD4]" />
              <span>Export Excel</span>
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto space-y-4">
          {isAdmin &&
            state.company &&
            !state.company.subscriptionPaid &&
            (() => {
              const c = state.company!;
              const endsMs = c.trialEndsAt ? new Date(c.trialEndsAt).getTime() : 0;
              const trialActive = endsMs > Date.now();
              const daysLeft = trialActive
                ? Math.max(1, Math.ceil((endsMs - Date.now()) / (86400 * 1000)))
                : 0;
              const trialExpired = Boolean(c.trialUsed && !trialActive);

              return (
                <div
                  className={`border rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs ${
                    trialActive
                      ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
                      : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  }`}
                >
                  <span>
                    {trialActive
                      ? `7-Day Free Trial active on ${c.plan} plan · ${daysLeft} day${
                          daysLeft === 1 ? '' : 's'
                        } remaining (ends ${new Date(endsMs).toLocaleDateString('en-IN')}). Company Name & Logo customization unlocked.`
                      : trialExpired
                      ? 'Your 7-day free trial has ended. Complete a Monthly or Yearly subscription payment to continue customizing branding.'
                      : 'Your company workspace is eligible for a 7-day free trial (₹0) to unlock all plan features and custom Company Name & Logo.'}
                  </span>
                  <button
                    type="button"
                    onClick={openBillingAndBranding}
                    className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-[#10233F] hover:bg-[#19355E] text-white font-semibold whitespace-nowrap cursor-pointer"
                  >
                    {trialActive
                      ? 'Billing & Branding'
                      : trialExpired
                      ? 'Pay Subscription'
                      : 'Start 7-Day Free Trial'}
                  </button>
                </div>
              );
            })()}

          {syncError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg px-4 py-2.5 flex items-center justify-between gap-2">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="font-semibold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {loadingWorkspace && (
            <div className="text-xs text-[#5A6B82]">Synchronizing tenant workspace...</div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              state={state}
              currentUser={effectiveUser}
              onSelectMonth={handleSelectMonth}
              onNavigate={navigateTo}
            />
          )}

          {activeTab === 'revenue' && (
            <RevenueTargetsView
              state={state}
              currentUser={effectiveUser}
              initialBranchId={deepLinkBranchId}
              initialMonth={deepLinkMonth}
              onSaveMonthlyAchievement={handleSaveMonthlyAchievement}
              onUpdateQuarterlyTargets={handleUpdateQuarterlyTargets}
              onUpsertClientRevenue={handleUpsertClientRevenue}
            />
          )}

          {activeTab === 'daily' && (
            <DailySalesView
              state={state}
              currentUser={effectiveUser}
              onAddDailyEntry={handleAddDailyEntry}
              onReviewDailyEntry={handleReviewDailyEntry}
            />
          )}

          {activeTab === 'lost' && (
            <LostClientsView
              state={state}
              currentUser={effectiveUser}
              onSaveLostClient={handleSaveLostClient}
              onDeleteLostClient={handleDeleteLostClient}
            />
          )}

          {activeTab === 'pipeline' && (
            <PipelineAcquisitionView
              state={state}
              currentUser={effectiveUser}
              onAddPipelineDeals={handleAddPipelineDeals}
              onUpdatePipelineDeal={handleUpdatePipelineDeal}
              onDeletePipelineDeal={handleDeletePipelineDeal}
              onAddMomAchieved={handleAddMomAchieved}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView state={state} currentUser={effectiveUser} />
          )}

          {activeTab === 'admin' && (
            <AdminManagementView
              state={state}
              currentUser={effectiveUser}
              onCreateRegionAndBranch={handleCreateRegionAndBranch}
              onCreateBranch={handleCreateBranch}
              onCreateDepartment={handleCreateDepartment}
              onCreateDesignation={handleCreateDesignation}
              onCreateTeam={handleCreateTeam}
              onCreateUser={handleCreateUser}
              onResetUserPassword={handleResetUserPassword}
              onToggleUserActive={handleToggleUserActive}
              onUpdateCompanySettings={handleUpdateCompanySettings}
              onStartTrial={handleStartTrial}
              onPaySubscription={handlePaySubscription}
              initialSubTab={adminInitialSubTab}
            />
          )}

          {activeTab === 'platform' && actualUser.role === 'super_admin' && (
            <PlatformAdminView
              activeCompanyId={activeCompanyId}
              getToken={getFreshToken}
              onSwitchCompany={handleSwitchCompany}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              state={state}
              actualUser={actualUser}
              effectiveUser={effectiveUser}
              onChangePreviewScope={setPreviewScope}
              onToggle2fa={handleToggle2fa}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Navigation */}
      <nav
        aria-label="Mobile primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 backdrop-blur-md border-t border-[#DDE3EC] grid grid-cols-5"
      >
        {mobileBottomItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#2E8B84] font-semibold' : 'text-[#5A6B82]'
              }`}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Slide-Over Menu Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex bg-black/45 backdrop-blur-[1px]">
          <div className="w-72 bg-[#10233F] text-white h-full flex flex-col">
            <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-9 rounded-lg bg-white p-0.5 flex items-center justify-center shrink-0">
                  <img
                    src={activeLogoUrl}
                    alt={companyDisplayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{companyDisplayName}</p>
                  <p className="text-[11px] text-[#9FB3CC] truncate">{actualUser.fullName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#C7D4E8]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full min-h-[44px] px-3 rounded-lg text-sm font-medium flex items-center gap-3 ${
                      active ? 'bg-[#2E8B84] text-[#0B1B30] font-semibold' : 'text-[#C7D4E8]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-4 border-t border-white/10 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setHtmlExportModal(downloadApplicationHtml(state, effectiveUser));
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] bg-[#2E8B84] text-[#0B1B30] rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" />
                <span>Download App (HTML)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPolicyOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[42px] border border-white/20 rounded-lg text-xs font-medium text-[#C7D4E8] flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>User Policy</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[44px] border border-white/20 rounded-lg text-xs font-medium text-white flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Multi-Channel Notifications & Alerts Drawer */}
      <NotificationsDrawer
        open={alertsOpen}
        alerts={alerts}
        readIds={state.readNotificationIds}
        company={state.company}
        deliveries={state.notificationDeliveries}
        onClose={() => setAlertsOpen(false)}
        onMarkAllRead={() =>
          setState((prev) => ({
            ...prev,
            readNotificationIds: Array.from(
              new Set([...prev.readNotificationIds, ...alerts.map((a) => a.id)])
            ),
          }))
        }
        onNavigateAlert={(al: AppAlert) => {
          setState((prev) => ({
            ...prev,
            readNotificationIds: prev.readNotificationIds.includes(al.id)
              ? prev.readNotificationIds
              : [...prev.readNotificationIds, al.id],
          }));
          setAlertsOpen(false);
          navigateTo(al.targetTab);
        }}
        onDispatchChannel={handleDispatchNotification}
      />

      {/* Multi-turn Gemini AI Revenue & Risk Advisor Drawer */}
      <GeminiChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        getToken={getFreshToken}
        activeCompanyId={activeCompanyId}
      />

      {/* Save Standalone HTML App to Device Modal */}
      <HtmlDownloadModal
        result={htmlExportModal}
        companyName={companyDisplayName}
        onClose={() => setHtmlExportModal(null)}
      />

      {/* User Access, Acceptable Use & Data Policy Modal */}
      <UserPolicyModal
        open={policyOpen}
        organizationName={companyDisplayName}
        onClose={() => setPolicyOpen(false)}
      />
    </div>
  );
}
