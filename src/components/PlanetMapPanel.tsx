import { useEffect, useState } from 'react';
import { Globe, Map, Play, Pause, Sun, Crosshair, ExternalLink } from 'lucide-react';
import { PLANET_MAPS, getPlanetMapById } from '../data/planetMaps';
import { GeoPoint } from '../types/cosmos';
import { formatCoord } from '../physics/astroMath';

interface PlanetMapPanelProps {
  planetId: string;
  onSelectPlanet: (id: string) => void;
  selectedFeatureId: string | null;
  onSelectFeature: (id: string) => void;
  hoverCoord: GeoPoint | null;
  lastClickCoord: GeoPoint | null;
  onFlyTo: (lat: number, lon: number) => void;
  solarHour: number;
  dayAuto: boolean;
  onChangeSolarHour: (hour: number, auto: boolean) => void;
  mapImageUrl: string | null;
  onInspectProfile: (id: string) => void;
  onOpenDedicatedTools?: (mode: 'earth' | 'mars') => void;
}

export function PlanetMapPanel({
  planetId,
  onSelectPlanet,
  selectedFeatureId,
  onSelectFeature,
  hoverCoord,
  lastClickCoord,
  onFlyTo,
  solarHour,
  dayAuto,
  onChangeSolarHour,
  mapImageUrl,
  onInspectProfile,
  onOpenDedicatedTools,
}: PlanetMapPanelProps) {
  const [show2DMap, setShow2DMap] = useState(true);
  const [real2DFailed, setReal2DFailed] = useState<Record<string, boolean>>({});
  const [nasaPhotos, setNasaPhotos] = useState<Array<{ title: string; url: string }>>([]);
  const planet = getPlanetMapById(planetId) || PLANET_MAPS[0];
  const activeFeature =
    planet.features.find((f) => f.id === selectedFeatureId) || planet.features[0];

  const real2DUrl =
    planet.id === 'earth'
      ? '/api/science/gibs-map/esri-world-imagery'
      : planet.id === 'mars'
      ? '/api/science/planet-map-texture/mars'
      : planet.id === 'moon'
      ? '/api/science/planet-map-texture/moon'
      : null;

  const effective2DUrl =
    real2DUrl && !real2DFailed[planet.id] ? real2DUrl : mapImageUrl;

  useEffect(() => {
    let cancelled = false;
    setNasaPhotos([]);
    fetch(`/api/science/images?q=${encodeURIComponent(`${planet.name} planet`)}`)
      .then((r) => (r.ok ? r.json() : { records: [] }))
      .then((data: { records?: Array<{ title?: string; imageUrl?: string }> }) => {
        if (cancelled) return;
        const pics = (data.records || [])
          .filter((rec) => typeof rec.imageUrl === 'string' && rec.imageUrl.startsWith('http'))
          .slice(0, 3)
          .map((rec) => ({ title: rec.title || planet.name, url: rec.imageUrl! }));
        setNasaPhotos(pics);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [planet.id, planet.name]);

  const handle2DMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const lon = u * 360 - 180;
    const lat = 90 - v * 180;
    onFlyTo(lat, lon);
  };

  const formatSolarLabel = (h: number) => {
    const wrapped = ((h % 24) + 24) % 24;
    const hh = Math.floor(wrapped);
    const mm = Math.floor((wrapped - hh) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  return (
    <aside className="fixed top-16 left-4 bottom-36 z-20 w-[min(336px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg flex flex-col overflow-hidden text-xs">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">{planet.name} Global Map</span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">{planet.subtitle}</div>
          </div>
          <button
            type="button"
            onClick={() => setShow2DMap((p) => !p)}
            className={`px-2 py-1 rounded border text-[10px] inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
              show2DMap
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
            }`}
            title="Toggle 2D Equirectangular Map"
          >
            <Map className="w-3 h-3" />
            <span>2D Map</span>
          </button>
        </div>

        <div className="font-mono text-[11px] text-cyan-300 tabular-nums">
          {hoverCoord
            ? formatCoord(hoverCoord.lat, hoverCoord.lon)
            : lastClickCoord
            ? `Selected: ${formatCoord(lastClickCoord.lat, lastClickCoord.lon)}`
            : 'Hover or click globe for lat/lon'}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto cosmos-scroll p-3 space-y-3">
        {/* All 13 Planetary & Lunar Map Switcher */}
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-medium px-0.5">
            Select World Map ({PLANET_MAPS.length})
          </div>
          <div className="grid grid-cols-3 gap-1">
            {PLANET_MAPS.map((p) => {
              const active = p.id === planet.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPlanet(p.id)}
                  className={`px-2 py-1 text-[11px] rounded border truncate cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2D Equirectangular Clickable Map */}
        {show2DMap && effective2DUrl && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
              <span>
                {real2DUrl && !real2DFailed[planet.id] ? 'Real Satellite Mosaic' : 'Equirectangular Map'} (click to fly)
              </span>
              <span className="font-mono text-slate-500">−180°..+180°</span>
            </div>
            <div
              onClick={handle2DMapClick}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onFlyTo(0, 0);
              }}
              className="relative w-full aspect-[2/1] rounded overflow-hidden border border-slate-700/80 bg-black cursor-crosshair select-none"
              title="Click anywhere on the 2D map to rotate the 3D globe there"
            >
              <img
                src={effective2DUrl}
                alt={`${planet.name} equirectangular surface map`}
                onError={() => {
                  if (real2DUrl && !real2DFailed[planet.id]) {
                    setReal2DFailed((prev) => ({ ...prev, [planet.id]: true }));
                  }
                }}
                className="w-full h-full object-cover pointer-events-none"
              />
              {/* Subtle graticule lines */}
              <div className="absolute inset-0 pointer-events-none border-t border-b border-white/15" style={{ top: '50%', height: 0 }} />
              <div className="absolute inset-0 pointer-events-none border-l border-white/15" style={{ left: '50%', width: 0 }} />

              {/* Landmark pins with active label */}
              {planet.features.map((f) => {
                const leftPct = ((f.lon + 180) / 360) * 100;
                const topPct = ((90 - f.lat) / 180) * 100;
                const isSel = activeFeature?.id === f.id;
                return (
                  <div
                    key={f.id}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                    style={{ left: `${leftPct}%`, top: `${topPct}%`, zIndex: isSel ? 20 : 10 }}
                  >
                    {isSel && (
                      <span className="px-1.5 py-0.5 mb-0.5 text-[9px] font-medium text-cyan-100 bg-[#050911]/90 border border-cyan-400 rounded whitespace-nowrap pointer-events-none">
                        {f.name}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectFeature(f.id);
                        onFlyTo(f.lat, f.lon);
                      }}
                      title={`${f.name} (${formatCoord(f.lat, f.lon)})`}
                      className={`rounded-full border cursor-pointer transition-transform hover:scale-125 ${
                        isSel
                          ? 'w-3 h-3 bg-cyan-300 border-slate-950'
                          : 'w-2.5 h-2.5 bg-amber-300 border-slate-950'
                      }`}
                      aria-label={f.name}
                    />
                  </div>
                );
              })}

              {/* Last clicked coordinate crosshair */}
              {lastClickCoord && (
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-emerald-300 bg-emerald-400/20 pointer-events-none z-10"
                  style={{
                    left: `${((lastClickCoord.lon + 180) / 360) * 100}%`,
                    top: `${((90 - lastClickCoord.lat) / 180) * 100}%`,
                  }}
                />
              )}
            </div>
            <div className="text-[10px] text-slate-500 font-mono truncate">{planet.mapDatumLabel}</div>
          </div>
        )}

        {/* Real NASA Spacecraft Imagery Strip */}
        {nasaPhotos.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-medium px-0.5">
              Real NASA {planet.name} Imagery
            </div>
            <div className="grid grid-cols-3 gap-1">
              {nasaPhotos.map((p) => (
                <a
                  key={p.url}
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={p.title}
                  className="rounded overflow-hidden border border-slate-800 hover:border-cyan-400 aspect-[4/3] bg-black block"
                >
                  <img
                    src={p.url}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Day/Night Terminator Lighting Control */}
        <div className="border-t border-slate-800 pt-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300 inline-flex items-center gap-1">
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              Solar Lighting Angle
            </span>
            <span className="font-mono text-[10px] text-amber-300 tabular-nums">
              {dayAuto ? 'Cycling' : `${formatSolarLabel(solarHour)} loc`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={24}
              step={0.1}
              value={((solarHour % 24) + 24) % 24}
              onChange={(e) => onChangeSolarHour(Number(e.target.value), false)}
              className="flex-1 cosmos-range"
              aria-label="Planet solar lighting angle"
            />
            <button
              type="button"
              onClick={() => onChangeSolarHour(solarHour, !dayAuto)}
              className={`px-2 py-1 rounded border text-[10px] inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                dayAuto
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              {dayAuto ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{dayAuto ? 'Pause' : 'Cycle'}</span>
            </button>
          </div>
        </div>

        {/* Documented Landmarks */}
        <div className="border-t border-slate-800 pt-2.5 space-y-1">
          <div className="text-[11px] font-medium text-slate-200 px-0.5">
            Mapped Features &amp; Landmarks
          </div>
          {planet.features.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                onSelectFeature(f.id);
                onFlyTo(f.lat, f.lon);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded flex justify-between items-center gap-2 cursor-pointer ${
                activeFeature?.id === f.id
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{f.name}</span>
              <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                {f.elevationLabel}
              </span>
            </button>
          ))}
        </div>

        {/* Active Landmark Detail Card */}
        {activeFeature && (
          <div className="bg-slate-950 border border-slate-800 rounded p-3 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="font-semibold text-slate-100">{activeFeature.name}</div>
              <button
                type="button"
                onClick={() => onFlyTo(activeFeature.lat, activeFeature.lon)}
                className="text-cyan-400 hover:text-cyan-200 cursor-pointer shrink-0"
                title="Fly camera to feature"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="font-mono text-[10px] text-cyan-300 tabular-nums">
              {formatCoord(activeFeature.lat, activeFeature.lon)} · {activeFeature.elevationLabel}
            </div>
            <div className="text-[11px] text-amber-300/90">{activeFeature.kind}</div>
            <p className="text-[11px] text-slate-300 leading-relaxed">{activeFeature.description}</p>
            <div className="text-[10px] text-slate-500 font-mono">{activeFeature.sources.join(' · ')}</div>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-1 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onInspectProfile(planet.id)}
            className="w-full py-1.5 px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3 h-3 text-cyan-400" />
            <span>Open {planet.name} Scientific Profile</span>
          </button>
          {(planet.id === 'earth' || planet.id === 'mars') && onOpenDedicatedTools && (
            <button
              type="button"
              onClick={() => onOpenDedicatedTools(planet.id as 'earth' | 'mars')}
              className="w-full py-1.5 px-2.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 rounded border border-cyan-500/40 cursor-pointer"
            >
              {planet.id === 'earth' ? 'Open Earth Geodesic & Marker Tools' : 'Open Mars Rovers & Routes'}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
