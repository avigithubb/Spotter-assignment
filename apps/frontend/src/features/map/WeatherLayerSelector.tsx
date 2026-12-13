import { CloudRain, Droplets, ShieldAlert, Snowflake, Thermometer, Wind } from 'lucide-react';
import type { HeatmapMetric } from '../../types/routing';
import { WEATHER_LAYER_META } from '../../utils/weatherLayers';

interface WeatherLayerSelectorProps {
  availableLayers: HeatmapMetric[];
  activeMetric: HeatmapMetric;
  onChangeMetric: (metric: HeatmapMetric) => void;
}

const LAYER_ICONS: Record<HeatmapMetric, typeof Wind> = {
  risk: ShieldAlert,
  precipitation: Droplets,
  rain: CloudRain,
  snow: Snowflake,
  wind: Wind,
  temperature: Thermometer,
};

export function WeatherLayerSelector({
  availableLayers,
  activeMetric,
  onChangeMetric,
}: WeatherLayerSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Weather map layer selector"
      className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-700/90 bg-slate-950/90 p-1 shadow-lg backdrop-blur"
    >
      {availableLayers.map((layerId) => {
        const meta = WEATHER_LAYER_META[layerId];
        const Icon = LAYER_ICONS[layerId];
        const isActive = activeMetric === layerId;
        const isRisk = meta.kind === 'risk';

        return (
          <button
            key={layerId}
            type="button"
            onClick={() => onChangeMetric(layerId)}
            title={meta.description}
            aria-pressed={isActive}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
              isActive
                ? isRisk
                  ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/60'
                  : 'bg-teal-500/25 text-teal-200 ring-1 ring-teal-400/60'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{meta.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
