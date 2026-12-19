import {
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  Rewind,
  FastForward,
  RotateCcw,
  Maximize2,
  Minimize2,
  Calculator,
  Database,
  Telescope,
  Scale,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import { CosmosMode, QualityPreset, ScaleMode } from '../types/cosmos';

interface BottomDockProps {
  mode: CosmosMode;
  onSelectMode: (mode: CosmosMode) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  paused: boolean;
  onTogglePause: () => void;
  simSpeed: number;
  onChangeSpeed: (speed: number) => void;
  simDate: string;
  onJumpDate: (isoDate: string) => void;
  scaleMode: ScaleMode;
  onChangeScaleMode: (mode: ScaleMode) => void;
  quality: QualityPreset;
  onChangeQuality: (q: QualityPreset) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onResetCamera: () => void;
  onOpenPhysics: () => void;
  onOpenObservatories: () => void;
  onOpenCompare: () => void;
  onOpenDataNetwork: () => void;
  onToggleLayers: () => void;
  layersOpen: boolean;
  onToggleSettings: () => void;
  settingsOpen: boolean;
  onQuickAction: (action: string) => void;
}

const ALL_MODES: Array<{ id: CosmosMode; label: string }> = [
  { id: 'universe', label: 'Universe' },
  { id: 'solar', label: 'Solar' },
  { id: 'planetmap', label: 'Maps' },
  { id: 'earth', label: 'Earth' },
  { id: 'mars', label: 'Mars' },
  { id: 'blackhole', label: 'Black Holes' },
  { id: 'spacetime4d', label: '4D Space' },
  { id: 'gravity', label: 'Gravity' },
  { id: 'satellites', label: 'Satellites' },
  { id: 'voyager', label: 'Voyager' },
];

const EPOCH_PRESETS: Array<{ label: string; iso: string; title: string }> = [
  { label: '1977', iso: '1977-09-05', title: 'Voyager 1 Launch (1977-09-05)' },
  { label: '1986', iso: '1986-02-09', title: 'Halley Perihelion (1986-02-09)' },
  { label: '2000', iso: '2000-01-01', title: 'J2000 Astronomical Epoch' },
  { label: 'Today', iso: 'today', title: 'Jump to Current Date' },
  { label: '2026', iso: '2026-08-12', title: '2026 Planetary Alignment' },
  { label: '2061', iso: '2061-07-28', title: 'Halley Return (2061-07-28)' },
];

export function BottomDock(props: BottomDockProps) {
  const {
    mode,
    onSelectMode,
    collapsed,
    onToggleCollapse,
    paused,
    onTogglePause,
    simSpeed,
    onChangeSpeed,
    simDate,
    onJumpDate,
    scaleMode,
    onChangeScaleMode,
    quality,
    onChangeQuality,
    isFullscreen,
    onToggleFullscreen,
    onResetCamera,
    onOpenPhysics,
    onOpenObservatories,
    onOpenCompare,
    onOpenDataNetwork,
    onToggleLayers,
    layersOpen,
    onToggleSettings,
    settingsOpen,
    onQuickAction,
  } = props;

  const renderModeQuickControls = () => {
    const items: Record<Exclude<CosmosMode, 'solar'>, Array<{ id: string; label: string }>> = {
      universe: [
        { id: 'focus:observable-universe', label: 'Observable Universe' },
        { id: 'focus:laniakea', label: 'Laniakea' },
        { id: 'focus:milky-way', label: 'Milky Way' },
        { id: 'focus:andromeda', label: 'Andromeda' },
        { id: 'focus:m87-galaxy', label: 'M87' },
        { id: 'reset', label: 'Overview' },
      ],
      planetmap: [
        { id: 'pmap:mercury', label: 'Mercury' },
        { id: 'pmap:venus', label: 'Venus' },
        { id: 'pmap:moon', label: 'Moon' },
        { id: 'pmap:jupiter', label: 'Jupiter' },
        { id: 'pmap:saturn', label: 'Saturn' },
        { id: 'pmap:neptune', label: 'Neptune' },
        { id: 'pmap:pluto', label: 'Pluto' },
        { id: 'reset', label: 'Reset' },
      ],
      earth: [
        { id: 'earth:live', label: 'Live UTC' },
        { id: 'earth:toggleAuto', label: 'Cycle Day/Night' },
        { id: 'reset', label: 'Overview' },
      ],
      mars: [
        { id: 'mars:olympus-mons', label: 'Olympus Mons' },
        { id: 'mars:jezero-crater', label: 'Jezero Crater' },
        { id: 'reset', label: 'Overview' },
      ],
      blackhole: [
        { id: 'bh:sgrA', label: 'Sgr A*' },
        { id: 'bh:m87', label: 'M87*' },
        { id: 'bh:wormhole', label: 'Wormhole' },
      ],
      spacetime4d: [
        { id: '4d:toggleAuto', label: 'Auto-Rotate' },
        { id: 'reset', label: 'Reset View' },
      ],
      gravity: [
        { id: 'grav:togglePause', label: 'Pause / Resume' },
        { id: 'grav:reset', label: 'Relaunch Orbit' },
      ],
      satellites: [
        { id: 'sat:iss', label: 'ISS' },
        { id: 'sat:hubble', label: 'Hubble' },
        { id: 'sat:jwst-sat', label: 'JWST' },
        { id: 'reset', label: 'Overview' },
      ],
      voyager: [
        { id: 'voy:voyager1', label: 'Focus Voyager 1' },
        { id: 'voy:voyager2', label: 'Focus Voyager 2' },
        { id: 'reset', label: 'Overview' },
      ],
    };
    if (mode === 'solar') return null;
    const list = items[mode];
    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        {list.map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => onQuickAction(btn.id)}
            className="px-2 py-0.5 text-[11px] text-slate-200 bg-slate-900 hover:bg-slate-800 hover:text-cyan-300 border border-slate-700/80 rounded cursor-pointer whitespace-nowrap transition-colors"
          >
            {btn.label}
          </button>
        ))}
        <span className="hidden lg:inline text-[10px] text-slate-500 pl-2">
          Drag to orbit · Scroll to zoom
        </span>
      </div>
    );
  };

  return (
    <div
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(1120px,96vw)] pointer-events-none transition-transform duration-200 ${
        collapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
      }`}
    >
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-slate-300 bg-[#0b0f17]/95 border border-b-0 border-slate-700/80 rounded-t-md hover:text-white cursor-pointer whitespace-nowrap"
          title="Shortcut: H"
        >
          {collapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>
      </div>

      <div className="pointer-events-auto bg-[#090d14]/95 border border-slate-800 rounded-lg px-3 py-2 flex flex-col gap-2">
        {/* Row 1: Complete Scale / Module Selector */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 overflow-x-auto cosmos-scroll pb-0.5">
            {ALL_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMode(m.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === m.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-100 border border-transparent hover:bg-slate-800/80'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenDataNetwork}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-cyan-300 hover:text-cyan-100 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
              title="Global Scientific Data Network Hub"
            >
              <Database className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Data Hub</span>
            </button>
            <button
              type="button"
              onClick={onOpenPhysics}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
              title="Physics Calculator"
            >
              <Calculator className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Physics</span>
            </button>
            <button
              type="button"
              onClick={onOpenObservatories}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
              title="Space Telescopes & Observatories"
            >
              <Telescope className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Telescopes</span>
            </button>
            <button
              type="button"
              onClick={onOpenCompare}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
              title="Compare two celestial objects"
            >
              <Scale className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden sm:inline">Compare</span>
            </button>
          </div>
        </div>

        {/* Row 2: Contextual Timeline, Scale Mode, Layers, Camera, Quality, Fullscreen */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80 flex-wrap text-xs">
          {mode === 'solar' ? (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeSpeed(-Math.max(1, Math.abs(simSpeed)))}
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
                  title="Reverse time"
                >
                  <Rewind className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="inline-flex items-center gap-1 px-2 py-1 text-slate-100 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer whitespace-nowrap"
                >
                  {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                  <span>{paused ? 'Play' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSpeed(Math.min(180, Math.abs(simSpeed) * 2))}
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
                  title="Accelerate time"
                >
                  <FastForward className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Time Machine date selector & epoch presets */}
              <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-800">
                <input
                  type="date"
                  min="1900-01-01"
                  max="2150-12-31"
                  value={simDate}
                  onChange={(e) => {
                    if (e.target.value) onJumpDate(e.target.value);
                  }}
                  title="Time Machine: jump Solar System to date (1900–2150)"
                  className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-[11px] text-slate-100 tabular-nums outline-none focus:border-cyan-400 [color-scheme:dark]"
                />
                <div className="hidden lg:flex items-center gap-0.5">
                  {EPOCH_PRESETS.map((ep) => {
                    const targetIso = ep.iso === 'today' ? new Date().toISOString().slice(0, 10) : ep.iso;
                    const active = simDate === targetIso;
                    return (
                      <button
                        key={ep.label}
                        type="button"
                        onClick={() => onJumpDate(targetIso)}
                        title={ep.title}
                        className={`px-1.5 py-0.5 font-mono text-[10px] rounded cursor-pointer whitespace-nowrap border ${
                          active
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'text-slate-400 border-transparent hover:text-white hover:bg-slate-800'
                        }`}
                      >
                        {ep.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <span className="font-mono text-[11px] text-cyan-300 tabular-nums whitespace-nowrap">
                {simSpeed.toFixed(0)} d/s
              </span>
              <div className="hidden md:flex items-center gap-1 pl-2 border-l border-slate-800">
                <button
                  type="button"
                  onClick={() => onChangeScaleMode('presentation')}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                    scaleMode === 'presentation'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Presentation
                </button>
                <button
                  type="button"
                  onClick={() => onChangeScaleMode('scientific')}
                  className={`px-2 py-0.5 text-[11px] rounded cursor-pointer whitespace-nowrap ${
                    scaleMode === 'scientific'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Scaled AU
                </button>
              </div>
            </div>
          ) : (
            renderModeQuickControls()
          )}

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={onToggleLayers}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer ${
                layersOpen ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="Layer visibility"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Layers</span>
            </button>
            <button
              type="button"
              onClick={onToggleSettings}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer ${
                settingsOpen ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="Graphics quality"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline uppercase font-mono text-[10px]">{quality}</span>
            </button>
            <button
              type="button"
              onClick={onResetCamera}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
              title="Reset camera"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Inline quality popover when toggled */}
      {settingsOpen && !collapsed && (
        <div className="pointer-events-auto absolute right-0 bottom-full mb-2 bg-[#0b1019] border border-slate-700 rounded-md p-3 w-52 text-xs">
          <div className="text-slate-300 font-medium mb-2">Render Quality</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(['low', 'medium', 'high', 'ultra'] as QualityPreset[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChangeQuality(q)}
                className={`px-2 py-1.5 rounded capitalize cursor-pointer border ${
                  quality === q
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
