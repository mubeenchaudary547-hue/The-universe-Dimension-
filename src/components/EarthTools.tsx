import { useState } from 'react';
import { MapPin, Ruler, Trash2, Search, Plus, Sun, Play, Pause, Layers, ZoomIn, ZoomOut, Tag } from 'lucide-react';
import { EARTH_CITIES } from '../data/catalog';
import { EARTH_GIBS_LAYERS } from '../data/sourceRegistry';
import { EarthMarker, EarthMeasureMode, GeoPoint } from '../types/cosmos';
import {
  formatCoord,
  geodesicDistanceKm,
  sphericalPolygonAreaKm2,
} from '../physics/astroMath';

interface EarthToolsProps {
  hoverCoord: GeoPoint | null;
  lastClickCoord: GeoPoint | null;
  lastElevation: { elevationM: number | null; source: string } | null;
  measureMode: EarthMeasureMode;
  onChangeMeasureMode: (mode: EarthMeasureMode) => void;
  measurePoints: GeoPoint[];
  onClearMeasure: () => void;
  markers: EarthMarker[];
  onAddMarker: (marker: Omit<EarthMarker, 'id' | 'createdAt'>) => void;
  onRenameMarker: (id: string, name: string, description: string) => void;
  onDeleteMarker: (id: string) => void;
  onFlyTo: (lat: number, lon: number, label?: string) => void;
  selectedLabel?: string | null;
  solarHour: number;
  dayNightAuto: boolean;
  onChangeSolarHour: (hour: number, auto: boolean) => void;
  activeGibsLayerId?: string | null;
  onChangeGibsLayer?: (layerId: string | null) => void;
  onOpenDataHub?: () => void;
}

