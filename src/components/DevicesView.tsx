import { useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Code2,
  Copy,
  Cpu,
  KeyRound,
  OctagonAlert,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatRelativeTime, formatTemp } from '../lib/format';
import type { Esp32Device, WorkspacePayload } from '../types/smartfarm';

const CONTROLLER_IMAGE_URL = '/src/assets/images/controller_esp32_field_1797391613324.jpg';

interface DevicesViewProps {
  workspace: WorkspacePayload;
  onRefresh: () => Promise<void>;
}

export function DevicesView({ workspace, onRefresh }: DevicesViewProps) {
  const { devices, farms, user } = workspace;
  const units = user.preferences.units;

  const [registerOpen, setRegisterOpen] = useState(false);
  const [configDevice, setConfigDevice] = useState<Esp32Device | null>(null);
  const [configTab, setConfigTab] = useState<'safety' | 'firmware' | 'simulator'>('safety');

  const [provisionedSecret, setProvisionedSecret] = useState<string | null>(null);
  const [firmwareCode, setFirmwareCode] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  // Registration form
  const [deviceUid, setDeviceUid] = useState('ESP32-SF-');
  const [devName, setDevName] = useState('');
  const [farmId, setFarmId] = useState(farms[0]?.id || '');
  const [selectedZones, setSelectedZones] = useState<string[]>(
    farms[0]?.zones[0] ? [farms[0].zones[0].id] : []
  );
  const [maxRuntime, setMaxRuntime] = useState('90');
  const [minTank, setMinTank] = useState('15');
  const [dryRunProtected, setDryRunProtected] = useState(true);

  // Edit Safety form
  const [editName, setEditName] = useState('');
  const [editMaxRuntime, setEditMaxRuntime] = useState('90');
  const [editMinTank, setEditMinTank] = useState('15');
  const [editDryRun, setEditDryRun] = useState(true);

  // Simulator form (clearly marked DEMO)
  const [simMoisture, setSimMoisture] = useState('28');
  const [simTemp, setSimTemp] = useState('26.5');
  const [simHumidity, setSimHumidity] = useState('44');
  const [simTank, setSimTank] = useState('72');
  const [simRain, setSimRain] = useState('0');
  const [simFlow, setSimFlow] = useState('41');
  const [simHealth, setSimHealth] = useState<'ok' | 'disconnected' | 'dry_run_fault'>('ok');

  const openRegister = () => {
    const f = farms[0];
    setDeviceUid(`ESP32-SF-${Math.floor(100 + Math.random() * 900)}`);
    setDevName('');
    setFarmId(f?.id || '');
    setSelectedZones(f?.zones[0] ? [f.zones[0].id] : []);
    setMaxRuntime('90');
    setMinTank('15');
    setDryRunProtected(true);
    setProvisionedSecret(null);
    setError(null);
    setRegisterOpen(true);
  };

  const openConfig = async (dev: Esp32Device, tab: 'safety' | 'firmware' | 'simulator' = 'safety') => {
    setConfigDevice(dev);
    setConfigTab(tab);
    setEditName(dev.name);
    setEditMaxRuntime(String(dev.maxRuntimeMinutes));
    setEditMinTank(String(dev.minTankLevelPct));
    setEditDryRun(dev.dryRunProtected);
    setProvisionedSecret(null);
    setSimResult(null);
    setError(null);

    if (dev.latestReading) {
      setSimMoisture(String(dev.latestReading.soilMoisture));
      setSimTemp(String(dev.latestReading.temperature));
      setSimHumidity(String(dev.latestReading.humidity));
      setSimTank(String(dev.latestReading.waterTankLevel));
      setSimRain(String(dev.latestReading.rainfallMm));
      setSimFlow(String(dev.pumpStatus === 'running' ? 40 : 0));
    }

    try {
      const fw = await api.getDeviceFirmware(dev.id);
      setFirmwareCode(fw.firmwareSnippet);
    } catch {
      setFirmwareCode('');
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.createDevice({
        deviceUid: deviceUid.trim().toUpperCase(),
        name: devName.trim(),
        farmId,
        zoneIds: selectedZones,
        maxRuntimeMinutes: Number(maxRuntime),
        minTankLevelPct: Number(minTank),
        dryRunProtected,
      });
      await onRefresh();
      setRegisterOpen(false);
      setConfigDevice(res.device);
      setConfigTab('firmware');
      setProvisionedSecret(res.provisionedToken);
      setFirmwareCode(res.firmwareSnippet);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register ESP32 controller');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSafety = async (e: FormEvent) => {
    e.preventDefault();
    if (!configDevice) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.updateDevice(configDevice.id, {
        name: editName.trim(),
        maxRuntimeMinutes: Number(editMaxRuntime),
        minTankLevelPct: Number(editMinTank),
        dryRunProtected: editDryRun,
      });
      setConfigDevice(res.device);
      await onRefresh();
      const fw = await api.getDeviceFirmware(res.device.id);
      setFirmwareCode(fw.firmwareSnippet);
      setSimResult('Safety configuration synced and SYNC_CONFIG command queued for ESP32.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update device settings');
    } finally {
      setBusy(false);
    }
  };

  const handleRotateSecret = async () => {
    if (!configDevice) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.rotateDeviceToken(configDevice.id);
      setProvisionedSecret(res.provisionedToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to rotate device token');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async (e: FormEvent) => {
    e.preventDefault();
    if (!configDevice) return;
    setBusy(true);
    setError(null);
    setSimResult(null);
    try {
      const res = await api.simulateDeviceReading(configDevice.id, {
        zoneId: configDevice.zoneIds[0],
        soilMoisture: Number(simMoisture),
        temperature: Number(simTemp),
        humidity: Number(simHumidity),
        waterTankLevel: Number(simTank),
        rainfallMm: Number(simRain),
        flowRateLpm: Number(simFlow),
        sensorHealth: simHealth,
      });
      setConfigDevice(res.device);
      await onRefresh();
      setSimResult(`Engine Decision [${res.decision.action}]: ${res.decision.reason}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEmergencyToggle = async (dev: Esp32Device) => {
    setBusy(true);
    setError(null);
    try {
      if (dev.emergencyStopped || dev.pumpStatus === 'emergency_stopped') {
        await api.clearEmergencyDevice(dev.id);
      } else {
        await api.emergencyStopDevice(dev.id);
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch emergency override');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDevice = async (id: string) => {
    setBusy(true);
    try {
      await api.deleteDevice(id);
      if (configDevice?.id === id) setConfigDevice(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove controller');
    } finally {
      setBusy(false);
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const activeFarmForReg = farms.find((f) => f.id === farmId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">ESP32 Controllers & Sensors</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Register hardware nodes with cryptographic tokens, monitor live probes, and enforce local failsafes
          </p>
        </div>

        <button
          type="button"
          onClick={openRegister}
          disabled={farms.length === 0}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Register ESP32</span>
        </button>
      </div>

      {farms.length === 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-950">
          Create a Farm first so you can bind your ESP32 controllers to real agricultural plots.
        </div>
      )}

      {error && !registerOpen && !configDevice && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      )}

      {/* Devices Grid or Empty Hardware Onboarding */}
      {devices.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden grid md:grid-cols-12 items-stretch">
          <div className="md:col-span-5 bg-slate-100 relative min-h-[220px]">
            {!imgFailed ? (
              <img
                src={CONTROLLER_IMAGE_URL}
                alt="Industrial IP67 weatherproof ESP32 smart irrigation controller hardware unit"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-slate-100">
                <Cpu className="w-12 h-12 text-slate-400" />
              </div>
            )}
          </div>
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <h2 className="text-xl font-bold text-slate-900">Connect Your First ESP32 Controller</h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Each ESP32 receives a unique hashed API token for HTTPS telemetry upload, heartbeat verification, command delivery, and local offline failsafe protection.
            </p>
            <div className="mt-5">
              <button
                type="button"
                disabled={farms.length === 0}
                onClick={openRegister}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                Register ESP32 Device
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid xl:grid-cols-2 gap-5">
          {devices.map((dev) => {
            const farm = farms.find((f) => f.id === dev.farmId);
            const r = dev.latestReading;
            const isEmergency = dev.emergencyStopped || dev.pumpStatus === 'emergency_stopped';
            const isRunning = dev.pumpStatus === 'running';

            return (
              <div key={dev.id} className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          dev.online ? 'text-[#14532D]' : 'text-slate-400'
                        }`}
                      >
                        {dev.online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                        {dev.online ? 'Online' : 'Offline'}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono font-semibold text-slate-700">{dev.deviceUid}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-[#0284C7]">
                        {dev.source === 'demo' ? 'DEMO DATA' : 'HARDWARE'}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mt-1">{dev.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {farm?.name || 'Unassigned Farm'} · Firmware {dev.firmwareVersion} · Seen{' '}
                      {formatRelativeTime(dev.lastSeen)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openConfig(dev, 'safety')}
                      aria-label={`Configure ${dev.name}`}
                      className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
                    >
                      <Settings2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDevice(dev.id)}
                      disabled={busy}
                      aria-label={`Remove ${dev.name}`}
                      className="w-9 h-9 rounded-lg hover:bg-red-50 flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Live Telemetry Values */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 mt-5 pt-4 border-t border-slate-100">
                  <div>
                    <div className="text-[11px] text-slate-500">Moisture</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {r ? `${r.soilMoisture}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Temp</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {r ? formatTemp(r.temperature, units) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Humidity</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {r ? `${r.humidity}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Tank</div>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                        r && r.waterTankLevel <= dev.minTankLevelPct ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {r ? `${r.waterTankLevel}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Flow</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {r ? `${r.flowRateLpm} L/m` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Battery</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {dev.batteryVoltage.toFixed(1)}V
                    </div>
                  </div>
                </div>

                {/* Health & Safety Status Line */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>
                      Pump:{' '}
                      <strong
                        className={
                          isEmergency
                            ? 'text-red-600'
                            : isRunning
                            ? 'text-[#0284C7]'
                            : dev.pumpStatus === 'fault'
                            ? 'text-red-600'
                            : 'text-slate-900'
                        }
                      >
                        {dev.pumpStatus.replace('_', ' ')}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Sensor Health:{' '}
                      <strong className={dev.sensorHealth === 'ok' ? 'text-[#14532D]' : 'text-red-600'}>
                        {dev.sensorHealth.replace('_', ' ')}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>Max run: {dev.maxRuntimeMinutes}m</span>
                    <span>·</span>
                    <span>Signal: {dev.rssi} dBm</span>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openConfig(dev, 'firmware')}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5 text-[#14532D]" />
                      <span>Firmware & API</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openConfig(dev, 'simulator')}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Activity className="w-3.5 h-3.5 text-[#0284C7]" />
                      <span>Test Sensor Rule (Demo)</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleEmergencyToggle(dev)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      isEmergency
                        ? 'bg-[#14532D] hover:bg-[#166534] text-white'
                        : 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200'
                    }`}
                  >
                    <OctagonAlert className="w-3.5 h-3.5" />
                    <span>{isEmergency ? 'Clear E-Stop' : 'Emergency Stop'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Register ESP32 Modal */}
      {registerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Register ESP32 Controller</h3>
              <button
                type="button"
                onClick={() => setRegisterOpen(false)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
            )}

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unique Device ID</label>
                  <input
                    type="text"
                    required
                    value={deviceUid}
                    onChange={(e) => setDeviceUid(e.target.value)}
                    placeholder="ESP32-SF-901"
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Controller Name</label>
                  <input
                    type="text"
                    required
                    value={devName}
                    onChange={(e) => setDevName(e.target.value)}
                    placeholder="North Pump Manifold"
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assign to Farm</label>
                <select
                  required
                  value={farmId}
                  onChange={(e) => {
                    setFarmId(e.target.value);
                    const f = farms.find((x) => x.id === e.target.value);
                    setSelectedZones(f?.zones[0] ? [f.zones[0].id] : []);
                  }}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>

              {activeFarmForReg && activeFarmForReg.zones.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Assigned Irrigation Zones</label>
                  <div className="flex flex-wrap gap-2">
                    {activeFarmForReg.zones.map((z) => {
                      const checked = selectedZones.includes(z.id);
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() =>
                            setSelectedZones((prev) =>
                              prev.includes(z.id) ? prev.filter((x) => x !== z.id) : [...prev, z.id]
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                            checked
                              ? 'bg-[#14532D] text-white border-[#14532D]'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {z.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Max Pump Runtime (min)
                  </label>
                  <input
                    type="number"
                    min="5"
                    max="360"
                    required
                    value={maxRuntime}
                    onChange={(e) => setMaxRuntime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Min Water Tank Safety Floor (%)
                  </label>
                  <input
                    type="number"
                    min="5"
                    max="60"
                    required
                    value={minTank}
                    onChange={(e) => setMinTank(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dryRunProtected}
                  onChange={(e) => setDryRunProtected(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] cursor-pointer"
                />
                <span>Enable pump dry-run zero-flow shutoff protection</span>
              </label>

              <div className="pt-3 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRegisterOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-5 rounded-xl bg-[#14532D] text-white text-sm font-semibold cursor-pointer"
                >
                  {busy ? 'Provisioning…' : 'Register & Generate Token'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Device Configuration / Firmware / Rule Simulator Modal */}
      {configDevice && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <div className="text-xs font-mono text-slate-500">{configDevice.deviceUid}</div>
                <h3 className="text-lg font-bold text-slate-900">{configDevice.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfigDevice(null)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Segmented Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => setConfigTab('safety')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  configTab === 'safety' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Safety Limits
              </button>
              <button
                type="button"
                onClick={() => setConfigTab('firmware')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  configTab === 'firmware' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                ESP32 Firmware & HTTPS API
              </button>
              <button
                type="button"
                onClick={() => setConfigTab('simulator')}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  configTab === 'simulator' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Rule Simulator (DEMO)
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
            )}
            {simResult && (
              <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-950">
                {simResult}
              </div>
            )}

            {configTab === 'safety' && (
              <form onSubmit={handleUpdateSafety} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Controller Name</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Hard Max Pump Duration (min)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="360"
                      required
                      value={editMaxRuntime}
                      onChange={(e) => setEditMaxRuntime(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Min Water Tank Lockout (%)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="60"
                      required
                      value={editMinTank}
                      onChange={(e) => setEditMinTank(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editDryRun}
                    onChange={(e) => setEditDryRun(e.target.checked)}
                    className="w-4 h-4 accent-[#14532D]"
                  />
                  <span>Enforce dry-run pump shutoff when flow drops below 1.0 L/min</span>
                </label>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-5 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    {busy ? 'Syncing…' : 'Save & Queue Config Sync'}
                  </button>
                </div>
              </form>
            )}

            {configTab === 'firmware' && (
              <div className="space-y-4">
                {provisionedSecret ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4" />
                      <span>One-Time Device Secret Token (Copy Now)</span>
                    </div>
                    <p className="text-xs text-amber-900 mt-1">
                      For security, only the SHA-256 hash is stored on the server. Flash this token into your ESP32 NVS storage:
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <code className="flex-1 bg-white border border-amber-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 break-all">
                        {provisionedSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText(provisionedSecret)}
                        className="min-h-[38px] px-3 rounded-lg bg-amber-900 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <span className="text-slate-600">
                      Device secret is stored hashed. Rotate token if reflashing hardware.
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRotateSecret}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Rotate Secret</span>
                    </button>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#14532D]" />
                      <span>ESP32 Local Failsafe & HTTPS Config Header</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(firmwareCode)}
                      className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                    >
                      Copy Code
                    </button>
                  </div>
                  <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                    {firmwareCode || 'Loading firmware configuration…'}
                  </pre>
                </div>
              </div>
            )}

            {configTab === 'simulator' && (
              <form onSubmit={handleSimulate} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950">
                  <strong>DEMO HARDWARE SIMULATOR:</strong> Injects a labeled <code className="font-mono">DEMO</code> telemetry payload into the live deterministic rule engine to verify automatic threshold start, target moisture stop, low-tank lockout, and dry-run protection.
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Soil Moisture (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={simMoisture}
                      onChange={(e) => setSimMoisture(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Water Tank (%)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={simTank}
                      onChange={(e) => setSimTank(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Flow Rate (L/min)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="300"
                      value={simFlow}
                      onChange={(e) => setSimFlow(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Temp (°C)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={simTemp}
                      onChange={(e) => setSimTemp(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Humidity (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={simHumidity}
                      onChange={(e) => setSimHumidity(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Sensor Health</label>
                    <select
                      value={simHealth}
                      onChange={(e) => setSimHealth(e.target.value as 'ok' | 'disconnected' | 'dry_run_fault')}
                      className="w-full h-10 px-2 rounded-xl border border-slate-300 text-xs bg-white"
                    >
                      <option value="ok">Nominal (OK)</option>
                      <option value="disconnected">Sensor Disconnected</option>
                      <option value="dry_run_fault">Dry-Run Fault</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSimMoisture('24');
                      setSimTank('78');
                      setSimFlow('42');
                      setSimHealth('ok');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    Preset: Dry Soil (24%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimMoisture('63');
                      setSimTank('75');
                      setSimFlow('42');
                      setSimHealth('ok');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    Preset: Target Reached (63%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimMoisture('25');
                      setSimTank('9');
                      setSimFlow('0');
                      setSimHealth('ok');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    Preset: Low Tank Lockout (9%)
                  </button>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold cursor-pointer"
                  >
                    {busy ? 'Evaluating Rules…' : 'Send Test Reading & Evaluate Rules'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
