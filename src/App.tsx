import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  FolderOpen,
  BarChart3,
  Calculator,
  Sparkles,
  Landmark,
  CheckSquare,
  MessageSquare,
  FileSpreadsheet,
  Bell,
  Users,
  Shield,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AuthGate, type DemoAccountOption, type LoggedInUser } from './components/AuthGate';
import { OfflineBanner, PWAInstallButton } from './components/PWAControls';
import { OverviewView } from './components/views/OverviewView';
import { DossiersView } from './components/views/DossiersView';
import { AnalysisView } from './components/views/AnalysisView';
import { ScenariosView } from './components/views/ScenariosView';
import { BondFinancingView } from './components/views/BondFinancingView';
import { ActionsView, AssistantDrawer, AssistantView } from './components/views/ActionsAndAssistantView';
import {
  CompaniesView,
  NotificationsView,
  ReportsView,
  SettingsAndBackupsView,
  UsersAndAuditView,
} from './components/views/AdminAndReportsView';
import { TRANSLATIONS, type Language } from './i18n/translations';
import { apiFetch, setAuthToken } from './lib/api';

interface CompanyOption {
  id: string;
  display_name: string;
  currency: string;
  is_demo: number;
}

export default function App() {
  const [lang, setLang] = useState<Language>('fr');
  const [authStatus, setAuthStatus] = useState<{
    checked: boolean;
    needsSetup: boolean;
    demoAvailable: boolean;
    localOnlyMode: boolean;
    demoAccounts: DemoAccountOption[];
  }>({ checked: false, needsSetup: false, demoAvailable: false, localOnlyMode: true, demoAccounts: [] });

  const [user, setUser] = useState<LoggedInUser | null>(null);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const t = TRANSLATIONS[lang];

  // Sync HTML lang & RTL direction for Arabic
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Register PWA service worker safely
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      import('virtual:pwa-register')
        .then(({ registerSW }) => {
          registerSW({ immediate: false });
        })
        .catch(() => {
          // ignore in non-SW environments
        });
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await apiFetch<{
        needsSetup: boolean;
        demoAvailable: boolean;
        localOnlyMode: boolean;
        demoAccounts?: DemoAccountOption[];
      }>('/auth/status');
      setAuthStatus({
        checked: true,
        needsSetup: res.needsSetup,
        demoAvailable: res.demoAvailable,
        localOnlyMode: res.localOnlyMode,
        demoAccounts: res.demoAccounts ?? [],
      });
    } catch {
      setAuthStatus({ checked: true, needsSetup: false, demoAvailable: false, localOnlyMode: true, demoAccounts: [] });
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const loadCompaniesAndNotifs = useCallback(async () => {
    if (!user) return;
    try {
      const [compRes, ovRes] = await Promise.all([
        apiFetch<{ companies: CompanyOption[] }>('/companies'),
        apiFetch<{ unreadNotifications: number }>('/overview'),
      ]);
      setCompanies(compRes.companies);
      setUnreadCount(ovRes.unreadNotifications);
      if (compRes.companies.length > 0 && (!selectedCompanyId || !compRes.companies.some((c) => c.id === selectedCompanyId))) {
        setSelectedCompanyId(compRes.companies[0].id);
      }
    } catch {
      // ignore
    }
  }, [user, selectedCompanyId]);

  useEffect(() => {
    if (user) {
      loadCompaniesAndNotifs();
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setCompanies([]);
    setSelectedCompanyId('');
    setActiveTab('overview');
    setAssistantOpen(false);
    await refreshStatus();
  };

  if (!authStatus.checked) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-sm text-[#525252]">
        {t.common.loading}
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        needsSetup={authStatus.needsSetup}
        demoAvailable={authStatus.demoAvailable}
        demoAccounts={authStatus.demoAccounts}
        lang={lang}
        onChangeLang={setLang}
        onAuthenticated={(u) => {
          setUser(u);
          refreshStatus();
        }}
      />
    );
  }

  const isManager = user.role === 'SYSTEM_OWNER' || user.role === 'MANAGER';
  const isAuditor = user.role === 'AUDITOR';
  const selectedCompany = companies.find((c) => c.id === selectedCompanyId);

  const navItems: Array<{ id: string; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean; badge?: number }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard, visible: true },
    { id: 'companies', label: t.nav.companies, icon: Building2, visible: isManager },
    { id: 'dossiers', label: t.nav.dossiers, icon: FolderOpen, visible: true },
    { id: 'analysis', label: t.nav.analysis, icon: BarChart3, visible: true },
    { id: 'indicators', label: t.nav.indicators, icon: Calculator, visible: true },
    { id: 'scenarios', label: t.nav.scenarios, icon: Sparkles, visible: true },
    { id: 'bonds', label: t.nav.bonds, icon: Landmark, visible: true },
    { id: 'actions', label: t.nav.actions, icon: CheckSquare, visible: true },
    { id: 'assistant', label: t.nav.assistant, icon: MessageSquare, visible: true },
    { id: 'reports', label: t.nav.reports, icon: FileSpreadsheet, visible: true },
    { id: 'notifications', label: t.nav.notifications, icon: Bell, visible: true, badge: unreadCount },
    { id: 'users', label: t.nav.users, icon: Users, visible: isManager },
    { id: 'audit', label: t.nav.audit, icon: Shield, visible: isManager || isAuditor },
    { id: 'settings', label: t.nav.settings, icon: Settings, visible: isManager },
  ];

  const visibleNav = navItems.filter((n) => n.visible);

  return (
    <div className="min-h-screen bg-white text-[#171717] flex flex-col">
      <OfflineBanner label={t.offlineServerWarning} />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E5E5] bg-white px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden border border-[#E5E5E5] p-1.5 text-[#171717]"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <span className="text-base font-bold tracking-tight text-[#000000] whitespace-nowrap shrink-0">
            {t.brand}
          </span>

          {companies.length > 0 && (
            <div className="hidden sm:flex items-center gap-2 border-s border-[#E5E5E5] ps-3">
              <label htmlFor="global-company-select" className="text-xs text-[#737373] whitespace-nowrap">
                {t.common.company} :
              </label>
              <select
                id="global-company-select"
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                className="border border-[#E5E5E5] bg-white px-2.5 py-1 text-xs font-medium text-[#000000] max-w-[240px] truncate"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.display_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <span className="hidden xl:inline text-xs text-[#525252] whitespace-nowrap">
            {authStatus.localOnlyMode ? t.localOnlyBadge : t.connectedBadge}
          </span>

          <PWAInstallButton />

          {selectedCompanyId && activeTab !== 'assistant' && (
            <button
              type="button"
              onClick={() => setAssistantOpen((v) => !v)}
              aria-expanded={assistantOpen}
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                assistantOpen
                  ? 'border-[#000000] bg-[#000000] text-white'
                  : 'border-[#E5E5E5] bg-white text-[#171717] hover:bg-[#F7F7F7]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.nav.assistant}</span>
            </button>
          )}

          <div className="flex items-center border border-[#E5E5E5] p-0.5">
            {(['fr', 'en', 'ar'] as Language[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-2 py-1 text-[11px] font-medium uppercase whitespace-nowrap shrink-0 ${
                  lang === l ? 'bg-[#000000] text-white' : 'text-[#525252] hover:text-[#000000]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          <div className="hidden md:block text-xs text-[#525252] truncate max-w-[280px]">
            {user.fullName} · <span className="font-mono text-[#000000]">{user.role}</span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label={t.signOut}
            className="inline-flex items-center gap-1.5 border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7] whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.signOut}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Sidebar Navigation */}
        <aside
          className={`${
            mobileMenuOpen ? 'block fixed inset-y-14 start-0 z-20' : 'hidden'
          } lg:block w-60 shrink-0 border-e border-[#E5E5E5] bg-[#F7F7F7] overflow-y-auto`}
        >
          <nav aria-label="Main navigation" className="p-3 space-y-0.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? 'bg-[#000000] text-white' : 'text-[#171717] hover:bg-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className={`font-mono text-[11px] ${active ? 'text-white' : 'text-[#000000]'}`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {selectedCompany?.is_demo === 1 && (
            <div className="m-3 border border-[#E5E5E5] bg-white p-3 text-[11px] text-[#525252]">
              {t.common.demoNotice}
            </div>
          )}
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 bg-white">
          <div className="max-w-7xl mx-auto">
            {activeTab === 'overview' && (
              <OverviewView
                selectedCompanyId={selectedCompanyId}
                onSelectCompany={(id) => setSelectedCompanyId(id)}
                onNavigate={(tab) => setActiveTab(tab)}
                userRole={user.role}
                lang={lang}
              />
            )}

            {activeTab === 'companies' && isManager && (
              <CompaniesView userRole={user.role} onRefreshCompanies={loadCompaniesAndNotifs} />
            )}

            {activeTab === 'dossiers' && (
              <DossiersView
                selectedCompanyId={selectedCompanyId}
                userRole={user.role}
                lang={lang}
                onDiagnosisCompleted={loadCompaniesAndNotifs}
              />
            )}

            {(activeTab === 'analysis' || activeTab === 'indicators') && (
              <AnalysisView
                selectedCompanyId={selectedCompanyId}
                mode={activeTab}
                userRole={user.role}
                lang={lang}
                onActionCreated={loadCompaniesAndNotifs}
              />
            )}

            {activeTab === 'scenarios' && (
              <ScenariosView
                selectedCompanyId={selectedCompanyId}
                userRole={user.role}
                lang={lang}
                localOnlyMode={authStatus.localOnlyMode}
                onActionCreated={loadCompaniesAndNotifs}
              />
            )}

            {activeTab === 'bonds' && (
              <BondFinancingView selectedCompanyId={selectedCompanyId} userRole={user.role} />
            )}

            {activeTab === 'actions' && (
              <ActionsView selectedCompanyId={selectedCompanyId} userRole={user.role} lang={lang} />
            )}

            {activeTab === 'assistant' && (
              <AssistantView
                selectedCompanyId={selectedCompanyId}
                companyName={selectedCompany?.display_name ?? ''}
                lang={lang}
                localOnlyMode={authStatus.localOnlyMode}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                selectedCompanyId={selectedCompanyId}
                companyName={selectedCompany?.display_name ?? ''}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsView
                lang={lang}
                onNavigate={(tab) => setActiveTab(tab)}
                onReadUpdate={loadCompaniesAndNotifs}
              />
            )}

            {(activeTab === 'users' || activeTab === 'audit') && (
              <UsersAndAuditView mode={activeTab} />
            )}

            {activeTab === 'settings' && isManager && (
              <SettingsAndBackupsView userRole={user.role} onSettingsChanged={refreshStatus} />
            )}
          </div>
        </main>
      </div>

      {assistantOpen && selectedCompanyId && activeTab !== 'assistant' && (
        <AssistantDrawer
          selectedCompanyId={selectedCompanyId}
          companyName={selectedCompany?.display_name ?? ''}
          activeContextTab={activeTab}
          lang={lang}
          localOnlyMode={authStatus.localOnlyMode}
          onClose={() => setAssistantOpen(false)}
        />
      )}
    </div>
  );
}
