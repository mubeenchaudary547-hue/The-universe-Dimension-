import { MARS_FEATURES, VOYAGER_MISSIONS } from '../data/catalog';
import { SATELLITE_CATALOG } from '../data/satellites';
import { BlackHoleTarget, LayerVisibility } from '../types/cosmos';
import { GravitySimParams, TesseractAngles } from '../three/UniverseEngine';
import { formatCoord } from '../physics/astroMath';

/* === MARS EXPLORER PANEL === */
export function MarsPanel({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const active = MARS_FEATURES.find((m) => m.id === selectedId) || MARS_FEATURES[0];
  return (
    <aside className="fixed top-16 left-4 bottom-36 z-20 w-[min(310px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg flex flex-col overflow-hidden text-xs">
      <div className="px-4 py-3 border-b border-slate-800">
        <div className="text-sm font-semibold text-slate-100">Mars Explorer</div>
        <div className="text-[11px] text-slate-400">Landmarks & historical surface missions</div>
      </div>
      <div className="flex-1 overflow-y-auto cosmos-scroll p-3 space-y-3">
        <div className="space-y-1">
          <div className="text-[11px] text-amber-300 font-medium px-1">Geological Landmarks</div>
          {MARS_FEATURES.filter((m) => m.kind === 'landmark').map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelect(m.id)}
              className={`w-full text-left px-2.5 py-1.5 rounded flex justify-between items-center cursor-pointer ${
                active.id === m.id ? 'bg-amber-500/20 text-amber-200' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{m.name}</span>
              <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0 ml-2">
                {m.elevationM > 0 ? `+${m.elevationM}` : m.elevationM} m
              </span>
            </button>
          ))}
        </div>

        <div className="space-y-1 border-t border-slate-800 pt-2">
          <div className="text-[11px] text-cyan-300 font-medium px-1">Surface Missions</div>
          {MARS_FEATURES.filter((m) => m.kind === 'mission').map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelect(m.id)}
              className={`w-full text-left px-2.5 py-1.5 rounded flex justify-between items-center cursor-pointer ${
                active.id === m.id ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{m.name}</span>
              <span className="font-mono text-[10px] text-slate-400 shrink-0 ml-2">{m.year}</span>
            </button>
          ))}
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded p-3 space-y-1.5">
          <div className="font-semibold text-slate-100">{active.name}</div>
          <div className="font-mono text-[10px] text-cyan-300">
            {formatCoord(active.lat, active.lon)} · {active.elevationM} m datum
          </div>
          <div className="text-[11px] text-slate-400">{active.terrain}</div>
          {active.status && <div className="text-[11px] text-amber-300">{active.status}</div>}
          <p className="text-[11px] text-slate-300 leading-relaxed pt-1">{active.description}</p>
          <div className="text-[10px] text-slate-500 font-mono pt-1">{active.sources.join(' · ')}</div>
        </div>
      </div>
    </aside>
  );
}

