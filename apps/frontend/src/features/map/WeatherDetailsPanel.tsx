import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudRain,
  CloudSnow,
  Compass,
  Droplets,
  Info,
  MapPin,
  Route as RouteIcon,
  ShieldAlert,
  Thermometer,
  Wind,
} from 'lucide-react';
import type {
  CorridorForecastTimeline,
  HeatmapMetric,
  MapSelection,
  RouteOption,
  WeatherCheckpoint,
} from '../../types/routing';
import { RISK_COLORS, formatUtcAndLocal } from '../../utils/risk';
import {
  WEATHER_LAYER_META,
  explainCheckpointRisk,
  sampleCorridorAtLatLon,
} from '../../utils/weatherLayers';

interface WeatherDetailsPanelProps {
  selectedRoute: RouteOption | null;
  loadWeightLb: number;
  selection: MapSelection | null;
  corridorTimeline: CorridorForecastTimeline | null;
  forecastOffsetHours: number;
  heatmapMetric: HeatmapMetric;
  weatherProvider: string;
  onClearSelection: () => void;
  onSelectCheckpoint: (cp: WeatherCheckpoint) => void;
}

export function WeatherDetailsPanel({
  selectedRoute,
  loadWeightLb,
  selection,
  corridorTimeline,
  forecastOffsetHours,
  heatmapMetric,
  weatherProvider,
  onClearSelection,
  onSelectCheckpoint,
}: WeatherDetailsPanelProps) {
  const [showExtraDetails, setShowExtraDetails] = useState(false);

  // Default contextual target when user hasn't clicked a specific pin/region/segment yet:
  // inspect the highest-risk checkpoint on the selected route (or first checkpoint).
  const fallbackCheckpoint: WeatherCheckpoint | null = (() => {
    if (!selectedRoute || selectedRoute.checkpoints.length === 0) return null;
    const rank: Record<string, number> = {
      'No Travel': 5,
      Severe: 4,
      High: 3,
      Moderate: 2,
      Low: 1,
      Unknown: 0,
    };
    return selectedRoute.checkpoints.reduce((best, cur) =>
      (rank[cur.final_risk] ?? 0) > (rank[best.final_risk] ?? 0) ? cur : best,
    );
  })();

  const activeCheckpoint =
    selection?.kind === 'checkpoint'
      ? selection.checkpoint
      : selection === null
      ? fallbackCheckpoint
      : null;

  // Render Heatmap Region Inspection
  if (selection?.kind === 'heatmap') {
    const { region } = selection;
    const meta = WEATHER_LAYER_META[region.metric];
    const timeFmt = formatUtcAndLocal(region.timestampUtc);
    const riskBadge = RISK_COLORS[region.nearbyConditions.riskLabel] || RISK_COLORS.Unknown;

    return (
      <aside
        aria-label="Contextual weather information panel"
        className="flex h-full flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-xs shadow-xl"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                Corridor Heatmap Region
              </span>
              <h3 className="mt-1.5 text-sm font-bold text-white">{region.bandLabel}</h3>
              <p className="font-mono text-[11px] text-slate-400">
                {region.lat.toFixed(3)}, {region.lon.toFixed(3)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearSelection}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-medium text-slate-300 hover:text-white"
            >
              Back to Route
            </button>
          </div>

          {/* Weather at selected location */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Weather at Selected Region
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-300">{meta.label}</span>
                <span className="text-base font-extrabold text-teal-300">
                  {region.estimatedValue !== null
                    ? `${region.estimatedValue} ${region.unit}`
                    : 'Unavailable'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                {region.explanation}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                <div className="text-[10px] text-slate-400">Nearest Node Wind</div>
                <div className="mt-0.5 font-semibold text-slate-100">
                  {region.nearbyConditions.windMph !== null
                    ? `${region.nearbyConditions.windMph} mph`
                    : '—'}
                  {region.nearbyConditions.windDirectionCardinal
                    ? ` ${region.nearbyConditions.windDirectionCardinal}`
                    : ''}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                <div className="text-[10px] text-slate-400">Rain / Snow</div>
                <div className="mt-0.5 font-semibold text-slate-100">
                  {region.nearbyConditions.rainInHr !== null
                    ? `${region.nearbyConditions.rainInHr} in/h`
                    : '—'}{' '}
                  /{' '}
                  {region.nearbyConditions.snowInHr !== null
                    ? `${region.nearbyConditions.snowInHr} in/h`
                    : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Driving conditions */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Regional Driving Risk
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <span className="text-slate-300">Nearest Corridor Risk</span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${riskBadge.bg} ${riskBadge.text} ${riskBadge.border}`}
              >
                {region.nearbyConditions.riskLabel}
              </span>
            </div>
          </div>

          {/* Forecast information */}
          <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-300">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Forecast Information
            </div>
            <div>
              <span className="text-slate-400">Timeline Offset:</span> +{region.offsetHours}h
            </div>
            <div>
              <span className="text-slate-400">Forecast Time:</span> {timeFmt.local} ({timeFmt.utc})
            </div>
            <div>
              <span className="text-slate-400">Data Type:</span> Interpolated IDW Regional Estimate ({weatherProvider.toUpperCase()})
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // Render Route Segment Inspection
  if (selection?.kind === 'segment') {
    const { segment } = selection;
    const badge = RISK_COLORS[segment.segmentRisk] || RISK_COLORS.Unknown;
    const startEta = formatUtcAndLocal(segment.startCheckpoint.estimated_arrival_utc);
    const endEta = formatUtcAndLocal(segment.endCheckpoint.estimated_arrival_utc);

    return (
      <aside
        aria-label="Contextual weather information panel"
        className="flex h-full flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-xs shadow-xl"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-teal-300">
                <RouteIcon className="h-3 w-3" />
                Route Segment
              </span>
              <h3 className="mt-1.5 text-sm font-bold text-white">
                Miles {segment.startDistanceMiles.toFixed(1)} – {segment.endDistanceMiles.toFixed(1)}
              </h3>
              <p className="text-[11px] text-slate-400">{segment.routeName}</p>
            </div>
            <button
              type="button"
              onClick={onClearSelection}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-medium text-slate-300 hover:text-white"
            >
              Reset
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Segment Peak Conditions
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-center">
                <div className="text-[10px] text-slate-400">Max Wind</div>
                <div className="mt-0.5 font-bold text-slate-100">
                  {segment.maxWindMph !== null ? `${segment.maxWindMph.toFixed(1)} mph` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-center">
                <div className="text-[10px] text-slate-400">Max Rain</div>
                <div className="mt-0.5 font-bold text-slate-100">
                  {segment.maxRainInHr !== null ? `${segment.maxRainInHr.toFixed(2)} in/h` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-center">
                <div className="text-[10px] text-slate-400">Max Snow</div>
                <div className="mt-0.5 font-bold text-slate-100">
                  {segment.maxSnowInHr !== null ? `${segment.maxSnowInHr.toFixed(2)} in/h` : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Driving Conditions
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <span className="text-slate-300">Segment Risk Level</span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
              >
                {segment.segmentRisk}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Bounding Checkpoints &amp; ETA Window
            </div>
            <div className="space-y-1.5">
              {[
                { label: 'Start Pin', cp: segment.startCheckpoint, eta: startEta },
                { label: 'End Pin', cp: segment.endCheckpoint, eta: endEta },
              ].map((item) => (
                <button
                  key={`${item.label}-${item.cp.id}`}
                  type="button"
                  onClick={() => onSelectCheckpoint(item.cp)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-left transition hover:border-teal-500/50"
                >
                  <div>
                    <div className="font-semibold text-slate-100">
                      {item.label}: Mile {item.cp.distance_miles.toFixed(1)}
                    </div>
                    <div className="text-[10px] text-slate-400">ETA {item.eta.local}</div>
                  </div>
                  <span className="text-[11px] font-bold text-teal-300">
                    {item.cp.final_risk} →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // Render Checkpoint Inspection (explicit click or default peak checkpoint on selected route)
  if (!activeCheckpoint) {
    return (
      <aside
        aria-label="Contextual weather information panel"
        className="flex h-full items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-6 text-center text-xs text-slate-400"
      >
        Select a checkpoint marker, route segment, or corridor heatmap area to inspect detailed weather and driving conditions.
      </aside>
    );
  }

  const cp = activeCheckpoint;
  const badge = RISK_COLORS[cp.final_risk] || RISK_COLORS.Unknown;
  const eta = formatUtcAndLocal(cp.estimated_arrival_utc);
  const forecastTime = formatUtcAndLocal(cp.forecast_timestamp_utc);
  const explanation = explainCheckpointRisk(cp, loadWeightLb);

  const timelinePreview = sampleCorridorAtLatLon(
    corridorTimeline,
    forecastOffsetHours,
    heatmapMetric,
    cp.latitude,
    cp.longitude,
  );

  const isDefaultFocus = selection === null;

  return (
    <aside
      aria-label="Contextual weather information panel"
      className="flex h-full flex-col justify-between space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-xs shadow-xl"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-bold uppercase text-teal-300">
              <MapPin className="h-3 w-3" />
              {isDefaultFocus ? 'Key Checkpoint Focus' : 'Selected Checkpoint'}
            </span>
            <h3 className="mt-1.5 text-sm font-bold text-white">
              Mile {cp.distance_miles.toFixed(1)} Checkpoint
            </h3>
            <p className="font-mono text-[11px] text-slate-400">
              {cp.latitude.toFixed(4)}, {cp.longitude.toFixed(4)}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
          >
            {cp.final_risk}
          </span>
        </div>

        {/* Group 1: Weather at selected location */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Weather at Selected Location
            </span>
            <span className="text-[11px] font-medium text-slate-300">
              {cp.weather_condition || (cp.weather_available ? 'Forecast Data' : 'Unavailable')}
            </span>
          </div>

          {cp.weather_available ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <Wind className="h-3 w-3 text-teal-400" />
                    Wind Speed
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {cp.wind_mph !== null ? `${cp.wind_mph.toFixed(1)} mph` : 'Unavailable'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {cp.wind_direction_cardinal
                      ? `Dir: ${cp.wind_direction_cardinal} (${cp.wind_direction_deg ?? '—'}°)`
                      : `Wind Risk: ${cp.wind_risk ?? '—'}`}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <Thermometer className="h-3 w-3 text-amber-400" />
                    Temperature
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {cp.temperature_f !== null && cp.temperature_f !== undefined
                      ? `${cp.temperature_f.toFixed(1)} °F`
                      : 'Unavailable'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {cp.temperature_c !== null && cp.temperature_c !== undefined
                      ? `${cp.temperature_c.toFixed(1)} °C`
                      : 'Temp not in payload'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <CloudRain className="h-3 w-3 text-sky-400" />
                    Rainfall / Precip
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {cp.rain_in_hr !== null ? `${cp.rain_in_hr.toFixed(2)} in/h` : 'Unavailable'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {cp.precipitation_in_hr !== null && cp.precipitation_in_hr !== undefined
                      ? `Total precip: ${cp.precipitation_in_hr.toFixed(2)} in/h`
                      : `Rain Risk: ${cp.rain_risk ?? '—'}`}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <CloudSnow className="h-3 w-3 text-indigo-300" />
                    Snowfall
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {cp.snow_in_hr !== null ? `${cp.snow_in_hr.toFixed(2)} in/h` : 'Unavailable'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Snow Risk: {cp.snow_risk ?? '—'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowExtraDetails((v) => !v)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
              >
                <span>More Atmospheric Details (Gusts, Humidity)</span>
                {showExtraDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showExtraDetails && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-2.5 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Compass className="h-3.5 w-3.5 text-slate-400" />
                    Gusts:{' '}
                    <strong className="text-slate-100">
                      {cp.wind_gusts_mph !== null && cp.wind_gusts_mph !== undefined
                        ? `${cp.wind_gusts_mph.toFixed(1)} mph`
                        : 'N/A'}
                    </strong>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Droplets className="h-3.5 w-3.5 text-slate-400" />
                    Humidity:{' '}
                    <strong className="text-slate-100">
                      {cp.relative_humidity_pct !== null &&
                      cp.relative_humidity_pct !== undefined
                        ? `${cp.relative_humidity_pct}%`
                        : 'N/A'}
                    </strong>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{explanation.summary}</span>
            </div>
          )}
        </div>

        {/* Group 2: Driving conditions */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Driving Conditions &amp; Load Impact
          </div>
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400">Primary Factor:</span>
              <span className="font-semibold text-slate-100">{explanation.primaryFactor}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-200">{explanation.summary}</p>
            <div className="flex items-start gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-[11px] text-slate-300">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
              <span>{explanation.recommendation}</span>
            </div>

            {cp.applied_load_rules.length > 0 && (
              <div className="space-y-1 rounded-lg border border-rose-500/40 bg-rose-950/40 p-2 text-[11px] text-rose-200">
                <div className="font-bold text-rose-300">
                  Load Restriction Triggered ({loadWeightLb.toLocaleString()} lb)
                </div>
                {cp.applied_load_rules.map((r) => (
                  <div key={r.code}>{r.description}</div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Group 3: Forecast information */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-[11px]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Forecast Timing &amp; Source
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Clock className="h-3.5 w-3.5 text-teal-400" />
            <span>
              <strong>Truck ETA:</strong> {eta.local} ({eta.utc})
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Cloud className="h-3.5 w-3.5 text-sky-400" />
            <span>
              <strong>ETA Forecast Slot:</strong> {forecastTime.utc}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-400">
            <Info className="h-3.5 w-3.5 text-slate-500" />
            <span>
              Source: {weatherProvider.toUpperCase()} · ETA-Matched Model Forecast
            </span>
          </div>

          {timelinePreview && forecastOffsetHours > 0 && (
            <div className="mt-1 rounded-lg border border-teal-500/30 bg-teal-950/30 p-2 text-[11px] text-teal-200">
              <strong>Timeline Preview (+{forecastOffsetHours}h):</strong>{' '}
              {timelinePreview.estimatedValue !== null
                ? `${WEATHER_LAYER_META[heatmapMetric].shortLabel} is ~${timelinePreview.estimatedValue} ${timelinePreview.unit} (${timelinePreview.bandLabel})`
                : 'No timeline data at this offset'}{' '}
              at {formatUtcAndLocal(timelinePreview.timestampUtc).local}. (Does not replace Truck ETA risk.)
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
