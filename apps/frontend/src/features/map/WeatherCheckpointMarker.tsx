import { CircleMarker, Popup } from 'react-leaflet';
import type { WeatherCheckpoint } from '../../types/routing';
import { RISK_COLORS, formatUtcAndLocal } from '../../utils/risk';
import { explainCheckpointRisk } from '../../utils/weatherLayers';

interface WeatherCheckpointMarkerProps {
  checkpoint: WeatherCheckpoint;
  loadWeightLb: number;
  isHighlighted: boolean;
  onSelect: (cp: WeatherCheckpoint) => void;
}

export function declutterCheckpoints(
  checkpoints: WeatherCheckpoint[],
  zoom: number,
  highlightedId: number | null,
): { visible: WeatherCheckpoint[]; hiddenCount: number } {
  if (zoom >= 6 || checkpoints.length <= 16) {
    return { visible: checkpoints, hiddenCount: 0 };
  }

  const stride = zoom <= 4 ? 3 : 2;
  const visible: WeatherCheckpoint[] = [];
  for (let i = 0; i < checkpoints.length; i += 1) {
    const cp = checkpoints[i];
    const isEndpoint = i === 0 || i === checkpoints.length - 1;
    const isElevated =
      cp.final_risk === 'High' ||
      cp.final_risk === 'Severe' ||
      cp.final_risk === 'No Travel' ||
      cp.final_risk === 'Unknown';
    if (isEndpoint || isElevated || cp.id === highlightedId || i % stride === 0) {
      visible.push(cp);
    }
  }
  return { visible, hiddenCount: checkpoints.length - visible.length };
}

export function WeatherCheckpointMarker({
  checkpoint: cp,
  loadWeightLb,
  isHighlighted,
  onSelect,
}: WeatherCheckpointMarkerProps) {
  const eta = formatUtcAndLocal(cp.estimated_arrival_utc);
  const forecast = formatUtcAndLocal(cp.forecast_timestamp_utc);
  const badge = RISK_COLORS[cp.final_risk] || RISK_COLORS.Unknown;
  const explanation = explainCheckpointRisk(cp, loadWeightLb);

  const isCritical = cp.final_risk === 'No Travel' || cp.final_risk === 'Severe';

  return (
    <CircleMarker
      center={[cp.latitude, cp.longitude]}
      radius={isHighlighted ? 9.5 : isCritical ? 7.5 : 5.5}
      pathOptions={{
        color: isHighlighted ? '#ffffff' : '#0f172a',
        weight: isHighlighted ? 3 : 1.5,
        fillColor: badge.hex,
        fillOpacity: 0.95,
      }}
      eventHandlers={{
        click: () => onSelect(cp),
      }}
    >
      <Popup>
        <div className="min-w-[260px] space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
            <div>
              <span className="font-bold text-slate-100">
                Mile {cp.distance_miles.toFixed(1)}
              </span>
              <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                ({cp.latitude.toFixed(2)}, {cp.longitude.toFixed(2)})
              </span>
            </div>
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
            >
              {cp.final_risk}
            </span>
          </div>

          <div className="space-y-0.5 text-slate-300">
            <div>
              <span className="text-slate-400">Truck ETA:</span> {eta.local}
            </div>
            <div className="text-[11px] text-slate-400">
              Forecast slot: {forecast.utc}
            </div>
            {cp.weather_condition && (
              <div>
                <span className="text-slate-400">Condition:</span> {cp.weather_condition}
                {cp.temperature_f !== null && cp.temperature_f !== undefined
                  ? ` · ${cp.temperature_f.toFixed(0)}°F`
                  : ''}
              </div>
            )}
          </div>

          {cp.weather_available ? (
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-800/80 p-2 text-center">
              <div>
                <div className="text-[10px] text-slate-400">Wind</div>
                <div className="font-semibold text-slate-100">
                  {cp.wind_mph !== null ? `${cp.wind_mph} mph` : '—'}
                </div>
                <div className="text-[10px] text-slate-400">
                  {cp.wind_direction_cardinal || cp.wind_risk || '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Rain</div>
                <div className="font-semibold text-slate-100">
                  {cp.rain_in_hr !== null ? `${cp.rain_in_hr} in/h` : '—'}
                </div>
                <div className="text-[10px] text-slate-400">{cp.rain_risk || '—'}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Snow</div>
                <div className="font-semibold text-slate-100">
                  {cp.snow_in_hr !== null ? `${cp.snow_in_hr} in/h` : '—'}
                </div>
                <div className="text-[10px] text-slate-400">{cp.snow_risk || '—'}</div>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-amber-200">
              {cp.weather_unavailable_reason || 'Weather forecast unavailable for this timestamp.'}
            </div>
          )}

          <p className="rounded-md border border-slate-700/80 bg-slate-900/90 p-2 text-[11px] leading-snug text-slate-200">
            {explanation.summary}
          </p>

          {cp.applied_load_rules.length > 0 && (
            <div className="space-y-1 rounded-md border border-rose-500/40 bg-rose-950/50 p-2 text-[11px] text-rose-200">
              <div className="font-semibold text-rose-300">Load-Specific Escalation:</div>
              {cp.applied_load_rules.map((rule) => (
                <div key={rule.code}>{rule.description}</div>
              ))}
            </div>
          )}
        </div>
      </Popup>
    </CircleMarker>
  );
}
