import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { registerScienceRoutes } from './server/scienceRoutes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '512kb' }));
registerScienceRoutes(app);

// Simple in-memory cache to stay respectful of external scientific APIs
const cache = new Map<string, { data: unknown; ts: number }>();

function getCached<T>(key: string, ttlMs: number): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) return null;
  return entry.data as T;
}

function setCached(key: string, data: unknown) {
  cache.set(key, { data, ts: Date.now() });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'COSMOS: Beyond Infinity',
    timestamp: new Date().toISOString(),
  });
});

// Live ISS position proxy (wheretheiss.at) with graceful unavailable status
app.get('/api/iss', async (_req, res) => {
  const cached = getCached('iss', 5000);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch('https://api.wheretheiss.at/v1/satellites/25544', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) throw new Error(`Upstream HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      latitude: number;
      longitude: number;
      altitude: number;
      velocity: number;
      timestamp: number;
    };
    const payload = {
      live: true,
      source: 'WhereTheISS.at API',
      timestamp: new Date(data.timestamp * 1000).toISOString(),
      latitude: data.latitude,
      longitude: data.longitude,
      altitudeKm: data.altitude,
      velocityKmh: data.velocity,
    };
    setCached('iss', payload);
    res.json(payload);
  } catch {
    res.json({
      live: false,
      source: 'Local SGP4 TLE Propagation',
      timestamp: new Date().toISOString(),
      note: 'Live external feed unavailable; displaying propagated position from baseline TLE.',
    });
  }
});

// CelesTrak TLE lookup proxy
app.get('/api/tle/:noradId', async (req, res) => {
  const noradId = String(req.params.noradId || '').replace(/[^0-9]/g, '');
  if (!noradId) {
    res.status(400).json({ error: 'Invalid NORAD catalog ID' });
    return;
  }
  const cacheKey = `tle-${noradId}`;
  const cached = getCached(cacheKey, 6 * 3600 * 1000);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(
      `https://celestrak.org/NORAD/elements/gp.php?CATNR=${noradId}&FORMAT=tle`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) throw new Error(`Upstream HTTP ${resp.status}`);
    const text = (await resp.text()).trim();
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 3 || !lines[1].startsWith('1 ') || !lines[2].startsWith('2 ')) {
      throw new Error('Unexpected TLE format');
    }
    const payload = {
      live: true,
      noradId,
      name: lines[0],
      tleLine1: lines[1],
      tleLine2: lines[2],
      fetchedAt: new Date().toISOString(),
      source: 'CelesTrak GP',
    };
    setCached(cacheKey, payload);
    res.json(payload);
  } catch {
    res.json({
      live: false,
      noradId,
      source: 'Baseline TLE fallback',
      fetchedAt: new Date().toISOString(),
    });
  }
});

// Open-Elevation / Open-Meteo elevation lookup proxy for Earth Explorer clicks
app.get('/api/elevation', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    res.status(400).json({ error: 'Invalid geographic coordinates' });
    return;
  }
  const key = `elev-${lat.toFixed(2)}-${lon.toFixed(2)}`;
  const cached = getCached(key, 24 * 3600 * 1000);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as { elevation?: number[] };
    const elevationM = Array.isArray(data.elevation) ? data.elevation[0] : null;
    if (elevationM === null || !Number.isFinite(elevationM)) {
      throw new Error('No elevation returned');
    }
    const payload = {
      live: true,
      elevationM,
      source: 'Open-Meteo Digital Elevation Model',
      fetchedAt: new Date().toISOString(),
    };
    setCached(key, payload);
    res.json(payload);
  } catch {
    res.json({
      live: false,
      elevationM: null,
      source: 'Elevation service unavailable offline',
      fetchedAt: new Date().toISOString(),
    });
  }
});

// Place-name geocoding search proxy (OpenStreetMap Nominatim)
app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'CosmosBeyondInfinity/1.0' },
      }
    );
    clearTimeout(timer);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const raw = (await resp.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
    }>;
    res.json({
      live: true,
      source: 'OpenStreetMap Nominatim',
      results: raw.map((item) => ({
        name: item.display_name,
        lat: Number(item.lat),
        lon: Number(item.lon),
      })),
    });
  } catch {
    res.json({
      live: false,
      source: 'Offline curated city directory',
      results: [],
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`COSMOS server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
