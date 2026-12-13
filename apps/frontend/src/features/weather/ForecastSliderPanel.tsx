import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Info,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { CorridorForecastTimeline, HeatmapMetric } from '../../types/routing';
import { formatUtcAndLocal } from '../../utils/risk';
import { WEATHER_LAYER_META } from '../../utils/weatherLayers';
import { WeatherLayerSelector } from '../map/WeatherLayerSelector';

interface ForecastSliderPanelProps {
  timeline: CorridorForecastTimeline | null;
  offsetHours: number;
  onChangeOffset: (hours: number) => void;
  metric: HeatmapMetric;
  onChangeMetric: (metric: HeatmapMetric) => void;
  availableLayers?: HeatmapMetric[];
}

export function ForecastSliderPanel({
  timeline,
  offsetHours,
  onChangeOffset,
  metric,
  onChangeMetric,
  availableLayers,
}: ForecastSliderPanelProps) {
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (!isPlaying || !timeline) return;
    const maxHours = timeline.horizon_hours;
    const id = window.setInterval(() => {
      onChangeOffset(offsetHours >= maxHours ? 0 : offsetHours + 1);
    }, 450);
    return () => window.clearInterval(id);
  }, [isPlaying, offsetHours, timeline, onChangeOffset]);

  if (!timeline) {
    return null;
  }

  const activeSlice =
    timeline.hours.find((h) => h.offset_hours === offsetHours) || timeline.hours[0];
  const formattedTime = formatUtcAndLocal(activeSlice?.timestamp_utc ?? null);
  const missingPoints =
    timeline.points.length - (activeSlice?.available_points ?? timeline.points.length);
  const allMissing =
    timeline.points.length > 0 && (activeSlice?.available_points ?? 0) === 0;
  const meta = WEATHER_LAYER_META[metric];
  const layers = availableLayers || ['risk', 'wind', 'rain', 'snow'];
  const progressPct = Math.min(100, Math.max(0, (offsetHours / Math.max(1, timeline.horizon_hours)) * 100));

  return (
    <section
      aria-label="Corridor weather forecast timeline"
      className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="h-4 w-4 text-teal-400" />
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              0–48h Corridor Forecast Timeline
            </h3>
            <span className="rounded-full border border-teal-500/40 bg-teal-500/15 px-2.5 py-0.5 text-xs font-bold text-teal-300">
              +{offsetHours}h from departure
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
              Layer: {meta.label} ({meta.unit})
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Selected Forecast Time:{' '}
            <strong className="text-slate-100">{formattedTime.local}</strong>{' '}
            <span className="text-slate-500">({formattedTime.utc})</span>
          </p>
        </div>

        <WeatherLayerSelector
          availableLayers={layers}
          activeMetric={metric}
          onChangeMetric={onChangeMetric}
        />
      </div>

      {/* Slider & Playback Controls */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onChangeOffset(Math.max(0, offsetHours - 1));
            }}
            aria-label="Previous forecast hour"
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:border-slate-500"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause forecast playback' : 'Play forecast playback'}
            className="rounded-lg border border-teal-500/50 bg-teal-500/20 p-1.5 text-teal-200 hover:bg-teal-500/30"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onChangeOffset(Math.min(timeline.horizon_hours, offsetHours + 1));
            }}
            aria-label="Next forecast hour"
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:border-slate-500"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-w-[220px] flex-1">
          <div className="relative">
            <div className="pointer-events-none absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-l-lg bg-teal-500/40" style={{ width: `${progressPct}%` }} />
            <input
              type="range"
              min={0}
              max={timeline.horizon_hours}
              step={1}
              value={offsetHours}
              aria-label="Forecast hour offset slider"
              onChange={(e) => {
                setIsPlaying(false);
                onChangeOffset(Number(e.target.value));
              }}
              className="relative z-10 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800/80 accent-teal-400"
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-slate-500">
            {[0, 12, 24, 36, 48].map((tick) => (
              <button
                key={tick}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  onChangeOffset(Math.min(timeline.horizon_hours, tick));
                }}
                className={`rounded px-1 transition hover:text-teal-300 ${
                  offsetHours === tick ? 'font-bold text-teal-300' : ''
                }`}
              >
                +{tick}h
              </button>
            ))}
          </div>
        </div>

        {/* Layer-aware mini color bar */}
        <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 xl:flex">
          <span className="text-[10px] font-medium text-slate-400">{meta.shortLabel}:</span>
          {meta.bands.map((b) => (
            <span
              key={b.label}
              title={`${b.label}: ${b.range}`}
              className="h-2.5 w-4 rounded-sm border border-white/15"
              style={{ backgroundColor: b.color }}
            />
          ))}
        </div>
      </div>

      {/* Unavailable Data Warning */}
      {allMissing ? (
        <div
          role="status"
          className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Forecast data is unavailable across the corridor for +{offsetHours}h ({formattedTime.local}). No stale or placeholder weather values are shown.
          </span>
        </div>
      ) : (
        missingPoints > 0 && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-950/25 px-3 py-1.5 text-[11px] text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              {missingPoints} corridor sample(s) have no forecast data at +{offsetHours}h.
            </span>
          </div>
        )
      )}

      {/* Clear distinction notice */}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-400">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
          <span>
            <strong>Timeline Forecast (+{offsetHours}h)</strong> updates the map&apos;s{' '}
            {meta.label.toLowerCase()} overlay ({meta.kindLabel}). Official{' '}
            <strong>Route Checkpoint Risk</strong> stays locked to each truck&apos;s estimated arrival time, separate from your <strong>Live Device Weather</strong> above.
          </span>
        </div>
      </div>
    </section>
  );
}
