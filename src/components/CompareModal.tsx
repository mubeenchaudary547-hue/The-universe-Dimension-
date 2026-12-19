import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { CELESTIAL_CATALOG } from '../data/catalog';

interface CompareModalProps {
  open: boolean;
  initialLeftId?: string;
  onClose: () => void;
}

export function CompareModal({ open, initialLeftId, onClose }: CompareModalProps) {
  const [leftId, setLeftId] = useState(initialLeftId || 'earth');
  const [rightId, setRightId] = useState('jupiter');

  useEffect(() => {
    if (open && initialLeftId) {
      setLeftId(initialLeftId);
      if (initialLeftId === rightId) {
        setRightId(initialLeftId === 'earth' ? 'jupiter' : 'earth');
      }
    }
  }, [open, initialLeftId]);

  if (!open) return null;

  const left = CELESTIAL_CATALOG.find((o) => o.id === leftId) || CELESTIAL_CATALOG[0];
  const right = CELESTIAL_CATALOG.find((o) => o.id === rightId) || CELESTIAL_CATALOG[1];

  const maxRadius = Math.max(left.radiusKm || 0, right.radiusKm || 0);
  const maxMass = Math.max(left.massKg || 0, right.massKg || 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-[min(780px,96vw)] max-h-[88vh] bg-[#0a0f18] border border-slate-700 rounded-lg flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-50">Object Comparison</h2>
            <p className="text-xs text-slate-400">Compare physical properties across planets, stars, galaxies, and black holes</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto cosmos-scroll space-y-5">
          {/* Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <select
              value={leftId}
              onChange={(e) => setLeftId(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-400"
            >
              {CELESTIAL_CATALOG.map((o) => (
                <option key={o.id} value={o.id}>{o.name} ({o.category})</option>
              ))}
            </select>
            <select
              value={rightId}
              onChange={(e) => setRightId(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-slate-100 outline-none focus:border-cyan-400"
            >
              {CELESTIAL_CATALOG.map((o) => (
                <option key={o.id} value={o.id}>{o.name} ({o.category})</option>
              ))}
            </select>
          </div>

          {/* Relative Radius Bar (when both have numeric radii) */}
          {left.radiusKm && right.radiusKm && maxRadius > 0 && (
            <div className="space-y-2 border-t border-slate-800 pt-4">
              <div className="text-xs text-slate-400">
                Relative Radius Ratio: <span className="font-mono text-cyan-300">{(Math.max(left.radiusKm, right.radiusKm) / Math.min(left.radiusKm, right.radiusKm)).toFixed(2)}×</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-3 text-xs">
                  <span className="w-28 truncate text-slate-300">{left.name}</span>
                  <div className="flex-1 bg-slate-900 h-3 rounded overflow-hidden">
                    <div className="h-full bg-cyan-400" style={{ width: `${Math.max(2, (left.radiusKm / maxRadius) * 100)}%` }} />
                  </div>
                  <span className="w-24 text-right font-mono text-slate-300 tabular-nums">{left.radiusKm.toLocaleString()} km</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="w-28 truncate text-slate-300">{right.name}</span>
                  <div className="flex-1 bg-slate-900 h-3 rounded overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${Math.max(2, (right.radiusKm / maxRadius) * 100)}%` }} />
                  </div>
                  <span className="w-24 text-right font-mono text-slate-300 tabular-nums">{right.radiusKm.toLocaleString()} km</span>
                </div>
              </div>
            </div>
          )}

          {/* Relative Mass Ratio */}
          {left.massKg && right.massKg && maxMass > 0 && (
            <div className="text-xs text-slate-400">
              Mass Ratio ({left.massKg >= right.massKg ? left.name : right.name} / {left.massKg >= right.massKg ? right.name : left.name}):{' '}
              <span className="font-mono text-amber-300">
                {(Math.max(left.massKg, right.massKg) / Math.min(left.massKg, right.massKg)).toExponential(3)}×
              </span>
            </div>
          )}

          {/* Data Comparison Table */}
          <div className="border-t border-slate-800 pt-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="py-2 font-medium w-1/3">Property</th>
                  <th className="py-2 font-medium text-cyan-300">{left.name}</th>
                  <th className="py-2 font-medium text-amber-300">{right.name}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                <CompareRow label="Category" a={left.category} b={right.category} />
                <CompareRow label="Dimensions" a={left.dimensions} b={right.dimensions} />
                <CompareRow label="Mass" a={left.massDisplay} b={right.massDisplay} />
                <CompareRow label="Distance" a={left.distanceDisplay} b={right.distanceDisplay} />
                <CompareRow label="Temperature" a={left.temperatureDisplay || '—'} b={right.temperatureDisplay || '—'} />
                <CompareRow label="Rotation Period" a={left.rotationPeriodDisplay || '—'} b={right.rotationPeriodDisplay || '—'} />
                <CompareRow label="Orbital Period" a={left.orbitalPeriodDisplay || '—'} b={right.orbitalPeriodDisplay || '—'} />
                <CompareRow label="Surface Gravity" a={left.gravityMs2 ? `${left.gravityMs2} m/s²` : '—'} b={right.gravityMs2 ? `${right.gravityMs2} m/s²` : '—'} />
                <CompareRow label="Escape Velocity" a={left.escapeVelocityKms ? `${left.escapeVelocityKms} km/s` : '—'} b={right.escapeVelocityKms ? `${right.escapeVelocityKms} km/s` : '—'} />
                <CompareRow label="Mean Density" a={left.meanDensityGcm3 ? `${left.meanDensityGcm3} g/cm³` : '—'} b={right.meanDensityGcm3 ? `${right.meanDensityGcm3} g/cm³` : '—'} />
                <CompareRow label="Data Basis" a={left.epistemicStatus} b={right.epistemicStatus} />
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function CompareRow({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <tr>
      <td className="py-2 text-slate-400">{label}</td>
      <td className="py-2 font-mono text-slate-100 tabular-nums pr-3">{a}</td>
      <td className="py-2 font-mono text-slate-100 tabular-nums">{b}</td>
    </tr>
  );
}
