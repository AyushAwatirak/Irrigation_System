import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  CalendarClock,
  CloudSun,
  Cpu,
  History,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  RefreshCw,
  Sprout,
  User,
  X,
} from 'lucide-react';
import type { WorkspacePayload } from '../types/smartfarm';
import { SmartFarmLogo } from './SmartFarmLogo';

export type NavSection =
  | 'home'
  | 'farms'
  | 'map'
  | 'programs'
  | 'devices'
  | 'analytics'
  | 'weather'
  | 'history'
  | 'notifications'
  | 'profile';

interface AppShellProps {
  workspace: WorkspacePayload;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  children: ReactNode;
}

const BOTTOM_TABS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'home', label: 'Home', icon: LayoutDashboard },
  { id: 'farms', label: 'Farms', icon: Sprout },
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'programs', label: 'Programs', icon: CalendarClock },
  { id: 'devices', label: 'Devices', icon: Cpu },
];

const SECONDARY_LINKS: { id: NavSection; label: string; icon: typeof BarChart3 }[] = [
  { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  { id: 'weather', label: 'Weather Forecast', icon: CloudSun },
  { id: 'history', label: 'Irrigation History', icon: History },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile & Settings', icon: User },
];

const PAGE_TITLES: Record<NavSection, string> = {
  home: 'Home Dashboard',
  farms: 'Farms & Plots',
  map: 'Field Map',
  programs: 'Irrigation Programs',
  devices: 'ESP32 Controllers',
  analytics: 'Analytics & Reports',
  weather: 'Agricultural Weather',
  history: 'Irrigation History',
  notifications: 'Notifications',
  profile: 'Profile & Settings',
};

export function AppShell({
  workspace,
  activeSection,
  onNavigate,
  onRefresh,
  refreshing,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const unread = workspace.summary.unreadAlerts;

  const handleSelect = (sec: NavSection) => {
    onNavigate(sec);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F6F5] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] lg:fixed lg:inset-y-0 bg-white border-r border-[#E2E8E5] z-30">
        <div className="h-16 px-6 flex items-center border-b border-slate-100">
          <SmartFarmLogo size="md" />
        </div>

        <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">
          <div>
            <div className="px-3 mb-2 text-[11px] font-semibold text-slate-400">Operations</div>
            <div className="space-y-1">
              {BOTTOM_TABS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#14532D] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="px-3 mb-2 text-[11px] font-semibold text-slate-400">Insights & System</div>
            <div className="space-y-1">
              {SECONDARY_LINKS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#14532D] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unread > 0 && (
                      <span
                        className={`text-xs font-mono font-bold tabular-nums ${
                          active ? 'text-sky-200' : 'text-[#0284C7]'
                        }`}
                      >
                        {unread}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleSelect('profile')}
            className="w-full p-2.5 rounded-xl hover:bg-slate-50 flex items-center gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#14532D]/10 text-[#14532D] font-bold text-xs flex items-center justify-center shrink-0">
              {workspace.user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate">{workspace.user.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {workspace.user.isDemo ? 'Demo Workspace' : workspace.user.organization}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-[252px] flex flex-col min-h-screen">
        {/* Top Bar (Compact 52px on mobile, 64px on desktop) */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#E2E8E5] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <SmartFarmLogo size="sm" showWordmark={false} />
            </div>
            <span className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {PAGE_TITLES[activeSection]}
            </span>
            {workspace.summary.usingDemoData && (
              <span className="text-[11px] font-bold text-[#0284C7] whitespace-nowrap shrink-0">
                · DEMO
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh sensor data"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#0284C7]' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelect('notifications')}
              aria-label="Open notifications"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unread > 0 && <span className="font-mono text-[#0284C7] font-bold">{unread}</span>}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open additional screens menu"
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (5 Core Sections) */}
      <nav
        aria-label="Primary bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8E5] pb-safe"
      >
        <div className="grid grid-cols-5 h-15 items-center">
          {BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelect(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[#14532D]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Drawer for Secondary Screens */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex justify-end">
          <div className="w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <SmartFarmLogo size="sm" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="w-10 h-10 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-4 space-y-1">
                {SECONDARY_LINKS.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`w-full min-h-[46px] px-3.5 rounded-xl text-sm font-semibold flex items-center justify-between cursor-pointer ${
                        active ? 'bg-[#14532D] text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'notifications' && unread > 0 && (
                        <span className="font-mono text-xs font-bold">{unread}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
              Signed in as <strong className="text-slate-800">{workspace.user.name}</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
