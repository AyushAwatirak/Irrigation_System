import { useState } from 'react';
import { History, Terminal } from 'lucide-react';
import { formatDateTime, formatVolume } from '../lib/format';
import type { WorkspacePayload } from '../types/smartfarm';

interface HistoryViewProps {
  workspace: WorkspacePayload;
}

export function HistoryView({ workspace }: HistoryViewProps) {
  const { history, commands, farms, devices, user } = workspace;
  const units = user.preferences.units;

  const [tab, setTab] = useState<'executions' | 'commands'>('executions');
  const [triggerFilter, setTriggerFilter] = useState<'all' | 'automatic' | 'scheduled' | 'manual'>('all');

  const filteredHistory = history.filter((h) =>
    triggerFilter === 'all' ? true : h.triggerType === triggerFilter
  );

  const getFarmAndZone = (farmId: string, zoneId: string | null) => {
    const f = farms.find((x) => x.id === farmId);
    const z = zoneId ? f?.zones.find((x) => x.id === zoneId) : undefined;
    return `${f?.name || 'Farm'}${z ? ` · ${z.plotCode}` : ''}`;
  };

  const getDeviceUid = (deviceId: string) =>
    devices.find((d) => d.id === deviceId)?.deviceUid || deviceId;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Irrigation History & Command Log</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Complete audit trail of watering cycles, stop reasons, and validated ESP32 command acknowledgements
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-white border border-[#E2E8E5] rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('executions')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'executions' ? 'bg-[#14532D] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Irrigation Cycles ({history.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('commands')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'commands' ? 'bg-[#14532D] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>ESP32 Commands ({commands.length})</span>
          </button>
        </div>
      </div>

      {tab === 'executions' && (
        <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700">Filter by Trigger Source</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(['all', 'automatic', 'scheduled', 'manual'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTriggerFilter(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    triggerFilter === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No irrigation execution logs recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-5">Program & Zone</th>
                    <th className="py-3 px-4">Trigger</th>
                    <th className="py-3 px-4">Started</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                    <th className="py-3 px-4 text-right">Volume</th>
                    <th className="py-3 px-4 text-right">Moisture Δ</th>
                    <th className="py-3 px-5">Status & Stop Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredHistory.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900 text-sm">{log.programName}</div>
                        <div className="text-slate-500 mt-0.5">
                          {getFarmAndZone(log.farmId, log.zoneId)} · {log.source === 'demo' ? 'DEMO' : 'HARDWARE'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 capitalize font-medium text-slate-700">{log.triggerType}</td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTime(log.startedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {log.durationMinutes} min
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatVolume(log.waterLiters, units)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {log.startMoisture}% → {log.endMoisture !== null ? `${log.endMoisture}%` : '…'}
                      </td>
                      <td className="py-3.5 px-5">
                        <div
                          className={`font-semibold capitalize ${
                            log.status === 'running'
                              ? 'text-[#0284C7]'
                              : log.status === 'aborted_safety'
                              ? 'text-red-600'
                              : 'text-[#14532D]'
                          }`}
                        >
                          {log.status.replace('_', ' ')}
                        </div>
                        <div className="text-slate-500 mt-0.5">{log.stopReason}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'commands' && (
        <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden">
          {commands.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No controller commands have been queued yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-5">Command ID</th>
                    <th className="py-3 px-4">ESP32 Device</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5">Acknowledgement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {commands.map((cmd) => (
                    <tr key={cmd.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-5 font-mono text-slate-800">{cmd.id}</td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                        {getDeviceUid(cmd.deviceId)}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-[#14532D]">
                        {cmd.action}
                        {cmd.durationMinutes ? ` (${cmd.durationMinutes}m)` : ''}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTime(cmd.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 capitalize font-semibold text-slate-800">{cmd.status}</td>
                      <td className="py-3.5 px-5 text-slate-600">{cmd.ackMessage || 'Awaiting ESP32 poll'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
