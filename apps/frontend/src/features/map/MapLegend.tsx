import { HelpCircle, Info } from 'lucide-react';
import type { HeatmapMetric } from '../../types/routing';
import { formatUtcAndLocal } from '../../utils/risk';
import { WEATHER_LAYER_META } from '../../utils/weatherLayers';

interface MapLegendProps {
  metric: HeatmapMetric;
  heatmapVisible: boolean;
  forecastTimestampUtc: string | null;
  offsetHours: number;
  onOpenHelp: () => void;
}

export function MapLegend({
  metric,
  heatmapVisible,
  forecastTimestampUtc,
  offsetHours,
  onOpenHelp,
}: MapLegendProps) {
  const meta = WEATHER_LAYER_META[metric];
  const timeFmt = formatUtcAndLocal(forecastTimestampUtc);

  return (
    <aside
      aria-label="Map weather legend"
      className="pointer-events-auto w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/90 bg-slate-950/92 p-3 text-xs text-slate-200 shadow-2xl backdrop-blur"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-white">{meta.label}</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
              {meta.unit}
            </span>
          </div>
          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal-300">
            {meta.kindLabel}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 transition hover:border-teal-500/60 hover:text-teal-200"
          aria-label="How to read this map"
        >
          <HelpCircle className="h-3 w-3 text-teal-400" />
          Guide
        </button>
      </div>

      <p className="mt-2 text-[11px] leading-snug text-slate-400">{meta.description}</p>

      <div className="mt-2.5 space-y-1.5">
        {meta.bands.map((band) => (
          <div key={band.label} className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span
                className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-white/25 text-[9px] font-extrabold text-slate-950"
                style={{ backgroundColor: band.color }}
              >
                {band.symbol ?? ''}
              </span>
              <span className="font-semibold text-slate-100">{band.label}</span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">{band.range}</span>
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5 text-[10px] text-slate-300">
        <Info className="mt-0.5 h-3 w-3 shrink-0 text-teal-400" />
        <div>
          {heatmapVisible ? (
            <span>
              <strong>Heatmap:</strong> Forecast +{offsetHours}h ({timeFmt.local}) · Click map corridor for regional estimate.
            </span>
          ) : (
            <span>Heatmap overlay hidden. Checkpoint pins still show ETA-matched risk.</span>
          )}
        </div>
      </div>
    </aside>
  );
}