function formatUtcHour(hour: number): string {
  const wrapped = ((hour % 24) + 24) % 24;
  const hh = Math.floor(wrapped);
  const mm = Math.floor((wrapped - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} UTC`;
}

export function EarthTools({
  hoverCoord,
  lastClickCoord,
  lastElevation,
  measureMode,
  onChangeMeasureMode,
  measurePoints,
  onClearMeasure,
  markers,
  onAddMarker,
  onRenameMarker,
  onDeleteMarker,
  onFlyTo,
  selectedLabel = null,
  solarHour,
  dayNightAuto,
  onChangeSolarHour,
  activeGibsLayerId = null,
  onChangeGibsLayer,
  onOpenDataHub,
}: EarthToolsProps) {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ name: string; lat: number; lon: number }>>([]);
  const [searching, setSearching] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [satSpan, setSatSpan] = useState(0.25);
  const [showSatLabels, setShowSatLabels] = useState(true);
  const [satImgError, setSatImgError] = useState(false);

  const SAT_SPANS = [0.02, 0.06, 0.14, 0.25, 0.6, 1.8, 5, 14, 30];
  const stepSatZoom = (dir: 'in' | 'out') => {
    const idx = SAT_SPANS.reduce((best, s, i) => (Math.abs(s - satSpan) < Math.abs(SAT_SPANS[best] - satSpan) ? i : best), 0);
    const next = dir === 'in' ? Math.max(0, idx - 1) : Math.min(SAT_SPANS.length - 1, idx + 1);
    setSatImgError(false);
    setSatSpan(SAT_SPANS[next]);
  };

  const handleSatMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!lastClickCoord) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const aspect = 640 / 420;
    const cosLat = Math.max(0.2, Math.cos((lastClickCoord.lat * Math.PI) / 180));
    const spanLon = Math.min(120, (satSpan * aspect) / cosLat);
    const minLon = lastClickCoord.lon - spanLon / 2;
    const maxLat = lastClickCoord.lat + satSpan / 2;
    const clickedLon = Math.max(-180, Math.min(180, minLon + u * spanLon));
    const clickedLat = Math.max(-85, Math.min(85, maxLat - v * satSpan));
    setSatImgError(false);
    onFlyTo(clickedLat, clickedLon);
  };

  const handleGeocode = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    try {
      const resp = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      if (Array.isArray(data.results) && data.results.length > 0) {
        setSearchResults(data.results);
      } else {
        const local = EARTH_CITIES.filter(
          (c) =>
            c.name.toLowerCase().includes(q.toLowerCase()) ||
            c.country.toLowerCase().includes(q.toLowerCase())
        ).map((c) => ({ name: `${c.name}, ${c.country}`, lat: c.lat, lon: c.lon }));
        setSearchResults(local);
      }
    } catch {
      const local = EARTH_CITIES.filter((c) =>
        c.name.toLowerCase().includes(q.toLowerCase())
      ).map((c) => ({ name: `${c.name}, ${c.country}`, lat: c.lat, lon: c.lon }));
      setSearchResults(local);
    } finally {
      setSearching(false);
    }
  };

  // Compute geodesic total distance & spherical polygon area
  let totalDistKm = 0;
  for (let i = 0; i < measurePoints.length - 1; i++) {
    totalDistKm += geodesicDistanceKm(
      measurePoints[i].lat,
      measurePoints[i].lon,
      measurePoints[i + 1].lat,
      measurePoints[i + 1].lon
    );
  }
  const areaKm2 = measureMode === 'area' ? sphericalPolygonAreaKm2(measurePoints) : 0;

  return (
    <aside className="fixed top-16 left-4 bottom-36 z-20 w-[min(315px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg flex flex-col overflow-hidden text-xs">
      <div className="px-4 py-3 border-b border-slate-800">
        <div className="font-semibold text-slate-100 text-sm">Earth Explorer</div>
        <div className="font-mono text-[11px] text-cyan-300 tabular-nums mt-0.5">
          {hoverCoord ? formatCoord(hoverCoord.lat, hoverCoord.lon) : 'Hover globe for coordinates'}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto cosmos-scroll p-3.5 space-y-4">
        {/* Location search */}
        <form onSubmit={handleGeocode} className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search place or city..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-slate-200 cursor-pointer"
              title="Search location"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </div>
          {searching && <div className="text-[11px] text-slate-400">Searching…</div>}
          {searchResults.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded divide-y divide-slate-800/80 max-h-32 overflow-y-auto cosmos-scroll">
              {searchResults.map((r, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    const shortName = r.name.split(',')[0].trim();
                    setSatImgError(false);
                    setSatSpan(0.25);
                    onFlyTo(r.lat, r.lon, shortName);
                    setNewName(shortName);
                    setSearchResults([]);
                  }}
                  className="w-full text-left px-2.5 py-1.5 hover:bg-slate-800 text-[11px] text-slate-200 truncate cursor-pointer"
                >
                  {r.name}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Live High-Resolution Satellite View for Searched / Selected Point */}
        {lastClickCoord && (() => {
          const aspect = 640 / 420;
          const cosLat = Math.max(0.2, Math.cos((lastClickCoord.lat * Math.PI) / 180));
          const spanLon = Math.min(120, (satSpan * aspect) / cosLat);
          const minLat = lastClickCoord.lat - satSpan / 2;
          const maxLat = lastClickCoord.lat + satSpan / 2;
          const minLon = lastClickCoord.lon - spanLon / 2;
          const maxLon = lastClickCoord.lon + spanLon / 2;
          const satTileUrl = `/api/science/earth-satellite-tile?lat=${lastClickCoord.lat.toFixed(5)}&lon=${lastClickCoord.lon.toFixed(5)}&span=${satSpan}`;
          const lblTileUrl = `/api/science/earth-labels-tile?lat=${lastClickCoord.lat.toFixed(5)}&lon=${lastClickCoord.lon.toFixed(5)}&span=${satSpan}`;
          const visibleSaved = markers.filter(
            (m) => m.lat >= minLat && m.lat <= maxLat && m.lon >= minLon && m.lon <= maxLon
          );
          const activeLabelShort = selectedLabel ? selectedLabel.split(',')[0].trim() : formatCoord(lastClickCoord.lat, lastClickCoord.lon);
          const alreadySaved = markers.some(
            (m) => Math.abs(m.lat - lastClickCoord.lat) < 0.002 && Math.abs(m.lon - lastClickCoord.lon) < 0.002
          );
          return (
            <div className="bg-slate-950 border border-slate-700/80 rounded-md overflow-hidden space-y-0">
              <div className="px-2.5 py-1.5 border-b border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-medium">
                    Real Satellite View
                  </div>
                  <div className="text-[11px] text-slate-100 font-medium truncate">
                    {activeLabelShort}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowSatLabels((p) => !p)}
                    className={`p-1 rounded border cursor-pointer ${
                      showSatLabels
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                    title="Toggle city & border labels"
                  >
                    <Tag className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSatZoom('in')}
                    className="p-1 rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
                    title="Zoom in satellite view"
                  >
                    <ZoomIn className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSatZoom('out')}
                    className="p-1 rounded border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
                    title="Zoom out satellite view"
                  >
                    <ZoomOut className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div
                onClick={handleSatMapClick}
                role="button"
                tabIndex={0}
                onKeyDown={() => undefined}
                title="Click satellite image to move marker"
                className="relative w-full aspect-[640/420] bg-[#050911] cursor-crosshair overflow-hidden select-none"
              >
                {!satImgError ? (
                  <>
                    <img
                      src={satTileUrl}
                      alt={`Satellite imagery of ${activeLabelShort}`}
                      onError={() => setSatImgError(true)}
                      className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                    />
                    {showSatLabels && (
                      <img
                        src={lblTileUrl}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    )}
                  </>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-400 px-3 text-center">
                    Satellite tile unavailable offline.
                  </div>
                )}

                {/* Saved markers visible inside bbox */}
                {visibleSaved.map((m) => {
                  const leftPct = ((m.lon - minLon) / spanLon) * 100;
                  const topPct = ((maxLat - m.lat) / satSpan) * 100;
                  return (
                    <div
                      key={m.id}
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center z-10"
                    >
                      <span className="px-1.5 py-0.5 mb-0.5 text-[9px] font-medium text-amber-100 bg-[#050911]/90 border border-amber-400 rounded whitespace-nowrap max-w-[110px] truncate">
                        {m.name}
                      </span>
                      <div className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-slate-950" />
                    </div>
                  );
                })}

                {/* Active searched / selected pin marker */}
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center z-20">
                  <div className="w-5 h-5 rounded-full border-2 border-emerald-400 bg-emerald-400/20 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-200" />
                  </div>
                </div>
              </div>

              <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[#070b12] border-t border-slate-800/80">
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {satSpan < 0.1 ? `${(satSpan * 111).toFixed(1)} km` : `${(satSpan * 111).toFixed(0)} km`} span · Esri
                </span>
                <button
                  type="button"
                  disabled={alreadySaved}
                  onClick={() =>
                    onAddMarker({
                      name: activeLabelShort,
                      description: `Pinned from Satellite View (${formatCoord(lastClickCoord.lat, lastClickCoord.lon)})`,
                      lat: lastClickCoord.lat,
                      lon: lastClickCoord.lon,
                    })
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer whitespace-nowrap ${
                    alreadySaved
                      ? 'bg-slate-900 text-emerald-400 border-emerald-500/30 cursor-default'
                      : 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40 hover:bg-emerald-500/30'
                  }`}
                >
                  <MapPin className="w-2.5 h-2.5" />
                  <span>{alreadySaved ? 'Pinned' : 'Pin Marker'}</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Quick Cities */}
        <div>
          <div className="text-[11px] font-medium text-slate-400 mb-1.5">Major Locations</div>
          <div className="grid grid-cols-3 gap-1">
            {EARTH_CITIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSatImgError(false);
                  setSatSpan(0.35);
                  onFlyTo(c.lat, c.lon, c.name);
                }}
                className="px-2 py-1 text-[11px] text-slate-300 bg-slate-900 hover:bg-slate-800 hover:text-white border border-slate-800 rounded truncate cursor-pointer"
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* NASA GIBS Satellite Layer */}
        {onChangeGibsLayer && (
          <div className="border-t border-slate-800 pt-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                NASA GIBS Layer
              </span>
              {onOpenDataHub && (
                <button
                  type="button"
                  onClick={onOpenDataHub}
                  className="text-[10px] text-cyan-400 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
                >
                  Browse Previews
                </button>
              )}
            </div>
            <select
              value={activeGibsLayerId ?? ''}
              onChange={(e) => onChangeGibsLayer(e.target.value || null)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-[11px] text-slate-100 outline-none focus:border-cyan-400 cursor-pointer"
              aria-label="NASA GIBS Satellite Layer"
            >
              <option value="">4K Esri World Imagery (Default)</option>
              {EARTH_GIBS_LAYERS.filter((l) => l.id !== 'esri-world-imagery').map((layer) => (
                <option key={layer.id} value={layer.id}>
                  {layer.label}
                </option>
              ))}
            </select>
            {activeGibsLayerId && (() => {
              const selectedLayer = EARTH_GIBS_LAYERS.find((l) => l.id === activeGibsLayerId);
              return selectedLayer ? (
                <div className="text-[10px] text-slate-500 leading-snug">
                  {selectedLayer.sourceOrg} · {selectedLayer.category} · EPSG:4326
                </div>
              ) : null;
            })()}
          </div>
        )}

        {/* Night & Day Terminator Simulator */}
        <div className="border-t border-slate-800 pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap">
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              Night &amp; Day Simulator
            </span>
            <span className="font-mono text-[10px] text-amber-300 tabular-nums whitespace-nowrap">
              {dayNightAuto ? 'Cycling' : formatUtcHour(solarHour)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={0.1}
            value={((solarHour % 24) + 24) % 24}
            onChange={(e) => onChangeSolarHour(Number(e.target.value), false)}
            className="w-full cosmos-range"
            aria-label="Solar UTC hour"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                onChangeSolarHour(now.getUTCHours() + now.getUTCMinutes() / 60, false);
              }}
              className="py-1 px-2 text-[11px] rounded border bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Live UTC
            </button>
            <button
              type="button"
              onClick={() => onChangeSolarHour(solarHour, !dayNightAuto)}
              className={`py-1 px-2 text-[11px] rounded border inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                dayNightAuto
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {dayNightAuto ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{dayNightAuto ? 'Pause Cycle' : 'Animate'}</span>
            </button>
          </div>
          <div className="text-[10px] text-slate-500 leading-snug">
            Terminator &amp; city night-lights mask projected opposite the solar vector.
          </div>
        </div>

        {/* Geodesic Measurement Tools */}
        <div className="border-t border-slate-800 pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-300 inline-flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5 text-amber-400" />
              Geodesic Tools
            </span>
            {measurePoints.length > 0 && (
              <button
                type="button"
                onClick={onClearMeasure}
                className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                ['none', 'Navigate'],
                ['distance', '2-Pt Distance'],
                ['multipoint', 'Route Path'],
                ['area', 'Polygon Area'],
              ] as Array<[EarthMeasureMode, string]>
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMeasureMode(m)}
                className={`py-1 px-2 text-[11px] rounded border cursor-pointer ${
                  measureMode === m
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {measureMode !== 'none' && (
            <div className="bg-slate-950 border border-slate-800 rounded p-2.5 text-[11px] space-y-1">
              <div className="text-slate-400">
                Click the globe to place points ({measurePoints.length} placed)
              </div>
              <div className="font-mono text-amber-300 tabular-nums">
                Distance: {totalDistKm.toLocaleString(undefined, { maximumFractionDigits: 2 })} km
              </div>
              {measureMode === 'area' && (
                <div className="font-mono text-cyan-300 tabular-nums">
                  Area: {areaKm2.toLocaleString(undefined, { maximumFractionDigits: 1 })} km²
                </div>
              )}
              <div className="text-[10px] text-slate-500">
                Spherical Haversine / excess math (R = 6,371 km)
              </div>
            </div>
          )}
        </div>

        {/* Selected point elevation readout */}
        {lastClickCoord && (
          <div className="bg-slate-950 border border-slate-800 rounded p-2.5 space-y-1 text-[11px]">
            <div className="text-slate-400">Selected Point</div>
            <div className="font-mono text-slate-100 tabular-nums">
              {formatCoord(lastClickCoord.lat, lastClickCoord.lon)}
            </div>
            {lastElevation && (
              <div className="text-slate-300">
                Elevation:{' '}
                <span className="font-mono text-cyan-300">
                  {lastElevation.elevationM !== null ? `${lastElevation.elevationM} m` : 'Unavailable offline'}
                </span>
                <div className="text-[10px] text-slate-500">{lastElevation.source}</div>
              </div>
            )}
          </div>
        )}

        {/* Custom Saved Markers (localStorage) */}
        <div className="border-t border-slate-800 pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-300 inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              Saved Markers ({markers.length})
            </span>
          </div>
          {lastClickCoord && (
            <div className="space-y-1.5 bg-slate-950 border border-slate-800 rounded p-2">
              <input
                type="text"
                placeholder="Marker name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-400"
              />
              <input
                type="text"
                placeholder="Optional description"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => {
                  onAddMarker({
                    name: newName.trim() || `Pin ${markers.length + 1}`,
                    description: newDesc.trim(),
                    lat: lastClickCoord.lat,
                    lon: lastClickCoord.lon,
                  });
                  setNewName('');
                  setNewDesc('');
                }}
                className="w-full inline-flex items-center justify-center gap-1 py-1 bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40 rounded text-[11px] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Save Current Point
              </button>
            </div>
          )}

          {markers.length > 0 && (
            <div className="space-y-1.5">
              {markers.map((m) => (
                <div key={m.id} className="bg-slate-900/80 border border-slate-800 rounded p-2 space-y-1">
                  {editingId === m.id ? (
                    <div className="space-y-1">
                      <input
                        defaultValue={m.name}
                        onBlur={(e) => {
                          onRenameMarker(m.id, e.target.value.trim() || m.name, m.description);
                          setEditingId(null);
                        }}
                        autoFocus
                        className="w-full bg-slate-950 border border-cyan-500 rounded px-1.5 py-0.5 text-[11px] text-white outline-none"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onFlyTo(m.lat, m.lon)}
                        className="text-left font-medium text-slate-100 hover:text-cyan-300 truncate cursor-pointer"
                      >
                        {m.name}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingId(m.id)}
                          className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMarker(m.id)}
                          className="text-slate-500 hover:text-rose-400 cursor-pointer"
                          title="Delete marker"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="font-mono text-[10px] text-slate-400">{formatCoord(m.lat, m.lon)}</div>
                  {m.description && <div className="text-[10px] text-slate-300">{m.description}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
