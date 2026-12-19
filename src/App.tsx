/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import {
  BlackHoleTarget,
  CosmosMode,
  EarthMarker,
  EarthMeasureMode,
  GeoPoint,
  LayerVisibility,
  QualityPreset,
  ScaleMode,
} from './types/cosmos';
import {
  CELESTIAL_CATALOG,
  EARTH_CITIES,
  MARS_FEATURES,
  findObjectById,
} from './data/catalog';
import { getPlanetMapById } from './data/planetMaps';
import { GravitySimParams, TesseractAngles, UniverseEngine } from './three/UniverseEngine';
import { TopBar } from './components/TopBar';
import { BottomDock } from './components/BottomDock';
import { InfoDrawer } from './components/InfoDrawer';
import { CompareModal } from './components/CompareModal';
import { PhysicsLab } from './components/PhysicsLab';
import { EarthTools } from './components/EarthTools';
import { TelescopesModal } from './components/TelescopesModal';
import { SearchModal, SearchResultItem } from './components/SearchModal';
import {
  BlackHolePanel,
  GravityPanel,
  LayersPopover,
  MarsPanel,
  SatellitesPanel,
  Spacetime4DPanel,
  VoyagerPanel,
} from './components/ModeSidebars';
import { PlanetMapPanel } from './components/PlanetMapPanel';
import { DataNetworkHub, HubTab } from './components/DataNetworkHub';
import type { SavedResearchRecord, ScienceRecord } from './types/science';

const MARKERS_KEY = 'cosmos_earth_markers_v1';
const SAVED_SCIENCE_KEY = 'cosmos_saved_science_v1';

