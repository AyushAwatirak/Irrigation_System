import { useState, type FormEvent } from 'react';
import { CheckCircle2, LogOut, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import type { UnitSystem, UserProfile } from '../types/smartfarm';

const AVATAR_IMAGE_URL = '/src/assets/images/agronomist_avatar_1797391616231.jpg';

interface ProfileViewProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => Promise<void>;
}

export function ProfileView({ user, onUserUpdated, onLogout }: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [organization, setOrganization] = useState(user.organization);
  const [units, setUnits] = useState<UnitSystem>(user.preferences.units);
  const [alertLowMoisture, setAlertLowMoisture] = useState(user.preferences.alertLowMoisture);
  const [alertTankLow, setAlertTankLow] = useState(user.preferences.alertTankLow);
  const [alertDeviceOffline, setAlertDeviceOffline] = useState(user.preferences.alertDeviceOffline);
  const [alertIrrigationEvents, setAlertIrrigationEvents] = useState(user.preferences.alertIrrigationEvents);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const res = await api.updateProfile({
        name: name.trim(),
        organization: organization.trim(),
        preferences: {
          units,
          alertLowMoisture,
          alertTankLow,
          alertDeviceOffline,
          alertIrrigationEvents,
        },
      });
      onUserUpdated(res.user);
      setSavedMsg('Profile and measurement preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Profile & Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage your grower account, measurement units, and alert routing
        </p>
      </div>

      {/* Account Header Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {!imgFailed ? (
            <img
              src={AVATAR_IMAGE_URL}
              alt={`${user.name} profile portrait`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-[#14532D] text-white font-bold text-xl flex items-center justify-center shrink-0">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="text-lg font-bold text-slate-900">{user.name}</h2>
            <div className="text-sm text-slate-600">{user.email}</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {user.organization} · {user.isDemo ? 'Demo Workspace Session' : 'Private Grower Account'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-slate-500" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-[#E2E8E5] p-6 space-y-6">
        {savedMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Farm Organization</label>
            <input
              type="text"
              required
              minLength={2}
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100">
          <label className="block text-xs font-semibold text-slate-700 mb-2">Measurement Units</label>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setUnits('metric')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                units === 'metric' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Metric (°C, Hectares, Liters / m³)
            </button>
            <button
              type="button"
              onClick={() => setUnits('imperial')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                units === 'imperial' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Imperial (°F, Acres, Gallons)
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="text-xs font-semibold text-slate-700">Alert & Notification Routing</div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={alertLowMoisture}
              onChange={(e) => setAlertLowMoisture(e.target.checked)}
              className="w-4 h-4 accent-[#14532D]"
            />
            <span>Low & high soil moisture threshold breaches</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={alertTankLow}
              onChange={(e) => setAlertTankLow(e.target.checked)}
              className="w-4 h-4 accent-[#14532D]"
            />
            <span>Water tank reserve low & dry-run pump safety lockouts</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={alertDeviceOffline}
              onChange={(e) => setAlertDeviceOffline(e.target.checked)}
              className="w-4 h-4 accent-[#14532D]"
            />
            <span>ESP32 controller offline & disconnected probe alerts</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={alertIrrigationEvents}
              onChange={(e) => setAlertIrrigationEvents(e.target.checked)}
              className="w-4 h-4 accent-[#14532D]"
            />
            <span>Irrigation cycle start, completion, and emergency stop confirmations</span>
          </label>
        </div>

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D]" />
            <span>Account data is isolated per user ID and persisted securely on the server.</span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
