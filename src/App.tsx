import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  RefreshCw,
  SlidersHorizontal,
  Webhook,
  X,
} from 'lucide-react';
import type { AuthStatusPayload, BotConfig, DashboardPayload } from '../shared/wisdom-types';
import { ApiError, api, setAuthToken } from './utils/api';
import { WisdomLogo } from './components/WisdomLogo';
import { AuthGate } from './components/AuthGate';
import { OverviewView } from './components/OverviewView';
import { ConversationsView } from './components/ConversationsView';
import { RepliesView } from './components/RepliesView';
import { WebhookView } from './components/WebhookView';
import { SetupGuideView } from './components/SetupGuideView';

type TabId = 'overview' | 'conversations' | 'replies' | 'webhook' | 'setup';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'conversations', label: 'Conversations', icon: MessageSquareText },
  { id: 'replies', label: 'Automated Replies', icon: SlidersHorizontal },
  { id: 'webhook', label: 'Webhook & Test', icon: Webhook },
  { id: 'setup', label: 'Setup Guide', icon: BookOpen },
];

const TAB_TITLES: Record<TabId, string> = {
  overview: 'Dashboard Overview',
  conversations: 'Conversations',
  replies: 'Automated Replies',
  webhook: 'Webhook & Diagnostics',
  setup: 'Setup & Deployment Guide',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [togglingBot, setTogglingBot] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
    } catch {
      setAuthStatus({ authSource: 'unconfigured', setupRequired: true, authenticated: false });
    }
  }, []);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingDashboard(true);
      try {
        const res = await api.getDashboard();
        setDashboard(res);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setAuthToken(null);
          setDashboard(null);
          await checkAuth();
          return;
        }
        if (!silent) {
          notify('error', err instanceof Error ? err.message : 'Unable to load dashboard.');
        }
      } finally {
        if (!silent) setLoadingDashboard(false);
      }
    },
    [checkAuth, notify]
  );

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (!authStatus?.authenticated) return;
    void loadDashboard(false);
    const interval = window.setInterval(() => {
      void loadDashboard(true);
    }, 15000);
    return () => window.clearInterval(interval);
  }, [authStatus?.authenticated, loadDashboard]);

  const handleAuthenticated = (token: string) => {
    setAuthToken(token);
    setAuthStatus((prev) =>
      prev
        ? { ...prev, setupRequired: false, authenticated: true, authSource: prev.authSource === 'env' ? 'env' : 'claimed' }
        : { authSource: 'claimed', setupRequired: false, authenticated: true }
    );
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore logout network errors
    }
    setAuthToken(null);
    setDashboard(null);
    await checkAuth();
  };

  const handleToggleBot = async (online: boolean) => {
    setTogglingBot(true);
    try {
      await api.updateSettings({ botOnline: online });
      await loadDashboard(true);
      notify('success', online ? 'Wisdom Bot is now online.' : 'Wisdom Bot auto-replies paused.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update bot status.');
    } finally {
      setTogglingBot(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    try {
      const res = await api.testConnection();
      await loadDashboard(true);
      if (res.result.ok) {
        notify('success', `Connected to Meta WhatsApp Cloud API (${res.result.displayPhoneNumber || 'verified'}).`);
      } else {
        notify('error', res.result.error || 'Meta API connection check failed.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Connection check failed.');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveSettings = async (next: Partial<BotConfig>) => {
    setSavingSettings(true);
    try {
      await api.updateSettings(next);
      await loadDashboard(true);
      notify('success', 'Automated reply settings saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const openConversation = (conversationId: string) => {
    setSelectedConversationId(conversationId);
    setActiveTab('conversations');
    setMobileMenuOpen(false);
  };

  const selectTab = (tab: TabId) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-slate-600 text-sm">
        Loading Wisdom Bot...
      </div>
    );
  }

  if (!authStatus.authenticated) {
    return (
      <AuthGate
        setupRequired={authStatus.setupRequired}
        authSource={authStatus.authSource}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0A1628] text-white">
        <div className="h-16 px-6 flex items-center border-b border-white/10">
          <WisdomLogo />
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#060F1E]/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-72 max-w-[82vw] bg-[#0A1628] text-white flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
              <WisdomLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 px-3 py-5 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-slate-900 truncate">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => loadDashboard(false)}
              aria-label="Refresh dashboard data"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDashboard ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">
          {!dashboard ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading dashboard metrics...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  data={dashboard}
                  onToggleBot={handleToggleBot}
                  onTestConnection={handleTestConnection}
                  onOpenConversation={openConversation}
                  onNavigate={(tab) => selectTab(tab)}
                  testingConnection={testingConnection}
                  togglingBot={togglingBot}
                />
              )}
              {activeTab === 'conversations' && (
                <ConversationsView
                  initialSelectedId={selectedConversationId}
                  whatsappApiConfigured={dashboard.connection.whatsappApiConfigured}
                  onNotify={notify}
                  onNavigateWebhook={() => selectTab('webhook')}
                  onDataChanged={() => {
                    void loadDashboard(true);
                  }}
                />
              )}
              {activeTab === 'replies' && (
                <RepliesView
                  config={dashboard.config}
                  onSave={handleSaveSettings}
                  saving={savingSettings}
                />
              )}
              {activeTab === 'webhook' && (
                <WebhookView
                  connection={dashboard.connection}
                  events={dashboard.recentEvents}
                  onRefresh={() => loadDashboard(true)}
                  onOpenConversation={openConversation}
                  onNotify={notify}
                />
              )}
              {activeTab === 'setup' && (
                <SetupGuideView connection={dashboard.connection} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 z-50 sm:max-w-sm rounded-lg px-4 py-3 text-sm font-medium shadow-lg border flex items-center justify-between gap-3 ${
            toast.kind === 'error'
              ? 'bg-red-700 border-red-800 text-white'
              : 'bg-[#0A1628] border-[#1B3257] text-white'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-white/75 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
