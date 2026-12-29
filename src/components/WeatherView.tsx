import { useEffect, useState } from 'react';
import { CloudRain, CloudSun, Droplets, RefreshCw, Thermometer, Wind } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { describeWmoWeatherCode, formatDateTime, formatTemp } from '../lib/format';
import type { WeatherData, WorkspacePayload } from '../types/smartfarm';

interface WeatherViewProps {
  workspace: WorkspacePayload;
  focusFarmId?: string;
}

export function WeatherView({ workspace, focusFarmId }: WeatherViewProps) {
  const { farms, user } = workspace;
  const units = user.preferences.units;

  const [selectedFarmId, setSelectedFarmId] = useState<string>(
    focusFarmId || farms[0]?.id || ''
  );
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedFarm = farms.find((f) => f.id === selectedFarmId) || farms[0];
  const lat = selectedFarm?.lat ?? 36.7468;
  const lng = selectedFarm?.lng ?? -119.7726;

  const fetchLiveWeather = async (targetLat: number, targetLng: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getWeather(targetLat, targetLng);
      setWeather(data);
    } catch (err) {
      setWeather(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load live meteorological forecast. No fake weather values are displayed.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (focusFarmId && farms.some((f) => f.id === focusFarmId)) {
      setSelectedFarmId(focusFarmId);
    }
  }, [focusFarmId, farms]);

  useEffect(() => {
    fetchLiveWeather(lat, lng);
  }, [lat, lng]);

  const hourlyChart = (weather?.hourly || []).slice(0, 18).map((pt) => ({
    hour: pt.time.slice(11, 16),
    rainProb: pt.rainProbability,
    temp: pt.temperature,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Agricultural Weather & Forecast</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Live meteorological readings and FAO ET0 evapotranspiration from Open-Meteo for exact field coordinates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {farms.length > 0 && (
            <select
              value={selectedFarm?.id || ''}
              onChange={(e) => setSelectedFarmId(e.target.value)}
              aria-label="Select farm for weather"
              className="h-10 px-3.5 rounded-xl bg-white border border-[#E2E8E5] text-xs font-semibold text-slate-800"
            >
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.locationName})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchLiveWeather(lat, lng)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E8E5] hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Live Data</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-900">
          {error}
        </div>
      )}

      {loading && !weather && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-[#E2E8E5] p-5 h-28 animate-pulse" />
          ))}
        </div>
      )}

      {weather && (
        <>
          {/* Current Weather Hero Strip */}
          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-slate-100">
              <div>
                <div className="text-xs text-slate-500">
                  {selectedFarm ? `${selectedFarm.name} · ${selectedFarm.locationName}` : 'Default Agricultural Coordinates'} ·{' '}
                  <span className="font-mono">{weather.lat.toFixed(4)}, {weather.lng.toFixed(4)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2.5">
                  <CloudSun className="w-6 h-6 text-[#0284C7]" />
                  <h2 className="text-xl font-bold text-slate-900">
                    {describeWmoWeatherCode(weather.current.weatherCode)}
                  </h2>
                </div>
              </div>
              <div className="text-xs text-slate-500">
                Source: {weather.source} · Updated {formatDateTime(weather.fetchedAt)}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-5">
              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                  <span>Current Temperature</span>
                </div>
                <div className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900">
                  {formatTemp(weather.current.temperature, units)}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Droplets className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Relative Humidity</span>
                </div>
                <div className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900">
                  {weather.current.humidity}%
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <CloudRain className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Rain Probability</span>
                </div>
                <div className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900">
                  {weather.current.rainProbability}%
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Current precip: {weather.current.precipitationMm} mm
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-slate-600" />
                  <span>Wind Speed</span>
                </div>
                <div className="mt-1.5 text-3xl font-bold font-mono tabular-nums text-slate-900">
                  {weather.current.windSpeed.toFixed(1)} <span className="text-sm font-normal text-slate-500">km/h</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {weather.current.windSpeed > 20 ? 'High drift risk for sprinklers' : 'Favorable for irrigation'}
                </div>
              </div>
            </div>
          </div>

          {/* 18-Hour Rain Probability Chart */}
          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900">Next 18 Hours Precipitation Probability</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Plan irrigation schedules around natural rainfall to avoid over-saturation
            </p>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourlyChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8E5" vertical={false} />
                  <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8E5',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="rainProb" name="Rain Probability (%)" fill="#0284C7" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 7-Day Agronomic Forecast Table */}
          <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">7-Day Agronomic Forecast & Reference ET0</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-4">Condition</th>
                    <th className="py-3 px-4 text-right">Low / High</th>
                    <th className="py-3 px-4 text-right">Rain Prob</th>
                    <th className="py-3 px-4 text-right">Rainfall</th>
                    <th className="py-3 px-4 text-right">Max Wind</th>
                    <th className="py-3 px-5 text-right">ET0 Loss</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {weather.daily.map((day) => (
                    <tr key={day.date} className="hover:bg-slate-50/60">
                      <td className="py-3 px-5 font-semibold text-slate-900 whitespace-nowrap">
                        {new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{describeWmoWeatherCode(day.weatherCode)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatTemp(day.tempMin, units)} / {formatTemp(day.tempMax, units)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0284C7] font-semibold">
                        {day.rainProbability}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {day.precipitationSum.toFixed(1)} mm
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {day.windSpeedMax.toFixed(1)} km/h
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-[#14532D]">
                        {day.et0Mm.toFixed(2)} mm
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
