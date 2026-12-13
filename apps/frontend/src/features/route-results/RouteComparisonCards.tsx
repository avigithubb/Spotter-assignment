import { AlertOctagon, Award, Clock, Map as MapIcon, ShieldAlert } from 'lucide-react';
import type { RouteOption } from '../../types/routing';
import { RISK_COLORS, ROUTE_PALETTE, formatDuration } from '../../utils/risk';

interface RouteComparisonCardsProps {
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  layout?: 'grid' | 'sidebar';
}

export function RouteComparisonCards({
  routes,
  selectedRouteId,
  onSelectRoute,
  layout = 'grid',
}: RouteComparisonCardsProps) {
  return (
    <div
      className={
        layout === 'sidebar'
          ? 'grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-1'
          : 'grid grid-cols-1 gap-4 lg:grid-cols-3'
      }
    >
      {routes.map((route) => {
        const isSelected = route.id === selectedRouteId;
        const paletteColor = ROUTE_PALETTE[(route.route_index - 1) % ROUTE_PALETTE.length];
        const s = route.risk_summary;
        const riskStyle = RISK_COLORS[s.highest_risk] || RISK_COLORS.Unknown;

        return (
          <button
            key={route.id}
            type="button"
            onClick={() => onSelectRoute(route.id)}
            className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
              isSelected
                ? 'border-teal-400 bg-slate-900 shadow-lg shadow-teal-500/10 ring-1 ring-teal-400/40'
                : 'border-slate-800 bg-slate-900/65 hover:border-slate-700 hover:bg-slate-900'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: paletteColor }}
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Rank #{route.rank}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {route.is_recommended && !s.has_no_travel && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                      <Award className="h-3 w-3" />
                      Safest Pick
                    </span>
                  )}
                  {route.is_recommended && s.has_no_travel && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/60 bg-rose-950/70 px-2 py-0.5 text-[11px] font-bold text-rose-200">
                      <AlertOctagon className="h-3 w-3" />
                      Least-Risk (Unsafe)
                    </span>
                  )}
                  {!route.is_recommended && s.has_no_travel && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-950/60 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                      <ShieldAlert className="h-3 w-3" />
                      No Travel
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${riskStyle.bg} ${riskStyle.text} ${riskStyle.border}`}
                  >
                    Peak: {s.highest_risk}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="line-clamp-1 text-base font-bold text-slate-100">
                  {route.name}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
                  {route.summary_text}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800/90 bg-slate-950/70 p-2.5 text-center">
                <div>
                  <div className="flex items-center justify-center gap-1 text-[10px] uppercase text-slate-400">
                    <MapIcon className="h-3 w-3" />
                    Distance
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {route.total_distance_miles.toFixed(0)} mi
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-[10px] uppercase text-slate-400">
                    <Clock className="h-3 w-3" />
                    Duration
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {formatDuration(route.duration_minutes)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400">Avg Risk</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {s.average_risk !== null ? `${s.average_risk.toFixed(2)}/5` : 'N/A'}
                  </div>
                </div>
              </div>

              {/* Exposure Miles Highlight */}
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <div className="rounded-lg bg-rose-950/40 px-2 py-1 text-rose-200">
                  <span className="block text-[10px] text-rose-400">No Travel</span>
                  <span className="font-bold">{s.exposure_miles.no_travel.toFixed(1)} mi</span>
                </div>
                <div className="rounded-lg bg-red-500/10 px-2 py-1 text-red-200">
                  <span className="block text-[10px] text-red-400">Severe</span>
                  <span className="font-bold">{s.exposure_miles.severe.toFixed(1)} mi</span>
                </div>
                <div className="rounded-lg bg-orange-500/10 px-2 py-1 text-orange-200">
                  <span className="block text-[10px] text-orange-400">High</span>
                  <span className="font-bold">{s.exposure_miles.high.toFixed(1)} mi</span>
                </div>
              </div>
            </div>

            {route.warning_message && (
              <p className="mt-3 border-t border-slate-800 pt-2 text-[11px] font-medium text-rose-300">
                {route.warning_message}
              </p>
            )}
          </button>
        );
      })}
    </div>
  );
}