const BREADCRUMBS: Record<CosmosMode, string[]> = {
  universe: ['Observable Universe', 'Galaxy Clusters & Local Group'],
  solar: ['Observable Universe', 'Milky Way', 'Solar System'],
  earth: ['Milky Way', 'Solar System', 'Earth Explorer'],
  mars: ['Milky Way', 'Solar System', 'Mars Explorer'],
  planetmap: ['Solar System', 'Planetary Cartography', 'Global Surface & Cloud Maps'],
  blackhole: ['Observable Universe', 'Relativity', 'Black Holes & Spacetime'],
  spacetime4d: ['Theoretical Physics', '4D Spacetime Projections'],
  gravity: ['Physics Sandbox', '3D Gravity Simulator'],
  satellites: ['Solar System', 'Earth Orbit', 'Satellites & Spacecraft'],
  voyager: ['Solar System', 'Heliopause', 'Voyager 1 & 2'],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UniverseEngine | null>(null);

  const [mode, setMode] = useState<CosmosMode>('solar');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scaleMode, setScaleMode] = useState<ScaleMode>('presentation');
  const [quality, setQuality] = useState<QualityPreset>('high');
  const [paused, setPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState(4);
  const [simDate, setSimDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Panels & modals
  const [searchOpen, setSearchOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState('earth');
  const [physicsOpen, setPhysicsOpen] = useState(false);
  const [physicsBodyId, setPhysicsBodyId] = useState('earth');
  const [telescopesOpen, setTelescopesOpen] = useState(false);
  const [dataHubOpen, setDataHubOpen] = useState(false);
  const [dataHubInitialQuery, setDataHubInitialQuery] = useState('');
  const [dataHubInitialTab, setDataHubInitialTab] = useState<HubTab | undefined>(undefined);
  const [activeGibsLayerId, setActiveGibsLayerId] = useState<string | null>(null);
  const [savedResearch, setSavedResearch] = useState<SavedResearchRecord[]>(() => {
    try {
      const saved = localStorage.getItem(SAVED_SCIENCE_KEY);
      return saved ? (JSON.parse(saved) as SavedResearchRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [layersOpen, setLayersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [layers, setLayers] = useState<LayerVisibility>({
    orbits: true,
    labels: true,
    asteroids: true,
    grid: true,
    atmosphere: true,
    clouds: true,
    nightLights: true,
    constellations: true,
  });

  // Earth Explorer state
  const [earthHover, setEarthHover] = useState<GeoPoint | null>(null);
  const [earthClick, setEarthClick] = useState<GeoPoint | null>(null);
  const [earthSearchLabel, setEarthSearchLabel] = useState<string | null>(null);
  const [earthElev, setEarthElev] = useState<{ elevationM: number | null; source: string } | null>(null);
  const [earthMeasureMode, setEarthMeasureMode] = useState<EarthMeasureMode>('none');
  const [measurePoints, setMeasurePoints] = useState<GeoPoint[]>([]);
  const [markers, setMarkers] = useState<EarthMarker[]>(() => {
    try {
      const saved = localStorage.getItem(MARKERS_KEY);
      return saved ? (JSON.parse(saved) as EarthMarker[]) : [];
    } catch {
      return [];
    }
  });

  // Earth Night & Day Simulator state
  const [earthSolarHour, setEarthSolarHour] = useState<number>(() => {
    const now = new Date();
    return now.getUTCHours() + now.getUTCMinutes() / 60;
  });
  const [earthDayAuto, setEarthDayAuto] = useState(false);

  // Mars, Black Hole, 4D, Gravity, Satellite, Voyager states
  const [marsSelectedId, setMarsSelectedId] = useState<string>('jezero-crater');
  const [bhTarget, setBhTarget] = useState<BlackHoleTarget>('sgrA');
  const [tesseractAngles, setTesseractAngles] = useState<TesseractAngles>({
    xw: 0.4,
    yw: 0.25,
    zw: 0,
    xy: 0,
    autoRotate: true,
  });
  const [gravityParams, setGravityParams] = useState<GravitySimParams>({
    massSolar: 1.0,
    initialRadiusAU: 1.0,
    initialVelocityKms: 29.78,
    paused: false,
  });
  const [satSelectedId, setSatSelectedId] = useState('iss');
  const [satTelemetry, setSatTelemetry] = useState<
    Record<string, { lat: number; lon: number; altKm: number; velKms: number }>
  >({});
  const [issLiveInfo, setIssLiveInfo] = useState<{
    live: boolean;
    source: string;
    timestamp: string;
  } | null>(null);
  const [voyagerId, setVoyagerId] = useState<'voyager1' | 'voyager2'>('voyager1');

  // Universal Planet Map state
  const [planetMapId, setPlanetMapId] = useState<string>('jupiter');
  const [planetMapFeatureId, setPlanetMapFeatureId] = useState<string | null>('great-red-spot');
  const [planetMapHover, setPlanetMapHover] = useState<GeoPoint | null>(null);
  const [planetMapClick, setPlanetMapClick] = useState<GeoPoint | null>(null);
  const [planetMapSolarHour, setPlanetMapSolarHour] = useState<number>(10.5);
  const [planetMapDayAuto, setPlanetMapDayAuto] = useState<boolean>(false);
  const [planetMapImageUrl, setPlanetMapImageUrl] = useState<string | null>(null);

  // Refs so WebGL listeners always read latest mode/measure without tearing down canvas
  const earthMeasureModeRef = useRef<EarthMeasureMode>(earthMeasureMode);
  earthMeasureModeRef.current = earthMeasureMode;

  useEffect(() => {
    try {
      localStorage.setItem(MARKERS_KEY, JSON.stringify(markers));
    } catch {
      // ignore storage quota errors
    }
    engineRef.current?.updateEarthMarkers(markers);
  }, [markers]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SCIENCE_KEY, JSON.stringify(savedResearch));
    } catch {
      // ignore storage quota errors
    }
  }, [savedResearch]);

  const fetchElevation = useCallback(async (coord: GeoPoint) => {
    try {
      const resp = await fetch(`/api/elevation?lat=${coord.lat}&lon=${coord.lon}`);
      const data = await resp.json();
      setEarthElev({
        elevationM: data.elevationM ?? null,
        source: data.source || 'Open-Meteo DEM',
      });
    } catch {
      setEarthElev({ elevationM: null, source: 'Unavailable offline' });
    }
  }, []);

  // Mount WebGL Engine once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let engine: UniverseEngine | null = null;
    try {
      engine = new UniverseEngine(el, {
        onSelectObject: (id) => setSelectedId(id),
        onEarthHover: (coord) => setEarthHover(coord),
        onEarthClick: (coord) => {
          setEarthClick(coord);
          setEarthSearchLabel(null);
          const mm = earthMeasureModeRef.current;
          if (mm === 'distance') {
            setMeasurePoints((prev) => (prev.length >= 2 ? [coord] : [...prev, coord]));
          } else if (mm === 'multipoint' || mm === 'area') {
            setMeasurePoints((prev) => [...prev, coord]);
          } else {
            fetchElevation(coord);
          }
        },
        onSelectMarsFeature: (id) => setMarsSelectedId(id),
        onPlanetMapHover: (coord) => setPlanetMapHover(coord),
        onPlanetMapClick: (coord) => setPlanetMapClick(coord),
        onSelectPlanetMapFeature: (id) => setPlanetMapFeatureId(id),
        onSelectSatellite: (id) => setSatSelectedId(id),
        onSelectVoyager: (id) => setVoyagerId(id),
        onSimDateChange: (iso) => setSimDate(iso),
        onSatTelemetry: (t) => setSatTelemetry(t),
      });
      engineRef.current = engine;
      const now = new Date();
      engine.setEarthSolarHour(now.getUTCHours() + now.getUTCMinutes() / 60, false);
      engine.tryUpgradeEarthImagery();
      setEngineError(null);
    } catch (err) {
      engineRef.current = null;
      setEngineError(
        err instanceof Error
          ? err.message
          : '3D WebGL renderer could not initialize in this browser environment.'
      );
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, [fetchElevation]);

  // Sync geodesic measurement overlay to 3D globe
  useEffect(() => {
    engineRef.current?.setEarthMeasureMode(earthMeasureMode);
    engineRef.current?.updateEarthMeasurePoints(measurePoints, earthMeasureMode === 'area');
  }, [earthMeasureMode, measurePoints]);

  // Sync active searched/selected Earth pin marker & label
  useEffect(() => {
    engineRef.current?.setEarthFocusMarker(earthClick, earthSearchLabel ?? undefined);
  }, [earthClick, earthSearchLabel]);

  // Fetch live ISS status check when viewing Satellites mode
  useEffect(() => {
    if (mode !== 'satellites') return;
    fetch('/api/iss')
      .then((r) => r.json())
      .then((d) => setIssLiveInfo({ live: !!d.live, source: d.source, timestamp: d.timestamp }))
      .catch(() => setIssLiveInfo(null));
  }, [mode]);

  // Global keyboard shortcuts (H = hide/show controls, Escape = close overlays)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setCompareOpen(false);
        setPhysicsOpen(false);
        setTelescopesOpen(false);
        setDataHubOpen(false);
        setLayersOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Sync 2D equirectangular preview image when entering Planet Maps or switching target
  useEffect(() => {
    if (mode !== 'planetmap') return;
    const engine = engineRef.current;
    if (!engine) return;
    setPlanetMapImageUrl(engine.getPlanetMapDataUrl(planetMapId));
  }, [mode, planetMapId]);

  const handleSelectMode = useCallback(
    (next: CosmosMode) => {
      setMode(next);
      setLayersOpen(false);
      setSettingsOpen(false);
      if (next !== 'solar' && next !== 'universe') {
        setSelectedId(null);
      }
      if (next === 'planetmap') {
        engineRef.current?.setPlanetMapTarget(planetMapId);
        setPlanetMapImageUrl(engineRef.current?.getPlanetMapDataUrl(planetMapId) ?? null);
      }
      engineRef.current?.setMode(next, true);
    },
    [planetMapId]
  );

  const openPlanetMap = useCallback(
    (id: string) => {
      const def = getPlanetMapById(id);
      const targetId = def ? def.id : 'jupiter';
      setPlanetMapId(targetId);
      setPlanetMapFeatureId(def?.features[0]?.id ?? null);
      setPlanetMapHover(null);
      setPlanetMapClick(null);
      setSelectedId(null);
      setLayersOpen(false);
      setSettingsOpen(false);
      engineRef.current?.setPlanetMapTarget(targetId);
      setPlanetMapImageUrl(engineRef.current?.getPlanetMapDataUrl(targetId) ?? null);
      if (mode !== 'planetmap') {
        setMode('planetmap');
        engineRef.current?.setMode('planetmap', true);
      } else {
        engineRef.current?.resetCamera(true);
      }
    },
    [mode]
  );

  const handleOpenDataNetwork = useCallback((opts?: { query?: string; tab?: HubTab }) => {
    setDataHubInitialQuery(opts?.query ?? '');
    setDataHubInitialTab(opts?.tab);
    setDataHubOpen(true);
    setLayersOpen(false);
    setSettingsOpen(false);
  }, []);

  const handleApplyGibsLayer = useCallback(
    (layerId: string | null) => {
      setActiveGibsLayerId(layerId);
      void engineRef.current?.setEarthGibsLayer(layerId);
      if (layerId && mode !== 'earth') {
        setMode('earth');
        engineRef.current?.setMode('earth', true);
      }
    },
    [mode]
  );

  const handleSaveResearch = useCallback((record: ScienceRecord) => {
    setSavedResearch((prev) => {
      if (prev.some((r) => r.record.id === record.id)) return prev;
      return [
        {
          savedAt: new Date().toISOString(),
          record,
        },
        ...prev,
      ].slice(0, 120);
    });
  }, []);

  const handleDeleteSavedResearch = useCallback((id: string) => {
    setSavedResearch((prev) => prev.filter((r) => r.record.id !== id));
  }, []);

  const handleFocusObject3D = useCallback((id: string) => {
    setDataHubOpen(false);
    if (id === 'voyager1' || id === 'voyager2') {
      setMode('voyager');
      setVoyagerId(id);
      engineRef.current?.setMode('voyager', true);
      engineRef.current?.focusObject(id);
      return;
    }
    const universeIds = new Set([
      'observable-universe',
      'laniakea',
      'milky-way',
      'andromeda',
      'm87-galaxy',
      'eagle-nebula',
      'orion-nebula',
      'pleiades',
    ]);
    const targetMode: CosmosMode = universeIds.has(id) ? 'universe' : 'solar';
    setMode(targetMode);
    setSelectedId(id);
    engineRef.current?.setMode(targetMode, true);
    engineRef.current?.focusObject(id);
  }, []);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  };

  const handleSearchSelect = (item: SearchResultItem) => {
    handleSelectMode(item.mode);
    if (item.kind === 'celestial') {
      setSelectedId(item.id);
      engineRef.current?.focusObject(item.id);
    } else if (item.kind === 'city') {
      const city = EARTH_CITIES.find((c) => c.id === item.id);
      if (city) {
        engineRef.current?.flyToEarthCoord(city.lat, city.lon);
        setEarthClick({ lat: city.lat, lon: city.lon });
        setEarthSearchLabel(city.name);
        engineRef.current?.setEarthFocusMarker({ lat: city.lat, lon: city.lon }, city.name);
        fetchElevation({ lat: city.lat, lon: city.lon });
      }
    } else if (item.kind === 'mars') {
      setMarsSelectedId(item.id);
      const f = MARS_FEATURES.find((m) => m.id === item.id);
      if (f) engineRef.current?.flyToMarsCoord(f.lat, f.lon);
    } else if (item.kind === 'satellite') {
      setSatSelectedId(item.id);
      engineRef.current?.selectSatellite(item.id);
    } else if (item.kind === 'voyager') {
      setVoyagerId(item.id as 'voyager1' | 'voyager2');
      engineRef.current?.focusObject(item.id);
    }
  };

  const handleQuickAction = (action: string) => {
    if (action === 'reset') {
      engineRef.current?.resetCamera(true);
    } else if (action.startsWith('focus:')) {
      const id = action.slice('focus:'.length);
      setSelectedId(id);
      engineRef.current?.focusObject(id);
    } else if (action === 'earth:live') {
      const now = new Date();
      const hour = now.getUTCHours() + now.getUTCMinutes() / 60;
      setEarthSolarHour(hour);
      setEarthDayAuto(false);
      engineRef.current?.setEarthSolarHour(hour, false);
    } else if (action === 'earth:toggleAuto') {
      const next = !earthDayAuto;
      setEarthDayAuto(next);
      engineRef.current?.setEarthSolarHour(earthSolarHour, next);
    } else if (action.startsWith('mars:')) {
      const id = action.slice('mars:'.length);
      setMarsSelectedId(id);
      const feature = MARS_FEATURES.find((m) => m.id === id);
      if (feature) engineRef.current?.flyToMarsCoord(feature.lat, feature.lon);
    } else if (action.startsWith('bh:')) {
      const target = action.slice('bh:'.length) as BlackHoleTarget;
      setBhTarget(target);
      engineRef.current?.setBlackHoleTarget(target);
    } else if (action === '4d:toggleAuto') {
      const next = { ...tesseractAngles, autoRotate: !tesseractAngles.autoRotate };
      setTesseractAngles(next);
      engineRef.current?.setTesseractAngles(next);
    } else if (action === 'grav:togglePause') {
      const next = { ...gravityParams, paused: !gravityParams.paused };
      setGravityParams(next);
      engineRef.current?.setGravityParams(next, false);
    } else if (action === 'grav:reset') {
      engineRef.current?.resetGravityOrbit();
    } else if (action.startsWith('sat:')) {
      const id = action.slice('sat:'.length);
      setSatSelectedId(id);
      engineRef.current?.selectSatellite(id);
    } else if (action.startsWith('voy:')) {
      const id = action.slice('voy:'.length) as 'voyager1' | 'voyager2';
      setVoyagerId(id);
      engineRef.current?.focusObject(id);
    } else if (action.startsWith('pmap:')) {
      openPlanetMap(action.slice('pmap:'.length));
    }
  };

  const selectedObject = selectedId ? findObjectById(selectedId) || null : null;

  const quickChips =
    mode === 'solar'
      ? CELESTIAL_CATALOG.filter((o) =>
          ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'ceres', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'halley'].includes(
            o.id
          )
        )
      : mode === 'universe'
      ? CELESTIAL_CATALOG.filter((o) =>
          ['observable-universe', 'laniakea', 'milky-way', 'andromeda', 'm87-galaxy', 'eagle-nebula', 'orion-nebula', 'pleiades'].includes(
            o.id
          )
        )
      : [];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#05070b]">
      {/* Isolated Full-Viewport WebGL Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top Navigation Bar */}
      <TopBar
        mode={mode}
        onSelectMode={handleSelectMode}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenDataNetwork={() => handleOpenDataNetwork()}
      />

      {engineError && (
        <div
          role="alert"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 max-w-lg w-[calc(100vw-2rem)] bg-[#140d12]/95 border border-rose-500/40 text-rose-200 px-3.5 py-2 rounded-lg text-xs flex items-center justify-between gap-3"
        >
          <span>3D view unavailable: {engineError}</span>
          <button
            type="button"
            onClick={() => setEngineError(null)}
            className="text-rose-300 hover:text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Quiet Navigation Breadcrumb & Scale Indicator */}
      <div className="fixed top-16 left-4 z-10 pointer-events-none select-none flex flex-col gap-1">
        <div className="text-[11px] text-slate-300/90 flex items-center gap-1.5 flex-wrap">
          {BREADCRUMBS[mode].map((crumb, idx) => (
            <span key={crumb} className="flex items-center gap-1.5">
              {idx > 0 && <span className="text-slate-600">/</span>}
              <span className={idx === BREADCRUMBS[mode].length - 1 ? 'text-slate-100 font-medium' : 'text-slate-400'}>
                {crumb}
              </span>
            </span>
          ))}
        </div>
        {mode === 'solar' && (
          <div className="text-[10px] font-mono text-amber-300/90">
            {scaleMode === 'presentation'
              ? 'Presentation scale: distances & sizes adjusted for visibility'
              : 'Scaled AU mode: linear heliocentric orbit spacing (1 AU = 18 units)'}
          </div>
        )}
      </div>

      {/* Quick Object Selector for Solar / Universe */}
      {quickChips.length > 0 && !dockCollapsed && (
        <div className="fixed top-28 left-4 z-20 flex flex-col gap-1 max-h-[52vh] overflow-y-auto cosmos-scroll pr-1">
          {quickChips.map((obj) => (
            <button
              key={obj.id}
              type="button"
              onClick={() => {
                setSelectedId(obj.id);
                engineRef.current?.focusObject(obj.id);
              }}
              className={`text-left px-2.5 py-1 text-[11px] rounded border transition-colors cursor-pointer whitespace-nowrap ${
                selectedId === obj.id
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-[#090d15]/82 text-slate-300 border-slate-800/80 hover:text-white hover:bg-slate-800/90'
              }`}
            >
              {obj.name}
            </button>
          ))}
        </div>
      )}

      {/* Mode-Specific Left Tool Panels */}
      {mode === 'earth' && (
        <EarthTools
          hoverCoord={earthHover}
          lastClickCoord={earthClick}
          lastElevation={earthElev}
          measureMode={earthMeasureMode}
          onChangeMeasureMode={(m) => {
            setEarthMeasureMode(m);
            setMeasurePoints([]);
          }}
          measurePoints={measurePoints}
          onClearMeasure={() => setMeasurePoints([])}
          markers={markers}
          onAddMarker={(m) =>
            setMarkers((prev) => [
              ...prev,
              {
                ...m,
                id: `mk-${Date.now()}`,
                createdAt: new Date().toISOString(),
              },
            ])
          }
          onRenameMarker={(id, name, description) =>
            setMarkers((prev) => prev.map((m) => (m.id === id ? { ...m, name, description } : m)))
          }
          onDeleteMarker={(id) => setMarkers((prev) => prev.filter((m) => m.id !== id))}
          onFlyTo={(lat, lon, label) => {
            engineRef.current?.flyToEarthCoord(lat, lon);
            setEarthClick({ lat, lon });
            setEarthSearchLabel(label ?? null);
            engineRef.current?.setEarthFocusMarker({ lat, lon }, label);
            fetchElevation({ lat, lon });
          }}
          selectedLabel={earthSearchLabel}
          solarHour={earthSolarHour}
          dayNightAuto={earthDayAuto}
          onChangeSolarHour={(hour, auto) => {
            setEarthSolarHour(hour);
            setEarthDayAuto(auto);
            engineRef.current?.setEarthSolarHour(hour, auto);
          }}
          activeGibsLayerId={activeGibsLayerId}
          onChangeGibsLayer={handleApplyGibsLayer}
          onOpenDataHub={() => handleOpenDataNetwork({ tab: 'earth' })}
        />
      )}

      {mode === 'mars' && (
        <MarsPanel
          selectedId={marsSelectedId}
          onSelect={(id) => {
            setMarsSelectedId(id);
            const f = MARS_FEATURES.find((m) => m.id === id);
            if (f) engineRef.current?.flyToMarsCoord(f.lat, f.lon);
          }}
        />
      )}

      {mode === 'planetmap' && (
        <PlanetMapPanel
          planetId={planetMapId}
          onSelectPlanet={openPlanetMap}
          selectedFeatureId={planetMapFeatureId}
          onSelectFeature={(id) => setPlanetMapFeatureId(id)}
          hoverCoord={planetMapHover}
          lastClickCoord={planetMapClick}
          onFlyTo={(lat, lon) => {
            engineRef.current?.flyToPlanetMapCoord(lat, lon);
            setPlanetMapClick({ lat, lon });
          }}
          solarHour={planetMapSolarHour}
          dayAuto={planetMapDayAuto}
          onChangeSolarHour={(h, auto) => {
            setPlanetMapSolarHour(h);
            setPlanetMapDayAuto(auto);
            engineRef.current?.setPlanetMapSolarHour(h, auto);
          }}
          mapImageUrl={planetMapImageUrl}
          onInspectProfile={(id) => setSelectedId(id)}
          onOpenDedicatedTools={(m) => handleSelectMode(m)}
        />
      )}

      {mode === 'blackhole' && (
        <BlackHolePanel
          target={bhTarget}
          onSelectTarget={(t) => {
            setBhTarget(t);
            engineRef.current?.setBlackHoleTarget(t);
          }}
          onInspect={(id) => setSelectedId(id)}
        />
      )}

      {mode === 'spacetime4d' && (
        <Spacetime4DPanel
          angles={tesseractAngles}
          onChange={(next) => {
            setTesseractAngles(next);
            engineRef.current?.setTesseractAngles(next);
          }}
        />
      )}

      {mode === 'gravity' && (
        <GravityPanel
          params={gravityParams}
          onChange={(next, resetOrbit = false) => {
            setGravityParams(next);
            engineRef.current?.setGravityParams(next, resetOrbit);
          }}
          onResetOrbit={() => {
            engineRef.current?.resetGravityOrbit();
          }}
        />
      )}

      {mode === 'satellites' && (
        <SatellitesPanel
          selectedId={satSelectedId}
          onSelect={(id) => {
            setSatSelectedId(id);
            engineRef.current?.selectSatellite(id);
          }}
          telemetry={satTelemetry}
          issLiveInfo={issLiveInfo}
        />
      )}

      {mode === 'voyager' && (
        <VoyagerPanel
          selectedId={voyagerId}
          onSelect={(id) => {
            setVoyagerId(id);
            engineRef.current?.focusObject(id);
          }}
          onSelectMilestone={(vId, idx) => engineRef.current?.focusVoyagerMilestone(vId, idx)}
          onOverview={() => engineRef.current?.resetCamera(true)}
        />
      )}

      {/* Right Context-Sensitive Object Inspector */}
      <InfoDrawer
        object={selectedObject}
        onClose={() => setSelectedId(null)}
        onFocus={(id) => engineRef.current?.focusObject(id)}
        onCompareWith={(id) => {
          setCompareLeftId(id);
          setCompareOpen(true);
        }}
        onOpenPhysicsWith={(id) => {
          setPhysicsBodyId(id);
          setPhysicsOpen(true);
        }}
        onExploreMap={(id) => openPlanetMap(id)}
      />

      {/* Layers Popover */}
      {layersOpen && (
        <LayersPopover
          layers={layers}
          onChange={(next) => {
            setLayers(next);
            engineRef.current?.setLayers(next);
          }}
        />
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <BottomDock
        mode={mode}
        onSelectMode={handleSelectMode}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((p) => !p)}
        paused={paused}
        onTogglePause={() => {
          const next = !paused;
          setPaused(next);
          engineRef.current?.setPlayback(next, simSpeed);
        }}
        simSpeed={simSpeed}
        onChangeSpeed={(speed) => {
          setSimSpeed(speed);
          engineRef.current?.setPlayback(paused, speed);
        }}
        simDate={simDate}
        onJumpDate={(iso) => {
          setSimDate(iso);
          engineRef.current?.setSimDate(iso);
        }}
        scaleMode={scaleMode}
        onChangeScaleMode={(m) => {
          setScaleMode(m);
          engineRef.current?.setScaleMode(m);
        }}
        quality={quality}
        onChangeQuality={(q) => {
          setQuality(q);
          engineRef.current?.setQuality(q);
        }}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
        onResetCamera={() => engineRef.current?.resetCamera(true)}
        onOpenPhysics={() => setPhysicsOpen(true)}
        onOpenObservatories={() => setTelescopesOpen(true)}
        onOpenCompare={() => setCompareOpen(true)}
        onOpenDataNetwork={() => handleOpenDataNetwork()}
        onToggleLayers={() => {
          setLayersOpen((p) => !p);
          setSettingsOpen(false);
        }}
        layersOpen={layersOpen}
        onToggleSettings={() => {
          setSettingsOpen((p) => !p);
          setLayersOpen(false);
        }}
        settingsOpen={settingsOpen}
        onQuickAction={handleQuickAction}
      />

      {/* Modals */}
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={handleSearchSelect}
        onSelectEarthPlace={(place) => {
          const shortName = place.name.split(',')[0].trim();
          handleSelectMode('earth');
          setEarthClick({ lat: place.lat, lon: place.lon });
          setEarthSearchLabel(shortName);
          engineRef.current?.setEarthFocusMarker({ lat: place.lat, lon: place.lon }, shortName);
          engineRef.current?.flyToEarthCoord(place.lat, place.lon, 14.5);
          fetchElevation({ lat: place.lat, lon: place.lon });
        }}
        onSearchLiveArchives={(q) => handleOpenDataNetwork({ query: q })}
      />
      <CompareModal
        open={compareOpen}
        initialLeftId={compareLeftId}
        onClose={() => setCompareOpen(false)}
      />
      <PhysicsLab
        open={physicsOpen}
        initialBodyId={physicsBodyId}
        onClose={() => setPhysicsOpen(false)}
      />
      <TelescopesModal
        open={telescopesOpen}
        onClose={() => setTelescopesOpen(false)}
      />
      <DataNetworkHub
        open={dataHubOpen}
        initialQuery={dataHubInitialQuery}
        initialTab={dataHubInitialTab}
        onClose={() => setDataHubOpen(false)}
        onFocusObject3D={handleFocusObject3D}
        activeGibsLayerId={activeGibsLayerId}
        onApplyGibsLayer={handleApplyGibsLayer}
        savedRecords={savedResearch}
        onSaveRecord={handleSaveResearch}
        onDeleteSaved={handleDeleteSavedResearch}
      />
    </div>
  );
}