/* === BLACK HOLE & WORMHOLE PANEL === */
export function BlackHolePanel({
  target,
  onSelectTarget,
  onInspect,
}: {
  target: BlackHoleTarget;
  onSelectTarget: (t: BlackHoleTarget) => void;
  onInspect: (id: string) => void;
}) {
  return (
    <aside className="fixed top-16 left-4 z-20 w-[min(300px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg p-3.5 space-y-3 text-xs">
      <div>
        <div className="text-sm font-semibold text-slate-100">Relativity & Spacetime</div>
        <div className="text-[11px] text-slate-400">Gravitational lensing & curvature simulations</div>
      </div>

      <div className="space-y-1.5">
        {(
          [
            ['sgrA', 'Sagittarius A*', 'Observed · 4.15M M☉'],
            ['m87', 'M87*', 'Observed · 6.5B M☉ · Jet'],
            ['wormhole', 'Einstein-Rosen Bridge', 'Theoretical Solution Only'],
          ] as Array<[BlackHoleTarget, string, string]>
        ).map(([id, name, sub]) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTarget(id)}
            className={`w-full text-left px-3 py-2 rounded border cursor-pointer ${
              target === id
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <div className="font-medium">{name}</div>
            <div className="text-[10px] text-slate-400">{sub}</div>
          </button>
        ))}
      </div>

      <div className="text-[11px] text-slate-300 leading-relaxed border-t border-slate-800 pt-2.5">
        {target === 'wormhole'
          ? 'Einstein-Rosen bridges are mathematical solutions to General Relativity. No traversable wormhole has ever been observed; exotic matter violating energy conditions would be required.'
          : 'Simulation illustrates the photon sphere ring, relativistic Doppler beaming across the accretion disk, bent null geodesics (amber lines), and a Flamm-style gravity-well grid.'}
      </div>

      <button
        type="button"
        onClick={() => onInspect(target === 'm87' ? 'm87-bh' : target)}
        className="w-full py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 cursor-pointer"
      >
        Open Full Scientific Profile
      </button>
    </aside>
  );
}

/* === 4D SPACETIME PANEL === */
export function Spacetime4DPanel({
  angles,
  onChange,
}: {
  angles: TesseractAngles;
  onChange: (a: TesseractAngles) => void;
}) {
  return (
    <aside className="fixed top-16 left-4 z-20 w-[min(300px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg p-3.5 space-y-3 text-xs">
      <div>
        <div className="text-sm font-semibold text-slate-100">4D Spacetime Visualizer</div>
        <div className="text-[11px] text-slate-400">Tesseract projection (left) · Light cone (right)</div>
      </div>

      <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={angles.autoRotate}
          onChange={(e) => onChange({ ...angles, autoRotate: e.target.checked })}
          className="accent-cyan-400"
        />
        <span>Auto-rotate XW & YW planes</span>
      </label>

      {(
        [
          ['xw', 'XW Plane'],
          ['yw', 'YW Plane'],
          ['zw', 'ZW Plane'],
          ['xy', 'XY Plane'],
        ] as Array<['xw' | 'yw' | 'zw' | 'xy', string]>
      ).map(([k, label]) => (
        <div key={k} className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>{label}</span>
            <span className="font-mono text-cyan-300">{angles[k].toFixed(2)} rad</span>
          </div>
          <input
            type="range"
            min={-Math.PI}
            max={Math.PI}
            step={0.02}
            value={angles[k]}
            onChange={(e) => onChange({ ...angles, autoRotate: false, [k]: Number(e.target.value) })}
            className="w-full cosmos-range"
          />
        </div>
      ))}

      <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800 pt-2.5">
        A 3D viewport can only show perspective projections of a 4-spatial-dimensional hypercube. In General Relativity, the fourth dimension is time (ct), visualized on the right as a Minkowski light cone restricting causal worldlines.
      </p>
    </aside>
  );
}

/* === 3D GRAVITY SIMULATOR PANEL === */
const GRAVITY_PRESETS: Array<{ label: string; params: GravitySimParams }> = [
  { label: 'Earth–Sun', params: { massSolar: 1.0, initialRadiusAU: 1.0, initialVelocityKms: 29.78, paused: false } },
  { label: 'Elliptical', params: { massSolar: 1.0, initialRadiusAU: 1.5, initialVelocityKms: 19.0, paused: false } },
  { label: 'Escape', params: { massSolar: 1.0, initialRadiusAU: 1.0, initialVelocityKms: 44.5, paused: false } },
  { label: 'Heavy 3× M☉', params: { massSolar: 3.0, initialRadiusAU: 1.2, initialVelocityKms: 47.0, paused: false } },
];

export function GravityPanel({
  params,
  onChange,
  onResetOrbit,
}: {
  params: GravitySimParams;
  onChange: (next: GravitySimParams, resetOrbit?: boolean) => void;
  onResetOrbit: () => void;
}) {
  const mu = 887.128 * params.massSolar;
  const vCirc = Math.sqrt(mu / params.initialRadiusAU);
  const vEsc = Math.sqrt((2 * mu) / params.initialRadiusAU);
  const specEnergy = 0.5 * params.initialVelocityKms * params.initialVelocityKms - mu / params.initialRadiusAU;

  let regime = 'Bound Elliptical';
  let regimeClass = 'text-cyan-300';
  if (params.initialVelocityKms >= vEsc * 0.995) {
    regime = 'Hyperbolic Escape';
    regimeClass = 'text-rose-300';
  } else if (Math.abs(params.initialVelocityKms - vCirc) / vCirc < 0.04) {
    regime = 'Bound Circular';
    regimeClass = 'text-emerald-300';
  }

  return (
    <aside className="fixed top-16 left-4 bottom-36 z-20 w-[min(315px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg flex flex-col overflow-hidden text-xs">
      <div className="px-4 py-3 border-b border-slate-800">
        <div className="text-sm font-semibold text-slate-100">3D Gravity Simulator</div>
        <div className="text-[11px] text-slate-400">Deforming potential well &amp; orbital dynamics</div>
      </div>

      <div className="flex-1 overflow-y-auto cosmos-scroll p-3.5 space-y-3">
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Central Star Mass</span>
            <span className="font-mono text-amber-300 tabular-nums">{params.massSolar.toFixed(1)} M☉</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={5.0}
            step={0.1}
            value={params.massSolar}
            onChange={(e) => onChange({ ...params, massSolar: Number(e.target.value) }, false)}
            className="w-full cosmos-range"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Initial Radius</span>
            <span className="font-mono text-cyan-300 tabular-nums">{params.initialRadiusAU.toFixed(2)} AU</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={3.0}
            step={0.05}
            value={params.initialRadiusAU}
            onChange={(e) => onChange({ ...params, initialRadiusAU: Number(e.target.value) }, true)}
            className="w-full cosmos-range"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Launch Velocity</span>
            <span className="font-mono text-cyan-300 tabular-nums">{params.initialVelocityKms.toFixed(1)} km/s</span>
          </div>
          <input
            type="range"
            min={10}
            max={65}
            step={0.2}
            value={params.initialVelocityKms}
            onChange={(e) => onChange({ ...params, initialVelocityKms: Number(e.target.value) }, true)}
            className="w-full cosmos-range"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onChange({ ...params, paused: !params.paused }, false)}
            className="py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 cursor-pointer whitespace-nowrap"
          >
            {params.paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={onResetOrbit}
            className="py-1.5 px-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 rounded border border-cyan-500/40 cursor-pointer whitespace-nowrap"
          >
            Relaunch Orbit
          </button>
        </div>

        <div className="border-t border-slate-800 pt-2.5 space-y-1.5">
          <div className="text-[11px] font-medium text-slate-300">Quick Presets</div>
          <div className="grid grid-cols-2 gap-1">
            {GRAVITY_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onChange(preset.params, true)}
                className="py-1 px-2 text-[11px] text-slate-300 bg-slate-900 hover:bg-slate-800 hover:text-white border border-slate-800 rounded cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded p-2.5 space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-400">Orbital Regime</span>
            <span className={`font-medium ${regimeClass}`}>{regime}</span>
          </div>
          <dl className="divide-y divide-slate-800/60 text-[11px] pt-1">
            <Row k="Circular Speed (v_orb)" v={`${vCirc.toFixed(2)} km/s`} />
            <Row k="Escape Speed (v_esc)" v={`${vEsc.toFixed(2)} km/s`} />
            <Row k="Specific Energy (ε)" v={`${specEnergy.toFixed(0)} km²/s²`} />
          </dl>
        </div>

        <p className="text-[10px] text-slate-500 leading-relaxed">
          Symplectic Euler integration with gravitational parameter μ = GM = 887.128 × (M/M☉) AU·(km/s)². Potential well depicts −GM/r curvature depth.
        </p>
      </div>
    </aside>
  );
}

/* === SATELLITES TRACKER PANEL === */
export function SatellitesPanel({
  selectedId,
  onSelect,
  telemetry,
  issLiveInfo,
}: {
  selectedId: string;
  onSelect: (id: string) => void;
  telemetry: Record<string, { lat: number; lon: number; altKm: number; velKms: number }>;
  issLiveInfo: { live: boolean; source: string; timestamp: string } | null;
}) {
  const active = SATELLITE_CATALOG.find((s) => s.id === selectedId) || SATELLITE_CATALOG[0];
  const live = telemetry[active.id];

  return (
    <aside className="fixed top-16 left-4 bottom-36 z-20 w-[min(320px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg flex flex-col overflow-hidden text-xs">
      <div className="px-4 py-3 border-b border-slate-800">
        <div className="text-sm font-semibold text-slate-100">Satellites & Spacecraft</div>
        <div className="text-[10px] text-slate-400 mt-0.5">
          {issLiveInfo?.live ? `Live ISS: ${issLiveInfo.source}` : 'SGP4 orbital propagation (baseline TLEs)'}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto cosmos-scroll p-3 space-y-3">
        <div className="space-y-1">
          {SATELLITE_CATALOG.map((sat) => (
            <button
              key={sat.id}
              type="button"
              onClick={() => onSelect(sat.id)}
              className={`w-full text-left px-2.5 py-1.5 rounded flex justify-between items-center cursor-pointer ${
                sat.id === selectedId ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{sat.name}</span>
              <span className="text-[10px] text-slate-400 shrink-0 ml-2">{sat.category}</span>
            </button>
          ))}
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded p-3 space-y-1.5">
          <div className="font-semibold text-slate-100">{active.name}</div>
          <div className="text-[10px] text-amber-300">{active.trackingType}</div>
          <dl className="divide-y divide-slate-800/60 text-[11px] pt-1">
            <Row k="Altitude" v={`${live ? live.altKm.toFixed(1) : active.altitudeKm} km`} />
            <Row k="Inclination" v={`${active.inclinationDeg}°`} />
            <Row k="Period" v={`${active.periodMin} min`} />
            {live && (
              <>
                <Row k="Sub-point" v={formatCoord(live.lat, live.lon)} />
                <Row k="Speed" v={`${live.velKms.toFixed(2)} km/s`} />
              </>
            )}
            <Row k="Launched" v={active.launchDate} />
            <Row k="Status" v={active.status} />
          </dl>
          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">{active.description}</p>
          <div className="text-[10px] text-slate-500 font-mono">{active.epochNote}</div>
        </div>
      </div>
    </aside>
  );
}

