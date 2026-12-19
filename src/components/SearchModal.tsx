import { useEffect, useState, useMemo } from 'react';
import { Database, MapPin, Search, X } from 'lucide-react';
import {
  CELESTIAL_CATALOG,
  EARTH_CITIES,
  MARS_FEATURES,
  VOYAGER_MISSIONS,
} from '../data/catalog';
import { SATELLITE_CATALOG } from '../data/satellites';
import { CosmosMode } from '../types/cosmos';

export interface SearchResultItem {
  id: string;
  label: string;
  category: string;
  kind: 'celestial' | 'city' | 'mars' | 'satellite' | 'voyager';
  mode: CosmosMode;
}

interface LivePlaceResult {
  name: string;
  lat: number;
  lon: number;
}

interface LiveNasaPreview {
  title: string;
  imageUrl: string;
}

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: SearchResultItem) => void;
  onSelectEarthPlace?: (place: LivePlaceResult) => void;
  onSearchLiveArchives?: (query: string) => void;
}

export function SearchModal({
  open,
  onClose,
  onSelect,
  onSelectEarthPlace,
  onSearchLiveArchives,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [livePlaces, setLivePlaces] = useState<LivePlaceResult[]>([]);
  const [nasaPreviews, setNasaPreviews] = useState<LiveNasaPreview[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);

  const allItems = useMemo<SearchResultItem[]>(() => {
    const c: SearchResultItem[] = CELESTIAL_CATALOG.map((o) => ({
      id: o.id,
      label: o.name,
      category: o.category,
      kind: 'celestial',
      mode: o.parentMode,
    }));
    const cities: SearchResultItem[] = EARTH_CITIES.map((city) => ({
      id: city.id,
      label: `${city.name}, ${city.country}`,
      category: 'Earth City',
      kind: 'city',
      mode: 'earth',
    }));
    const mars: SearchResultItem[] = MARS_FEATURES.map((f) => ({
      id: f.id,
      label: f.name,
      category: f.kind === 'mission' ? 'Mars Mission' : 'Mars Landmark',
      kind: 'mars',
      mode: 'mars',
    }));
    const sats: SearchResultItem[] = SATELLITE_CATALOG.map((s) => ({
      id: s.id,
      label: s.name,
      category: `Satellite · ${s.category}`,
      kind: 'satellite',
      mode: 'satellites',
    }));
    const voy: SearchResultItem[] = VOYAGER_MISSIONS.map((v) => ({
      id: v.id,
      label: v.name,
      category: 'Interstellar Mission',
      kind: 'voyager',
      mode: 'voyager',
    }));
    return [...c, ...cities, ...mars, ...sats, ...voy];
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter((i) => i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q))
      .slice(0, 12);
  }, [query, allItems]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 3) {
      setLivePlaces([]);
      setNasaPreviews([]);
      setLoadingLive(false);
      return;
    }
    let cancelled = false;
    setLoadingLive(true);
    const timer = window.setTimeout(() => {
      Promise.all([
        fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .catch(() => ({ results: [] })),
        fetch(`/api/science/images?q=${encodeURIComponent(q)}`)
          .then((r) => (r.ok ? r.json() : { records: [] }))
          .catch(() => ({ records: [] })),
      ])
        .then(
          ([geo, imgs]: [
            { results?: LivePlaceResult[] },
            { records?: Array<{ title?: string; imageUrl?: string }> }
          ]) => {
            if (cancelled) return;
            setLivePlaces((geo.results || []).slice(0, 3));
            setNasaPreviews(
              (imgs.records || [])
                .filter((r) => typeof r.imageUrl === 'string' && r.imageUrl.startsWith('http'))
                .slice(0, 4)
                .map((r) => ({ title: r.title || q, imageUrl: r.imageUrl! }))
            );
          }
        )
        .finally(() => {
          if (!cancelled) setLoadingLive(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center pt-[10vh] p-4" onClick={onClose}>
      <div
        className="w-[min(620px,95vw)] bg-[#0a0f18] border border-slate-700 rounded-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
          <Search className="w-4 h-4 text-cyan-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any Earth place, planet, galaxy, crater, satellite, Voyager..."
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto cosmos-scroll">
          {/* Live Earth Satellite Locations */}
          {onSelectEarthPlace && livePlaces.length > 0 && (
            <div className="border-b border-slate-800 p-3 space-y-2 bg-[#070d16]">
              <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-medium px-1">
                Live Satellite Earth Locations (click to fly &amp; drop marker)
              </div>
              <div className="space-y-1.5">
                {livePlaces.map((p, idx) => (
                  <button
                    key={`${p.lat}-${p.lon}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelectEarthPlace(p);
                      onClose();
                    }}
                    className="w-full flex items-center gap-3 p-1.5 rounded bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 text-left cursor-pointer transition-colors"
                  >
                    <div className="relative w-16 h-11 rounded overflow-hidden border border-slate-700 bg-black shrink-0">
                      <img
                        src={`/api/science/earth-satellite-tile?lat=${p.lat.toFixed(4)}&lon=${p.lon.toFixed(4)}&span=0.25`}
                        alt={p.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-2.5 h-2.5 rounded-full border border-emerald-300 bg-emerald-400/30" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-100 truncate flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">{p.name}</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums mt-0.5">
                        {p.lat.toFixed(4)}°, {p.lon.toFixed(4)}° · Esri Satellite
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Real NASA Satellite / Telescope Imagery Strip */}
          {nasaPreviews.length > 0 && (
            <div className="border-b border-slate-800 p-3 space-y-2 bg-[#070b12]">
              <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-medium px-1">
                Real NASA Satellite &amp; Telescope Images
              </div>
              <div className="grid grid-cols-4 gap-2">
                {nasaPreviews.map((img) => (
                  <a
                    key={img.imageUrl}
                    href={img.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={img.title}
                    className="group rounded overflow-hidden border border-slate-800 hover:border-cyan-400 bg-black block"
                  >
                    <div className="aspect-[4/3] overflow-hidden">
                      <img
                        src={img.imageUrl}
                        alt={img.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="px-1.5 py-1 text-[9px] text-slate-300 truncate">
                      {img.title}
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {loadingLive && query.trim().length >= 3 && (
            <div className="px-4 py-1.5 text-[10px] text-slate-400 border-b border-slate-800/70">
              Searching live satellite imagery &amp; NASA archives…
            </div>
          )}

          {/* Local Catalog Matches */}
          <div className="divide-y divide-slate-800/70">
            {matches.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 text-center">No matching catalog entries found.</div>
            ) : (
              matches.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  onClick={() => {
                    onSelect(item);
                    onClose();
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-4 text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  <span className="text-sm text-slate-100 truncate">{item.label}</span>
                  <span className="text-[11px] text-slate-400 shrink-0">{item.category}</span>
                </button>
              ))
            )}
          </div>
        </div>

        {onSearchLiveArchives && (
          <div className="px-4 py-2.5 border-t border-slate-800 bg-[#070b12]">
            <button
              type="button"
              onClick={() => {
                onSearchLiveArchives(query.trim() || 'TRAPPIST-1');
                onClose();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-cyan-200 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 rounded transition-colors cursor-pointer"
            >
              <Database className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">
                Search live archives (NASA, JPL, SIMBAD, Exoplanets, arXiv)
                {query.trim() ? ` for "${query.trim()}"` : ''}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
