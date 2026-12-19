import { useEffect, useState } from 'react';
import { X, ChevronDown, ChevronRight, Scale, Crosshair, Calculator, Map } from 'lucide-react';
import { CelestialObject } from '../types/cosmos';
import { getPlanetMapById } from '../data/planetMaps';

interface InfoDrawerProps {
  object: CelestialObject | null;
  onClose: () => void;
  onFocus: (id: string) => void;
  onCompareWith: (id: string) => void;
  onOpenPhysicsWith: (id: string) => void;
  onExploreMap?: (id: string) => void;
}

export function InfoDrawer({
  object,
  onClose,
  onFocus,
  onCompareWith,
  onOpenPhysicsWith,
  onExploreMap,
}: InfoDrawerProps) {
  const [openSection, setOpenSection] = useState<'overview' | 'metrics' | 'facts' | 'sources'>('overview');
  const [imgError, setImgError] = useState(false);
  const [nasaPhotos, setNasaPhotos] = useState<Array<{ title: string; url: string; credit: string }>>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [loadingPhotos, setLoadingPhotos] = useState(false);

  useEffect(() => {
    setImgError(false);
    setActivePhotoIdx(0);
    setNasaPhotos([]);
    if (!object) return;
    let cancelled = false;
    setLoadingPhotos(true);
    const queryTerm =
      object.category === 'Planet' || object.category === 'Dwarf Planet'
        ? `${object.name} planet`
        : object.name;
    fetch(`/api/science/images?q=${encodeURIComponent(queryTerm)}`)
      .then((r) => (r.ok ? r.json() : { records: [] }))
      .then((data: { records?: Array<{ title?: string; imageUrl?: string; subtitle?: string; provenance?: { sourceOrg?: string } }> }) => {
        if (cancelled) return;
        const list = (data.records || [])
          .filter((rec) => typeof rec.imageUrl === 'string' && rec.imageUrl.startsWith('http'))
          .slice(0, 4)
          .map((rec) => ({
            title: rec.title || object.name,
            url: rec.imageUrl!,
            credit: rec.subtitle || rec.provenance?.sourceOrg || 'NASA Image & Video Library',
          }));
        setNasaPhotos(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingPhotos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [object?.id, object?.name, object?.category]);

  if (!object) return null;

  const activePhoto = nasaPhotos[activePhotoIdx];
  const displayImgUrl = activePhoto?.url || object.imageUrl;
  const displayImgCredit = activePhoto?.credit || object.imageCredit;

  const toggle = (sec: typeof openSection) =>
    setOpenSection((prev) => (prev === sec ? 'overview' : sec));

  return (
    <aside className="fixed top-16 right-4 bottom-36 z-20 w-[min(360px,calc(100vw-2rem))] bg-[#090d15]/96 border border-slate-800 rounded-lg flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-800 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
            <span>{object.category}</span>
            {object.catalogId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-300">{object.catalogId}</span>
              </>
            )}
          </div>
          <h2 className="text-lg font-semibold text-slate-50 leading-tight mt-0.5 truncate">
            {object.name}
          </h2>
          <div className="text-[11px] text-cyan-400 mt-1">{object.epistemicStatus}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer shrink-0"
          aria-label="Close panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto cosmos-scroll px-4 py-3 space-y-3">
        {displayImgUrl && !imgError ? (
          <div className="rounded overflow-hidden border border-slate-800 bg-black">
            <img
              src={displayImgUrl}
              alt={activePhoto?.title || object.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-40 object-cover"
            />
            <div className="px-2.5 py-1 text-[10px] text-slate-400 bg-slate-950/90 flex items-center justify-between gap-2">
              <span className="truncate">{displayImgCredit || 'NASA Archive Imagery'}</span>
              {activePhoto && <span className="text-emerald-400 shrink-0 font-mono">NASA</span>}
            </div>
            {nasaPhotos.length > 1 && (
              <div className="grid grid-cols-4 gap-1 p-1.5 bg-[#070b12] border-t border-slate-800/80">
                {nasaPhotos.map((p, idx) => (
                  <button
                    key={p.url}
                    type="button"
                    onClick={() => {
                      setImgError(false);
                      setActivePhotoIdx(idx);
                    }}
                    title={p.title}
                    className={`rounded overflow-hidden border aspect-[4/3] cursor-pointer ${
                      idx === activePhotoIdx
                        ? 'border-cyan-400'
                        : 'border-slate-800 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={p.url}
                      alt={p.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            className="w-full h-20 rounded border border-slate-800 flex items-center justify-center text-xs text-slate-400"
            style={{
              background: `radial-gradient(circle at 35% 40%, ${object.accentColor}26, #070b12 72%)`,
            }}
          >
            <span>{loadingPhotos ? 'Loading NASA imagery…' : `${object.category} · ${object.dimensions}`}</span>
          </div>
        )}

        <p className="text-xs leading-relaxed text-slate-300">{object.summary}</p>

        {/* Action Strip */}
        <div className="space-y-1.5 pt-1">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onFocus(object.id)}
              className="inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 border border-cyan-500/30 rounded cursor-pointer"
            >
              <Crosshair className="w-3 h-3" />
              <span>Focus</span>
            </button>
            <button
              type="button"
              onClick={() => onCompareWith(object.id)}
              className="inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700 rounded cursor-pointer"
            >
              <Scale className="w-3 h-3" />
              <span>Compare</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPhysicsWith(object.id)}
              className="inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700 rounded cursor-pointer"
            >
              <Calculator className="w-3 h-3" />
              <span>Physics</span>
            </button>
          </div>
          {onExploreMap && getPlanetMapById(object.id) && (
            <button
              type="button"
              onClick={() => onExploreMap(object.id)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 border border-amber-500/35 rounded cursor-pointer"
            >
              <Map className="w-3.5 h-3.5" />
              <span>Open {object.name} 3D &amp; 2D Map</span>
            </button>
          )}
        </div>

        {/* Expandable Section 1: Scientific Context */}
        <div className="border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => toggle('overview')}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-200 py-1 cursor-pointer"
          >
            <span>Scientific Overview</span>
            {openSection === 'overview' ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {openSection === 'overview' && (
            <div className="text-xs leading-relaxed text-slate-400 space-y-2 pt-1.5 pb-1">
              <p>{object.scientificDescription}</p>
              <div className="text-[11px] text-slate-500">
                <span className="text-slate-300">Discovery:</span> {object.discovery}
              </div>
            </div>
          )}
        </div>

        {/* Expandable Section 2: Physical Parameters */}
        <div className="border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => toggle('metrics')}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-200 py-1 cursor-pointer"
          >
            <span>Physical & Orbital Parameters</span>
            {openSection === 'metrics' ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {openSection === 'metrics' && (
            <dl className="divide-y divide-slate-800/60 text-[11px] pt-1">
              <MetricRow label="Dimensions" value={object.dimensions} />
              <MetricRow label="Mass" value={object.massDisplay} />
              <MetricRow label="Distance" value={object.distanceDisplay} />
              {object.temperatureDisplay && <MetricRow label="Temperature" value={object.temperatureDisplay} />}
              {object.rotationPeriodDisplay && <MetricRow label="Rotation Period" value={object.rotationPeriodDisplay} />}
              {object.orbitalPeriodDisplay && <MetricRow label="Orbital Period" value={object.orbitalPeriodDisplay} />}
              {object.eccentricity !== undefined && <MetricRow label="Eccentricity" value={object.eccentricity.toFixed(5)} />}
              {object.inclinationDeg !== undefined && <MetricRow label="Inclination" value={`${object.inclinationDeg.toFixed(2)}°`} />}
              {object.axialTiltDeg !== undefined && <MetricRow label="Axial Tilt" value={`${object.axialTiltDeg.toFixed(2)}°`} />}
              {object.gravityMs2 !== undefined && <MetricRow label="Surface Gravity" value={`${object.gravityMs2} m/s²`} />}
              {object.escapeVelocityKms !== undefined && <MetricRow label="Escape Velocity" value={`${object.escapeVelocityKms} km/s`} />}
              {object.meanDensityGcm3 !== undefined && <MetricRow label="Mean Density" value={`${object.meanDensityGcm3} g/cm³`} />}
            </dl>
          )}
        </div>

        {/* Expandable Section 3: Key Observations */}
        <div className="border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => toggle('facts')}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-200 py-1 cursor-pointer"
          >
            <span>Key Scientific Facts</span>
            {openSection === 'facts' ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {openSection === 'facts' && (
            <ul className="space-y-1.5 text-xs text-slate-400 pt-1.5 list-disc pl-4">
              {object.facts.map((f, i) => (
                <li key={i} className="leading-relaxed">{f}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Expandable Section 4: Sources */}
        <div className="border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => toggle('sources')}
            className="w-full flex items-center justify-between text-xs font-medium text-slate-200 py-1 cursor-pointer"
          >
            <span>References & Sources</span>
            {openSection === 'sources' ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {openSection === 'sources' && (
            <ul className="space-y-1 text-[11px] font-mono text-slate-400 pt-1.5">
              {object.dataSources.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-1.5 flex items-baseline justify-between gap-3">
      <dt className="text-slate-400 shrink-0">{label}</dt>
      <dd className="text-slate-100 font-mono text-right tabular-nums">{value}</dd>
    </div>
  );
}
