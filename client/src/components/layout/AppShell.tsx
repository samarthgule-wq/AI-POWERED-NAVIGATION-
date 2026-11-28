import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Camera,
  Compass,
  Contrast,
  Download,
  History,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquare,
  MessageSquareWarning,
  Navigation,
  Route,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Moon,
  Type,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../contexts/AuthContext';
import {
  useAccessibility,
  useAccessibilityConfig,
  useNotificationEngine,
} from '../../contexts/AccessibilityContext';
import { useNetwork } from '../../contexts/NetworkContext';
import { speakText } from '../../lib/speech';
import { Badge, Button } from '../ui/Primitives';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const BASE_NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/routes', label: 'Route Planner', shortLabel: 'Routes', icon: Route },
  { to: '/navigate', label: 'Live Navigation', shortLabel: 'Navigate', icon: Navigation },
  { to: '/vision', label: 'AI Vision Assistant', shortLabel: 'Vision', icon: Camera },
  { to: '/facilities', label: 'Nearby Facilities', shortLabel: 'Places', icon: MapPin },
  { to: '/sign-language', label: 'Sign Language Guide', shortLabel: 'Signs', icon: BookOpen },
  { to: '/emergency', label: 'Emergency SOS', shortLabel: 'SOS', icon: ShieldAlert },
  { to: '/reports', label: 'Community Reports', shortLabel: 'Reports', icon: MessageSquareWarning },
  { to: '/history', label: 'Navigation History', shortLabel: 'History', icon: History },
  { to: '/settings', label: 'Profile & Settings', shortLabel: 'Settings', icon: Settings },
  { to: '/admin', label: 'Admin Dashboard', shortLabel: 'Admin', icon: ShieldCheck, adminOnly: true },
];

