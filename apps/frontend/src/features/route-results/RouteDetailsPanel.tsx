import { useState } from 'react';
import { ChevronDown, ChevronUp, ListOrdered, ShieldCheck, Wind } from 'lucide-react';
import type { RouteOption } from '../../types/routing';
import { RISK_COLORS, formatDuration, formatUtcAndLocal } from '../../utils/risk';

interface RouteDetailsPanelProps {
  route: RouteOption;
  loadWeightLb: number;
  highlightedCheckpointId: number | null;
  onSelectCheckpoint: (checkpointId: number) => void;
}

export function RouteDetailsPanel({
  route,
  loadWeightLb,
  highlightedCheckpointId,
  onSelectCheckpoint,
}: RouteDetailsPanelProps) {
  const [showSteps, setShowSteps] = useState(false);
  const s = route.risk_summary;
  const totalDist = Math.max(s.total_distance_miles, 0.1);

  const segments = [
    { label: 'Low', miles: s.exposure_miles.low, count: s.counts.low, color: '#22c55e' },
    { label: 'Moderate', miles: s.exposure_miles.moderate, count: s.counts.moderate, color: '#eab308' },
    { label: 'High', miles: s.exposure_miles.high, count: s.counts.high, color: '#f97316' },
    { label: 'Severe', miles: s.exposure_miles.severe, count: s.counts.severe, color: '#ef4444' },
    { label: 'No Travel', miles: s.exposure_miles.no_travel, count: s.counts.no_travel, color: '#881337' },
  ];

  return (
    <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-base font-bold text-slate-100">{route.name} — Detailed Breakdown</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            {route.total_distance_miles.toFixed(1)} mi · {formatDuration(route.duration_minutes)} ·{' '}
            {route.checkpoints.length} checkpoints · Cargo: {loadWeightLb.toLocaleString()} lb
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-[11px] text-slate-400">
          {route.eta_method_note}
        </div>
      </div>

      {/* Segment-Mileage Exposure Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
          <span>Segment-Distance Risk Distribution (miles)</span>
          <span className="text-slate-400">Weighted Avg Risk: {s.average_risk?.toFixed(2) ?? 'N/A'} / 5.0</span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
          {segments.map((seg) => {
            const pct = (seg.miles / totalDist) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={seg.label}
                style={{ width: `${pct}%`, backgroundColor: seg.color }}
                title={`${seg.label}: ${seg.miles.toFixed(1)} mi (${seg.count} checkpoints)`}
              />
            );
          })}
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-slate-300">
          {segments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
              <span className="font-medium">{seg.label}:</span>
              <span className="text-slate-400">
                {seg.miles.toFixed(1)} mi ({seg.count} cp)
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Checkpoint Timeline Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="min-w-full divide-y divide-slate-800 text-left text-xs">
          <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-3 py-2.5">Mile</th>
              <th className="px-3 py-2.5">Seg Mi</th>
              <th className="px-3 py-2.5">Truck ETA</th>
              <th className="px-3 py-2.5">Wind</th>
              <th className="px-3 py-2.5">Rain</th>
              <th className="px-3 py-2.5">Snow</th>
              <th className="px-3 py-2.5">Final Risk</th>
              <th className="px-3 py-2.5">Load Rules</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 bg-slate-900/40">
            {route.checkpoints.map((cp) => {
              const badge = RISK_COLORS[cp.final_risk] || RISK_COLORS.Unknown;
              const eta = formatUtcAndLocal(cp.estimated_arrival_utc);
              const isHighlighted = cp.id === highlightedCheckpointId;

              return (
                <tr
                  key={cp.id}
                  onClick={() => onSelectCheckpoint(cp.id)}
                  className={`cursor-pointer transition ${
                    isHighlighted ? 'bg-teal-500/15' : 'hover:bg-slate-800/60'
                  }`}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-semibold text-slate-100">
                    {cp.distance_miles.toFixed(1)} mi
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-400">
                    {cp.segment_miles.toFixed(1)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-300">
                    <div>{eta.local}</div>
                    <div className="text-[10px] text-slate-500">{eta.utc}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-200">
                    {cp.wind_mph !== null ? (
                      <span>
                        {cp.wind_mph.toFixed(1)} mph{' '}
                        <span className="text-[10px] text-slate-400">({cp.wind_risk})</span>
                      </span>
                    ) : (
                      <span className="text-amber-400">N/A</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-200">
                    {cp.rain_in_hr !== null ? (
                      <span>
                        {cp.rain_in_hr.toFixed(2)} in/h{' '}
                        <span className="text-[10px] text-slate-400">({cp.rain_risk})</span>
                      </span>
                    ) : (
                      <span className="text-amber-400">N/A</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-200">
                    {cp.snow_in_hr !== null ? (
                      <span>
                        {cp.snow_in_hr.toFixed(2)} in/h{' '}
                        <span className="text-[10px] text-slate-400">({cp.snow_risk})</span>
                      </span>
                    ) : (
                      <span className="text-amber-400">N/A</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
                    >
                      {cp.final_risk}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-300">
                    {cp.applied_load_rules.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-300">
                        <Wind className="h-3 w-3 shrink-0" />
                        {cp.applied_load_rules.map((r) => r.resulting_risk).join(', ')}
                      </span>
                    ) : cp.weather_available ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <ShieldCheck className="h-3 w-3" />
                        None
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-300">
                        {cp.weather_unavailable_reason || 'Unavailable'}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Turn-by-turn directions */}
      {route.steps.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60">
          <button
            type="button"
            onClick={() => setShowSteps((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <span className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-teal-400" />
              Turn-by-Turn Directions ({route.steps.length} maneuvers)
            </span>
            {showSteps ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showSteps && (
            <ol className="max-h-60 divide-y divide-slate-800/70 overflow-auto border-t border-slate-800 px-4 py-2 text-xs text-slate-300">
              {route.steps.map((st, idx) => (
                <li key={idx} className="flex items-center justify-between gap-4 py-1.5">
                  <span>
                    <span className="mr-2 font-mono text-slate-500">{idx + 1}.</span>
                    {st.instruction}
                  </span>
                  <span className="shrink-0 text-slate-400">
                    {st.distance_miles.toFixed(1)} mi ({st.duration_minutes.toFixed(0)}m)
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
