import {
  Crosshair,
  Flame,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
} from 'lucide-react';
import type { MapStyleId } from '../../types/routing';

interface MapControlsProps {
  mapStyle: MapStyleId;
  onChangeMapStyle: (style: MapStyleId) => void;
  showCheckpoints: boolean;
  onToggleCheckpoints: () => void;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFocusRoutes: () => void;
  hasUserLocation: boolean;
  onFocusUserLocation: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

const STYLE_OPTIONS: { id: MapStyleId; label: string }[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'street', label: 'Street' },
  { id: 'voyager', label: 'Terrain' },
];

export function MapControls({
  mapStyle,
  onChangeMapStyle,
  showCheckpoints,
  onToggleCheckpoints,
  showHeatmap,
  onToggleHeatmap,
  onZoomIn,
  onZoomOut,
  onFocusRoutes,
  hasUserLocation,
  onFocusUserLocation,
  isFullscreen,
  onToggleFullscreen,
}: MapControlsProps) {
  return (
    <div className="pointer-events-auto flex flex-col items-end gap-2">
      {/* Layer visibility + Map style */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 rounded-xl border border-slate-700/90 bg-slate-950/90 p-1 shadow-lg backdrop-blur">
        <button
          type="button"
          onClick={onToggleCheckpoints}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
            showCheckpoints
              ? 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-500/50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MapPin className="h-3 w-3" />
          Checkpoints
        </button>

        <button
          type="button"
          onClick={onToggleHeatmap}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
            showHeatmap
              ? 'bg-orange-500/20 text-orange-200 ring-1 ring-orange-500/50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Flame className="h-3 w-3" />
          Heatmap
        </button>

        <div className="h-4 w-px bg-slate-800" />

        <div className="flex items-center gap-0.5" role="group" aria-label="Map basemap style">
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeMapStyle(opt.id)}
              className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                mapStyle === opt.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Navigation & Zoom Stack */}
      <div className="flex flex-col overflow-hidden rounded-xl border border-slate-700/90 bg-slate-950/90 shadow-lg backdrop-blur">
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Zoom in"
          title="Zoom in"
          className="border-b border-slate-800 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Zoom out"
          title="Zoom out"
          className="border-b border-slate-800 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onFocusRoutes}
          aria-label="Focus Selected"
          title="Fit selected route"
          className="border-b border-slate-800 p-2 text-teal-400 transition hover:bg-slate-800 hover:text-teal-300"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
        {hasUserLocation && (
          <button
            type="button"
            onClick={onFocusUserLocation}
            aria-label="Center on my location"
            title="Center on my location"
            className="border-b border-slate-800 p-2 text-emerald-400 transition hover:bg-slate-800 hover:text-emerald-300"
          >
            <LocateFixed className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
          className="p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}
