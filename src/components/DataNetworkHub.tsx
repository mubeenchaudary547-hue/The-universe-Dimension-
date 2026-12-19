import { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  Database,
  Globe2,
  Rocket,
  FileCode2,
  BookOpen,
  ExternalLink,
  RefreshCw,
  Bookmark,
  Trash2,
  AlertTriangle,
  Crosshair,
  Activity,
  CheckCircle2,
  Layers,
} from 'lucide-react';
import {
  EARTH_GIBS_LAYERS,
  GLOBAL_SOURCE_REGISTRY,
  HORIZONS_PRESET_TARGETS,
  SCIENCE_FORMAT_SPECS,
  SOURCE_DISCOVERY_TARGET,
} from '../data/sourceRegistry';
import type {
  EpistemicClass,
  IngestionJobLog,
  ProbeResult,
  SavedResearchRecord,
  ScienceRecord,
  SourceDiscipline,
  UnifiedSearchResponse,
} from '../types/science';
import { getGlobalEarthMapUrl, IS_STATIC_PAGES } from '../utils/apiConfig';

export type HubTab = 'search' | 'registry' | 'ephemeris' | 'earth' | 'ingestion' | 'docs';

interface DataNetworkHubProps {
  open: boolean;
  initialQuery?: string;
  initialTab?: HubTab;
  onClose: () => void;
  onFocusObject3D: (id: string) => void;
  activeGibsLayerId: string | null;
  onApplyGibsLayer: (layerId: string | null) => void;
  savedRecords: SavedResearchRecord[];
  onSaveRecord: (record: ScienceRecord) => void;
  onDeleteSaved: (id: string) => void;
}

const EPISTEMIC_STYLE: Record<EpistemicClass, string> = {
  'OBSERVED DATA': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  'ARCHIVED OBSERVATION': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  'CALCULATED DATA': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  'SIMULATED DATA': 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  'THEORETICAL MODEL': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  'PREDICTED DATA': 'bg-rose-500/15 text-rose-300 border-rose-500/35',
};

const QUICK_SEARCH_PRESETS = ['M87', 'TRAPPIST-1', 'Ceres', 'Europa', 'Sagittarius A*', 'JWST', 'Halley'];
const SBDB_PRESETS = ['Ceres', 'Bennu', 'Apophis', 'Ryugu', 'Vesta', 'Eros', 'Halley', '67P'];

const SAMPLE_TLE = `ISS (ZARYA)
1 25544U 98067A   25001.50000000  .00016717  00000+0  29812-3 0  9995
2 25544  51.6416  12.3456 0004812  45.1234 315.0123 15.49812345480001`;

const SAMPLE_VOTABLE = `<VOTABLE>
  <RESOURCE>
    <TABLE name="sample_stars">
      <FIELD name="main_id" datatype="char"/>
      <FIELD name="ra_deg" datatype="double"/>
      <FIELD name="dec_deg" datatype="double"/>
      <FIELD name="sp_type" datatype="char"/>
      <DATA><TABLEDATA>
        <TR><TD>Sirius A</TD><TD>101.28715</TD><TD>-16.71611</TD><TD>A1V</TD></TR>
        <TR><TD>Vega</TD><TD>279.23473</TD><TD>38.78369</TD><TD>A0Va</TD></TR>
      </TABLEDATA></DATA>
    </TABLE>
  </RESOURCE>
</VOTABLE>`;

function equatToGalactic(raDeg: number, decDeg: number): { l: number; b: number } {
  // J2000 ICRS -> Galactic (IAU 1958 rotated to J2000 pole)
  const rad = Math.PI / 180;
  const ra = raDeg * rad;
  const dec = decDeg * rad;
  const raNGP = 192.85948 * rad;
  const decNGP = 27.12825 * rad;
  const lNCP = 122.93192 * rad;
  const sinB = Math.sin(decNGP) * Math.sin(dec) + Math.cos(decNGP) * Math.cos(dec) * Math.cos(ra - raNGP);
  const b = Math.asin(Math.max(-1, Math.min(1, sinB)));
  const y = Math.cos(dec) * Math.sin(ra - raNGP);
  const x = Math.cos(decNGP) * Math.sin(dec) - Math.sin(decNGP) * Math.cos(dec) * Math.cos(ra - raNGP);
  let l = (lNCP - Math.atan2(y, x)) / rad;
  l = ((l % 360) + 360) % 360;
  return { l, b: b / rad };
}

