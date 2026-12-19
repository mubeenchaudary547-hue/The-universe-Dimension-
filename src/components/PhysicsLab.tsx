import { useEffect, useState, useMemo } from 'react';
import { X } from 'lucide-react';
import { CELESTIAL_CATALOG } from '../data/catalog';
import {
  CONSTANTS,
  PhysicsCalculationResult,
  calcEscapeVelocity,
  calcKeplerPeriod,
  calcLightTravelTime,
  calcMassDensity,
  calcNewtonGravity,
  calcOrbitalVelocity,
  calcRotationSpeed,
  calcSchwarzschildRadius,
  calcSurfaceGravity,
  calcTimeDilation,
} from '../physics/astroMath';

type CalcType =
  | 'gravity'
  | 'orbital'
  | 'escape'
  | 'surfaceG'
  | 'kepler'
  | 'schwarzschild'
  | 'dilation'
  | 'lightTime'
  | 'density'
  | 'rotation';

const CALC_OPTIONS: Array<{ id: CalcType; label: string }> = [
  { id: 'escape', label: 'Escape Velocity' },
  { id: 'orbital', label: 'Orbital Velocity' },
  { id: 'surfaceG', label: 'Gravitational Accel.' },
  { id: 'gravity', label: 'Newton Gravitation' },
  { id: 'kepler', label: 'Kepler Period' },
  { id: 'schwarzschild', label: 'Schwarzschild Radius' },
  { id: 'dilation', label: 'Time Dilation' },
  { id: 'lightTime', label: 'Light Travel Time' },
  { id: 'density', label: 'Mass & Density' },
  { id: 'rotation', label: 'Rotation Speed' },
];

interface PhysicsLabProps {
  open: boolean;
  initialBodyId?: string;
  onClose: () => void;
}

