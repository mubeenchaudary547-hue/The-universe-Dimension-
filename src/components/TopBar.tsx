import { Database, Search } from 'lucide-react';
import { CosmosMode } from '../types/cosmos';

interface TopBarProps {
  mode: CosmosMode;
  onSelectMode: (mode: CosmosMode) => void;
  onOpenSearch: () => void;
  onOpenDataNetwork: () => void;
}

const PRIMARY_NAV: Array<{ id: CosmosMode; label: string }> = [
  { id: 'universe', label: 'Universe' },
  { id: 'solar', label: 'Solar System' },
  { id: 'planetmap', label: 'Planet Maps' },
  { id: 'earth', label: 'Earth' },
  { id: 'mars', label: 'Mars' },
  { id: 'blackhole', label: 'Black Holes' },
];

export function TopBar({ mode, onSelectMode, onOpenSearch, onOpenDataNetwork }: TopBarProps) {
  return (
    <header className="fixed top-0 left-0 right-0 z-40 h-14 px-5 flex items-center justify-between gap-8 bg-[#05070b]/95 border-b border-slate-800/80">
      <button
        type="button"
        onClick={() => onSelectMode('universe')}
        className="text-base font-semibold tracking-[0.14em] text-slate-50 whitespace-nowrap shrink-0 hover:text-cyan-300 transition-colors cursor-pointer"
      >
        COSMOS
      </button>

      <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
        {PRIMARY_NAV.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectMode(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b ${
                active
                  ? 'text-slate-50 border-cyan-400'
                  : 'border-transparent hover:text-slate-100 hover:border-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenDataNetwork}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-cyan-200 bg-[#0d1624] hover:bg-slate-800 border border-cyan-500/35 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden sm:inline">Data Network</span>
        </button>
        <button
          type="button"
          onClick={onOpenSearch}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-100 bg-slate-800/90 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-cyan-400" />
          <span>Search</span>
        </button>
      </div>
    </header>
  );
}
