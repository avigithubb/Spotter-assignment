import type { RiskLabel } from '../types/routing';

export const RISK_COLORS: Record<RiskLabel, { hex: string; bg: string; text: string; border: string }> = {
  Low: {
    hex: '#22c55e',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-500/40',
  },
  Moderate: {
    hex: '#eab308',
    bg: 'bg-amber-500/15',
    text: 'text-amber-300',
    border: 'border-amber-500/40',
  },
  High: {
    hex: '#f97316',
    bg: 'bg-orange-500/15',
    text: 'text-orange-300',
    border: 'border-orange-500/40',
  },
  Severe: {
    hex: '#ef4444',
    bg: 'bg-red-500/20',
    text: 'text-red-300',
    border: 'border-red-500/50',
  },
  'No Travel': {
    hex: '#881337',
    bg: 'bg-rose-950/80',
    text: 'text-rose-200',
    border: 'border-rose-500/70',
  },
  Unknown: {
    hex: '#64748b',
    bg: 'bg-slate-700/40',
    text: 'text-slate-300',
    border: 'border-slate-500/40',
  },
};

export const ROUTE_PALETTE = ['#14b8a6', '#38bdf8', '#a78bfa'];

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
}

export function formatUtcAndLocal(iso: string | null): { utc: string; local: string } {
  if (!iso) return { utc: 'N/A', local: 'N/A' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { utc: iso, local: iso };
  const utc =
    d.toLocaleString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }) + ' UTC';
  const local = d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return { utc, local };
}