export function DataNetworkHub({
  open,
  initialQuery = '',
  initialTab,
  onClose,
  onFocusObject3D,
  activeGibsLayerId,
  onApplyGibsLayer,
  savedRecords,
  onSaveRecord,
  onDeleteSaved,
}: DataNetworkHubProps) {
  const [tab, setTab] = useState<HubTab>(initialTab || 'search');

  // Unified Search state
  const [searchQuery, setSearchQuery] = useState(initialQuery || 'TRAPPIST-1');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<UnifiedSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [providerFilter, setProviderFilter] = useState<string>('all');

  // Source Registry state
  const [regSearch, setRegSearch] = useState('');
  const [regDiscipline, setRegDiscipline] = useState<string>('all');
  const [regStatusFilter, setRegStatusFilter] = useState<string>('all');
  const [probes, setProbes] = useState<Record<string, ProbeResult>>({});
  const [probingId, setProbingId] = useState<string | null>(null);

  // Ephemeris & SBDB state
  const [horizonsCmd, setHorizonsCmd] = useState('-31');
  const [horizonsLoading, setHorizonsLoading] = useState(false);
  const [horizonsData, setHorizonsData] = useState<{
    live?: boolean;
    targetName?: string;
    epochDate?: string;
    stateVector?: Record<string, string> | null;
    excerpt?: string;
    provenance?: ScienceRecord['provenance'];
    error?: string;
  } | null>(null);
  const [sbdbQuery, setSbdbQuery] = useState('Bennu');
  const [sbdbRecord, setSbdbRecord] = useState<ScienceRecord | null>(null);
  const [sbdbLoading, setSbdbLoading] = useState(false);

  // Ingestion & Parser state
  const [ingestQuery, setIngestQuery] = useState('Europa');
  const [ingesting, setIngesting] = useState(false);
  const [ingestionLogs, setIngestionLogs] = useState<IngestionJobLog[]>([]);
  const [networkStatus, setNetworkStatus] = useState<{
    auditedCount: number;
    liveIntegrated: number;
    cacheEntries: number;
    cacheBytes: number;
    persistenceMode: string;
  } | null>(null);

  const [parseFormat, setParseFormat] = useState<'tle' | 'xml' | 'csv' | 'json'>('tle');
  const [parseInput, setParseInput] = useState(SAMPLE_TLE);
  const [parseOutput, setParseOutput] = useState<{
    ok: boolean;
    format?: string;
    columns?: string[];
    rows?: Array<Record<string, unknown>>;
    totalRows?: number;
    error?: string;
  } | null>(null);

  // Unit & coordinate converters
  const [convAU, setConvAU] = useState('1.0');
  const [convRA, setConvRA] = useState('266.4168');
  const [convDec, setConvDec] = useState('-29.0078');

  useEffect(() => {
    if (!open || IS_STATIC_PAGES) return;
    fetch('/api/science/status')
      .then((r) => r.json())
      .then((d) => {
        setNetworkStatus(d);
        if (Array.isArray(d.ingestionLogs)) setIngestionLogs(d.ingestionLogs);
        if (Array.isArray(d.recentProbes)) {
          const map: Record<string, ProbeResult> = {};
          for (const p of d.recentProbes as ProbeResult[]) {
            map[p.sourceId] = p;
          }
          setProbes((prev) => ({ ...map, ...prev }));
        }
      })
      .catch(() => undefined);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (initialQuery) {
      setSearchQuery(initialQuery);
      setTab('search');
      runSearch(initialQuery);
    } else if (initialTab) {
      setTab(initialTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuery, initialTab]);

  const runSearch = async (rawQ?: string) => {
    const q = (rawQ ?? searchQuery).trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError(null);
    setProviderFilter('all');
    try {
      const resp = await fetch(`/api/science/search?q=${encodeURIComponent(q)}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as UnifiedSearchResponse;
      setSearchResult(data);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to reach live scientific archives');
    } finally {
      setSearching(false);
    }
  };

  const runProbe = async (sourceId: string) => {
    setProbingId(sourceId);
    try {
      const resp = await fetch(`/api/science/probe/${encodeURIComponent(sourceId)}`);
      const data = (await resp.json()) as ProbeResult;
      setProbes((prev) => ({ ...prev, [sourceId]: data }));
    } catch {
      setProbes((prev) => ({
        ...prev,
        [sourceId]: {
          sourceId,
          reachable: false,
          status: null,
          latencyMs: 0,
          checkedAt: new Date().toISOString(),
          endpoint: '',
          note: 'Probe request failed',
        },
      }));
    } finally {
      setProbingId(null);
    }
  };

  const fetchHorizons = async (cmd?: string) => {
    const target = cmd ?? horizonsCmd;
    setHorizonsLoading(true);
    setHorizonsData(null);
    try {
      const resp = await fetch(`/api/science/horizons?command=${encodeURIComponent(target)}`);
      const data = await resp.json();
      setHorizonsData(data);
    } catch (err) {
      setHorizonsData({ live: false, error: err instanceof Error ? err.message : 'Failed to fetch JPL Horizons' });
    } finally {
      setHorizonsLoading(false);
    }
  };

  const fetchSbdb = async (sstr?: string) => {
    const target = (sstr ?? sbdbQuery).trim();
    if (!target) return;
    setSbdbLoading(true);
    setSbdbRecord(null);
    try {
      const resp = await fetch(`/api/science/sbdb?sstr=${encodeURIComponent(target)}`);
      const data = (await resp.json()) as { records?: ScienceRecord[] };
      setSbdbRecord(data.records?.[0] ?? null);
    } catch {
      setSbdbRecord(null);
    } finally {
      setSbdbLoading(false);
    }
  };

  const runIngestion = async () => {
    const q = ingestQuery.trim();
    if (q.length < 2) return;
    setIngesting(true);
    try {
      const resp = await fetch('/api/science/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      const data = (await resp.json()) as { log?: IngestionJobLog; result?: UnifiedSearchResponse };
      if (data.log) setIngestionLogs((prev) => [data.log!, ...prev].slice(0, 25));
      if (data.result) {
        setSearchResult(data.result);
        setSearchQuery(q);
      }
      fetch('/api/science/status')
        .then((r) => r.json())
        .then((d) => setNetworkStatus(d))
        .catch(() => undefined);
    } finally {
      setIngesting(false);
    }
  };

  const runParser = async () => {
    try {
      const resp = await fetch('/api/science/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: parseFormat, content: parseInput }),
      });
      const data = await resp.json();
      setParseOutput(data);
    } catch (err) {
      setParseOutput({ ok: false, error: err instanceof Error ? err.message : 'Parser request failed' });
    }
  };

  const disciplines = useMemo(() => {
    const set = new Set<SourceDiscipline>(GLOBAL_SOURCE_REGISTRY.map((s) => s.discipline));
    return ['all', ...Array.from(set)];
  }, []);

  const filteredSources = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return GLOBAL_SOURCE_REGISTRY.filter((s) => {
      if (regDiscipline !== 'all' && s.discipline !== regDiscipline) return false;
      if (regStatusFilter !== 'all' && s.integrationStatus !== regStatusFilter) return false;
      if (!q) return true;
      return (
        s.organization.toLowerCase().includes(q) ||
        s.countryOrRegion.toLowerCase().includes(q) ||
        s.categories.some((c) => c.toLowerCase().includes(q)) ||
        s.formats.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [regSearch, regDiscipline, regStatusFilter]);

  const liveCount = GLOBAL_SOURCE_REGISTRY.filter((s) => s.integrationStatus === 'live_integrated').length;
  const authCount = GLOBAL_SOURCE_REGISTRY.filter((s) => s.integrationStatus === 'auth_required').length;
  const auditedCount = GLOBAL_SOURCE_REGISTRY.length;
  const progressPct = Math.min(100, (auditedCount / SOURCE_DISCOVERY_TARGET) * 100);

  const visibleRecords = useMemo(() => {
    if (!searchResult) return [];
    if (providerFilter === 'all') return searchResult.records;
    return searchResult.records.filter((r) => r.provenance.sourceId === providerFilter);
  }, [searchResult, providerFilter]);

  const savedIds = useMemo(() => new Set(savedRecords.map((s) => s.record.id)), [savedRecords]);
  const auVal = Number(convAU);
  const gal = equatToGalactic(Number(convRA) || 0, Number(convDec) || 0);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-[min(1260px,96vw)] h-[min(860px,92vh)] bg-[#070b12] border border-slate-700/90 rounded-lg flex flex-col overflow-hidden text-xs text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4 bg-[#090e18]">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Database className="w-4 h-4 text-cyan-400 shrink-0" />
              <h2 className="text-sm md:text-base font-semibold tracking-wide text-slate-50">
                Global Scientific Data Network
              </h2>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {liveCount} Live APIs Active
              </span>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                {auditedCount} / {SOURCE_DISCOVERY_TARGET} Audited Sources
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              Federated live queries to NASA, JPL, Caltech/IPAC, CDS Strasbourg, arXiv &amp; EOSDIS GIBS with full provenance labeling.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Close Data Network Hub"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2 border-b border-slate-800 bg-[#080c15] flex items-center gap-1.5 overflow-x-auto cosmos-scroll">
          {(
            [
              ['search', 'Unified Search', Search],
              ['registry', `Source Registry (${auditedCount})`, Database],
              ['ephemeris', 'Missions & Ephemeris', Rocket],
              ['earth', 'Earth GIBS Layers', Globe2],
              ['ingestion', 'Ingestion & Parser', FileCode2],
              ['docs', 'API Docs', BookOpen],
            ] as Array<[HubTab, string, typeof Search]>
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                tab === id
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'text-slate-400 border-transparent hover:text-slate-100 hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto cosmos-scroll p-5 space-y-4">
          {/* ==================== TAB 1: UNIFIED MULTI-SOURCE SEARCH ==================== */}
          {tab === 'search' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runSearch();
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="flex-1 flex items-center gap-2 bg-slate-950 border border-slate-700 rounded-md px-3 py-2 focus-within:border-cyan-400">
                  <Search className="w-4 h-4 text-cyan-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search stars, galaxies, exoplanets, asteroids, spacecraft, black holes, papers..."
                    className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 text-white font-medium rounded-md inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${searching ? 'animate-spin' : ''}`} />
                  <span>{searching ? 'Querying Archives…' : 'Search All Live Archives'}</span>
                </button>
              </form>

              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-500 mr-1">Try:</span>
                {QUICK_SEARCH_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setSearchQuery(preset);
                      runSearch(preset);
                    }}
                    className="px-2 py-0.5 text-[11px] rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-cyan-200 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {searchError && (
                <div className="p-3 rounded border border-rose-500/40 bg-rose-950/30 text-rose-200 text-xs">
                  {searchError}
                </div>
              )}

              {searchResult && (
                <div className="space-y-4">
                  {/* Live provider health strip */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setProviderFilter('all')}
                      className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
                        providerFilter === 'all'
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                          : 'bg-slate-900 text-slate-300 border-slate-800'
                      }`}
                    >
                      All ({searchResult.records.length})
                    </button>
                    {searchResult.providers.map((p) => (
                      <button
                        key={p.sourceId}
                        type="button"
                        onClick={() => setProviderFilter(p.sourceId)}
                        className={`px-2.5 py-1 rounded border text-[11px] inline-flex items-center gap-1.5 cursor-pointer ${
                          providerFilter === p.sourceId
                            ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                            : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                        }`}
                        title={p.message || p.status}
                      >
                        <span
                          className={
                            p.status === 'ok'
                              ? 'text-emerald-400'
                              : p.status === 'empty'
                              ? 'text-slate-400'
                              : 'text-rose-400'
                          }
                        >
                          ●
                        </span>
                        <span>{p.sourceOrg}</span>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {p.count} · {p.message === 'cached' ? 'cached' : `${p.latencyMs}ms`}
                        </span>
                      </button>
                    ))}
                    <span className="ml-auto font-mono text-[10px] text-slate-500">
                      Retrieved {searchResult.searchedAt.slice(0, 19).replace('T', ' ')} UTC
                    </span>
                  </div>

                  {/* Cross-archive discrepancy comparisons */}
                  {searchResult.discrepancies.length > 0 && (
                    <div className="bg-amber-950/20 border border-amber-500/35 rounded-lg p-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-amber-300 font-medium text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Multi-Source Parameter Comparison &amp; Discrepancy Check</span>
                      </div>
                      {searchResult.discrepancies.map((d) => (
                        <div key={d.parameter} className="space-y-1">
                          <div className="text-[11px] text-slate-200 font-medium">{d.parameter}</div>
                          <div className="flex flex-wrap gap-2">
                            {d.values.map((v, i) => (
                              <span
                                key={`${v.sourceOrg}-${i}`}
                                className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200"
                              >
                                {v.sourceOrg}: <strong className="text-amber-300">{v.value}</strong>
                              </span>
                            ))}
                          </div>
                          <div className="text-[10px] text-slate-400">{d.note}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Normalized records grid */}
                  {visibleRecords.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 border border-slate-800 rounded-lg bg-slate-950/40">
                      No matching records returned by the selected live archives for “{searchResult.query}”.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {visibleRecords.map((rec) => {
                        const isSaved = savedIds.has(rec.id);
                        return (
                          <article
                            key={rec.id}
                            className="bg-[#0a101b] border border-slate-800 rounded-lg p-3.5 flex flex-col gap-2.5"
                          >
                            <div className="flex gap-3">
                              {rec.imageUrl && (
                                <img
                                  src={rec.imageUrl}
                                  alt={rec.title}
                                  referrerPolicy="no-referrer"
                                  className="w-20 h-20 rounded object-cover border border-slate-800 shrink-0 bg-black"
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="text-sm font-semibold text-slate-100 leading-snug line-clamp-2">
                                    {rec.title}
                                  </h3>
                                  <span
                                    className={`text-[9px] font-mono px-1.5 py-0.5 rounded border shrink-0 whitespace-nowrap ${
                                      EPISTEMIC_STYLE[rec.provenance.epistemicClass]
                                    }`}
                                  >
                                    {rec.provenance.epistemicClass}
                                  </span>
                                </div>
                                <div className="text-[11px] text-cyan-300/90 truncate">{rec.subtitle || rec.category}</div>
                                <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-3">
                                  {rec.description}
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 pt-2 border-t border-slate-800/80 text-[10px]">
                              {Object.entries(rec.metrics).slice(0, 6).map(([k, v]) => (
                                <div key={k} className="truncate">
                                  <span className="text-slate-500">{k}: </span>
                                  <span className="font-mono text-slate-200 tabular-nums">{String(v ?? 'N/A')}</span>
                                </div>
                              ))}
                            </div>

                            {/* Full provenance footer */}
                            <div className="text-[10px] text-slate-500 font-mono bg-slate-950/70 rounded px-2 py-1.5 border border-slate-800/60 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-300 truncate">{rec.provenance.sourceOrg}</span>
                                <span className="shrink-0">{rec.provenance.datasetId}</span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate">{rec.provenance.license}</span>
                                {rec.provenance.crs && <span className="shrink-0">{rec.provenance.crs}</span>}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-0.5">
                              {rec.localFocusId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onFocusObject3D(rec.localFocusId!);
                                    onClose();
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] cursor-pointer"
                                >
                                  <Crosshair className="w-3 h-3" />
                                  <span>Focus in 3D</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => (isSaved ? onDeleteSaved(rec.id) : onSaveRecord(rec))}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
                                  isSaved
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                                }`}
                              >
                                <Bookmark className="w-3 h-3" />
                                <span>{isSaved ? 'Saved' : 'Save'}</span>
                              </button>
                              <a
                                href={rec.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
                              >
                                <span>Source</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {!searchResult && !searching && (
                <div className="p-8 text-center text-slate-400 border border-slate-800 rounded-lg bg-slate-950/40 space-y-2">
                  <div className="text-sm text-slate-200 font-medium">Unified Multi-Archive Astronomical Search</div>
                  <p className="max-w-xl mx-auto text-xs text-slate-400">
                    Queries NASA Images, JPL Small-Body Database, NASA Exoplanet Archive (TAP), CDS SIMBAD (TAP), and arXiv (astro-ph) simultaneously. Every result preserves its original dataset ID, license, CRS, retrieval timestamp, and epistemic class.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 2: GLOBAL SOURCE REGISTRY ==================== */}
          {tab === 'registry' && (
            <div className="space-y-4">
              {/* Honest discovery roadmap card */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-3 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Discovery Target</div>
                  <div className="text-lg font-mono font-semibold text-slate-100 tabular-nums">
                    {auditedCount} <span className="text-xs text-slate-500">/ {SOURCE_DISCOVERY_TARGET}</span>
                  </div>
                  <div className="h-1.5 rounded bg-slate-900 overflow-hidden">
                    <div className="h-full bg-cyan-400" style={{ width: `${Math.max(4, progressPct)}%` }} />
                  </div>
                  <div className="text-[10px] text-slate-400">Verified real entries only (zero fabricated links)</div>
                </div>
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Live Integrated</div>
                  <div className="text-lg font-mono font-semibold text-emerald-300 tabular-nums">{liveCount}</div>
                  <div className="text-[10px] text-slate-400">Actively queried by COSMOS backend APIs</div>
                </div>
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Auth / Account Required</div>
                  <div className="text-lg font-mono font-semibold text-amber-300 tabular-nums">{authCount}</div>
                  <div className="text-[10px] text-slate-400">Require free login or approved API token</div>
                </div>
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Cache &amp; Storage</div>
                  <div className="text-lg font-mono font-semibold text-cyan-300 tabular-nums">
                    {networkStatus?.cacheEntries ?? 0} keys
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {Math.round((networkStatus?.cacheBytes ?? 0) / 1024)} KB in memory + localStorage
                  </div>
                </div>
              </div>

              {/* Filter Controls */}
              <div className="flex flex-wrap gap-2 items-center">
                <input
                  type="text"
                  value={regSearch}
                  onChange={(e) => setRegSearch(e.target.value)}
                  placeholder="Filter by agency, observatory, country, format (FITS, TAP, SPICE)..."
                  className="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
                />
                <select
                  value={regDiscipline}
                  onChange={(e) => setRegDiscipline(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                >
                  {disciplines.map((d) => (
                    <option key={d} value={d}>
                      {d === 'all' ? 'All Disciplines' : d}
                    </option>
                  ))}
                </select>
                <select
                  value={regStatusFilter}
                  onChange={(e) => setRegStatusFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="live_integrated">Live Integrated</option>
                  <option value="reference_catalog">Reference Catalog</option>
                  <option value="auth_required">Auth Required</option>
                  <option value="planned_audit">Planned Audit</option>
                </select>
                <span className="text-[11px] text-slate-400 font-mono">{filteredSources.length} shown</span>
              </div>

              {/* Source cards/table */}
              <div className="space-y-2">
                {filteredSources.map((s) => {
                  const probe = probes[s.id];
                  return (
                    <div key={s.id} className="bg-[#0a101b] border border-slate-800 rounded-lg p-3 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-100 text-[13px]">{s.organization}</span>
                            <span
                              className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                s.integrationStatus === 'live_integrated'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : s.integrationStatus === 'auth_required'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                  : 'bg-slate-800 text-slate-300 border-slate-700'
                              }`}
                            >
                              {s.integrationStatus === 'live_integrated'
                                ? 'LIVE INTEGRATED'
                                : s.integrationStatus === 'auth_required'
                                ? 'AUTH REQUIRED'
                                : s.integrationStatus === 'planned_audit'
                                ? 'PLANNED'
                                : 'AUDITED CATALOG'}
                            </span>
                            <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${EPISTEMIC_STYLE[s.defaultEpistemicClass]}`}>
                              {s.defaultEpistemicClass}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {s.discipline} · {s.countryOrRegion} · {s.reliability} · {s.priority}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => runProbe(s.id)}
                            disabled={probingId === s.id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-cyan-300 cursor-pointer"
                            title="Probe real endpoint reachability & latency"
                          >
                            <Activity className="w-3 h-3" />
                            <span>{probingId === s.id ? 'Probing…' : 'Probe'}</span>
                          </button>
                          <a
                            href={s.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200"
                          >
                            <span>Portal</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <a
                            href={s.catalogUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                          >
                            <span>Catalog</span>
                          </a>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[10px] text-slate-400">
                        <div>
                          <span className="text-slate-500">Formats:</span>{' '}
                          <span className="font-mono text-slate-200">{s.formats.join(', ')}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Auth / Key:</span>{' '}
                          <span className="text-slate-200">
                            {s.authRequirement} ({s.apiKeyRequired ? 'Key Req.' : 'No Key'})
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Updates:</span>{' '}
                          <span className="text-slate-200">{s.updateFrequency}</span>
                        </div>
                        <div className="truncate">
                          <span className="text-slate-500">License:</span>{' '}
                          <span className="text-slate-200">{s.license}</span>
                        </div>
                      </div>

                      {s.apiEndpoint && (
                        <div className="font-mono text-[10px] text-cyan-300/80 truncate">
                          API: {s.apiEndpoint}
                        </div>
                      )}

                      {probe && (
                        <div
                          className={`text-[10px] font-mono px-2 py-1 rounded border flex items-center justify-between gap-2 ${
                            probe.reachable
                              ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                              : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>
                              HTTP {probe.status ?? 'ERR'} · {probe.note}
                            </span>
                          </span>
                          <span className="tabular-nums">{probe.latencyMs} ms</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 3: MISSIONS & EPHEMERIS ==================== */}
          {tab === 'ephemeris' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Live JPL Horizons */}
              <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">NASA/JPL Horizons Live Ephemeris</h3>
                    <div className="text-[11px] text-slate-400">
                      Heliocentric ICRF state vectors (500@10) calculated by JPL DE441 / SPICE
                    </div>
                  </div>
                  <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${EPISTEMIC_STYLE['CALCULATED DATA']}`}>
                    CALCULATED DATA
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {HORIZONS_PRESET_TARGETS.map((t) => (
                    <button
                      key={t.command}
                      type="button"
                      onClick={() => {
                        setHorizonsCmd(t.command);
                        fetchHorizons(t.command);
                      }}
                      className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                        horizonsCmd === t.command
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={horizonsCmd}
                    onChange={(e) => setHorizonsCmd(e.target.value)}
                    placeholder="JPL Command ID (e.g. -31, 499, 999)"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => fetchHorizons()}
                    disabled={horizonsLoading}
                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 text-white rounded cursor-pointer"
                  >
                    {horizonsLoading ? 'Querying…' : 'Query Horizons'}
                  </button>
                </div>

                {horizonsData && horizonsData.live && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-cyan-200">{horizonsData.targetName}</div>
                      <span className="font-mono text-[10px] text-slate-400">Epoch {horizonsData.epochDate}</span>
                    </div>
                    {horizonsData.stateVector && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px]">
                        <div className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">Heliocentric Dist</div>
                          <div className="text-amber-300 tabular-nums">{horizonsData.stateVector.distanceAU} AU</div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">Speed</div>
                          <div className="text-cyan-300 tabular-nums">{horizonsData.stateVector.speedKms} km/s</div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">Distance (km)</div>
                          <div className="text-slate-100 tabular-nums">{horizonsData.stateVector.distanceKm}</div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">X (km)</div>
                          <div className="text-slate-200 tabular-nums">{horizonsData.stateVector.xKm}</div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">Y (km)</div>
                          <div className="text-slate-200 tabular-nums">{horizonsData.stateVector.yKm}</div>
                        </div>
                        <div className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">Z (km)</div>
                          <div className="text-slate-200 tabular-nums">{horizonsData.stateVector.zKm}</div>
                        </div>
                      </div>
                    )}
                    {horizonsData.excerpt && (
                      <pre className="bg-slate-950 border border-slate-800 rounded p-2.5 text-[10px] font-mono text-slate-400 overflow-x-auto max-h-48 whitespace-pre-wrap">
                        {horizonsData.excerpt}
                      </pre>
                    )}
                  </div>
                )}
                {horizonsData && !horizonsData.live && (
                  <div className="p-2.5 rounded border border-rose-500/35 bg-rose-950/25 text-rose-200 text-[11px]">
                    {horizonsData.error || 'Horizons query unavailable.'}
                  </div>
                )}
              </div>

              {/* Live JPL SBDB Small-Body Lookup */}
              <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">JPL Small-Body Database (SBDB)</h3>
                    <div className="text-[11px] text-slate-400">
                      Live asteroids, comets, dwarf planets, NEOs &amp; osculating elements
                    </div>
                  </div>
                  <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${EPISTEMIC_STYLE['CALCULATED DATA']}`}>
                    CALCULATED DATA
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {SBDB_PRESETS.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        setSbdbQuery(name);
                        fetchSbdb(name);
                      }}
                      className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                        sbdbQuery === name
                          ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sbdbQuery}
                    onChange={(e) => setSbdbQuery(e.target.value)}
                    placeholder="Asteroid or comet name (e.g. Bennu, Apophis, 1P)"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => fetchSbdb()}
                    disabled={sbdbLoading}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:bg-slate-700 text-white rounded cursor-pointer"
                  >
                    {sbdbLoading ? 'Querying…' : 'Lookup Body'}
                  </button>
                </div>

                {sbdbRecord && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-100 text-sm">{sbdbRecord.title}</div>
                        <div className="text-[11px] text-amber-300">{sbdbRecord.subtitle}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSaveRecord(sbdbRecord)}
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                      >
                        Save Record
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">{sbdbRecord.description}</p>
                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                      {Object.entries(sbdbRecord.metrics).map(([k, v]) => (
                        <div key={k} className="bg-slate-950 border border-slate-800 rounded p-2">
                          <div className="text-[10px] text-slate-500">{k}</div>
                          <div className="text-slate-100 tabular-nums">{String(v)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== TAB 4: EARTH GIBS SATELLITE LAYERS ==================== */}
          {tab === 'earth' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">NASA EOSDIS GIBS Global Satellite Layers</h3>
                  <p className="text-[11px] text-slate-400">
                    Real EPSG:4326 equirectangular satellite maps proxied CORS-safely onto the 3D Earth Explorer globe.
                  </p>
                </div>
                {activeGibsLayerId && (
                  <button
                    type="button"
                    onClick={() => onApplyGibsLayer(null)}
                    className="px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    Restore Procedural PBR Globe
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {EARTH_GIBS_LAYERS.map((layer) => {
                  const active = activeGibsLayerId === layer.id;
                  return (
                    <div
                      key={layer.id}
                      className={`bg-[#0a101b] border rounded-lg overflow-hidden flex flex-col ${
                        active ? 'border-cyan-400' : 'border-slate-800'
                      }`}
                    >
                      <div className="relative w-full aspect-[2/1] bg-black overflow-hidden border-b border-slate-800">
                        <img
                          src={getGlobalEarthMapUrl(layer.id)}
                          alt={layer.label}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute top-2 right-2 text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                            EPISTEMIC_STYLE[layer.epistemicClass]
                          }`}
                        >
                          {layer.epistemicClass}
                        </span>
                      </div>
                      <div className="p-3 flex-1 flex flex-col gap-2">
                        <div>
                          <div className="font-semibold text-slate-100">{layer.label}</div>
                          <div className="text-[10px] text-cyan-300/90">
                            {layer.category} · {layer.sourceOrg}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed flex-1">{layer.description}</p>
                        <div className="font-mono text-[10px] text-slate-500">
                          Date: {layer.defaultDate} · {layer.license}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyGibsLayer(layer.id);
                            onClose();
                          }}
                          className={`w-full py-1.5 rounded border inline-flex items-center justify-center gap-1.5 cursor-pointer text-[11px] font-medium ${
                            active
                              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                              : 'bg-slate-900 hover:bg-slate-800 text-slate-100 border-slate-700'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>{active ? 'Active on 3D Earth' : 'Apply to 3D Earth Globe'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 5: INGESTION, SAVED RECORDS, PARSER & CONVERTERS ==================== */}
          {tab === 'ingestion' && (
            <div className="space-y-4">
              {/* On-demand ingestion & saved records */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100">Respectful Multi-Source Ingestion Sync</h3>
                  <p className="text-[11px] text-slate-400">
                    Runs schema normalization, unit tagging, provenance capture, and rate-limited caching across 5 live public APIs.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ingestQuery}
                      onChange={(e) => setIngestQuery(e.target.value)}
                      placeholder="Target object to ingest (e.g. Europa, M87, Bennu)"
                      className="flex-1 bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={runIngestion}
                      disabled={ingesting}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white rounded cursor-pointer whitespace-nowrap"
                    >
                      {ingesting ? 'Syncing…' : 'Run Sync Job'}
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto cosmos-scroll">
                    {ingestionLogs.length === 0 ? (
                      <div className="text-[11px] text-slate-500">No ingestion jobs run yet this session.</div>
                    ) : (
                      ingestionLogs.map((log) => (
                        <div key={log.id} className="bg-slate-950 border border-slate-800 rounded p-2 text-[10px] font-mono space-y-0.5">
                          <div className="flex justify-between">
                            <span className="text-cyan-300">target=&quot;{log.targetQuery}&quot;</span>
                            <span className={log.status === 'completed' ? 'text-emerald-300' : 'text-amber-300'}>
                              {log.status.toUpperCase()}
                            </span>
                          </div>
                          <div className="text-slate-300 font-sans">{log.summary}</div>
                          <div className="text-slate-500">{log.completedAt.slice(0, 19).replace('T', ' ')} UTC</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Saved Research Provenance Vault (localStorage) */}
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-100">Saved Provenance Vault ({savedRecords.length})</h3>
                    <span className="text-[10px] text-slate-500 font-mono">Persisted in localStorage</span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto cosmos-scroll">
                    {savedRecords.length === 0 ? (
                      <div className="text-[11px] text-slate-500">
                        Save any result from Unified Search or JPL SBDB to preserve its citation and provenance locally.
                      </div>
                    ) : (
                      savedRecords.map((item) => (
                        <div key={item.record.id} className="bg-slate-950 border border-slate-800 rounded p-2 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-100 truncate">{item.record.title}</div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {item.record.provenance.sourceOrg} · {item.record.provenance.datasetId}
                            </div>
                            <div className="text-[9px] font-mono text-emerald-300">{item.record.provenance.epistemicClass}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteSaved(item.record.id)}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                            title="Remove saved record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Format Parser Preview & Coordinate/Unit Converter */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">Scientific Format Parser (TLE / VOTable XML / CSV / JSON)</h3>
                    <div className="flex gap-1">
                      {(['tle', 'xml', 'csv', 'json'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => {
                            setParseFormat(fmt);
                            if (fmt === 'tle') setParseInput(SAMPLE_TLE);
                            else if (fmt === 'xml') setParseInput(SAMPLE_VOTABLE);
                            else if (fmt === 'csv') setParseInput('name,dist_pc,period_d\nTRAPPIST-1 b,12.43,1.511\nProxima Cen b,1.30,11.186');
                            else setParseInput('[{"name":"Ceres","a_AU":2.767,"e":0.0758}]');
                            setParseOutput(null);
                          }}
                          className={`px-2 py-0.5 uppercase font-mono text-[10px] rounded border cursor-pointer ${
                            parseFormat === fmt
                              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                              : 'bg-slate-900 text-slate-400 border-slate-800'
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    value={parseInput}
                    onChange={(e) => setParseInput(e.target.value)}
                    rows={5}
                    className="w-full bg-slate-950 border border-slate-800 rounded p-2 font-mono text-[11px] text-slate-200 outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={runParser}
                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded text-xs cursor-pointer"
                  >
                    Parse &amp; Normalize Schema
                  </button>
                  {parseOutput && (
                    <div className="bg-slate-950 border border-slate-800 rounded p-2.5 overflow-x-auto">
                      {parseOutput.ok && parseOutput.columns && parseOutput.rows ? (
                        <table className="w-full text-[10px] font-mono text-left">
                          <thead>
                            <tr className="border-b border-slate-800 text-cyan-300">
                              {parseOutput.columns.map((c) => (
                                <th key={c} className="py-1 pr-3 whitespace-nowrap">{c}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {parseOutput.rows.slice(0, 8).map((row, idx) => (
                              <tr key={idx} className="border-b border-slate-900 text-slate-200">
                                {parseOutput.columns!.map((c) => (
                                  <td key={c} className="py-1 pr-3 whitespace-nowrap">{String(row[c] ?? '')}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <div className="text-rose-300 text-[11px]">{parseOutput.error}</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Unit & Coordinate Converter */}
                <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-100">Coordinate &amp; Unit Converter</h3>
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-400 block">Distance (AU)</label>
                    <input
                      type="number"
                      step="any"
                      value={convAU}
                      onChange={(e) => setConvAU(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 font-mono text-slate-100 outline-none focus:border-cyan-400"
                    />
                    <div className="font-mono text-[10px] text-slate-300 space-y-0.5 bg-slate-950 border border-slate-800 rounded p-2">
                      <div>km: {Number.isFinite(auVal) ? (auVal * 149597870.7).toLocaleString(undefined, { maximumFractionDigits: 0 }) : '—'}</div>
                      <div>ly: {Number.isFinite(auVal) ? (auVal / 63241.077).toExponential(4) : '—'}</div>
                      <div>pc: {Number.isFinite(auVal) ? (auVal / 206264.806).toExponential(4) : '—'}</div>
                    </div>
                  </div>
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <div className="text-[10px] text-slate-400">ICRS J2000 → Galactic (l, b)</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        step="any"
                        value={convRA}
                        onChange={(e) => setConvRA(e.target.value)}
                        placeholder="RA°"
                        className="bg-slate-950 border border-slate-800 rounded px-2 py-1 font-mono text-slate-100 outline-none"
                      />
                      <input
                        type="number"
                        step="any"
                        value={convDec}
                        onChange={(e) => setConvDec(e.target.value)}
                        placeholder="Dec°"
                        className="bg-slate-950 border border-slate-800 rounded px-2 py-1 font-mono text-slate-100 outline-none"
                      />
                    </div>
                    <div className="font-mono text-[10px] text-cyan-300 bg-slate-950 border border-slate-800 rounded p-2">
                      l = {gal.l.toFixed(4)}° · b = {gal.b.toFixed(4)}°
                    </div>
                  </div>
                </div>
              </div>

              {/* Format Support Matrix */}
              <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-2">
                <h3 className="text-sm font-semibold text-slate-100">Scientific Format Pipeline Support</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1.5 pr-3">Format</th>
                        <th className="py-1.5 pr-3">Support Status</th>
                        <th className="py-1.5 pr-3">Domain</th>
                        <th className="py-1.5 pr-3">Primary Archives</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {SCIENCE_FORMAT_SPECS.map((f) => (
                        <tr key={f.format}>
                          <td className="py-1.5 pr-3 font-mono text-slate-100 whitespace-nowrap">{f.format}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">
                            <span
                              className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                f.parserSupport === 'In-App Live Parser'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : f.parserSupport === 'Metadata Inspector'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                  : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              {f.parserSupport}
                            </span>
                          </td>
                          <td className="py-1.5 pr-3 text-slate-300">{f.domain}</td>
                          <td className="py-1.5 pr-3 text-slate-400">{f.keyArchives}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 6: API DOCUMENTATION ==================== */}
          {tab === 'docs' && (
            <div className="space-y-3">
              <div className="bg-[#0a101b] border border-slate-800 rounded-lg p-4 space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">COSMOS Backend Scientific Integration API</h3>
                <p className="text-[11px] text-slate-400">
                  All endpoints enforce strict upstream host allowlisting, AbortController timeouts, polite caching, ADQL literal escaping, and epistemic provenance metadata. Core routes work with zero API keys.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px]">
                {[
                  ['GET /api/science/status', 'Registry summary, cache stats, probe snapshots, and session ingestion logs.'],
                  ['GET /api/science/search?q=<query>', 'Parallel live search across NASA Images, JPL SBDB, Exoplanet Archive, SIMBAD TAP, and arXiv + discrepancy detection.'],
                  ['GET /api/science/horizons?command=<id>', 'Live JPL Horizons heliocentric state vectors (e.g., -31 Voyager 1, 499 Mars).'],
                  ['GET /api/science/sbdb?sstr=<body|des>', 'Live JPL Small-Body Database orbital elements & physical parameters.'],
                  ['GET /api/science/exoplanets?q=<name>', 'Live NASA Exoplanet Archive TAP ADQL query (pscomppars).'],
                  ['GET /api/science/simbad?q=<ident>', 'Live CDS SIMBAD TAP ADQL lookup with ICRS RA/Dec, spectral type & redshift.'],
                  ['GET /api/science/images?q=<term>', 'Live NASA Image and Video Library public imagery search.'],
                  ['GET /api/science/papers?q=<term>', 'Live arXiv astro-ph Atom XML literature search.'],
                  ['GET /api/science/probe/:sourceId', 'Safe allowlisted reachability & latency check for registered sources.'],
                  ['POST /api/science/ingest', 'Runs bounded ingestion sync job for {"query": "..."} and records provenance log.'],
                  ['POST /api/science/parse', 'Normalizes JSON, CSV, VOTable XML, or TLE orbital elements into tabular schema.'],
                  ['GET /api/science/gibs-map/:layerId', 'CORS-safe cached 2048×1024 NASA GIBS EPSG:4326 global imagery proxy for WebGL Earth.'],
                  ['GET /api/tle/:noradId', 'Live CelesTrak GP/TLE satellite ephemeris (6h cached).'],
                  ['GET /api/iss', 'Live WhereTheISS.at telemetry with SGP4 fallback.'],
                  ['GET /api/elevation?lat=&lon=', 'Open-Meteo Copernicus DEM GLO-90 point elevation lookup.'],
                  ['GET /api/geocode?q=', 'OpenStreetMap Nominatim geocoding proxy.'],
                ].map(([route, desc]) => (
                  <div key={route} className="bg-[#0a101b] border border-slate-800 rounded-lg p-3 space-y-1">
                    <div className="text-cyan-300 font-semibold">{route}</div>
                    <div className="text-slate-400 font-sans text-[11px]">{desc}</div>
                  </div>
                ))}
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[11px] text-slate-400">
                <strong className="text-slate-200">Persistence Note:</strong> External cloud database setup was declined, so COSMOS uses an in-memory server cache (TTL 5s–24h) paired with browser <code className="text-cyan-300">localStorage</code> for saved research provenance records and Earth markers.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