export function PhysicsLab({ open, initialBodyId, onClose }: PhysicsLabProps) {
  const [calcType, setCalcType] = useState<CalcType>('escape');
  const [bodyId, setBodyId] = useState(initialBodyId || 'earth');

  const presetBodies = useMemo(
    () => CELESTIAL_CATALOG.filter((o) => o.massKg && (o.radiusKm || o.category === 'Black Hole')),
    []
  );

  const [massKg, setMassKg] = useState('5.97217e24');
  const [mass2Kg, setMass2Kg] = useState('7.342e22');
  const [radiusKm, setRadiusKm] = useState('6371');
  const [distanceKm, setDistanceKm] = useState('384400');
  const [semiMajorAU, setSemiMajorAU] = useState('1.0');
  const [velocityKms, setVelocityKms] = useState('7.66');
  const [rotHours, setRotHours] = useState('23.9345');

  const applyPreset = (id: string) => {
    setBodyId(id);
    const b = CELESTIAL_CATALOG.find((o) => o.id === id);
    if (!b) return;
    if (b.massKg) setMassKg(b.massKg.toExponential(4));
    if (b.radiusKm) setRadiusKm(String(b.radiusKm));
    if (b.distanceFromEarthKm) setDistanceKm(String(b.distanceFromEarthKm));
    if (b.semiMajorAxisAU) setSemiMajorAU(String(b.semiMajorAxisAU));
    if (b.rotationPeriodHours) setRotHours(String(Math.abs(b.rotationPeriodHours)));
  };

  useEffect(() => {
    if (open && initialBodyId) {
      applyPreset(initialBodyId);
    }
  }, [open, initialBodyId]);

  const output: PhysicsCalculationResult | null = useMemo(() => {
    const M = Number(massKg);
    const m2 = Number(mass2Kg);
    const rKm = Number(radiusKm);
    const dKm = Number(distanceKm);
    const aAU = Number(semiMajorAU);
    const vKms = Number(velocityKms);
    const rotH = Number(rotHours);

    if (!Number.isFinite(M) || M <= 0) return null;

    switch (calcType) {
      case 'gravity':
        return dKm > 0 && m2 > 0 ? calcNewtonGravity(M, m2, dKm * 1000) : null;
      case 'orbital':
        return rKm > 0 ? calcOrbitalVelocity(M, rKm * 1000) : null;
      case 'escape':
        return rKm > 0 ? calcEscapeVelocity(M, rKm * 1000) : null;
      case 'surfaceG':
        return rKm > 0 ? calcSurfaceGravity(M, rKm * 1000) : null;
      case 'kepler':
        return aAU > 0 ? calcKeplerPeriod(M, aAU * CONSTANTS.AU_M) : null;
      case 'schwarzschild':
        return calcSchwarzschildRadius(M);
      case 'dilation':
        return rKm > 0 && vKms >= 0 ? calcTimeDilation(M, rKm * 1000, vKms * 1000) : null;
      case 'lightTime':
        return dKm > 0 ? calcLightTravelTime(dKm) : null;
      case 'density':
        return rKm > 0 ? calcMassDensity(M, rKm) : null;
      case 'rotation':
        return rKm > 0 && rotH !== 0 ? calcRotationSpeed(rKm, rotH) : null;
    }
  }, [calcType, massKg, mass2Kg, radiusKm, distanceKm, semiMajorAU, velocityKms, rotHours]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-[min(860px,96vw)] max-h-[88vh] bg-[#0a0f18] border border-slate-700 rounded-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-50">Physics & Orbital Calculator</h2>
            <p className="text-xs text-slate-400">SI-unit astrophysical equations with full derivation steps and model caveats</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto cosmos-scroll grid grid-cols-1 md:grid-cols-[220px_1fr]">
          {/* Left selector */}
          <div className="border-b md:border-b-0 md:border-r border-slate-800 p-3 flex md:flex-col gap-1 overflow-x-auto cosmos-scroll">
            {CALC_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCalcType(opt.id)}
                className={`text-left px-3 py-2 text-xs rounded whitespace-nowrap cursor-pointer transition-colors ${
                  calcType === opt.id
                    ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Right workspace */}
          <div className="p-5 space-y-5">
            {/* Object preset */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <label className="text-xs text-slate-400">Load Astronomical Body Preset</label>
              <select
                value={bodyId}
                onChange={(e) => applyPreset(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
              >
                {presetBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            {/* Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {calcType !== 'lightTime' && calcType !== 'rotation' && (
                <Field label="Central / Primary Mass M (kg)" value={massKg} onChange={setMassKg} />
              )}
              {calcType === 'gravity' && (
                <Field label="Secondary Mass m₂ (kg)" value={mass2Kg} onChange={setMass2Kg} />
              )}
              {(calcType === 'orbital' ||
                calcType === 'escape' ||
                calcType === 'surfaceG' ||
                calcType === 'dilation' ||
                calcType === 'density' ||
                calcType === 'rotation') && (
                <Field label="Radius r (km)" value={radiusKm} onChange={setRadiusKm} />
              )}
              {(calcType === 'gravity' || calcType === 'lightTime') && (
                <Field label="Distance d (km)" value={distanceKm} onChange={setDistanceKm} />
              )}
              {calcType === 'kepler' && (
                <Field label="Semi-Major Axis a (AU)" value={semiMajorAU} onChange={setSemiMajorAU} />
              )}
              {calcType === 'dilation' && (
                <Field label="Relative Velocity v (km/s)" value={velocityKms} onChange={setVelocityKms} />
              )}
              {calcType === 'rotation' && (
                <Field label="Sidereal Rotation Period (hours)" value={rotHours} onChange={setRotHours} />
              )}
            </div>

            {/* Output block */}
            {output ? (
              <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-4 space-y-4">
                <div className="flex items-baseline justify-between gap-4 flex-wrap">
                  <div>
                    <div className="text-[11px] text-slate-400">{output.resultLabel}</div>
                    <div className="text-2xl font-semibold font-mono text-cyan-300 tabular-nums mt-0.5">
                      {output.resultValue}
                      <span className="text-xs text-slate-400 ml-1.5 font-normal">{output.unit}</span>
                    </div>
                  </div>
                  <div className="text-xs font-mono text-amber-300 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded">
                    {output.formula}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-slate-300 mb-1.5">Calculation Steps</div>
                  <ol className="space-y-1 font-mono text-[11px] text-slate-400 list-decimal pl-4">
                    {output.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>

                <div className="text-xs text-slate-300 leading-relaxed">{output.explanation}</div>
                <div className="text-[11px] text-amber-300/90 pt-2 border-t border-slate-800">
                  Assumptions & Limits: {output.caveat}
                </div>
              </div>
            ) : (
              <div className="text-xs text-rose-400">Enter positive finite numerical values to evaluate.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-slate-400">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-slate-100 outline-none focus:border-cyan-400"
      />
    </label>
  );
}
