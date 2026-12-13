import { AlertOctagon, AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { RouteRecommendation } from '../../types/routing';

interface RecommendationBannerProps {
  recommendation: RouteRecommendation;
  availabilityNote?: string;
}

export function RecommendationBanner({
  recommendation,
  availabilityNote,
}: RecommendationBannerProps) {
  const isUnsafe = recommendation.safety_status === 'least_risk_unsafe';
  const isCaution = recommendation.safety_status === 'caution_severe';

  const containerStyle = isUnsafe
    ? 'border-rose-500/60 bg-rose-950/50 text-rose-100'
    : isCaution
    ? 'border-amber-500/50 bg-amber-950/35 text-amber-100'
    : 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100';

  const Icon = isUnsafe ? AlertOctagon : isCaution ? ShieldAlert : CheckCircle2;
  const iconColor = isUnsafe
    ? 'text-rose-400'
    : isCaution
    ? 'text-amber-400'
    : 'text-emerald-400';

  return (
    <div className="space-y-3">
      <div className={`rounded-2xl border p-4 shadow-lg ${containerStyle}`}>
        <div className="flex items-start gap-3">
          <Icon className={`mt-0.5 h-6 w-6 shrink-0 ${iconColor}`} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider opacity-80">
                {isUnsafe ? 'Least-Risk Warning' : 'Recommendation Engine'}
              </span>
              <span className="rounded-full border border-current/25 px-2 py-0.5 text-[10px] font-semibold uppercase">
                Priority: Severe mi → High mi → Avg Risk → Time
              </span>
            </div>
            <h2 className="text-lg font-bold leading-snug">{recommendation.headline}</h2>
            <p className="text-sm leading-relaxed opacity-90">{recommendation.rationale}</p>
          </div>
        </div>
      </div>

      {recommendation.warnings.length > 0 && (
        <div className="space-y-2">
          {recommendation.warnings.map((warn, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-2.5 text-xs font-medium text-rose-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {availabilityNote && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-xs text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <span>{availabilityNote}</span>
        </div>
      )}
    </div>
  );
}