/* === VOYAGER PANEL === */
export function VoyagerPanel({
  selectedId,
  onSelect,
  onSelectMilestone,
  onOverview,
}: {
  selectedId: 'voyager1' | 'voyager2';
  onSelect: (id: 'voyager1' | 'voyager2') => void;
  onSelectMilestone: (voyagerId: 'voyager1' | 'voyager2', idx: number) => void;
  onOverview: () => void;
}) {
  const mission = VOYAGER_MISSIONS.find((v) => v.id === selectedId) || VOYAGER_MISSIONS[0];
  return (
    <aside className="fixed top-16 left-4 bottom-36 z-20 w-[min(325px,calc(100vw-2rem))] bg-[#090d15]/95 border border-slate-800 rounded-lg flex flex-col overflow-hidden text-xs">
      <div className="px-4 py-3 border-b border-slate-800 space-y-2">
        <div className="text-sm font-semibold text-slate-100">Voyager Interstellar Mission</div>
        <div className="grid grid-cols-2 gap-1.5">
          {VOYAGER_MISSIONS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelect(v.id)}
              className={`py-1.5 rounded text-xs font-medium cursor-pointer border ${
                v.id === selectedId
                  ? v.id === 'voyager1'
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                    : 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {v.name}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onSelect(selectedId)}
            className="py-1 px-2 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 cursor-pointer whitespace-nowrap"
          >
            Focus Spacecraft
          </button>
          <button
            type="button"
            onClick={onOverview}
            className="py-1 px-2 text-[11px] bg-slate-900 hover:bg-slate-800 text-slate-300 rounded border border-slate-800 cursor-pointer whitespace-nowrap"
          >
            Mission Overview
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto cosmos-scroll p-3.5 space-y-3">
        <dl className="divide-y divide-slate-800/60 text-[11px]">
          <Row k="Launch Date" v={mission.launchDate} />
          <Row k="Est. Distance" v={`${mission.distanceAU} AU`} />
          <Row k="Heliocentric Speed" v={`${mission.speedKms} km/s`} />
          <Row k="One-Way Light Time" v={`${mission.lightTimeHours} hrs`} />
        </dl>
        <p className="text-[11px] text-slate-300 leading-relaxed">{mission.summary}</p>

        <div className="border-t border-slate-800 pt-2">
          <div className="text-[11px] font-medium text-slate-200 mb-2">Mission Timeline (click to inspect)</div>
          <div className="space-y-1.5">
            {mission.milestones.map((m, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onSelectMilestone(selectedId, i)}
                className="w-full text-left p-2 rounded border border-slate-800/80 bg-slate-900/50 hover:bg-slate-800 hover:border-slate-700 transition-colors cursor-pointer text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-100">{m.title}</span>
                  <span className="font-mono text-[10px] text-cyan-300">{m.date}</span>
                </div>
                <div className="text-[10px] text-slate-400 leading-snug mt-0.5">{m.detail}</div>
                <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                  {m.historical ? 'Verified Historical Path' : 'Extrapolated Outward Trajectory'} · {m.distanceAU} AU
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}

/* === LAYER VISIBILITY POPOVER === */
export function LayersPopover({
  layers,
  onChange,
}: {
  layers: LayerVisibility;
  onChange: (next: LayerVisibility) => void;
}) {
  const items: Array<[keyof LayerVisibility, string]> = [
    ['orbits', 'Orbital Paths'],
    ['asteroids', 'Asteroid & Kuiper Belts'],
    ['grid', 'Coordinate Grid'],
    ['atmosphere', 'Atmospheric Rim'],
    ['clouds', 'Cloud Layers'],
    ['nightLights', 'City Night Lights'],
  ];
  return (
    <div className="fixed bottom-36 right-6 z-40 w-56 bg-[#0b1019] border border-slate-700 rounded-lg p-3 text-xs space-y-2">
      <div className="font-medium text-slate-200">Scene Layers</div>
      {items.map(([key, label]) => (
        <label key={key} className="flex items-center justify-between text-slate-300 cursor-pointer">
          <span>{label}</span>
          <input
            type="checkbox"
            checked={layers[key]}
            onChange={(e) => onChange({ ...layers, [key]: e.target.checked })}
            className="accent-cyan-400"
          />
        </label>
      ))}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="py-1 flex justify-between gap-2">
      <dt className="text-slate-400 shrink-0">{k}</dt>
      <dd className="font-mono text-slate-100 text-right tabular-nums">{v}</dd>
    </div>
  );
}
