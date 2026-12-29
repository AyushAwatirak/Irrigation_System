/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AnalyticsReportsView } from './components/AnalyticsReportsView';
import { AppShell, type NavSection } from './components/AppShell';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { DevicesView } from './components/DevicesView';
import { FarmsView } from './components/FarmsView';
import { HistoryView } from './components/HistoryView';
import { MapView } from './components/MapView';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { ProgramsView } from './components/ProgramsView';
import { WeatherView } from './components/WeatherView';
import { api, setAuthToken } from './lib/api';
import type { UserProfile, WorkspacePayload } from './types/smartfarm';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [focusFarmId, setFocusFarmId] = useState<string | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const data = await api.getWorkspace();
      setWorkspace(data);
      setUser(data.user);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load workspace');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    loadWorkspace();
    // Poll gently every 20 seconds for real incoming ESP32 telemetry / commands
    const timer = window.setInterval(() => {
      api
        .getWorkspace()
        .then((data) => {
          setWorkspace(data);
        })
        .catch(() => {});
    }, 20000);
    return () => window.clearInterval(timer);
  }, [user?.id, loadWorkspace]);

  const handleNavigate = (section: NavSection, farmId?: string) => {
    setActiveSection(section);
    if (farmId) setFocusFarmId(farmId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setUser(null);
    setWorkspace(null);
    setActiveSection('home');
  };

  const handleMarkNotificationRead = async (id: string) => {
    await api.markNotificationRead(id);
    await loadWorkspace();
  };

  const handleEmergencyStopAll = async () => {
    if (!workspace) return;
    const running = workspace.devices.filter((d) => d.pumpStatus === 'running');
    await Promise.all(running.map((d) => api.emergencyStopDevice(d.id)));
    await loadWorkspace();
  };

  if (!user) {
    return (
      <AuthView
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
        }}
      />
    );
  }

  if (!workspace) {
    return (
      <div className="min-h-screen bg-[#F4F6F5] flex flex-col items-center justify-center p-6 text-center">
        {loadError ? (
          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 max-w-md space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Unable to sync SmartFarm workspace</h2>
            <p className="text-sm text-slate-600">{loadError}</p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={loadWorkspace}
                className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                Retry Sync
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm font-medium text-slate-600">Loading your SmartFarm workspace…</div>
        )}
      </div>
    );
  }

  return (
    <AppShell
      workspace={workspace}
      activeSection={activeSection}
      onNavigate={(sec) => handleNavigate(sec)}
      onRefresh={loadWorkspace}
      refreshing={refreshing}
    >
      {activeSection === 'home' && (
        <DashboardView
          workspace={workspace}
          onNavigate={handleNavigate}
          onMarkNotificationRead={handleMarkNotificationRead}
          onEmergencyStopAll={handleEmergencyStopAll}
        />
      )}

      {activeSection === 'farms' && (
        <FarmsView
          workspace={workspace}
          onRefresh={loadWorkspace}
          onNavigate={handleNavigate}
        />
      )}

      {activeSection === 'map' && (
        <MapView
          workspace={workspace}
          focusFarmId={focusFarmId}
          onRefresh={loadWorkspace}
          onNavigate={handleNavigate}
        />
      )}

      {activeSection === 'programs' && (
        <ProgramsView workspace={workspace} onRefresh={loadWorkspace} />
      )}

      {activeSection === 'devices' && (
        <DevicesView workspace={workspace} onRefresh={loadWorkspace} />
      )}

      {activeSection === 'analytics' && <AnalyticsReportsView workspace={workspace} />}

      {activeSection === 'weather' && (
        <WeatherView workspace={workspace} focusFarmId={focusFarmId} />
      )}

      {activeSection === 'history' && <HistoryView workspace={workspace} />}

      {activeSection === 'notifications' && (
        <NotificationsView workspace={workspace} onRefresh={loadWorkspace} />
      )}

      {activeSection === 'profile' && (
        <ProfileView
          user={workspace.user}
          onUserUpdated={(updatedUser) => {
            setUser(updatedUser);
            setWorkspace((prev) => (prev ? { ...prev, user: updatedUser } : prev));
          }}
          onLogout={handleLogout}
        />
      )}
    </AppShell>
  );
}
