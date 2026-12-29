import { useState, type FormEvent } from 'react';
import { Edit2, MapPin, Plus, Search, Sprout, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatArea } from '../lib/format';
import type { Farm, WorkspacePayload } from '../types/smartfarm';
import type { NavSection } from './AppShell';

const CROP_OPTIONS = [
  'Almonds',
  'Wine Grapes',
  'Citrus Orchards',
  'Strawberries',
  'Tomatoes',
  'Avocados',
  'Olives',
  'Pistachios',
  'Corn / Maize',
  'Alfalfa',
  'Mixed Row Crops',
];

const SOIL_OPTIONS = [
  'Sandy Loam',
  'Silty Loam',
  'Clay Loam',
  'Loam',
  'Sandy Clay',
  'Peat / Organic',
  'Chalky',
];

interface FarmsViewProps {
  workspace: WorkspacePayload;
  onRefresh: () => Promise<void>;
  onNavigate: (section: NavSection, focusId?: string) => void;
}

export function FarmsView({ workspace, onRefresh, onNavigate }: FarmsViewProps) {
  const { farms, devices, user } = workspace;
  const units = user.preferences.units;

  const [query, setQuery] = useState('');
  const [farmModalOpen, setFarmModalOpen] = useState(false);
  const [editingFarm, setEditingFarm] = useState<Farm | null>(null);
  const [zoneModalFarm, setZoneModalFarm] = useState<Farm | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Farm Form State
  const [name, setName] = useState('');
  const [locationName, setLocationName] = useState('');
  const [lat, setLat] = useState('36.7468');
  const [lng, setLng] = useState('-119.7726');
  const [areaHectares, setAreaHectares] = useState('25');
  const [cropType, setCropType] = useState(CROP_OPTIONS[0]);
  const [soilType, setSoilType] = useState(SOIL_OPTIONS[0]);
  const [initialZoneName, setInitialZoneName] = useState('Block A — Primary Drip');

  // Zone Form State
  const [zoneName, setZoneName] = useState('');
  const [plotCode, setPlotCode] = useState('');
  const [zoneArea, setZoneArea] = useState('10');
  const [zoneCrop, setZoneCrop] = useState(CROP_OPTIONS[0]);
  const [zoneSoil, setZoneSoil] = useState(SOIL_OPTIONS[0]);
  const [moistureMin, setMoistureMin] = useState('32');
  const [moistureMax, setMoistureMax] = useState('58');

  const filteredFarms = farms.filter((f) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      f.name.toLowerCase().includes(q) ||
      f.locationName.toLowerCase().includes(q) ||
      f.cropType.toLowerCase().includes(q) ||
      f.zones.some((z) => z.name.toLowerCase().includes(q))
    );
  });

  const openCreateFarm = () => {
    setEditingFarm(null);
    setName('');
    setLocationName('');
    setLat('36.7468');
    setLng('-119.7726');
    setAreaHectares('25');
    setCropType(CROP_OPTIONS[0]);
    setSoilType(SOIL_OPTIONS[0]);
    setInitialZoneName('Block A — Primary Drip');
    setError(null);
    setFarmModalOpen(true);
  };

  const openEditFarm = (farm: Farm) => {
    setEditingFarm(farm);
    setName(farm.name);
    setLocationName(farm.locationName);
    setLat(String(farm.lat));
    setLng(String(farm.lng));
    setAreaHectares(String(farm.areaHectares));
    setCropType(farm.cropType);
    setSoilType(farm.soilType);
    setError(null);
    setFarmModalOpen(true);
  };

  const openAddZone = (farm: Farm) => {
    setZoneModalFarm(farm);
    setZoneName('');
    setPlotCode(`${farm.name.slice(0, 2).toUpperCase()}-Z${farm.zones.length + 1}`);
    setZoneArea(String(Math.max(1, Math.round(farm.areaHectares / Math.max(2, farm.zones.length + 1)))));
    setZoneCrop(farm.cropType);
    setZoneSoil(farm.soilType);
    setMoistureMin('32');
    setMoistureMax('58');
    setError(null);
  };

  const handleSaveFarm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        locationName: locationName.trim(),
        lat: Number(lat),
        lng: Number(lng),
        areaHectares: Number(areaHectares),
        cropType,
        soilType,
      };
      if (editingFarm) {
        await api.updateFarm(editingFarm.id, payload);
      } else {
        await api.createFarm({ ...payload, initialZoneName });
      }
      await onRefresh();
      setFarmModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save farm');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFarm = async (farmId: string) => {
    setSubmitting(true);
    try {
      await api.deleteFarm(farmId);
      setConfirmDeleteId(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete farm');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateZone = async (e: FormEvent) => {
    e.preventDefault();
    if (!zoneModalFarm) return;
    setError(null);
    setSubmitting(true);
    try {
      await api.createZone(zoneModalFarm.id, {
        name: zoneName.trim(),
        plotCode: plotCode.trim(),
        areaHectares: Number(zoneArea),
        cropType: zoneCrop,
        soilType: zoneSoil,
        moistureMin: Number(moistureMin),
        moistureMax: Number(moistureMax),
      });
      await onRefresh();
      setZoneModalFarm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add irrigation zone');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteZone = async (farmId: string, zoneId: string) => {
    try {
      await api.deleteZone(farmId, zoneId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove zone');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Farms & Irrigation Zones</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {farms.length} agricultural estates · {farms.reduce((s, f) => s + f.zones.length, 0)} irrigation plots configured
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateFarm}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Farm</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search farms, crops, locations, or plots…"
          className="w-full h-11 pl-10 pr-4 rounded-xl bg-white border border-[#E2E8E5] text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14532D]/15 focus:border-[#14532D]"
        />
      </div>

      {error && !farmModalOpen && !zoneModalFarm && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      )}

      {/* Farms List */}
      {filteredFarms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8E5] p-12 text-center">
          <Sprout className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-900">
            {farms.length === 0 ? 'No farms added yet' : 'No farms match your search'}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {farms.length === 0
              ? 'Create your first farm with GPS coordinates, soil profile, crop type, and irrigation blocks.'
              : 'Try a different crop, region, or farm name.'}
          </p>
          {farms.length === 0 && (
            <button
              type="button"
              onClick={openCreateFarm}
              className="mt-5 px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold cursor-pointer"
            >
              Add Your First Farm
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {filteredFarms.map((farm) => {
            const farmDevices = devices.filter((d) => d.farmId === farm.id);
            return (
              <div key={farm.id} className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden">
                <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 className="text-lg font-bold text-slate-900">{farm.name}</h2>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {farm.lat.toFixed(4)}, {farm.lng.toFixed(4)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs sm:text-sm text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{farm.locationName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatArea(farm.areaHectares, units)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Crop: {farm.cropType}</span>
                      <span aria-hidden="true">·</span>
                      <span>Soil: {farm.soilType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{farmDevices.length} ESP32 controllers</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('map', farm.id)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#0284C7]" />
                      <span>Show on Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddZone(farm)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#14532D]/10 hover:bg-[#14532D]/15 text-xs font-semibold text-[#14532D] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Plot / Zone</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditFarm(farm)}
                      aria-label={`Edit ${farm.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {confirmDeleteId === farm.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDeleteFarm(farm.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(farm.id)}
                        aria-label={`Delete ${farm.name}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 hover:border-red-200 hover:bg-red-50 flex items-center justify-center text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Plots / Irrigation Zones Table */}
                <div className="overflow-x-auto">
                  {farm.zones.length === 0 ? (
                    <div className="px-6 py-6 text-xs text-slate-500">
                      No irrigation zones yet. Click "Add Plot / Zone" to define blocks and moisture thresholds.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                          <th className="py-2.5 px-5">Plot / Zone</th>
                          <th className="py-2.5 px-4">Crop & Soil</th>
                          <th className="py-2.5 px-4 text-right">Area</th>
                          <th className="py-2.5 px-4 text-right">Moisture Target Band</th>
                          <th className="py-2.5 px-4">Valve Status</th>
                          <th className="py-2.5 px-5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {farm.zones.map((zone) => (
                          <tr key={zone.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-5">
                              <div className="font-semibold text-slate-900">{zone.name}</div>
                              <div className="text-xs font-mono text-slate-500">{zone.plotCode}</div>
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              {zone.cropType} · {zone.soilType}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800">
                              {formatArea(zone.areaHectares, units)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-800">
                              {zone.moistureMin}% – {zone.moistureMax}%
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold">
                              <span
                                className={
                                  zone.valveStatus === 'open'
                                    ? 'text-[#0284C7]'
                                    : zone.valveStatus === 'fault'
                                    ? 'text-red-600'
                                    : 'text-slate-600'
                                }
                              >
                                {zone.valveStatus === 'open'
                                  ? 'Open (Irrigating)'
                                  : zone.valveStatus === 'fault'
                                  ? 'Fault Locked'
                                  : 'Closed'}
                              </span>
                            </td>
                            <td className="py-3 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteZone(farm.id, zone.id)}
                                className="text-xs font-medium text-slate-400 hover:text-red-600 cursor-pointer"
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Farm Modal */}
      {farmModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingFarm ? 'Edit Farm Details' : 'Add New Farm'}
              </h3>
              <button
                type="button"
                onClick={() => setFarmModalOpen(false)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
            )}

            <form onSubmit={handleSaveFarm} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Farm Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Central Valley Pistachio Ranch"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Location / Region</label>
                <input
                  type="text"
                  required
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="e.g., Bakersfield, California"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Area (Hectares)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={areaHectares}
                    onChange={(e) => setAreaHectares(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Crop</label>
                  <select
                    value={cropType}
                    onChange={(e) => setCropType(e.target.value)}
                    className="w-full h-11 px-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {CROP_OPTIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Soil Type</label>
                  <select
                    value={soilType}
                    onChange={(e) => setSoilType(e.target.value)}
                    className="w-full h-11 px-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {SOIL_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              {!editingFarm && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Irrigation Zone Name</label>
                  <input
                    type="text"
                    value={initialZoneName}
                    onChange={(e) => setInitialZoneName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div className="pt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFarmModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Saving…' : editingFarm ? 'Save Changes' : 'Create Farm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Irrigation Zone Modal */}
      {zoneModalFarm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Add Irrigation Plot / Zone</h3>
                <p className="text-xs text-slate-500">{zoneModalFarm.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setZoneModalFarm(null)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
            )}

            <form onSubmit={handleCreateZone} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Zone Name</label>
                  <input
                    type="text"
                    required
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    placeholder="Block C — South Drip"
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plot Code</label>
                  <input
                    type="text"
                    required
                    value={plotCode}
                    onChange={(e) => setPlotCode(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Area (ha)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={zoneArea}
                    onChange={(e) => setZoneArea(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Crop</label>
                  <select
                    value={zoneCrop}
                    onChange={(e) => setZoneCrop(e.target.value)}
                    className="w-full h-11 px-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    {CROP_OPTIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Soil</label>
                  <select
                    value={zoneSoil}
                    onChange={(e) => setZoneSoil(e.target.value)}
                    className="w-full h-11 px-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    {SOIL_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Min Moisture Trigger (%)</label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Target Stop Moisture (%)</label>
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

              <div className="pt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setZoneModalFarm(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Adding…' : 'Add Zone'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
