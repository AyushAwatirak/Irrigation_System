import { useMemo, useState } from 'react';
import { BarChart3, Download, Droplets, FileSpreadsheet, Gauge, Sprout } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime, formatVolume } from '../lib/format';
import type { WorkspacePayload } from '../types/smartfarm';

type ReportPeriod = 'daily' | 'weekly' | 'monthly';

interface AnalyticsReportsViewProps {
  workspace: WorkspacePayload;
}

export function AnalyticsReportsView({ workspace }: AnalyticsReportsViewProps) {
  const { history, readings, devices, farms, programs, user, summary } = workspace;
  const units = user.preferences.units;

  const [period, setPeriod] = useState<ReportPeriod>('weekly');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('all');
  const [exporting, setExporting] = useState(false);

  const periodDays = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
  const cutoffMs = Date.now() - periodDays * 24 * 60 * 60 * 1000;

  const periodHistory = useMemo(
    () =>
      history.filter((h) => {
        const inRange = new Date(h.startedAt).getTime() >= cutoffMs;
        const matchDev = selectedDeviceId === 'all' || h.deviceId === selectedDeviceId;
        return inRange && matchDev;
      }),
    [history, cutoffMs, selectedDeviceId]
  );

  const periodReadings = useMemo(
    () =>
      readings.filter((r) => {
        const inRange = new Date(r.timestamp).getTime() >= cutoffMs;
        const matchDev = selectedDeviceId === 'all' || r.deviceId === selectedDeviceId;
        return inRange && matchDev;
      }),
    [readings, cutoffMs, selectedDeviceId]
  );

  const totalWaterLiters = periodHistory.reduce((s, h) => s + h.waterLiters, 0);
  const totalPumpMinutes = periodHistory.reduce((s, h) => s + h.durationMinutes, 0);
  const avgMoisture = periodReadings.length
    ? Number(
        (periodReadings.reduce((s, r) => s + r.soilMoisture, 0) / periodReadings.length).toFixed(1)
      )
    : null;

  // Group water & pump hours by date bucket
  const waterChartData = useMemo(() => {
    const map = new Map<string, { label: string; waterLiters: number; pumpHours: number; sortKey: number }>();
    for (const h of periodHistory) {
      const d = new Date(h.startedAt);
      const label =
        period === 'daily'
          ? `${String(d.getHours()).padStart(2, '0')}:00`
          : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const existing = map.get(label);
      if (existing) {
        existing.waterLiters += h.waterLiters;
        existing.pumpHours = Number((existing.pumpHours + h.durationMinutes / 60).toFixed(2));
      } else {
        map.set(label, {
          label,
          waterLiters: h.waterLiters,
          pumpHours: Number((h.durationMinutes / 60).toFixed(2)),
          sortKey: d.getTime(),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.sortKey - b.sortKey);
  }, [periodHistory, period]);

  // Moisture & temperature historical series
  const sensorSeries = useMemo(() => {
    return periodReadings.slice(-36).map((r) => {
      const d = new Date(r.timestamp);
      return {
        label: `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`,
        moisture: r.soilMoisture,
        temp: r.temperature,
        tank: r.waterTankLevel,
      };
    });
  }, [periodReadings]);

  const handleExportPdf = () => {
    setExporting(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      const periodTitle =
        period === 'daily'
          ? 'Daily Irrigation Report (Last 24 Hours)'
          : period === 'weekly'
          ? 'Weekly Irrigation Report (Last 7 Days)'
          : 'Monthly Irrigation Report (Last 30 Days)';

      doc.setFillColor(20, 83, 45);
      doc.rect(0, 0, 595, 78, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(20);
      doc.text('SmartFarm Irrigation & Agronomy Report', 40, 38);
      doc.setFontSize(10);
      doc.text(
        `${periodTitle}  |  ${user.organization}  |  Generated ${new Date().toLocaleString()}`,
        40,
        58
      );

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(12);
      doc.text('Executive Summary', 40, 108);

      autoTable(doc, {
        startY: 118,
        head: [['Metric', 'Value', 'Notes']],
        body: [
          ['Total Water Consumed', formatVolume(totalWaterLiters, units), `${periodHistory.length} recorded cycles`],
          ['Pump Operating Hours', `${(totalPumpMinutes / 60).toFixed(2)} hrs`, `${totalPumpMinutes} total active minutes`],
          ['Average Soil Moisture', avgMoisture !== null ? `${avgMoisture}%` : 'No readings', `${periodReadings.length} sensor samples`],
          ['Farms & Active Programs', `${farms.length} farms / ${programs.length} programs`, `${devices.filter((d) => d.online).length} of ${devices.length} ESP32 online`],
          ['Data Classification', summary.usingDemoData ? 'DEMO DATA INCLUDED' : 'VERIFIED HARDWARE', 'Deterministic rule-based control'],
        ],
        headStyles: { fillColor: [20, 83, 45] },
        styles: { fontSize: 9 },
      });

      const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 260;

      doc.setFontSize(12);
      doc.text('Irrigation Program Execution History', 40, afterSummaryY + 26);

      autoTable(doc, {
        startY: afterSummaryY + 36,
        head: [['Program', 'Trigger', 'Started', 'Duration', 'Volume', 'Status']],
        body:
          periodHistory.length > 0
            ? periodHistory.slice(0, 25).map((h) => [
                h.programName,
                h.triggerType,
                formatDateTime(h.startedAt),
                `${h.durationMinutes} min`,
                formatVolume(h.waterLiters, units),
                h.status.replace('_', ' '),
              ])
            : [['No cycles executed in selected period', '-', '-', '-', '-', '-']],
        headStyles: { fillColor: [2, 132, 199] },
        styles: { fontSize: 8.5 },
      });

      const afterHistY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 450;
      doc.setFontSize(12);
      doc.text('ESP32 Controller Activity', 40, Math.min(720, afterHistY + 26));

      autoTable(doc, {
        startY: Math.min(730, afterHistY + 36),
        head: [['Device UID', 'Name', 'Status', 'Pump', 'Sensor Health', 'Last Contact']],
        body:
          devices.length > 0
            ? devices.map((d) => [
                d.deviceUid,
                d.name,
                d.online ? 'Online' : 'Offline',
                d.pumpStatus,
                d.sensorHealth,
                formatDateTime(d.lastSeen),
              ])
            : [['No ESP32 controllers registered', '-', '-', '-', '-', '-']],
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 8.5 },
      });

      doc.save(`SmartFarm_${period}_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Reports & Sensor Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Water consumption, pump operating hours, soil moisture history, and downloadable PDF agronomy reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-white border border-[#E2E8E5] rounded-xl">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  period === p ? 'bg-[#14532D] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <select
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            aria-label="Filter by controller"
            className="h-10 px-3 rounded-xl bg-white border border-[#E2E8E5] text-xs font-semibold text-slate-700"
          >
            <option value="all">All Controllers</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.deviceUid} — {d.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPdf}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Generating PDF…' : 'Export PDF Report'}</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Droplets className="w-4 h-4 text-[#0284C7]" />
            <span>Water Consumption</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatVolume(totalWaterLiters, units)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Last {periodDays} {periodDays === 1 ? 'day' : 'days'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Gauge className="w-4 h-4 text-[#14532D]" />
            <span>Pump Operating Hours</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {(totalPumpMinutes / 60).toFixed(1)} hrs
          </div>
          <div className="text-xs text-slate-500 mt-1">{totalPumpMinutes} active minutes</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Sprout className="w-4 h-4 text-[#14532D]" />
            <span>Avg Soil Moisture</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {avgMoisture !== null ? `${avgMoisture}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">{periodReadings.length} recorded samples</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <FileSpreadsheet className="w-4 h-4 text-slate-600" />
            <span>Completed Cycles</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {periodHistory.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {summary.usingDemoData ? 'Includes DEMO records' : 'Verified hardware cycles'}
          </div>
        </div>
      </div>

      {/* Charts Split */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#0284C7]" />
              <span>Water Volume Delivered (Liters)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aggregated irrigation water output across selected {period} window
            </p>
          </div>
          {waterChartData.length > 0 ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waterChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8E5',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="waterLiters" name="Water (Liters)" fill="#0284C7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
              No water delivery cycles recorded in this {period} period yet.
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900">Historical Soil Moisture vs. Thresholds</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dashed reference band marks standard 32%–60% root-zone target range
            </p>
          </div>
          {sensorSeries.length > 0 ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sensorSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8E5',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine y={32} stroke="#D97706" strokeDasharray="4 4" />
                  <ReferenceLine y={60} stroke="#0284C7" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="moisture" name="Soil Moisture (%)" stroke="#14532D" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="temp" name="Temperature (°C)" stroke="#D97706" strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] flex items-center justify-center text-xs text-slate-500">
              No sensor telemetry recorded for this filter yet.
            </div>
          )}
        </div>
      </div>

      {/* Device Activity Table */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Controller Activity & Health Summary</h2>
        </div>
        {devices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No ESP32 controllers registered yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                  <th className="py-3 px-5">Controller</th>
                  <th className="py-3 px-4">Connectivity</th>
                  <th className="py-3 px-4">Pump State</th>
                  <th className="py-3 px-4">Sensor Health</th>
                  <th className="py-3 px-4 text-right">Samples ({period})</th>
                  <th className="py-3 px-5 text-right">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {devices.map((d) => {
                  const sampleCount = periodReadings.filter((r) => r.deviceId === d.id).length;
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-5">
                        <div className="font-semibold text-slate-900">{d.name}</div>
                        <div className="font-mono text-slate-500">{d.deviceUid}</div>
                      </td>
                      <td className={`py-3 px-4 font-semibold ${d.online ? 'text-[#14532D]' : 'text-slate-400'}`}>
                        {d.online ? 'Online' : 'Offline'}
                      </td>
                      <td className="py-3 px-4 capitalize text-slate-800">{d.pumpStatus.replace('_', ' ')}</td>
                      <td className="py-3 px-4 capitalize text-slate-800">{d.sensorHealth.replace('_', ' ')}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">{sampleCount}</td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600">
                        {formatDateTime(d.lastSeen)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
