import { useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import { CloudSun, Cpu, Layers, MapPin, Navigation, Plus, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatArea, formatRelativeTime } from '../lib/format';
import type { Farm, WorkspacePayload } from '../types/smartfarm';
import type { NavSection } from './AppShell';

interface MapViewProps {
  workspace: WorkspacePayload;
  focusFarmId?: string;
  onRefresh: () => Promise<void>;
  onNavigate: (section: NavSection, focusId?: string) => void;
}

export function MapView({ workspace, focusFarmId, onRefresh, onNavigate }: MapViewProps) {
  const { farms, devices, user } = workspace;
  const units = user.preferences.units;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlaysRef = useRef<L.LayerGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<'satellite' | 'street'>('satellite');
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(
    focusFarmId || farms[0]?.id || null
  );
  const [placingFarmMode, setPlacingFarmMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [newFarmName, setNewFarmName] = useState('');
  const [newFarmLocation, setNewFarmLocation] = useState('');
  const [newFarmArea, setNewFarmArea] = useState('20');
  const [newFarmCrop, setNewFarmCrop] = useState('Almonds');
  const [newFarmSoil, setNewFarmSoil] = useState('Sandy Loam');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedFarm: Farm | undefined = farms.find((f) => f.id === selectedFarmId) || farms[0];
  const placingModeRef = useRef(placingFarmMode);
  placingModeRef.current = placingFarmMode;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialCenter: [number, number] = selectedFarm
      ? [selectedFarm.lat, selectedFarm.lng]
      : [36.7468, -119.7726];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: selectedFarm ? 14 : 6,
      zoomControl: true,
    });

    const overlays = L.layerGroup().addTo(map);
    overlaysRef.current = overlays;
    mapInstanceRef.current = map;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (placingModeRef.current) {
        setPickedCoords({
          lat: Number(e.latlng.lat.toFixed(5)),
          lng: Number(e.latlng.lng.toFixed(5)),
        });
        setPlacingFarmMode(false);
      }
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      overlaysRef.current = null;
    };
  }, []);

  // Swap tile layer (Satellite vs Street OpenStreetMap)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const layer =
      baseLayer === 'satellite'
        ? L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            {
              attribution: 'Imagery © Esri & Contributors',
              maxZoom: 19,
            }
          )
        : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap Contributors',
            maxZoom: 19,
          });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [baseLayer]);

  // Render Farm pins, Irrigation Zone circles, and ESP32 controller markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const overlays = overlaysRef.current;
    if (!map || !overlays) return;

    overlays.clearLayers();

    const escapeHtml = (input: string) =>
      input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    for (const farm of farms) {
      // Draw irrigation zones as circles
      for (const zone of farm.zones) {
        const isIrrigating = zone.valveStatus === 'open';
        const isFault = zone.valveStatus === 'fault';
        const strokeColor = isFault ? '#DC2626' : isIrrigating ? '#0284C7' : '#14532D';
        const fillColor = isFault ? '#EF4444' : isIrrigating ? '#0EA5E9' : '#22C55E';

        const circle = L.circle([zone.lat, zone.lng], {
          radius: zone.radiusMeters || 180,
          color: strokeColor,
          weight: 2,
          fillColor,
          fillOpacity: isIrrigating ? 0.32 : 0.18,
        });

        circle.bindTooltip(
          escapeHtml(
            `${zone.name} (${zone.plotCode}) — ${isIrrigating ? 'Irrigating' : zone.valveStatus}`
          ),
          { direction: 'top' }
        );
        circle.on('click', () => setSelectedFarmId(farm.id));
        circle.addTo(overlays);
      }

      // Draw Farm marker
      const farmIcon = L.divIcon({
        className: 'smartfarm-map-pin',
        html: `<div style="background:#14532D;color:#FFFFFF;border:2px solid #FFFFFF;border-radius:12px;padding:4px 10px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.28);display:inline-flex;align-items:center;gap:5px;">
          <span>●</span><span>${escapeHtml(farm.name.slice(0, 26))}</span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [40, 14],
      });

      const marker = L.marker([farm.lat, farm.lng], { icon: farmIcon });
      marker.on('click', () => {
        setSelectedFarmId(farm.id);
        map.flyTo([farm.lat, farm.lng], 15, { duration: 0.7 });
      });
      marker.addTo(overlays);
    }

    // Draw ESP32 device markers
    for (const dev of devices) {
      const bg =
        dev.pumpStatus === 'emergency_stopped' || dev.pumpStatus === 'fault'
          ? '#DC2626'
          : dev.pumpStatus === 'running'
          ? '#0284C7'
          : dev.online
          ? '#0F172A'
          : '#64748B';

      const devIcon = L.divIcon({
        className: 'smartfarm-device-pin',
        html: `<div style="background:${bg};color:#FFFFFF;border:2px solid #FFFFFF;border-radius:8px;padding:3px 7px;font-family:monospace;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.25);">
          ${escapeHtml(dev.deviceUid)}
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [36, 12],
      });

      const marker = L.marker([dev.lat, dev.lng], { icon: devIcon });
      marker.bindTooltip(
        escapeHtml(
          `${dev.name} (${dev.online ? 'Online' : 'Offline'}) · Moisture: ${
            dev.latestReading ? `${dev.latestReading.soilMoisture}%` : 'N/A'
          }`
        )
      );
      marker.on('click', () => {
        setSelectedFarmId(dev.farmId);
      });
      marker.addTo(overlays);
    }
  }, [farms, devices]);

  // Fly to focused farm when focusFarmId changes
  useEffect(() => {
    if (!focusFarmId || !mapInstanceRef.current) return;
    const target = farms.find((f) => f.id === focusFarmId);
    if (target) {
      setSelectedFarmId(target.id);
      mapInstanceRef.current.flyTo([target.lat, target.lng], 15, { duration: 0.7 });
    }
  }, [focusFarmId, farms]);

  const flyToFarm = (farm: Farm) => {
    setSelectedFarmId(farm.id);
    mapInstanceRef.current?.flyTo([farm.lat, farm.lng], 15, { duration: 0.7 });
  };

  const handleQuickAddFarm = async (e: FormEvent) => {
    e.preventDefault();
    if (!pickedCoords) return;
    setError(null);
    setSaving(true);
    try {
      const res = await api.createFarm({
        name: newFarmName.trim(),
        locationName: newFarmLocation.trim() || `${pickedCoords.lat.toFixed(3)}, ${pickedCoords.lng.toFixed(3)}`,
        lat: pickedCoords.lat,
        lng: pickedCoords.lng,
        areaHectares: Number(newFarmArea),
        cropType: newFarmCrop,
        soilType: newFarmSoil,
      });
      await onRefresh();
      setPickedCoords(null);
      setNewFarmName('');
      setNewFarmLocation('');
      setSelectedFarmId(res.farm.id);
      mapInstanceRef.current?.flyTo([res.farm.lat, res.farm.lng], 15, { duration: 0.7 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add farm location');
    } finally {
      setSaving(false);
    }
  };

  const selectedDevices = selectedFarm
    ? devices.filter((d) => d.farmId === selectedFarm.id)
    : [];

  return (
    <div className="space-y-4">
      {/* Header & Map Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Interactive Field Map</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inspect farms, irrigation zones, and ESP32 controller positions across satellite and topographic imagery
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-white border border-[#E2E8E5] rounded-xl">
            <button
              type="button"
              onClick={() => setBaseLayer('satellite')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                baseLayer === 'satellite' ? 'bg-[#14532D] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Satellite
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('street')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                baseLayer === 'street' ? 'bg-[#14532D] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Street Map
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPlacingFarmMode((v) => !v)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              placingFarmMode
                ? 'bg-[#0284C7] text-white'
                : 'bg-[#14532D] hover:bg-[#166534] text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>{placingFarmMode ? 'Click Map to Drop Pin…' : 'Add Farm on Map'}</span>
          </button>
        </div>
      </div>

      {/* Quick Farm Navigation Strip */}
      {farms.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0 flex items-center gap-1">
            <Navigation className="w-3.5 h-3.5" />
            Jump to:
          </span>
          {farms.map((farm) => (
            <button
              key={farm.id}
              type="button"
              onClick={() => flyToFarm(farm)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                selectedFarm?.id === farm.id
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white text-slate-700 border-[#E2E8E5] hover:border-slate-300'
              }`}
            >
              {farm.name}
            </button>
          ))}
        </div>
      )}

      {/* Map + Selected Farm Inspector Split */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden relative min-h-[460px] lg:min-h-[580px]">
          {placingFarmMode && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] bg-slate-900/90 text-white text-xs font-medium px-4 py-2 rounded-xl shadow-md">
              Click anywhere on the map to place your new farm marker
            </div>
          )}
          <div ref={mapContainerRef} className="w-full h-[460px] lg:h-[580px]" />

          {/* Compact Map Legend */}
          <div className="px-4 py-2.5 bg-white border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <strong className="text-slate-800">Legend:</strong>
            </span>
            <span>Dark Green Pin · Farm Estate</span>
            <span>Blue Zone · Active Irrigation</span>
            <span>Green Zone · Standby Plot</span>
            <span>Dark Node · ESP32 Controller</span>
          </div>
        </div>

        {/* Farm & Controller Inspector Panel */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E2E8E5] p-5 flex flex-col justify-between">
          {selectedFarm ? (
            <div className="space-y-5">
              <div>
                <div className="text-xs font-medium text-[#14532D] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Selected Estate</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-1">{selectedFarm.name}</h2>
                <div className="text-xs text-slate-500 mt-1">
                  {selectedFarm.locationName} · {formatArea(selectedFarm.areaHectares, units)}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                  {selectedFarm.lat.toFixed(5)}, {selectedFarm.lng.toFixed(5)}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-500">Primary Crop</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{selectedFarm.cropType}</div>
                </div>
                <div>
                  <div className="text-slate-500">Soil Profile</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{selectedFarm.soilType}</div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-2.5">
                  Irrigation Zones ({selectedFarm.zones.length})
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {selectedFarm.zones.map((z) => (
                    <div
                      key={z.id}
                      className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{z.name}</div>
                        <div className="text-slate-500">
                          {z.plotCode} · Target {z.moistureMin}–{z.moistureMax}%
                        </div>
                      </div>
                      <span
                        className={`font-semibold ${
                          z.valveStatus === 'open'
                            ? 'text-[#0284C7]'
                            : z.valveStatus === 'fault'
                            ? 'text-red-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {z.valveStatus === 'open' ? 'Irrigating' : z.valveStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-2.5 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Assigned ESP32 Controllers ({selectedDevices.length})</span>
                </div>
                {selectedDevices.length === 0 ? (
                  <p className="text-xs text-slate-500">No controllers bound to this farm yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedDevices.map((dev) => (
                      <div key={dev.id} className="text-xs py-1.5 border-b border-slate-100 last:border-0">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-slate-900">{dev.deviceUid}</span>
                          <span className={dev.online ? 'text-[#14532D] font-semibold' : 'text-slate-400'}>
                            {dev.online ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          Moisture: {dev.latestReading ? `${dev.latestReading.soilMoisture}%` : '—'} · Seen{' '}
                          {formatRelativeTime(dev.lastSeen)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center">
              <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-800">No farm selected</div>
              <p className="text-xs text-slate-500 mt-1">
                Click "Add Farm on Map" and drop a pin to register your first agricultural site.
              </p>
            </div>
          )}

          {selectedFarm && (
            <div className="pt-5 mt-5 border-t border-slate-100 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('programs')}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold cursor-pointer"
              >
                Manage Programs
              </button>
              <button
                type="button"
                onClick={() => onNavigate('weather', selectedFarm.id)}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CloudSun className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>Local Weather</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Add Farm from Map Coordinate Modal */}
      {pickedCoords && (
        <div className="fixed inset-0 z-[500] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Register Farm at Pin</h3>
                <p className="text-xs font-mono text-slate-500">
                  {pickedCoords.lat}, {pickedCoords.lng}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickedCoords(null)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
            )}

            <form onSubmit={handleQuickAddFarm} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Farm Name</label>
                <input
                  type="text"
                  required
                  value={newFarmName}
                  onChange={(e) => setNewFarmName(e.target.value)}
                  placeholder="South Valley Citrus Block"
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Region / Address</label>
                <input
                  type="text"
                  required
                  value={newFarmLocation}
                  onChange={(e) => setNewFarmLocation(e.target.value)}
                  placeholder="Tulare County, CA"
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Area (ha)</label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    required
                    value={newFarmArea}
                    onChange={(e) => setNewFarmArea(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Crop</label>
                  <input
                    type="text"
                    required
                    value={newFarmCrop}
                    onChange={(e) => setNewFarmCrop(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Soil</label>
                  <input
                    type="text"
                    required
                    value={newFarmSoil}
                    onChange={(e) => setNewFarmSoil(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPickedCoords(null)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                >
                  {saving ? 'Saving…' : 'Create Farm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
