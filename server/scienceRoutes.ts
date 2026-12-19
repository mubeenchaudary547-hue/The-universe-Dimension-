import type { Express, Request, Response } from 'express';
import {
  EARTH_GIBS_LAYERS,
  GLOBAL_SOURCE_REGISTRY,
  SOURCE_DISCOVERY_TARGET,
} from '../src/data/sourceRegistry.ts';
import type {
  DiscrepancyItem,
  IngestionJobLog,
  ProbeResult,
  ProviderSummary,
  ScienceRecord,
  UnifiedSearchResponse,
} from '../src/types/science.ts';

interface CacheEntry<T> {
  data: T;
  ts: number;
  bytes: number;
}

const apiCache = new Map<string, CacheEntry<unknown>>();
const binaryCache = new Map<string, { buf: Buffer; contentType: string; ts: number }>();
const ingestionLogs: IngestionJobLog[] = [];
const probeCache = new Map<string, ProbeResult>();

const USER_AGENT = 'CosmosBeyondInfinity/1.0 (+https://cosmos-explorer.local; scientific-research)';
const MAX_CACHE_ENTRIES = 180;

function getCache<T>(key: string, ttlMs: number): T | null {
  const hit = apiCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > ttlMs) {
    apiCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCache<T>(key: string, data: T): void {
  if (apiCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = apiCache.keys().next().value;
    if (oldestKey) apiCache.delete(oldestKey);
  }
  let bytes = 0;
  try {
    bytes = JSON.stringify(data).length;
  } catch {
    bytes = 0;
  }
  apiCache.set(key, { data, ts: Date.now(), bytes });
}

function sanitizeQuery(raw: unknown, maxLen = 96): string {
  return String(raw ?? '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim()
    .slice(0, maxLen);
}

/** Escape string literals for safe ADQL queries against SIMBAD / NASA Exoplanet TAP */
function escapeAdql(raw: string): string {
  return raw.replace(/'/g, "''").replace(/[;\\]/g, '').trim().slice(0, 64);
}

function safeHttpsUrl(url: string | undefined, fallback: string): string {
  if (!url) return fallback;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : fallback;
  } catch {
    return fallback;
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 5500, headers: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*', ...headers },
    });
    return resp;
  } finally {
    clearTimeout(timer);
  }
}

function mapLocalFocusId(name: string): string | undefined {
  const n = name.toLowerCase();
  const map: Array<[string, string]> = [
    ['milky way', 'milky-way'],
    ['andromeda', 'andromeda'],
    ['m31', 'andromeda'],
    ['m87', 'm87-galaxy'],
    ['eagle nebula', 'eagle-nebula'],
    ['orion nebula', 'orion-nebula'],
    ['pleiades', 'pleiades'],
    ['mercury', 'mercury'],
    ['venus', 'venus'],
    ['earth', 'earth'],
    ['mars', 'mars'],
    ['ceres', 'ceres'],
    ['jupiter', 'jupiter'],
    ['europa', 'europa'],
    ['saturn', 'saturn'],
    ['titan', 'titan'],
    ['uranus', 'uranus'],
    ['neptune', 'neptune'],
    ['pluto', 'pluto'],
    ['halley', 'halley'],
    ['voyager 1', 'voyager1'],
    ['voyager 2', 'voyager2'],
  ];
  for (const [needle, id] of map) {
    if (n.includes(needle)) return id;
  }
  return undefined;
}

// ---------- Individual Live Provider Connectors ----------

