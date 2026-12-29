import type { UnitSystem } from '../types/smartfarm';

export function formatTemp(celsius: number | null | undefined, units: UnitSystem): string {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) return '—';
  if (units === 'imperial') {
    return `${((celsius * 9) / 5 + 32).toFixed(1)} °F`;
  }
  return `${celsius.toFixed(1)} °C`;
}

export function formatArea(hectares: number, units: UnitSystem): string {
  if (units === 'imperial') {
    return `${(hectares * 2.47105).toFixed(1)} ac`;
  }
  return `${hectares.toFixed(1)} ha`;
}

export function formatVolume(liters: number, units: UnitSystem): string {
  if (units === 'imperial') {
    const gal = liters * 0.264172;
    return gal >= 1000 ? `${(gal / 1000).toFixed(2)}k gal` : `${Math.round(gal).toLocaleString()} gal`;
  }
  return liters >= 1000 ? `${(liters / 1000).toFixed(2)} m³` : `${Math.round(liters).toLocaleString()} L`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 0) {
    const aheadMin = Math.round(Math.abs(diffSec) / 60);
    if (aheadMin < 60) return `in ${aheadMin}m`;
    const aheadHr = Math.round(aheadMin / 60);
    if (aheadHr < 48) return `in ${aheadHr}h`;
    return `in ${Math.round(aheadHr / 24)}d`;
  }
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function describeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code <= 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Variable Conditions';
}
