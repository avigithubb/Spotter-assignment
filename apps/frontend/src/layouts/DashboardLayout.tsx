import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Shield, Truck } from 'lucide-react';
import { fetchHealth } from '../api/client';

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { data: health, isError } = useQuery({
    queryKey: ['api-health'],
    queryFn: fetchHealth,
    refetchInterval: 60000,
    retry: 1,
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/15 ring-1 ring-teal-500/40">
              <Truck className="h-5 w-5 text-teal-400" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                Spotter RouteGuard
              </h1>
              <p className="text-[11px] text-slate-400">
                Weather-Aware Freight &amp; Load Risk Navigation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="hidden items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-slate-300 sm:flex">
              <Shield className="h-3.5 w-3.5 text-teal-400" />
              <span>DOT Load-Wind Rules Active</span>
            </div>
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
                isError
                  ? 'border-red-500/40 bg-red-500/10 text-red-300'
                  : health?.status === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>
                {isError
                  ? 'API Offline'
                  : health?.status === 'ok'
                  ? `API Live (${health.providers.routing.toUpperCase()} + Open-Meteo)`
                  : 'Connecting...'}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