async function queryNasaImages(q: string): Promise<{ records: ScienceRecord[]; summary: ProviderSummary }> {
  const start = Date.now();
  const sourceId = 'nasa-images';
  const sourceOrg = 'NASA Image and Video Library';
  const cacheKey = `nasa-img:${q.toLowerCase()}`;
  const cached = getCache<ScienceRecord[]>(cacheKey, 2 * 3600 * 1000);
  if (cached) {
    return {
      records: cached,
      summary: { sourceId, sourceOrg, status: cached.length ? 'ok' : 'empty', count: cached.length, latencyMs: 0, message: 'cached' },
    };
  }
  try {
    const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(q)}&media_type=image&page_size=6`;
    const resp = await fetchWithTimeout(url, 5500);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = (await resp.json()) as {
      collection?: {
        items?: Array<{
          data?: Array<{
            nasa_id?: string;
            title?: string;
            description?: string;
            date_created?: string;
            center?: string;
            keywords?: string[];
          }>;
          links?: Array<{ href?: string; rel?: string }>;
        }>;
      };
    };
    const now = new Date().toISOString();
    const items = json.collection?.items ?? [];
    const records: ScienceRecord[] = items.slice(0, 6).map((item, idx) => {
      const d = item.data?.[0] ?? {};
      const thumb = item.links?.find((l) => l.rel === 'preview')?.href;
      const nasaId = d.nasa_id || `nasa-${idx}`;
      const title = d.title || 'NASA Image Record';
      return {
        id: `nasa-img-${nasaId}`,
        title,
        subtitle: d.center ? `NASA ${d.center}` : 'NASA Media Archive',
        category: 'NASA Imagery',
        description: (d.description || 'Official NASA archived observation imagery.').slice(0, 280),
        metrics: {
          'NASA ID': nasaId,
          Center: d.center || 'N/A',
          Date: d.date_created ? d.date_created.slice(0, 10) : 'Unknown',
        },
        imageUrl: thumb && thumb.startsWith('https://') ? thumb : undefined,
        externalUrl: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`,
        localFocusId: mapLocalFocusId(`${title} ${q}`),
        provenance: {
          sourceOrg,
          sourceId,
          datasetId: nasaId,
          sourceUrl: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`,
          retrievedAt: now,
          observationDate: d.date_created ? d.date_created.slice(0, 10) : undefined,
          processingMethod: 'NASA Media API JSON ingestion',
          license: 'NASA Media Usage Guidelines (generally Public Domain)',
          confidenceOrQuality: 'Authoritative Primary',
          epistemicClass: 'ARCHIVED OBSERVATION',
        },
      };
    });
    setCache(cacheKey, records);
    return {
      records,
      summary: { sourceId, sourceOrg, status: records.length ? 'ok' : 'empty', count: records.length, latencyMs: Date.now() - start },
    };
  } catch (err) {
    return {
      records: [],
      summary: {
        sourceId,
        sourceOrg,
        status: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'error',
        count: 0,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

async function queryJplSbdb(q: string): Promise<{ records: ScienceRecord[]; summary: ProviderSummary }> {
  const start = Date.now();
  const sourceId = 'jpl-sbdb';
  const sourceOrg = 'NASA/JPL Small-Body Database';
  const cacheKey = `jpl-sbdb:${q.toLowerCase()}`;
  const cached = getCache<ScienceRecord[]>(cacheKey, 6 * 3600 * 1000);
  if (cached) {
    return {
      records: cached,
      summary: { sourceId, sourceOrg, status: cached.length ? 'ok' : 'empty', count: cached.length, latencyMs: 0, message: 'cached' },
    };
  }
  try {
    const url = `https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=${encodeURIComponent(q)}&phys-par=1`;
    const resp = await fetchWithTimeout(url, 5500);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      object?: {
        fullname?: string;
        des?: string;
        spkid?: string;
        kind?: string;
        orbit_class?: { name?: string };
        neo?: boolean;
        pha?: boolean;
      };
      orbit?: {
        epoch?: string;
        source?: string;
        elements?: Array<{ name?: string; value?: string; units?: string; label?: string }>;
      };
      phys_par?: Array<{ name?: string; value?: string; units?: string; title?: string }>;
      message?: string;
    };
    if (!data.object?.fullname) {
      setCache(cacheKey, []);
      return {
        records: [],
        summary: { sourceId, sourceOrg, status: 'empty', count: 0, latencyMs: Date.now() - start, message: data.message || 'No exact small-body match' },
      };
    }
    const findEl = (name: string) => data.orbit?.elements?.find((e) => e.name === name);
    const findPhys = (name: string) => data.phys_par?.find((p) => p.name === name);
    const semiMajor = findEl('a');
    const ecc = findEl('e');
    const inc = findEl('i');
    const period = findEl('per');
    const diameter = findPhys('diameter');
    const albedo = findPhys('albedo');
    const spkid = data.object.spkid || data.object.des || q;
    const now = new Date().toISOString();
    const record: ScienceRecord = {
      id: `jpl-sbdb-${spkid}`,
      title: data.object.fullname,
      subtitle: data.object.orbit_class?.name || data.object.kind || 'Solar System Small Body',
      category: 'Small Body (JPL)',
      description: `${data.object.fullname} — official JPL Small-Body Database osculating orbital elements and physical parameters.${data.object.neo ? ' Classified as Near-Earth Object (NEO).' : ''}${data.object.pha ? ' Potentially Hazardous Asteroid.' : ''}`,
      metrics: {
        'Semi-Major Axis': semiMajor?.value ? `${Number(semiMajor.value).toFixed(4)} AU` : 'N/A',
        Eccentricity: ecc?.value ? Number(ecc.value).toFixed(5) : 'N/A',
        Inclination: inc?.value ? `${Number(inc.value).toFixed(3)}°` : 'N/A',
        'Orbital Period': period?.value ? `${Number(period.value).toFixed(1)} days` : 'N/A',
        Diameter: diameter?.value ? `${diameter.value} ${diameter.units || 'km'}` : 'N/A',
        Albedo: albedo?.value ? albedo.value : 'N/A',
        'SPK-ID': spkid,
      },
      coordinates: {
        distanceDisplay: semiMajor?.value ? `${Number(semiMajor.value).toFixed(3)} AU (a)` : undefined,
      },
      externalUrl: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(data.object.des || spkid)}`,
      localFocusId: mapLocalFocusId(data.object.fullname),
      provenance: {
        sourceOrg,
        sourceId,
        datasetId: `SPKID:${spkid} / ${data.orbit?.source || 'JPL'}`,
        sourceUrl: `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(data.object.des || spkid)}`,
        retrievedAt: now,
        observationDate: data.orbit?.epoch ? `JD ${data.orbit.epoch}` : undefined,
        units: 'AU, degrees, days, km',
        crs: 'Heliocentric J2000 Ecliptic',
        processingMethod: 'JPL SBDB REST API normalization',
        license: 'Public Domain (U.S. Government)',
        confidenceOrQuality: 'Authoritative Primary',
        epistemicClass: 'CALCULATED DATA',
      },
    };
    setCache(cacheKey, [record]);
    return {
      records: [record],
      summary: { sourceId, sourceOrg, status: 'ok', count: 1, latencyMs: Date.now() - start },
    };
  } catch (err) {
    return {
      records: [],
      summary: {
        sourceId,
        sourceOrg,
        status: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'error',
        count: 0,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

async function queryExoplanetArchive(q: string): Promise<{ records: ScienceRecord[]; summary: ProviderSummary }> {
  const start = Date.now();
  const sourceId = 'nasa-exoplanet';
  const sourceOrg = 'NASA Exoplanet Archive';
  const safeQ = escapeAdql(q.toLowerCase());
  const cacheKey = `exo:${safeQ}`;
  const cached = getCache<ScienceRecord[]>(cacheKey, 6 * 3600 * 1000);
  if (cached) {
    return {
      records: cached,
      summary: { sourceId, sourceOrg, status: cached.length ? 'ok' : 'empty', count: cached.length, latencyMs: 0, message: 'cached' },
    };
  }
  try {
    const adql = `select top 6 pl_name,hostname,sy_dist,pl_orbper,pl_rade,pl_bmasse,disc_year,discoverymethod,disc_facility,ra,dec from pscomppars where lower(pl_name) like '%${safeQ}%' or lower(hostname) like '%${safeQ}%' order by disc_year desc`;
    const url = `https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=${encodeURIComponent(adql)}&format=json`;
    const resp = await fetchWithTimeout(url, 6500);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const rows = (await resp.json()) as Array<{
      pl_name?: string;
      hostname?: string;
      sy_dist?: number | null;
      pl_orbper?: number | null;
      pl_rade?: number | null;
      pl_bmasse?: number | null;
      disc_year?: number | null;
      discoverymethod?: string;
      disc_facility?: string;
      ra?: number | null;
      dec?: number | null;
    }>;
    const now = new Date().toISOString();
    const records: ScienceRecord[] = (Array.isArray(rows) ? rows : []).map((r) => {
      const distLy = typeof r.sy_dist === 'number' ? (r.sy_dist * 3.26156).toFixed(2) : null;
      const name = r.pl_name || 'Exoplanet';
      return {
        id: `exo-${name.replace(/\s+/g, '-')}`,
        title: name,
        subtitle: `Host: ${r.hostname || 'Unknown'} · ${r.discoverymethod || 'Exoplanet'}`,
        category: 'Exoplanet (Caltech/IPAC)',
        description: `Confirmed exoplanet orbiting ${r.hostname || 'its host star'}, discovered in ${r.disc_year ?? 'N/A'} via ${r.discoverymethod || 'astronomical survey'}${r.disc_facility ? ` (${r.disc_facility})` : ''}.`,
        metrics: {
          Distance: r.sy_dist ? `${r.sy_dist.toFixed(2)} pc (${distLy} ly)` : 'N/A',
          'Orbital Period': r.pl_orbper ? `${r.pl_orbper.toFixed(3)} days` : 'N/A',
          Radius: r.pl_rade ? `${r.pl_rade.toFixed(2)} R⊕` : 'N/A',
          'Mass (est.)': r.pl_bmasse ? `${r.pl_bmasse.toFixed(2)} M⊕` : 'N/A',
          'Discovery Year': r.disc_year ?? 'N/A',
          Facility: r.disc_facility || 'N/A',
        },
        coordinates: {
          raDeg: r.ra ?? undefined,
          decDeg: r.dec ?? undefined,
          distanceDisplay: r.sy_dist ? `${r.sy_dist.toFixed(2)} pc` : undefined,
        },
        externalUrl: `https://exoplanetarchive.ipac.caltech.edu/overview/${encodeURIComponent(name)}`,
        provenance: {
          sourceOrg,
          sourceId,
          datasetId: `pscomppars:${name}`,
          sourceUrl: `https://exoplanetarchive.ipac.caltech.edu/overview/${encodeURIComponent(name)}`,
          retrievedAt: now,
          observationDate: r.disc_year ? String(r.disc_year) : undefined,
          units: 'pc, days, R_earth, M_earth, deg',
          crs: 'ICRS (RA/Dec)',
          processingMethod: 'IVOA TAP ADQL query (pscomppars composite parameters)',
          license: 'Open Scientific Use (Caltech/IPAC)',
          confidenceOrQuality: 'Peer-Reviewed Archive',
          epistemicClass: 'OBSERVED DATA',
        },
      };
    });
    setCache(cacheKey, records);
    return {
      records,
      summary: { sourceId, sourceOrg, status: records.length ? 'ok' : 'empty', count: records.length, latencyMs: Date.now() - start },
    };
  } catch (err) {
    return {
      records: [],
      summary: {
        sourceId,
        sourceOrg,
        status: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'error',
        count: 0,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

async function querySimbad(q: string): Promise<{ records: ScienceRecord[]; summary: ProviderSummary }> {
  const start = Date.now();
  const sourceId = 'cds-simbad';
  const sourceOrg = 'CDS SIMBAD';
  const safeQ = escapeAdql(q);
  const cacheKey = `simbad:${safeQ.toLowerCase()}`;
  const cached = getCache<ScienceRecord[]>(cacheKey, 6 * 3600 * 1000);
  if (cached) {
    return {
      records: cached,
      summary: { sourceId, sourceOrg, status: cached.length ? 'ok' : 'empty', count: cached.length, latencyMs: 0, message: 'cached' },
    };
  }
  try {
    const adql = `SELECT TOP 6 b.main_id, b.otype_txt, b.ra, b.dec, b.sp_type, b.rvz_redshift, b.rvz_radvel, b.nbref FROM basic AS b JOIN ident AS i ON i.oidref = b.oid WHERE LOWER(i.id) = LOWER('${safeQ}') OR LOWER(b.main_id) LIKE LOWER('%${safeQ}%') ORDER BY b.nbref DESC`;
    const endpoints = [
      `https://simbad.cds.unistra.fr/simbad/sim-tap/sync?request=doQuery&lang=adql&format=json&query=${encodeURIComponent(adql)}`,
      `https://simbad.cfa.harvard.edu/simbad/sim-tap/sync?request=doQuery&lang=adql&format=json&query=${encodeURIComponent(adql)}`,
    ];
    let resp: globalThis.Response | null = null;
    let lastErr = '';
    for (const url of endpoints) {
      try {
        const candidate = await fetchWithTimeout(url, 3800);
        if (candidate.ok) {
          resp = candidate;
          break;
        }
        lastErr = `HTTP ${candidate.status}`;
      } catch (e) {
        lastErr = e instanceof Error ? e.message : 'Timeout';
      }
    }
    if (!resp) {
      throw new Error(`SIMBAD primary & CfA mirror unavailable (${lastErr || 'unreachable'})`);
    }
    const json = (await resp.json()) as {
      metadata?: Array<{ name: string }>;
      data?: Array<Array<string | number | null>>;
    };
    const rows = json.data ?? [];
    const now = new Date().toISOString();
    const records: ScienceRecord[] = rows.slice(0, 6).map((row) => {
      const mainId = String(row[0] ?? q);
      const otype = String(row[1] ?? 'Object');
      const ra = typeof row[2] === 'number' ? row[2] : null;
      const dec = typeof row[3] === 'number' ? row[3] : null;
      const spType = row[4] ? String(row[4]) : null;
      const redshift = typeof row[5] === 'number' ? row[5] : null;
      const rv = typeof row[6] === 'number' ? row[6] : null;
      const nbref = typeof row[7] === 'number' ? row[7] : null;
      return {
        id: `simbad-${mainId.replace(/\s+/g, '-')}`,
        title: mainId,
        subtitle: `SIMBAD Type: ${otype}${spType ? ` · Spectral ${spType}` : ''}`,
        category: 'Deep-Sky (SIMBAD)',
        description: `Verified ICRS astronomical record from Strasbourg Astronomical Data Center (CDS)${nbref ? ` referenced in ${nbref.toLocaleString()} peer-reviewed publications` : ''}.`,
        metrics: {
          'Object Type': otype,
          'RA (ICRS)': ra !== null ? `${ra.toFixed(5)}°` : 'N/A',
          'Dec (ICRS)': dec !== null ? `${dec.toFixed(5)}°` : 'N/A',
          'Spectral Type': spType || 'N/A',
          Redshift: redshift !== null ? redshift.toFixed(6) : 'N/A',
          'Radial Vel.': rv !== null ? `${rv.toFixed(2)} km/s` : 'N/A',
          Citations: nbref ?? 'N/A',
        },
        coordinates: {
          raDeg: ra ?? undefined,
          decDeg: dec ?? undefined,
        },
        externalUrl: `https://simbad.cds.unistra.fr/simbad/sim-id?Ident=${encodeURIComponent(mainId)}`,
        localFocusId: mapLocalFocusId(mainId),
        provenance: {
          sourceOrg,
          sourceId,
          datasetId: `SIMBAD:${mainId}`,
          sourceUrl: `https://simbad.cds.unistra.fr/simbad/sim-id?Ident=${encodeURIComponent(mainId)}`,
          retrievedAt: now,
          units: 'deg (ICRS), km/s, dimensionless z',
          crs: 'ICRS J2000',
          processingMethod: 'IVOA TAP ADQL query against SIMBAD basic/ident tables',
          license: 'Open Academic / Attribution Required (CDS)',
          confidenceOrQuality: 'Peer-Reviewed Archive',
          epistemicClass: 'ARCHIVED OBSERVATION',
        },
      };
    });
    setCache(cacheKey, records);
    return {
      records,
      summary: { sourceId, sourceOrg, status: records.length ? 'ok' : 'empty', count: records.length, latencyMs: Date.now() - start },
    };
  } catch (err) {
    return {
      records: [],
      summary: {
        sourceId,
        sourceOrg,
        status: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'error',
        count: 0,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

async function queryArxiv(q: string): Promise<{ records: ScienceRecord[]; summary: ProviderSummary }> {
  const start = Date.now();
  const sourceId = 'arxiv-astro';
  const sourceOrg = 'arXiv (astro-ph)';
  const cacheKey = `arxiv:${q.toLowerCase()}`;
  const cached = getCache<ScienceRecord[]>(cacheKey, 6 * 3600 * 1000);
  if (cached) {
    return {
      records: cached,
      summary: { sourceId, sourceOrg, status: cached.length ? 'ok' : 'empty', count: cached.length, latencyMs: 0, message: 'cached' },
    };
  }
  try {
    const queryStr = `all:${q} AND cat:astro-ph*`;
    const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(queryStr)}&sortBy=relevance&max_results=5`;
    const resp = await fetchWithTimeout(url, 6000);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const xml = await resp.text();
    const entries = xml.split('<entry>').slice(1);
    const now = new Date().toISOString();
    const pick = (block: string, tag: string) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
    };
    const records: ScienceRecord[] = entries.slice(0, 5).map((block, idx) => {
      const idUrl = pick(block, 'id');
      const title = pick(block, 'title') || 'arXiv Preprint';
      const summary = pick(block, 'summary');
      const published = pick(block, 'published').slice(0, 10);
      const doi = pick(block, 'arxiv:doi');
      const authorMatches = [...block.matchAll(/<name>([\s\S]*?)<\/name>/gi)].map((m) => m[1].trim());
      const shortId = idUrl.split('/abs/')[1] || `arxiv-${idx}`;
      return {
        id: `arxiv-${shortId}`,
        title,
        subtitle: `${authorMatches.slice(0, 3).join(', ')}${authorMatches.length > 3 ? ' et al.' : ''} · ${published}`,
        category: 'Research Paper (arXiv)',
        description: summary.slice(0, 290) + (summary.length > 290 ? '…' : ''),
        metrics: {
          'arXiv ID': shortId,
          Published: published || 'N/A',
          DOI: doi || 'Preprint',
          Authors: authorMatches.length,
        },
        externalUrl: safeHttpsUrl(idUrl, `https://arxiv.org/search/?query=${encodeURIComponent(q)}&searchtype=all`),
        provenance: {
          sourceOrg,
          sourceId,
          datasetId: `arXiv:${shortId}`,
          sourceUrl: safeHttpsUrl(idUrl, 'https://arxiv.org'),
          retrievedAt: now,
          observationDate: published || undefined,
          processingMethod: 'arXiv Atom XML API parsing',
          license: 'Per-paper arXiv distribution license',
          confidenceOrQuality: 'Preprint / Peer-Review Link',
          epistemicClass: 'THEORETICAL MODEL',
        },
      };
    });
    setCache(cacheKey, records);
    return {
      records,
      summary: { sourceId, sourceOrg, status: records.length ? 'ok' : 'empty', count: records.length, latencyMs: Date.now() - start },
    };
  } catch (err) {
    return {
      records: [],
      summary: {
        sourceId,
        sourceOrg,
        status: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'error',
        count: 0,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

function detectDiscrepancies(records: ScienceRecord[]): DiscrepancyItem[] {
  const items: DiscrepancyItem[] = [];
  const raVals = records
    .filter((r) => typeof r.coordinates?.raDeg === 'number')
    .map((r) => ({ sourceOrg: r.provenance.sourceOrg, value: `${r.coordinates!.raDeg!.toFixed(5)}°`, raw: r.coordinates!.raDeg!, cls: r.provenance.epistemicClass }));
  const uniqueSourcesRa = new Set(raVals.map((v) => v.sourceOrg));
  if (uniqueSourcesRa.size >= 2) {
    const spread = Math.max(...raVals.map((v) => v.raw)) - Math.min(...raVals.map((v) => v.raw));
    items.push({
      parameter: 'Right Ascension (ICRS)',
      values: raVals.slice(0, 4).map((v) => ({ sourceOrg: v.sourceOrg, value: v.value, epistemicClass: v.cls })),
      note: spread > 0.01 ? `Cross-archive spread of ${spread.toFixed(4)}° detected; inspect epochs or component matches.` : 'Coordinates agree within 0.01° across independent archives.',
    });
  }
  const periodVals = records
    .filter((r) => typeof r.metrics['Orbital Period'] === 'string' && r.metrics['Orbital Period'] !== 'N/A')
    .map((r) => ({ sourceOrg: r.provenance.sourceOrg, value: String(r.metrics['Orbital Period']), cls: r.provenance.epistemicClass }));
  if (new Set(periodVals.map((v) => v.sourceOrg)).size >= 2) {
    items.push({
      parameter: 'Orbital Period',
      values: periodVals.slice(0, 4).map((v) => ({ sourceOrg: v.sourceOrg, value: v.value, epistemicClass: v.cls })),
      note: 'Independent catalogs report orbital periods using different epochs/fits.',
    });
  }
  return items;
}

async function runUnifiedSearch(q: string): Promise<UnifiedSearchResponse> {
  const results = await Promise.all([
    queryNasaImages(q),
    queryJplSbdb(q),
    queryExoplanetArchive(q),
    querySimbad(q),
    queryArxiv(q),
  ]);
  const providers = results.map((r) => r.summary);
  const records = results.flatMap((r) => r.records);
  return {
    query: q,
    searchedAt: new Date().toISOString(),
    providers,
    records,
    discrepancies: detectDiscrepancies(records),
  };
}

// ---------- Lightweight Scientific Format Parser ----------

function parseSciencePayload(format: string, content: string) {
  const trimmed = content.trim();
  if (!trimmed) throw new Error('Empty payload');
  if (trimmed.length > 250_000) throw new Error('Payload exceeds 250 KB preview limit');

  if (format === 'json') {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const columns = arr[0] && typeof arr[0] === 'object' ? Object.keys(arr[0] as Record<string, unknown>) : ['value'];
    return { format: 'JSON', rows: arr.slice(0, 50), totalRows: arr.length, columns };
  }
  if (format === 'csv') {
    const lines = trimmed.split(/\r?\n/).filter(Boolean);
    const header = lines[0].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const rows = lines.slice(1, 51).map((line) => {
      const vals = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const obj: Record<string, string> = {};
      header.forEach((h, i) => {
        obj[h] = vals[i] ?? '';
      });
      return obj;
    });
    return { format: 'CSV', rows, totalRows: Math.max(0, lines.length - 1), columns: header };
  }
  if (format === 'tle') {
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error('Provide at least 2 TLE lines (optionally preceded by object name)');
    const hasName = !lines[0].startsWith('1 ');
    const name = hasName ? lines[0] : 'Satellite Object';
    const l1 = hasName ? lines[1] : lines[0];
    const l2 = hasName ? lines[2] : lines[1];
    if (!l1?.startsWith('1 ') || !l2?.startsWith('2 ')) {
      throw new Error('Invalid TLE format: lines must begin with "1 " and "2 "');
    }
    const noradId = l1.slice(2, 7).trim();
    const epochYear = Number(l1.slice(18, 20));
    const epochDay = Number(l1.slice(20, 32));
    const inclinationDeg = Number(l2.slice(8, 16).trim());
    const raanDeg = Number(l2.slice(17, 25).trim());
    const ecc = Number(`0.${l2.slice(26, 33).trim()}`);
    const argPerigeeDeg = Number(l2.slice(34, 42).trim());
    const meanMotionRevDay = Number(l2.slice(52, 63).trim());
    const periodMin = meanMotionRevDay > 0 ? 1440 / meanMotionRevDay : 0;
    const row = {
      name,
      noradId,
      epoch: `${epochYear < 57 ? 2000 + epochYear : 1900 + epochYear} day ${epochDay.toFixed(4)}`,
      inclinationDeg: inclinationDeg.toFixed(4),
      raanDeg: raanDeg.toFixed(4),
      eccentricity: ecc.toFixed(7),
      argPerigeeDeg: argPerigeeDeg.toFixed(4),
      meanMotionRevDay: meanMotionRevDay.toFixed(8),
      periodMin: periodMin.toFixed(2),
    };
    return { format: 'TLE / GP', rows: [row], totalRows: 1, columns: Object.keys(row) };
  }
  if (format === 'xml') {
    const fieldMatches = [...trimmed.matchAll(/<FIELD[^>]*name="([^"]+)"[^>]*\/?>/gi)].map((m) => m[1]);
    const trMatches = [...trimmed.matchAll(/<TR>([\s\S]*?)<\/TR>/gi)];
    if (fieldMatches.length > 0 && trMatches.length > 0) {
      const rows = trMatches.slice(0, 50).map((tr) => {
        const tds = [...tr[1].matchAll(/<TD>([\s\S]*?)<\/TD>/gi)].map((td) => td[1].replace(/<[^>]+>/g, '').trim());
        const obj: Record<string, string> = {};
        fieldMatches.forEach((f, i) => {
          obj[f] = tds[i] ?? '';
        });
        return obj;
      });
      return { format: 'VOTable / XML', rows, totalRows: trMatches.length, columns: fieldMatches };
    }
    const tags = [...new Set([...trimmed.matchAll(/<([a-zA-Z0-9:_-]+)(?:\s|>)/g)].map((m) => m[1]))].slice(0, 20);
    return {
      format: 'XML',
      rows: [{ detectedTags: tags.join(', '), byteLength: String(trimmed.length) }],
      totalRows: 1,
      columns: ['detectedTags', 'byteLength'],
    };
  }
  throw new Error('Unsupported format. Supported: json, csv, xml, tle');
}

export function registerScienceRoutes(app: Express): void {
  // 1. Global Data Network Status & Audit Summary
  app.get('/api/science/status', (_req: Request, res: Response) => {
    const liveIntegrated = GLOBAL_SOURCE_REGISTRY.filter((s) => s.integrationStatus === 'live_integrated').length;
    const referenceCatalog = GLOBAL_SOURCE_REGISTRY.filter((s) => s.integrationStatus === 'reference_catalog').length;
    const authRequired = GLOBAL_SOURCE_REGISTRY.filter((s) => s.integrationStatus === 'auth_required').length;
    const plannedAudit = GLOBAL_SOURCE_REGISTRY.filter((s) => s.integrationStatus === 'planned_audit').length;
    let totalCacheBytes = 0;
    apiCache.forEach((v) => {
      totalCacheBytes += v.bytes;
    });
    res.json({
      targetDiscoveryCount: SOURCE_DISCOVERY_TARGET,
      auditedCount: GLOBAL_SOURCE_REGISTRY.length,
      liveIntegrated,
      referenceCatalog,
      authRequired,
      plannedAudit,
      cacheEntries: apiCache.size,
      cacheBytes: totalCacheBytes,
      binaryMapCacheEntries: binaryCache.size,
      recentProbes: Array.from(probeCache.values()),
      ingestionLogs: ingestionLogs.slice(0, 25),
      persistenceMode: 'In-memory server cache + browser localStorage (no external DB configured)',
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Unified Live Multi-Source Scientific Search
  app.get('/api/science/search', async (req: Request, res: Response) => {
    const q = sanitizeQuery(req.query.q);
    if (q.length < 2) {
      res.status(400).json({ error: 'Search query must be at least 2 characters.' });
      return;
    }
    const payload = await runUnifiedSearch(q);
    res.json(payload);
  });

  // 3. Dedicated JPL Horizons Live Ephemeris Lookup
  app.get('/api/science/horizons', async (req: Request, res: Response) => {
    const cmd = sanitizeQuery(req.query.command, 32).replace(/[^a-zA-Z0-9 _+-]/g, '');
    if (!cmd) {
      res.status(400).json({ error: 'Invalid JPL Horizons command/body ID.' });
      return;
    }
    const cacheKey = `horizons:${cmd}`;
    const cached = getCache<Record<string, unknown>>(cacheKey, 3 * 3600 * 1000);
    if (cached) {
      res.json(cached);
      return;
    }
    const startDate = new Date().toISOString().slice(0, 10);
    const stopDate = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const url =
      `https://ssd.jpl.nasa.gov/api/horizons.api?format=json` +
      `&COMMAND='${encodeURIComponent(cmd)}'` +
      `&OBJ_DATA='YES'&MAKE_EPHEM='YES'&EPHEM_TYPE='VECTORS'` +
      `&CENTER='500@10'&START_TIME='${startDate}'&STOP_TIME='${stopDate}'&STEP_SIZE='1d'`;
    try {
      const resp = await fetchWithTimeout(url, 7000);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as { result?: string; signature?: { version?: string; source?: string } };
      const text = json.result || '';
      const soeMatch = text.match(/\$\$SOE([\s\S]*?)\$\$EOE/);
      let stateVector: Record<string, string> | null = null;
      if (soeMatch) {
        const block = soeMatch[1];
        const x = block.match(/X\s*=\s*([+\-0-9.E]+)/);
        const y = block.match(/Y\s*=\s*([+\-0-9.E]+)/);
        const z = block.match(/Z\s*=\s*([+\-0-9.E]+)/);
        const vx = block.match(/VX\s*=\s*([+\-0-9.E]+)/);
        const vy = block.match(/VY\s*=\s*([+\-0-9.E]+)/);
        const vz = block.match(/VZ\s*=\s*([+\-0-9.E]+)/);
        if (x && y && z) {
          const rKm = Math.hypot(Number(x[1]), Number(y[1]), Number(z[1]));
          const rAU = rKm / 149597870.7;
          const vKms = vx && vy && vz ? Math.hypot(Number(vx[1]), Number(vy[1]), Number(vz[1])) : NaN;
          stateVector = {
            xKm: Number(x[1]).toExponential(5),
            yKm: Number(y[1]).toExponential(5),
            zKm: Number(z[1]).toExponential(5),
            distanceAU: rAU.toFixed(5),
            distanceKm: Math.round(rKm).toLocaleString('en-US'),
            speedKms: Number.isFinite(vKms) ? vKms.toFixed(3) : 'N/A',
          };
        }
      }
      const titleMatch = text.match(/Target body name:\s*([^\n\r]+)/i);
      const payload = {
        live: true,
        command: cmd,
        targetName: titleMatch ? titleMatch[1].trim() : `Body ${cmd}`,
        epochDate: startDate,
        stateVector,
        excerpt: text.slice(0, 1400),
        provenance: {
          sourceOrg: 'NASA/JPL Horizons System',
          sourceId: 'jpl-horizons',
          datasetId: `HORIZONS:${cmd}@${startDate}`,
          sourceUrl: 'https://ssd.jpl.nasa.gov/horizons/',
          retrievedAt: new Date().toISOString(),
          observationDate: startDate,
          units: 'km, km/s, AU',
          crs: 'Heliocentric ICRF / J2000 Ecliptic (500@10)',
          processingMethod: 'JPL Horizons REST API state-vector extraction',
          license: 'Public Domain (U.S. Government)',
          confidenceOrQuality: json.signature?.source || 'DE441 / SPICE kernel solution',
          epistemicClass: 'CALCULATED DATA',
        },
      };
      setCache(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        live: false,
        command: cmd,
        error: err instanceof Error ? err.message : 'JPL Horizons unavailable',
      });
    }
  });

  // 4. Dedicated Single-Provider Endpoints
  app.get('/api/science/sbdb', async (req: Request, res: Response) => {
    const sstr = sanitizeQuery(req.query.sstr || req.query.q);
    if (!sstr) {
      res.status(400).json({ error: 'Missing sstr parameter' });
      return;
    }
    res.json(await queryJplSbdb(sstr));
  });

  app.get('/api/science/exoplanets', async (req: Request, res: Response) => {
    const q = sanitizeQuery(req.query.q || 'TRAPPIST');
    res.json(await queryExoplanetArchive(q));
  });

  app.get('/api/science/simbad', async (req: Request, res: Response) => {
    const q = sanitizeQuery(req.query.q || 'M31');
    res.json(await querySimbad(q));
  });

  app.get('/api/science/images', async (req: Request, res: Response) => {
    const q = sanitizeQuery(req.query.q || 'nebula');
    res.json(await queryNasaImages(q));
  });

  app.get('/api/science/papers', async (req: Request, res: Response) => {
    const q = sanitizeQuery(req.query.q || 'black hole');
    res.json(await queryArxiv(q));
  });

  // 5. Safe Allowlisted Live Source Reachability Probe (no arbitrary SSRF URLs)
  app.get('/api/science/probe/:sourceId', async (req: Request, res: Response) => {
    const sourceId = sanitizeQuery(req.params.sourceId, 64);
    const entry = GLOBAL_SOURCE_REGISTRY.find((s) => s.id === sourceId);
    if (!entry) {
      res.status(404).json({ error: 'Source ID not found in Global Source Registry.' });
      return;
    }
    const targetUrl = entry.probeEndpoint || entry.apiEndpoint || entry.websiteUrl;
    const start = Date.now();
    try {
      const resp = await fetchWithTimeout(targetUrl, 5000);
      const result: ProbeResult = {
        sourceId,
        reachable: resp.ok || resp.status === 401 || resp.status === 403,
        status: resp.status,
        latencyMs: Date.now() - start,
        checkedAt: new Date().toISOString(),
        endpoint: targetUrl,
        note: resp.ok
          ? 'Live endpoint responded OK'
          : resp.status === 401 || resp.status === 403
          ? 'Endpoint live — authentication required'
          : `Upstream returned HTTP ${resp.status}`,
      };
      probeCache.set(sourceId, result);
      res.json(result);
    } catch (err) {
      const result: ProbeResult = {
        sourceId,
        reachable: false,
        status: null,
        latencyMs: Date.now() - start,
        checkedAt: new Date().toISOString(),
        endpoint: targetUrl,
        note: err instanceof Error ? err.message : 'Network unreachable or timed out',
      };
      probeCache.set(sourceId, result);
      res.json(result);
    }
  });

  // 6. On-Demand Respectful Multi-Source Ingestion Job
  app.post('/api/science/ingest', async (req: Request, res: Response) => {
    const q = sanitizeQuery((req.body as { query?: unknown })?.query);
    if (q.length < 2) {
      res.status(400).json({ error: 'Provide a target query of at least 2 characters.' });
      return;
    }
    const startedAt = new Date().toISOString();
    const search = await runUnifiedSearch(q);
    const okProviders = search.providers.filter((p) => p.status === 'ok' || p.status === 'empty').length;
    const log: IngestionJobLog = {
      id: `ing-${Date.now()}`,
      targetQuery: q,
      startedAt,
      completedAt: new Date().toISOString(),
      status: okProviders === search.providers.length ? 'completed' : okProviders > 0 ? 'partial' : 'failed',
      sourcesQueried: search.providers.length,
      recordsIngested: search.records.length,
      savedLocally: true,
      summary: `Ingested ${search.records.length} normalized provenance records across ${okProviders}/${search.providers.length} live endpoints.`,
    };
    ingestionLogs.unshift(log);
    if (ingestionLogs.length > 40) ingestionLogs.pop();
    res.json({ log, result: search });
  });

  // 7. Scientific Data Format Parser Preview (JSON / CSV / VOTable XML / TLE)
  app.post('/api/science/parse', (req: Request, res: Response) => {
    const body = req.body as { format?: unknown; content?: unknown };
    const format = sanitizeQuery(body?.format, 16).toLowerCase();
    const content = typeof body?.content === 'string' ? body.content : '';
    try {
      const parsed = parseSciencePayload(format, content);
      res.json({ ok: true, ...parsed });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Parse error' });
    }
  });

  // 8. CORS-Safe 4K Global Satellite & NASA GIBS Equirectangular Proxy for 3D Earth Globe
  app.get('/api/science/gibs-map/:layerId', async (req: Request, res: Response) => {
    const layerId = sanitizeQuery(req.params.layerId, 64);
    const layer = EARTH_GIBS_LAYERS.find((l) => l.id === layerId);
    if (!layer) {
      res.status(404).json({ error: 'Unknown satellite layer ID.' });
      return;
    }
    const cacheKey = `gibs4k:${layer.id}`;
    const cached = binaryCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 6 * 3600 * 1000) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.send(cached.buf);
      return;
    }

    const urlsToTry: string[] = [];
    if (layer.id === 'esri-world-imagery') {
      urlsToTry.push(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=-180,-90,180,90&bboxSR=4326&size=4096,2048&imageSR=4326&format=jpg&f=image',
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=-180,-90,180,90&bboxSR=4326&size=2048,1024&imageSR=4326&format=jpg&f=image'
      );
    } else {
      const is4k = layer.id === 'blue-marble-bathy' || layer.id === 'truecolor-terra';
      if (is4k) {
        urlsToTry.push(
          `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi` +
            `?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0` +
            `&LAYERS=${encodeURIComponent(layer.gibsLayerId)}` +
            `&STYLES=&FORMAT=${encodeURIComponent(layer.format)}` +
            `&TRANSPARENT=false&HEIGHT=2048&WIDTH=4096` +
            `&CRS=EPSG:4326&BBOX=-90,-180,90,180` +
            `&TIME=${encodeURIComponent(layer.defaultDate)}`
        );
      }
      urlsToTry.push(
        `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi` +
          `?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0` +
          `&LAYERS=${encodeURIComponent(layer.gibsLayerId)}` +
          `&STYLES=&FORMAT=${encodeURIComponent(layer.format)}` +
          `&TRANSPARENT=false&HEIGHT=1024&WIDTH=2048` +
          `&CRS=EPSG:4326&BBOX=-90,-180,90,180` +
          `&TIME=${encodeURIComponent(layer.defaultDate)}`
      );
    }

    let lastErr = 'Upstream error';
    for (const url of urlsToTry) {
      try {
        const resp = await fetchWithTimeout(url, 12000);
        if (!resp.ok) {
          lastErr = `HTTP ${resp.status}`;
          continue;
        }
        const contentType = resp.headers.get('content-type') || layer.format;
        if (!contentType.startsWith('image/')) {
          lastErr = 'Upstream returned non-image response';
          continue;
        }
        const arrBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrBuf);
        if (binaryCache.size > 16) {
          const oldest = binaryCache.keys().next().value;
          if (oldest) binaryCache.delete(oldest);
        }
        binaryCache.set(cacheKey, { buf, contentType, ts: Date.now() });
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=21600');
        res.send(buf);
        return;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : 'Upstream error';
      }
    }
    res.status(502).json({
      error: 'Global satellite imagery temporarily unavailable',
      detail: lastErr,
    });
  });

  // 9. Regional High-Resolution Satellite Tile Proxy (Esri World Imagery) for Searched Earth Locations
  app.get('/api/science/earth-satellite-tile', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const rawSpan = Number(req.query.span ?? 0.35);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
      res.status(400).json({ error: 'Invalid geographic coordinates.' });
      return;
    }
    const spanLat = Math.max(0.01, Math.min(40, Number.isFinite(rawSpan) ? rawSpan : 0.35));
    const aspect = 640 / 420;
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const spanLon = Math.min(120, (spanLat * aspect) / cosLat);

    const minLat = Math.max(-89, lat - spanLat / 2);
    const maxLat = Math.min(89, lat + spanLat / 2);
    const minLon = Math.max(-180, lon - spanLon / 2);
    const maxLon = Math.min(180, lon + spanLon / 2);

    const cacheKey = `sat-tile:${minLat.toFixed(3)}:${minLon.toFixed(3)}:${maxLat.toFixed(3)}:${maxLon.toFixed(3)}`;
    const cached = binaryCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 6 * 3600 * 1000) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.send(cached.buf);
      return;
    }

    const url =
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export` +
      `?bbox=${minLon.toFixed(5)},${minLat.toFixed(5)},${maxLon.toFixed(5)},${maxLat.toFixed(5)}` +
      `&bboxSR=4326&size=640,420&imageSR=4326&format=jpg&f=image`;
    try {
      const resp = await fetchWithTimeout(url, 8500);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) throw new Error('Non-image response');
      const buf = Buffer.from(await resp.arrayBuffer());
      if (binaryCache.size > 48) {
        const oldest = binaryCache.keys().next().value;
        if (oldest) binaryCache.delete(oldest);
      }
      binaryCache.set(cacheKey, { buf, contentType, ts: Date.now() });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.send(buf);
    } catch (err) {
      res.status(502).json({
        error: 'Regional satellite image unavailable',
        detail: err instanceof Error ? err.message : 'Upstream error',
      });
    }
  });

  // 10. Transparent Boundaries & Place Labels Overlay Proxy (Esri Reference)
  app.get('/api/science/earth-labels-tile', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const rawSpan = Number(req.query.span ?? 0.35);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
      res.status(400).json({ error: 'Invalid geographic coordinates.' });
      return;
    }
    const spanLat = Math.max(0.01, Math.min(40, Number.isFinite(rawSpan) ? rawSpan : 0.35));
    const aspect = 640 / 420;
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const spanLon = Math.min(120, (spanLat * aspect) / cosLat);

    const minLat = Math.max(-89, lat - spanLat / 2);
    const maxLat = Math.min(89, lat + spanLat / 2);
    const minLon = Math.max(-180, lon - spanLon / 2);
    const maxLon = Math.min(180, lon + spanLon / 2);

    const cacheKey = `lbl-tile:${minLat.toFixed(3)}:${minLon.toFixed(3)}:${maxLat.toFixed(3)}:${maxLon.toFixed(3)}`;
    const cached = binaryCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 6 * 3600 * 1000) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.send(cached.buf);
      return;
    }

    const url =
      `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/export` +
      `?bbox=${minLon.toFixed(5)},${minLat.toFixed(5)},${maxLon.toFixed(5)},${maxLat.toFixed(5)}` +
      `&bboxSR=4326&size=640,420&imageSR=4326&format=png&transparent=true&f=image`;
    try {
      const resp = await fetchWithTimeout(url, 7500);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const contentType = resp.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) throw new Error('Non-image response');
      const buf = Buffer.from(await resp.arrayBuffer());
      if (binaryCache.size > 48) {
        const oldest = binaryCache.keys().next().value;
        if (oldest) binaryCache.delete(oldest);
      }
      binaryCache.set(cacheKey, { buf, contentType, ts: Date.now() });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=21600');
      res.send(buf);
    } catch {
      res.status(204).end();
    }
  });

  // 11. Real NASA/USGS Global Planetary Surface Mosaics (Mars Viking MDIM21, Moon LROC WAC)
  const PLANET_WMS_ALLOWLIST: Record<string, string> = {
    mars: 'https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/mars/mars_simp_cyl.map&SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=MDIM21_color&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024',
    moon: 'https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/earth/moon_simp_cyl.map&SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=LROC_WAC&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024',
  };

  app.get('/api/science/planet-map-texture/:body', async (req: Request, res: Response) => {
    const body = sanitizeQuery(req.params.body, 24).toLowerCase();
    const url = PLANET_WMS_ALLOWLIST[body];
    if (!url) {
      res.status(404).json({ error: 'No USGS WMS mosaic allowlisted for this body.' });
      return;
    }
    const cacheKey = `planet-wms:${body}`;
    const cached = binaryCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 24 * 3600 * 1000) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.buf);
      return;
    }
    try {
      const resp = await fetchWithTimeout(url, 12000);
      if (!resp.ok) throw new Error(`USGS HTTP ${resp.status}`);
      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) throw new Error('Non-image response');
      const buf = Buffer.from(await resp.arrayBuffer());
      binaryCache.set(cacheKey, { buf, contentType, ts: Date.now() });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch (err) {
      res.status(502).json({
        error: 'Planetary mosaic temporarily unavailable',
        detail: err instanceof Error ? err.message : 'Upstream error',
      });
    }
  });
}