const QUICK_COMM_GLOBAL = [
  'I need help.',
  'Please guide me.',
  'I cannot speak. Please communicate using text.',
  'I need medical assistance.',
];

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const { user, logout, updatePreferences } = useAuth();
  const { preferences, resolvedExperience, setPreferencesLocal, announce } =
    useAccessibility();
  const config = useAccessibilityConfig();
  const {
    activeVisualAlert,
    alertHistory,
    acknowledgeAlert,
    clearAlertHistory,
  } = useNotificationEngine();
  const { isOnline, pendingReportsCount, canInstallPwa, promptInstallPwa } =
    useNetwork();
  const navigate = useNavigate();
  const location = useLocation();

  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [showGlobalCommCard, setShowGlobalCommCard] = useState(false);
  const [globalCommText, setGlobalCommText] = useState(QUICK_COMM_GLOBAL[0]);

  useEffect(() => {
    if (config.isBlind && config.spokenAlerts === 'enabled') {
      announce(`${title}. ${subtitle ?? ''}`, { speak: false });
    }
  }, [location.pathname, title, subtitle, config.isBlind, config.spokenAlerts, announce]);

  async function toggleQuickPreference(
    patch: Partial<typeof preferences>
  ) {
    setPreferencesLocal(patch);
    if (user) {
      try {
        await updatePreferences(patch);
      } catch {
        // non-blocking; local state still updated
      }
    }
  }

  const orderedItems = [...BASE_NAV_ITEMS]
    .filter((item) => !item.adminOnly || user?.role === 'ADMIN')
    .map((item) => {
      if (item.to === '/dashboard') {
        if (resolvedExperience === 'BLIND') {
          return { ...item, label: 'Audio Home', shortLabel: 'Audio' };
        }
        if (resolvedExperience === 'DEAF') {
          return { ...item, label: 'Visual Hub', shortLabel: 'Visual' };
        }
        if (resolvedExperience === 'NON_SPEAKING') {
          return { ...item, label: 'Comm Board', shortLabel: 'Speak' };
        }
      }
      if (item.to === '/vision' && config.isBlind) {
        return { ...item, label: 'AI Camera Alerts', shortLabel: 'Camera' };
      }
      return item;
    })
    .sort((a, b) => {
      const idxA = config.navOrder.indexOf(a.to);
      const idxB = config.navOrder.indexOf(b.to);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });

  const mobileItems = orderedItems.slice(0, 5);

  const modeTone =
    resolvedExperience === 'BLIND'
      ? 'blue'
      : resolvedExperience === 'DEAF'
        ? 'amber'
        : resolvedExperience === 'NON_SPEAKING'
          ? 'green'
          : 'slate';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-page)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0A1628] text-white border-r border-slate-800"
        aria-label="Primary Navigation"
      >
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <Link to="/" className="text-lg font-bold tracking-tight text-white">
              NAVIGUIDE AI
            </Link>
            <p className="text-xs text-slate-300">{config.interfaceMode} mode</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {orderedItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  clsx(
                    'flex items-center gap-3 rounded-xl px-4 text-sm font-medium transition-colors',
                    config.isBlind ? 'py-3.5 min-h-[50px] text-base font-semibold' : 'py-3 min-h-[44px]',
                    isActive
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-200 hover:bg-[#0F213E] hover:text-white'
                  )
                }
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
                <p className="truncate text-xs text-slate-300">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
                aria-label="Sign out"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-300 hover:bg-[#0F213E] hover:text-white cursor-pointer"
              >
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          ) : (
            <Button
              variant="primary"
              className="w-full"
              onClick={() => navigate('/auth', { state: { from: location.pathname } })}
            >
              Sign In / Register
            </Button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col pb-24 lg:pb-8">
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur px-4 sm:px-6 py-3.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                to="/"
                className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white"
                aria-label="NAVIGUIDE AI Home"
              >
                <Compass className="h-5 w-5" />
              </Link>
              <div>
                <h1 className="text-lg sm:text-xl font-bold leading-tight">{title}</h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link to="/settings" title="Edit accessibility profile and preferences">
                <Badge tone={modeTone}>
                  {resolvedExperience.replace(/_/g, ' ')} MODE
                </Badge>
              </Link>
              <Badge tone={isOnline ? 'green' : 'amber'}>
                {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {isOnline ? 'Online' : 'Offline Mode'}
              </Badge>

              {pendingReportsCount > 0 && (
                <Badge tone="amber">{pendingReportsCount} queued report(s)</Badge>
              )}

              {canInstallPwa && (
                <Button size="sm" variant="outline" onClick={promptInstallPwa}>
                  <Download className="h-4 w-4" />
                  Install App
                </Button>
              )}

              {config.isBlind && (
                <Button
                  size="sm"
                  variant="primary"
                  aria-label="Read current page title and active profile aloud"
                  onClick={() =>
                    announce(`${title}. ${subtitle ?? ''} ${config.summaryLabel}.`, {
                      speak: true,
                      interrupt: true,
                    })
                  }
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Read Page</span>
                </Button>
              )}

              {config.isNonSpeaking && (
                <Button
                  size="sm"
                  variant="primary"
                  aria-label="Open quick communication card"
                  onClick={() => setShowGlobalCommCard(true)}
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Quick Speak</span>
                </Button>
              )}

              <button
                type="button"
                onClick={() => setShowAlertsPanel((v) => !v)}
                aria-label={`Notification history (${alertHistory.length} alerts)`}
                aria-expanded={showAlertsPanel}
                title="Alert History"
                className={clsx(
                  'min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] cursor-pointer text-xs font-bold',
                  activeVisualAlert
                    ? 'bg-amber-500 text-slate-950 border-amber-600'
                    : 'surface-card'
                )}
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                <span>{alertHistory.length}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void toggleQuickPreference({ highContrast: !preferences.highContrast })
                }
                aria-pressed={preferences.highContrast}
                aria-label="Toggle high contrast mode"
                title="High Contrast"
                className={clsx(
                  'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] cursor-pointer',
                  preferences.highContrast
                    ? 'bg-[#2563EB] text-white'
                    : 'surface-card'
                )}
              >
                <Contrast className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextLarge = !preferences.largeText;
                  void toggleQuickPreference({
                    largeText: nextLarge,
                    textSize: nextLarge ? 'large' : 'normal',
                  });
                }}
                aria-pressed={preferences.largeText}
                aria-label="Toggle large text mode"
                title="Large Text"
                className={clsx(
                  'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] cursor-pointer',
                  preferences.largeText ? 'bg-[#2563EB] text-white' : 'surface-card'
                )}
              >
                <Type className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() =>
                  void toggleQuickPreference({
                    theme: preferences.theme === 'dark' ? 'light' : 'dark',
                  })
                }
                aria-label="Toggle dark or light theme"
                title="Theme"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] surface-card cursor-pointer"
              >
                {preferences.theme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Global Centralized Dynamic Notification Banner */}
        {activeVisualAlert && (config.visualAlerts !== 'disabled' || config.isBlind) && (
          <div className="px-4 sm:px-6 pt-4 max-w-7xl w-full mx-auto">
            <div
              role="alert"
              aria-live={activeVisualAlert.priority === 'CRITICAL' ? 'assertive' : 'polite'}
              className={clsx(
                'rounded-2xl border-2 p-4 flex flex-wrap items-center justify-between gap-3 shadow-md',
                config.isDeaf && preferences.alertSettings?.flashBanner !== false && 'alert-flash-ring',
                activeVisualAlert.priority === 'CRITICAL' || activeVisualAlert.severity === 'HIGH'
                  ? 'border-red-600 bg-red-600 text-white'
                  : activeVisualAlert.severity === 'MEDIUM'
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : 'border-blue-600 bg-blue-600 text-white'
              )}
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-6 w-6 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-black/20">
                      {activeVisualAlert.priority} &bull; {activeVisualAlert.category}
                    </span>
                    <span className="text-xs opacity-90">
                      Channels: {activeVisualAlert.channels.join(', ')}
                    </span>
                  </div>
                  <p className="text-lg font-extrabold mt-1">{activeVisualAlert.title}</p>
                  <p className="text-sm opacity-95">{activeVisualAlert.message}</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="bg-white text-slate-900 border-white font-bold"
                onClick={() => acknowledgeAlert(activeVisualAlert.id)}
              >
                Acknowledge &amp; Dismiss
              </Button>
            </div>
          </div>
        )}

        {/* Alert History Drawer */}
        {showAlertsPanel && (
          <div className="px-4 sm:px-6 pt-4 max-w-7xl w-full mx-auto">
            <section
              aria-label="Notification Alert History"
              className="surface-card rounded-2xl p-4 space-y-3 border-2 border-[#2563EB]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">
                    Dynamic Notification History ({alertHistory.length})
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Adapted for {config.summaryLabel}
                  </p>
                </div>
                <div className="flex gap-2">
                  {alertHistory.length > 0 && (
                    <Button size="sm" variant="outline" onClick={clearAlertHistory}>
                      Clear All
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowAlertsPanel(false)}
                    aria-label="Close alert history"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {alertHistory.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No notifications recorded in this session yet.
                </p>
              ) : (
                <ul className="space-y-2 max-h-60 overflow-y-auto">
                  {alertHistory.map((item) => (
                    <li
                      key={item.id}
                      className="elevated-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold">
                          [{item.priority}] {item.title}
                        </span>{' '}
                        &mdash; {item.message}
                        <p className="text-[var(--text-secondary)] mt-0.5">
                          {new Date(item.createdAt).toLocaleTimeString()} &bull; Channels:{' '}
                          {item.channels.join(', ')}
                        </p>
                      </div>
                      {!item.acknowledged && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => acknowledgeAlert(item.id)}
                        >
                          Acknowledge
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        <main id="main-content" className="flex-1 px-4 sm:px-6 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Global Non-Speaking Quick Communication Card Modal */}
      {showGlobalCommCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick Communication Card"
          className="fixed inset-0 z-50 bg-[#0A1628]/95 text-white p-6 flex flex-col items-center justify-center gap-5"
        >
          <div className="w-full max-w-2xl space-y-4 text-center">
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-300">
              NAVIGUIDE AI &bull; QUICK COMMUNICATION CARD
            </p>
            <textarea
              rows={3}
              value={globalCommText}
              onChange={(e) => setGlobalCommText(e.target.value)}
              aria-label="Communication message"
              className="w-full rounded-2xl border-2 border-emerald-400/50 bg-[#0F213E] p-4 text-2xl font-bold text-white text-center"
            />
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_COMM_GLOBAL.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => setGlobalCommText(phrase)}
                  className="rounded-xl border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/20 cursor-pointer"
                >
                  {phrase}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button
                size="lg"
                variant="primary"
                onClick={() =>
                  speakText(globalCommText, {
                    volume: preferences.alertVolume,
                    lang: preferences.preferredLanguage,
                    rate: preferences.communicationPreferences?.speechRate ?? 0.98,
                  })
                }
              >
                <Volume2 className="h-5 w-5" aria-hidden="true" />
                Speak Aloud
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="bg-white/10 text-white border-slate-500"
                onClick={() => setShowGlobalCommCard(false)}
              >
                <X className="h-5 w-5" aria-hidden="true" />
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur"
        aria-label="Mobile Navigation"
      >
        <div className="grid grid-cols-5">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  clsx(
                    'flex flex-col items-center justify-center py-2 text-[11px] font-semibold min-h-[56px]',
                    isActive
                      ? 'text-[#2563EB]'
                      : 'text-[var(--text-secondary)]'
                  )
                }
              >
                <Icon className="h-5 w-5 mb-0.5" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
