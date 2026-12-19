import { EARTH_GIBS_LAYERS } from '../data/sourceRegistry';

export const IS_STATIC_PAGES =
  import.meta.env.VITE_STATIC_PAGES === 'true' ||
  (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io'));

function computeSatelliteBbox(lat: number, lon: number, rawSpan: number) {
  const spanLat = Math.max(0.01, Math.min(40, Number.isFinite(rawSpan) ? rawSpan : 0.25));
  const aspect = 640 / 420;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const spanLon = Math.min(120, (spanLat * aspect) / cosLat);
  return {
    minLat: Math.max(-89, lat - spanLat / 2),
    maxLat: Math.min(89, lat + spanLat / 2),
    minLon: Math.max(-180, lon - spanLon / 2),
    maxLon: Math.min(180, lon + spanLon / 2),
  };
}

export function getGlobalEarthMapUrl(layerId: string): string {
  if (!IS_STATIC_PAGES) {
    return `/api/science/gibs-map/${encodeURIComponent(layerId)}`;
  }
  if (layerId === 'esri-world-imagery') {
    return 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=-180,-90,180,90&bboxSR=4326&size=2048,1024&imageSR=4326&format=jpg&f=image';
  }
  const layer = EARTH_GIBS_LAYERS.find((l) => l.id === layerId) || EARTH_GIBS_LAYERS[1];
  return (
    `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi` +
    `?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0` +
    `&LAYERS=${encodeURIComponent(layer.gibsLayerId)}` +
    `&STYLES=&FORMAT=${encodeURIComponent(layer.format)}` +
    `&TRANSPARENT=false&HEIGHT=1024&WIDTH=2048` +
    `&CRS=EPSG:4326&BBOX=-90,-180,90,180` +
    `&TIME=${encodeURIComponent(layer.defaultDate)}`
  );
}

export function getRegionalSatelliteTileUrl(lat: number, lon: number, span: number): string {
  if (!IS_STATIC_PAGES) {
    return `/api/science/earth-satellite-tile?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&span=${span}`;
  }
  const { minLat, maxLat, minLon, maxLon } = computeSatelliteBbox(lat, lon, span);
  return (
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export` +
    `?bbox=${minLon.toFixed(5)},${minLat.toFixed(5)},${maxLon.toFixed(5)},${maxLat.toFixed(5)}` +
    `&bboxSR=4326&size=640,420&imageSR=4326&format=jpg&f=image`
  );
}

export function getRegionalLabelsTileUrl(lat: number, lon: number, span: number): string {
  if (!IS_STATIC_PAGES) {
    return `/api/science/earth-labels-tile?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&span=${span}`;
  }
  const { minLat, maxLat, minLon, maxLon } = computeSatelliteBbox(lat, lon, span);
  return (
    `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/export` +
    `?bbox=${minLon.toFixed(5)},${minLat.toFixed(5)},${maxLon.toFixed(5)},${maxLat.toFixed(5)}` +
    `&bboxSR=4326&size=640,420&imageSR=4326&format=png&transparent=true&f=image`
  );
}

export function getPlanetMosaicUrl(body: 'mars' | 'moon'): string {
  if (!IS_STATIC_PAGES) {
    return `/api/science/planet-map-texture/${body}`;
  }
  return body === 'mars'
    ? 'https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/mars/mars_simp_cyl.map&SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=MDIM21_color&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024'
    : 'https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/earth/moon_simp_cyl.map&SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=LROC_WAC&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024';
}

export interface SimpleNasaImage {
  title: string;
  imageUrl: string;
  credit: string;
}

export async function fetchNasaImages(query: string, limit = 4): Promise<SimpleNasaImage[]> {
  if (!IS_STATIC_PAGES) {
    const resp = await fetch(`/api/science/images?q=${encodeURIComponent(query)}`);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      records?: Array<{
        title?: string;
        imageUrl?: string;
        subtitle?: string;
        provenance?: { sourceOrg?: string };
      }>;
    };
    return (data.records || [])
      .filter((r) => typeof r.imageUrl === 'string' && r.imageUrl.startsWith('http'))
      .slice(0, limit)
      .map((r) => ({
        title: r.title || query,
        imageUrl: r.imageUrl!,
        credit: r.subtitle || r.provenance?.sourceOrg || 'NASA Image & Video Library',
      }));
  }

  const resp = await fetch(
    `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=image&page_size=${Math.max(4, limit)}`
  );
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    collection?: {
      items?: Array<{
        data?: Array<{ title?: string; center?: string }>;
        links?: Array<{ href?: string; rel?: string }>;
      }>;
    };
  };
  return (data.collection?.items || [])
    .map((item) => {
      const meta = item.data?.[0];
      const href = item.links?.find((l) => l.rel === 'preview')?.href || item.links?.[0]?.href;
      if (!href || !href.startsWith('http')) return null;
      return {
        title: meta?.title || query,
        imageUrl: href.replace(/^http:\/\//, 'https://'),
        credit: meta?.center ? `NASA ${meta.center}` : 'NASA Image & Video Library',
      };
    })
    .filter((x): x is SimpleNasaImage => x !== null)
    .slice(0, limit);
}

export async function fetchGeocodePlaces(
  query: string
): Promise<Array<{ name: string; lat: number; lon: number }>> {
  if (!IS_STATIC_PAGES) {
    const resp = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { results?: Array<{ name: string; lat: number; lon: number }> };
    return Array.isArray(data.results) ? data.results : [];
  }
  const resp = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`
  );
  if (!resp.ok) return [];
  const raw = (await resp.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  return raw.map((item) => ({
    name: item.display_name,
    lat: Number(item.lat),
    lon: Number(item.lon),
  }));
}

export async function fetchPointElevation(
  lat: number,
  lon: number
): Promise<{ elevationM: number | null; source: string }> {
  if (!IS_STATIC_PAGES) {
    const resp = await fetch(`/api/elevation?lat=${lat}&lon=${lon}`);
    const data = (await resp.json()) as { elevationM?: number | null; source?: string };
    return { elevationM: data.elevationM ?? null, source: data.source || 'Open-Meteo DEM' };
  }
  const resp = await fetch(
    `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`
  );
  if (!resp.ok) return { elevationM: null, source: 'Elevation unavailable' };
  const data = (await resp.json()) as { elevation?: number[] };
  const val = Array.isArray(data.elevation) ? data.elevation[0] : null;
  return { elevationM: Number.isFinite(val) ? val : null, source: 'Open-Meteo DEM' };
}
