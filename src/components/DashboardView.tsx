import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Cpu,
  Droplets,
  Gauge,
  MapPin,
  OctagonAlert,
  Play,
  Plus,
  Sprout,
  Thermometer,
  Waves,
  Wind,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatArea, formatDateTime, formatRelativeTime, formatTemp, formatVolume } from '../lib/format';
import type { NavSection } from './AppShell';
import type { WorkspacePayload } from '../types/smartfarm';

interface DashboardViewProps {
  workspace: WorkspacePayload;
  onNavigate: (section: NavSection, focusId?: string) => void;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onEmergencyStopAll: () => Promise<void>;
}

export function DashboardView({
  workspace,
  onNavigate,
  onMarkNotificationRead,
  onEmergencyStopAll,
}: DashboardViewProps) {
  const { summary, farms, devices, readings, history, notifications, user } = workspace;
  const units = user.preferences.units;

  const moistureTrend = useMemo(() => {
    const byBucket = new Map<string, { label: string; ts: number; moistureSum: number; tankSum: number; count: number }>();
    const recent = readings.slice(-60);
    for (const r of recent) {
      const d = new Date(r.timestamp);
      const key = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`;
      const existing = byBucket.get(key);
      if (existing) {
        existing.moistureSum += r.soilMoisture;
        existing.tankSum += r.waterTankLevel;
        existing.count += 1;
      } else {
        byBucket.set(key, {
          label: key,
          ts: d.getTime(),
          moistureSum: r.soilMoisture,
          tankSum: r.waterTankLevel,
          count: 1,
        });
      }
    }
    return Array.from(byBucket.values())
      .sort((a, b) => a.ts - b.ts)
      .slice(-14)
      .map((item) => ({
        time: item.label,
        soilMoisture: Number((item.moistureSum / item.count).toFixed(1)),
        waterTank: Number((item.tankSum / item.count).toFixed(1)),
      }));
  }, [readings]);

  const activeAlerts = notifications.filter((n) => !n.read).slice(0, 4);

  const statusTextColor =
    summary.irrigationStatus === 'Active'
      ? 'text-[#0284C7]'
      : summary.irrigationStatus === 'Emergency Stop' || summary.irrigationStatus === 'Attention Required'
      ? 'text-red-600'
      : 'text-[#14532D]';

  return (
    <div className="space-y-6">
      {/* Explicit Demo Data Disclosure */}
      {summary.usingDemoData && (
        <div className="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-sky-950">
            <span className="font-bold tracking-tight mr-2">DEMO MODE</span>
            <span className="text-sky-900">
              Hardware controllers are not physically connected yet. Displaying clearly labeled demonstration readings alongside real deterministic irrigation controls.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="text-xs font-semibold text-[#0369A1] hover:text-sky-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Connect ESP32 Hardware →
          </button>
        </div>
      )}

      {/* Top Operational Status Header + Quick Actions */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {user.organization} · Last sensor update: {formatRelativeTime(summary.lastSensorUpdate)}
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Operations Overview
              </h1>
              <span className={`text-sm font-semibold ${statusTextColor}`}>
                Irrigation Status: {summary.irrigationStatus}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('programs')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Run Program</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('farms')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Farm</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('devices')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Cpu className="w-4 h-4" />
              <span>Add ESP32</span>
            </button>
            {summary.runningPumps > 0 && (
              <button
                type="button"
                onClick={onEmergencyStopAll}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <OctagonAlert className="w-4 h-4" />
                <span>Emergency Stop All</span>
              </button>
            )}
          </div>
        </div>

        {/* Core Asset Totals Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onNavigate('farms')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5 text-[#14532D]" />
              <span>Total Farms</span>
            </div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 group-hover:text-[#14532D] transition-colors">
              {summary.totalFarms}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {formatArea(farms.reduce((s, f) => s + f.areaHectares, 0), units)} managed
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('farms')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#14532D]" />
              <span>Irrigation Zones</span>
            </div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 group-hover:text-[#14532D] transition-colors">
              {summary.totalZones}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {farms.reduce((s, f) => s + f.zones.filter((z) => z.valveStatus === 'open').length, 0)} valves open
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>ESP32 Controllers</span>
            </div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 group-hover:text-[#0284C7] transition-colors">
              {summary.connectedDevices}
              <span className="text-sm font-normal text-slate-400"> / {summary.totalDevices}</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {summary.connectedDevices === summary.totalDevices && summary.totalDevices > 0
                ? 'All nodes online'
                : `${summary.totalDevices - summary.connectedDevices} offline`}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('programs')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>Active Programs</span>
            </div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 group-hover:text-[#0284C7] transition-colors">
              {summary.activePrograms}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {summary.runningPumps > 0 ? `${summary.runningPumps} pump(s) running` : 'Pumps standing by'}
            </div>
          </button>
        </div>
      </div>

      {/* Live Environmental & Hydraulic Telemetry Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Soil Moisture</span>
            <Droplets className="w-4 h-4 text-[#0284C7]" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {summary.avgSoilMoisture !== null ? `${summary.avgSoilMoisture}%` : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {summary.avgSoilMoisture === null
              ? 'Awaiting sensor data'
              : summary.avgSoilMoisture < 32
              ? 'Low moisture band'
              : summary.avgSoilMoisture > 65
              ? 'High moisture band'
              : 'Optimal root zone'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Field Temperature</span>
            <Thermometer className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {formatTemp(summary.avgTemperature, units)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {summary.usingDemoData ? 'Demo probe average' : 'Live canopy probes'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Air Humidity</span>
            <Wind className="w-4 h-4 text-slate-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {summary.avgHumidity !== null ? `${summary.avgHumidity}%` : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">Relative ambient RH</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Water Tank Level</span>
            <Waves className="w-4 h-4 text-[#0284C7]" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
            {summary.avgWaterTankLevel !== null ? `${summary.avgWaterTankLevel}%` : '—'}
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                (summary.avgWaterTankLevel ?? 0) <= 20 ? 'bg-red-500' : 'bg-[#0284C7]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, summary.avgWaterTankLevel ?? 0))}%` }}
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 sm:p-5 col-span-2 md:col-span-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pump Status</span>
            <Gauge className="w-4 h-4 text-[#14532D]" />
          </div>
          <div
            className={`mt-2 text-2xl sm:text-3xl font-bold tracking-tight ${
              summary.runningPumps > 0
                ? 'text-[#0284C7]'
                : summary.irrigationStatus === 'Emergency Stop'
                ? 'text-red-600'
                : 'text-slate-900'
            }`}
          >
            {summary.irrigationStatus === 'Emergency Stop'
              ? 'Halted'
              : summary.runningPumps > 0
              ? 'Running'
              : 'Standby'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {summary.runningPumps} of {summary.totalDevices} active
          </div>
        </div>
      </div>

      {/* Main Split: Telemetry Chart + Active Alerts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Soil Moisture & Tank Reserve Trend
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {summary.usingDemoData
                  ? 'DEMO telemetry series · Upload hardware readings to switch to live field stream'
                  : 'Real-time aggregated controller telemetry across assigned zones'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-[#14532D] hover:underline whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
            >
              Open Full Analytics →
            </button>
          </div>

          {moistureTrend.length > 0 ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={moistureTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="moistureGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14532D" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#14532D" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="tankGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284C7" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#0284C7" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8E5',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="soilMoisture"
                    name="Soil Moisture (%)"
                    stroke="#14532D"
                    strokeWidth={2.2}
                    fill="url(#moistureGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="waterTank"
                    name="Water Tank (%)"
                    stroke="#0284C7"
                    strokeWidth={2}
                    fill="url(#tankGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] flex flex-col items-center justify-center text-center px-4">
              <Droplets className="w-8 h-8 text-slate-300 mb-3" />
              <div className="text-sm font-semibold text-slate-800">No sensor telemetry recorded yet</div>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Register an ESP32 controller and connect your soil probe or send a test reading from the Device screen to begin plotting real moisture trends.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('devices')}
                className="mt-4 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                Register ESP32 Controller
              </button>
            </div>
          )}
        </div>

        {/* Active Alerts Column */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Active Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
            >
              View All ({summary.unreadAlerts})
            </button>
          </div>

          {activeAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <div className="text-sm font-semibold text-slate-800">All clear</div>
              <p className="text-xs text-slate-500 mt-1">
                No unread irrigation or controller alerts at this time.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {activeAlerts.map((alert) => (
                <div key={alert.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          alert.severity === 'critical'
                            ? 'text-red-600'
                            : alert.severity === 'warning'
                            ? 'text-amber-600'
                            : 'text-[#0284C7]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 leading-snug">
                          {alert.title}
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{alert.message}</p>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                          <span className="capitalize font-medium">{alert.severity}</span>
                          <span>·</span>
                          <span>{formatRelativeTime(alert.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onMarkNotificationRead(alert.id)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Farm Overview + Recent Activity */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Farm Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('farms')}
              className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              Manage Farms →
            </button>
          </div>

          {farms.length === 0 ? (
            <div className="py-10 text-center">
              <div className="text-sm font-semibold text-slate-800">No farms configured yet</div>
              <p className="text-xs text-slate-500 mt-1">
                Add your first agricultural estate and define irrigation plots.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('farms')}
                className="mt-4 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                Add First Farm
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {farms.map((farm) => {
                const farmDevices = devices.filter((d) => d.farmId === farm.id);
                const openValves = farm.zones.filter((z) => z.valveStatus === 'open').length;
                return (
                  <button
                    key={farm.id}
                    type="button"
                    onClick={() => onNavigate('map', farm.id)}
                    className="w-full py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{farm.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {farm.locationName} · {farm.cropType} · {formatArea(farm.areaHectares, units)}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {farm.zones.length} zones · {farmDevices.length} controllers ·{' '}
                        <span className={openValves > 0 ? 'text-[#0284C7] font-semibold' : ''}>
                          {openValves > 0 ? `${openValves} irrigating now` : 'Idle'}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Recent Irrigation Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              Full History →
            </button>
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center">
              <div className="text-sm font-semibold text-slate-800">No execution logs yet</div>
              <p className="text-xs text-slate-500 mt-1">
                Scheduled, automatic, and manual irrigation runs will appear here with volume totals.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.slice(0, 5).map((item) => (
                <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{item.programName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      <span className="capitalize">{item.triggerType}</span> · {formatDateTime(item.startedAt)} ·{' '}
                      <span className="capitalize font-medium text-slate-700">{item.status.replace('_', ' ')}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {formatVolume(item.waterLiters, units)}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      {item.durationMinutes} min
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
