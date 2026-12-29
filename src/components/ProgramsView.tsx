import { useState, type FormEvent } from 'react';
import { CalendarClock, Edit2, Play, Plus, ShieldCheck, Square, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatRelativeTime, formatVolume } from '../lib/format';
import type { DayOfWeek, IrrigationProgram, ProgramStatus, WorkspacePayload } from '../types/smartfarm';

const ALL_DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface ProgramsViewProps {
  workspace: WorkspacePayload;
  onRefresh: () => Promise<void>;
}

export function ProgramsView({ workspace, onRefresh }: ProgramsViewProps) {
  const { programs, farms, devices, user } = workspace;
  const units = user.preferences.units;

  const [statusFilter, setStatusFilter] = useState<'all' | ProgramStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<IrrigationProgram | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [farmId, setFarmId] = useState(farms[0]?.id || '');
  const [zoneId, setZoneId] = useState(farms[0]?.zones[0]?.id || '');
  const [deviceId, setDeviceId] = useState(devices[0]?.id || '');
  const [days, setDays] = useState<DayOfWeek[]>(['Mon', 'Wed', 'Fri']);
  const [startTime, setStartTime] = useState('06:00');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [moistureMin, setMoistureMin] = useState('32');
  const [moistureMax, setMoistureMax] = useState('58');
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const filteredPrograms = programs.filter((p) =>
    statusFilter === 'all' ? true : p.status === statusFilter
  );

  const selectedFormFarm = farms.find((f) => f.id === farmId);
  const farmDevices = devices.filter((d) => d.farmId === farmId);

  const openCreate = () => {
    const firstFarm = farms[0];
    const firstDev = devices.find((d) => d.farmId === firstFarm?.id) || devices[0];
    setEditing(null);
    setName('');
    setFarmId(firstFarm?.id || '');
    setZoneId(firstFarm?.zones[0]?.id || '');
    setDeviceId(firstDev?.id || '');
    setDays(['Mon', 'Wed', 'Fri']);
    setStartTime('06:00');
    setDurationMinutes('45');
    setMoistureMin('32');
    setMoistureMax('58');
    setAutoEnabled(true);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (prog: IrrigationProgram) => {
    setEditing(prog);
    setName(prog.name);
    setFarmId(prog.farmId);
    setZoneId(prog.zoneId);
    setDeviceId(prog.deviceId);
    setDays(prog.days);
    setStartTime(prog.startTime);
    setDurationMinutes(String(prog.durationMinutes));
    setMoistureMin(String(prog.moistureThresholdMin));
    setMoistureMax(String(prog.moistureThresholdMax));
    setAutoEnabled(prog.autoEnabled);
    setError(null);
    setModalOpen(true);
  };

  const toggleDay = (d: DayOfWeek) => {
    setDays((prev) =>
      prev.includes(d) ? (prev.length > 1 ? prev.filter((x) => x !== d) : prev) : [...prev, d]
    );
  };

  const handleFarmSelect = (newFarmId: string) => {
    setFarmId(newFarmId);
    const f = farms.find((x) => x.id === newFarmId);
    setZoneId(f?.zones[0]?.id || '');
    const matchingDev = devices.find((d) => d.farmId === newFarmId);
    setDeviceId(matchingDev?.id || '');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (editing) {
        await api.updateProgram(editing.id, {
          name: name.trim(),
          days,
          startTime,
          durationMinutes: Number(durationMinutes),
          moistureThresholdMin: Number(moistureMin),
          moistureThresholdMax: Number(moistureMax),
          autoEnabled,
        });
      } else {
        await api.createProgram({
          name: name.trim(),
          farmId,
          zoneId,
          deviceId,
          days,
          startTime,
          durationMinutes: Number(durationMinutes),
          moistureThresholdMin: Number(moistureMin),
          moistureThresholdMax: Number(moistureMax),
          autoEnabled,
        });
      }
      await onRefresh();
      setModalOpen(false);
      setFeedback(editing ? 'Irrigation program updated.' : 'Irrigation program created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save program');
    } finally {
      setSaving(false);
    }
  };

  const handleStart = async (prog: IrrigationProgram) => {
    setError(null);
    setFeedback(null);
    setBusyId(prog.id);
    try {
      const res = await api.startProgram(prog.id);
      await onRefresh();
      setFeedback(`Manual start queued (${res.command.id}) for "${prog.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start irrigation');
    } finally {
      setBusyId(null);
    }
  };

  const handleStop = async (prog: IrrigationProgram) => {
    setError(null);
    setFeedback(null);
    setBusyId(prog.id);
    try {
      await api.stopProgram(prog.id);
      await onRefresh();
      setFeedback(`Stop command dispatched for "${prog.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to stop irrigation');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAuto = async (prog: IrrigationProgram) => {
    setBusyId(prog.id);
    setError(null);
    try {
      await api.updateProgram(prog.id, { autoEnabled: !prog.autoEnabled });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update automatic mode');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (progId: string) => {
    setBusyId(progId);
    try {
      await api.deleteProgram(progId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete program');
    } finally {
      setBusyId(null);
    }
  };

  const lookupZone = (fId: string, zId: string) => {
    const f = farms.find((x) => x.id === fId);
    const z = f?.zones.find((x) => x.id === zId);
    return { farmName: f?.name || 'Unknown Farm', zoneName: z ? `${z.name} (${z.plotCode})` : zId };
  };

  const canCreateProgram = farms.some((f) => f.zones.length > 0) && devices.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Irrigation Programs</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Deterministic schedule & soil-moisture rule engine with safety interlocks and manual override
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          disabled={!canCreateProgram}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Program</span>
        </button>
      </div>

      {/* Deterministic Logic Explanation Strip */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#14532D] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            <span className="font-semibold text-slate-900">Deterministic Control Rule:</span> Start when soil moisture drops below minimum threshold AND auto-irrigation is enabled AND tank level, dry-run, and sensor health checks pass. Stop immediately when target moisture or maximum pump runtime is reached.
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0 self-start md:self-center">
          {(['all', 'active', 'scheduled', 'completed', 'stopped'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {!canCreateProgram && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950">
          Add at least one Farm with an Irrigation Zone and register an ESP32 Controller before creating irrigation programs.
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {error && !modalOpen && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      )}

      {/* Program Cards */}
      {filteredPrograms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-12 text-center">
          <CalendarClock className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-900">No irrigation programs in this view</h3>
          <p className="text-sm text-slate-500 mt-1">
            Create a scheduled or moisture-threshold program to automate valves and pumps.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filteredPrograms.map((prog) => {
            const { farmName, zoneName } = lookupZone(prog.farmId, prog.zoneId);
            const dev = devices.find((d) => d.id === prog.deviceId);
            const isActive = prog.status === 'active';
            const statusColor =
              prog.status === 'active'
                ? 'text-[#0284C7]'
                : prog.status === 'scheduled'
                ? 'text-[#14532D]'
                : prog.status === 'completed'
                ? 'text-slate-700'
                : 'text-slate-500';

            return (
              <div key={prog.id} className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className={`font-bold uppercase tracking-wide ${statusColor}`}>
                          {prog.status}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500 truncate">{farmName}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 mt-1 leading-snug">{prog.name}</h3>
                      <div className="text-xs text-slate-500 mt-1">
                        Zone: <span className="text-slate-800 font-medium">{zoneName}</span> · Controller:{' '}
                        <span className="font-mono text-slate-800">{dev?.deviceUid || 'Unassigned'}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(prog)}
                        aria-label={`Edit ${prog.name}`}
                        className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(prog.id)}
                        disabled={busyId === prog.id}
                        aria-label={`Delete ${prog.name}`}
                        className="w-9 h-9 rounded-lg hover:bg-red-50 flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Key Parameters Grid */}
                  <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-500">Schedule</div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                        {prog.startTime} · {prog.durationMinutes}m
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{prog.days.join(', ')}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Moisture Band</div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                        &lt;{prog.moistureThresholdMin}% → {prog.moistureThresholdMax}%
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Auto: {prog.autoEnabled ? 'Enabled' : 'Disabled'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Cumulative Volume</div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                        {formatVolume(prog.totalWaterLiters, units)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Last: {formatRelativeTime(prog.lastExecution)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 text-xs text-slate-500">
                    Next scheduled run:{' '}
                    <span className="font-medium text-slate-700">
                      {prog.nextExecution ? formatDateTime(prog.nextExecution) : 'Not scheduled (Auto off)'}
                    </span>
                  </div>
                </div>

                {/* Controls Footer */}
                <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={prog.autoEnabled}
                      disabled={busyId === prog.id}
                      onChange={() => handleToggleAuto(prog)}
                      className="w-4 h-4 accent-[#14532D] rounded cursor-pointer"
                    />
                    <span>Automatic Moisture Trigger</span>
                  </label>

                  <div className="flex items-center gap-2">
                    {isActive ? (
                      <button
                        type="button"
                        disabled={busyId === prog.id}
                        onClick={() => handleStop(prog)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop Now</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === prog.id}
                        onClick={() => handleStart(prog)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Manual Start</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Program Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? 'Edit Irrigation Program' : 'Create Irrigation Program'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Program Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Dawn Drip Pulse — North Block"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {!editing && (
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Farm</label>
                    <select
                      required
                      value={farmId}
                      onChange={(e) => handleFarmSelect(e.target.value)}
                      className="w-full h-11 px-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    >
                      {farms.map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Irrigation Zone</label>
                    <select
                      required
                      value={zoneId}
                      onChange={(e) => setZoneId(e.target.value)}
                      className="w-full h-11 px-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    >
                      {(selectedFormFarm?.zones || []).map((z) => (
                        <option key={z.id} value={z.id}>{z.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">ESP32 Controller</label>
                    <select
                      required
                      value={deviceId}
                      onChange={(e) => setDeviceId(e.target.value)}
                      className="w-full h-11 px-2.5 rounded-xl border border-slate-300 text-xs bg-white"
                    >
                      {(farmDevices.length ? farmDevices : devices).map((d) => (
                        <option key={d.id} value={d.id}>{d.deviceUid}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Irrigation Days</label>
                <div className="grid grid-cols-7 gap-1.5">
                  {ALL_DAYS.map((day) => {
                    const active = days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`h-10 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#14532D] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (minutes)</label>
                  <input
                    type="number"
                    min="1"
                    max="360"
                    required
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Moisture Threshold (%)
                  </label>
                  <input
                    type="number"
                    min="5"
                    max="85"
                    required
                    value={moistureMin}
                    onChange={(e) => setMoistureMin(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Stop Moisture (%)
                  </label>
                  <input
                    type="number"
                    min="10"
                    max="95"
                    required
                    value={moistureMax}
                    onChange={(e) => setMoistureMax(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoEnabled}
                  onChange={(e) => setAutoEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D] cursor-pointer"
                />
                <span>Enable deterministic automatic moisture irrigation</span>
              </label>

              <div className="pt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-semibold cursor-pointer"
                >
                  {saving ? 'Saving…' : editing ? 'Save Program' : 'Create Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
