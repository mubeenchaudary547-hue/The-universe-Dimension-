import { useState } from 'react';
import { X } from 'lucide-react';
import { OBSERVATORIES } from '../data/catalog';

interface TelescopesModalProps {
  open: boolean;
  onClose: () => void;
}

export function TelescopesModal({ open, onClose }: TelescopesModalProps) {
  const [selectedId, setSelectedId] = useState(OBSERVATORIES[0].id);
  const [imgErr, setImgErr] = useState<Record<string, boolean>>({});

  if (!open) return null;
  const obs = OBSERVATORIES.find((o) => o.id === selectedId) || OBSERVATORIES[0];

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
            <h2 className="text-base font-semibold text-slate-50">Space Telescopes & Observatories</h2>
            <p className="text-xs text-slate-400">Multi-wavelength observatories across X-ray, optical, and infrared spectra</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto cosmos-scroll grid grid-cols-1 md:grid-cols-[240px_1fr]">
          <div className="border-b md:border-b-0 md:border-r border-slate-800 p-3 flex md:flex-col gap-1 overflow-x-auto cosmos-scroll">
            {OBSERVATORIES.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelectedId(o.id)}
                className={`text-left px-3 py-2 rounded text-xs cursor-pointer whitespace-nowrap md:whitespace-normal ${
                  o.id === selectedId
                    ? 'bg-amber-500/20 text-amber-300 font-medium'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <div>{o.name}</div>
                <div className="text-[10px] text-slate-500 hidden md:block">{o.wavelength}</div>
              </button>
            ))}
          </div>

          <div className="p-5 space-y-4">
            {obs.imageUrl && !imgErr[obs.id] && (
              <div className="rounded overflow-hidden border border-slate-800 bg-black">
                <img
                  src={obs.imageUrl}
                  alt={obs.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgErr((p) => ({ ...p, [obs.id]: true }))}
                  className="w-full h-48 object-cover"
                />
                <div className="px-3 py-1.5 text-[11px] text-slate-400 bg-slate-950">{obs.imageCaption}</div>
              </div>
            )}

            <div>
              <div className="text-[11px] text-slate-400">
                {obs.agency} · Launched {obs.launchDate} · {obs.status}
              </div>
              <h3 className="text-xl font-semibold text-slate-50 mt-0.5">{obs.name}</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-y border-slate-800 py-3">
              <div>
                <div className="text-slate-500 text-[11px]">Wavelength Band</div>
                <div className="font-mono text-cyan-300 mt-0.5">{obs.wavelength}</div>
              </div>
              <div>
                <div className="text-slate-500 text-[11px]">Orbital Regime</div>
                <div className="text-slate-200 mt-0.5">{obs.orbit}</div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">{obs.description}</p>

            <div>
              <div className="text-xs font-medium text-slate-200 mb-1.5">Notable Scientific Discoveries</div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-400">
                {obs.discoveries.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>

            <div className="text-[11px] text-slate-500 font-mono">
              Sources: {obs.sources.join(' · ')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
