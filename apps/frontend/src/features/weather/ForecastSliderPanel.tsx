import { useEffect, useState } from 'react';
import { CloudRain, Info, Pause, Play, SkipBack, SkipForward, Snowflake, Wind } from 'lucide-react';
import type { CorridorForecastTimeline, HeatmapMetric } from '../../types/routing';
import { formatUtcAndLocal } from '../../utils/risk';

interface ForecastSliderPanelProps {
  timeline: CorridorForecastTimeline | null;
  offsetHours: number;
  onChangeOffset: (hours: number) => void;
  metric: HeatmapMetric;
  onChangeMetric: (metric: HeatmapMetric) => void;
}

const METRICS: { id: HeatmapMetric; label: string; icon: typeof Wind }[] = [
  { id: 'risk', label: 'Combined Risk', icon: CloudRain },
  { id: 'wind', label: 'Wind (mph)', icon: Wind },
  { id: 'rain', label: 'Rain (in/hr)', icon: CloudRain },
  { id: 'snow', label: 'Snow (in/hr)', icon: Snowflake },
];

export function ForecastSliderPanel({
  timeline,
  offsetHours,
  onChangeOffset,
  metric,
  onChangeMetric,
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

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Corridor Weather Forecast Explorer (0–48 Hours)
            </h3>
            <span className="rounded-full border border-teal-500/40 bg-teal-500/15 px-2.5 py-0.5 text-xs font-bold text-teal-300">
              +{offsetHours}h from departure
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Forecast window: <span className="text-slate-200">{formattedTime.local}</span> ({formattedTime.utc})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {METRICS.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMetric(m.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  metric === m.id
                    ? 'border-teal-500 bg-teal-500/20 text-teal-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Slider & Playback Controls */}
      <div className="mt-4 flex items-center gap-3">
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

        <div className="flex-1">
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
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-teal-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>+0h</span>
            <span>+12h</span>
            <span>+24h</span>
            <span>+36h</span>
            <span>+48h</span>
          </div>
        </div>
      </div>

      {/* Transparency & Separation Notice */}
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-400">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
          <span>
            This slider explores corridor forecasts ({timeline.interpolation_method}). Official route
            ranking stays locked to each checkpoint&apos;s estimated truck arrival time.
          </span>
        </div>
        {missingPoints > 0 && (
          <span className="font-medium text-amber-300">
            {missingPoints} corridor sample(s) unavailable at +{offsetHours}h
          </span>
        )}
      </div>
    </div>
  );
}
