import { Compass, Layers, MapPin, ShieldAlert, SlidersHorizontal, X } from 'lucide-react';

interface MapHelpDialogProps {
  open: boolean;
  onClose: () => void;
}

export function MapHelpDialog({ open, onClose }: MapHelpDialogProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-help-title"
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 id="map-help-title" className="text-base font-bold text-white">
              How to Read This Weather Routing Map
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Quick guide for drivers and dispatchers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map guide"
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-300">
          <div className="flex items-start gap-3">
            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
            <div>
              <div className="font-bold text-slate-100">1. Corridor Heatmap Colors</div>
              <p className="mt-0.5 text-slate-400">
                The shaded corridor visualizes weather conditions along all route options using Open-Meteo forecast data. Click anywhere inside the shaded corridor to inspect the estimated weather value and unit at that spot.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <div className="font-bold text-slate-100">
                2. Weather Intensity vs. Truck Driving Risk
              </div>
              <p className="mt-0.5 text-slate-400">
                <strong>Weather intensity layers</strong> (Precipitation, Rainfall, Snowfall, Wind Speed, Temperature) show raw meteorological levels in blues, cyans, purples, or thermal colors.{' '}
                <strong>Truck Driving Risk</strong> uses safety colors (Green = Low, Yellow = Moderate, Orange = High, Red = Severe, Dark Crimson = No Travel) and incorporates heavy cargo load rules (&gt;30,000 lb at 45–54 mph winds → No Travel; &gt;40,000 lb at 35–44 mph winds → Severe).
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="font-bold text-slate-100">3. Checkpoint Markers (Truck ETA)</div>
              <p className="mt-0.5 text-slate-400">
                Each circle along the selected route is a sampled checkpoint evaluated at the truck&apos;s <strong>estimated arrival time (ETA)</strong>. Click any checkpoint pin to see exact arrival weather, load-rule escalations, and driving guidance.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Compass className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <div>
              <div className="font-bold text-slate-100">4. Route Lines</div>
              <p className="mt-0.5 text-slate-400">
                The currently selected route is drawn as a bright solid line (Teal/Sky/Violet by option). Alternative routes appear thinner and dashed so you can compare corridors cleanly. Click a route line to inspect a segment.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <div className="font-bold text-slate-100">5. 0–48 Hour Forecast Timeline</div>
              <p className="mt-0.5 text-slate-400">
                Scrubbing or playing the timeline previews how storms move over the next 48 hours. Official route recommendations remain anchored to each checkpoint&apos;s actual arrival time.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-teal-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
