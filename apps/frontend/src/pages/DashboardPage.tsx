import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, CloudLightning, Compass, ShieldAlert } from 'lucide-react';
import { analyzeRoutes } from '../api/client';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { RouteSearchForm } from '../features/route-search/RouteSearchForm';
import { RecommendationBanner } from '../features/recommendations/RecommendationBanner';
import { RouteComparisonCards } from '../features/route-results/RouteComparisonCards';
import { RouteMap } from '../features/map/RouteMap';
import { WeatherDetailsPanel } from '../features/map/WeatherDetailsPanel';
import { ForecastSliderPanel } from '../features/weather/ForecastSliderPanel';
import { LiveWeatherDashboard } from '../features/weather/LiveWeatherDashboard';
import { RouteDetailsPanel } from '../features/route-results/RouteDetailsPanel';
import type {
  HeatmapMetric,
  MapSelection,
  RouteAnalyzePayload,
  RouteAnalyzeResponse,
  WeatherCheckpoint,
} from '../types/routing';
import { getAvailableWeatherLayers } from '../utils/weatherLayers';

export function DashboardPage() {
  const [analysis, setAnalysis] = useState<RouteAnalyzeResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [forecastOffsetHours, setForecastOffsetHours] = useState<number>(0);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>('risk');
  const [highlightedCheckpointId, setHighlightedCheckpointId] = useState<number | null>(null);
  const [mapSelection, setMapSelection] = useState<MapSelection | null>(null);
  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
    name?: string;
  } | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: RouteAnalyzePayload) => analyzeRoutes(payload),
    onSuccess: (data) => {
      setAnalysis(data);
      setSelectedRouteId(
        data.recommendation?.recommended_route_id || data.routes[0]?.id || '',
      );
      setForecastOffsetHours(0);
      setHighlightedCheckpointId(null);
      setMapSelection(null);
    },
  });

  useEffect(() => {
    setHighlightedCheckpointId(null);
    setMapSelection(null);
  }, [selectedRouteId]);

  const availableLayers = useMemo(
    () => getAvailableWeatherLayers(analysis?.corridor_forecast ?? null),
    [analysis?.corridor_forecast],
  );

  useEffect(() => {
    if (availableLayers.length > 0 && !availableLayers.includes(heatmapMetric)) {
      setHeatmapMetric(availableLayers[0]);
    }
  }, [availableLayers, heatmapMetric]);

  const selectedRoute =
    analysis?.routes.find((r) => r.id === selectedRouteId) || analysis?.routes[0] || null;

  const handleSelectCheckpoint = (cp: WeatherCheckpoint) => {
    setHighlightedCheckpointId(cp.id);
    if (selectedRoute) {
      setMapSelection({ kind: 'checkpoint', checkpoint: cp, routeId: selectedRoute.id });
    }
  };

  const handleSelectCheckpointById = (cpId: number) => {
    setHighlightedCheckpointId(cpId);
    const cp = selectedRoute?.checkpoints.find((c) => c.id === cpId);
    if (cp && selectedRoute) {
      setMapSelection({ kind: 'checkpoint', checkpoint: cp, routeId: selectedRoute.id });
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <LiveWeatherDashboard onActiveLocationChange={setUserLocation} />

        <RouteSearchForm
          onSubmit={(payload) => mutation.mutate(payload)}
          isLoading={mutation.isPending}
        />

        {mutation.isError && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-red-500/50 bg-red-950/40 p-4 text-sm text-red-200"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div>
              <div className="font-bold">Unable to analyze routes</div>
              <p className="mt-0.5 text-xs text-red-300">
                {mutation.error instanceof Error
                  ? mutation.error.message
                  : 'An unexpected error occurred while fetching routes and weather.'}
              </p>
            </div>
          </div>
        )}

        {mutation.isPending && (
          <div className="space-y-4">
            <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div className="space-y-3 xl:col-span-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-36 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70"
                  />
                ))}
              </div>
              <div className="h-[520px] animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70 xl:col-span-6" />
              <div className="h-[520px] animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70 xl:col-span-3" />
            </div>
          </div>
        )}

        {!mutation.isPending && !analysis && (
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center md:grid-cols-3 md:text-left">
            <div className="space-y-2">
              <Compass className="mx-auto h-6 w-6 text-teal-400 md:mx-0" />
              <h3 className="text-sm font-bold text-slate-200">Up to 3 Alternative Routes</h3>
              <p className="text-xs text-slate-400">
                Compares alternative driving corridors with checkpoint sampling every 10, 25, or 50 miles.
              </p>
            </div>
            <div className="space-y-2">
              <CloudLightning className="mx-auto h-6 w-6 text-amber-400 md:mx-0" />
              <h3 className="text-sm font-bold text-slate-200">ETA-Matched Weather Forecasts</h3>
              <p className="text-xs text-slate-400">
                Evaluates wind, rain, and snowfall at the truck&apos;s estimated arrival time for every checkpoint.
              </p>
            </div>
            <div className="space-y-2">
              <ShieldAlert className="mx-auto h-6 w-6 text-rose-400 md:mx-0" />
              <h3 className="text-sm font-bold text-slate-200">Cargo Weight Escalation</h3>
              <p className="text-xs text-slate-400">
                Applies strict heavy-load wind rules (&gt;30,000 lb &amp; &gt;40,000 lb) and ranks safest corridors first.
              </p>
            </div>
          </div>
        )}

        {!mutation.isPending && analysis && (
          <div className="space-y-5">
            {analysis.recommendation && (
              <RecommendationBanner
                recommendation={analysis.recommendation}
                availabilityNote={analysis.availability_note}
              />
            )}

            {/* Map-Centric Logistics Workspace: Left Routes | Center Interactive Map | Right Contextual Weather Panel */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:items-stretch">
              <div className="xl:col-span-3">
                <RouteComparisonCards
                  routes={analysis.routes}
                  selectedRouteId={selectedRoute?.id || ''}
                  onSelectRoute={setSelectedRouteId}
                  layout="sidebar"
                />
              </div>

              <div className="xl:col-span-6">
                <RouteMap
                  origin={analysis.request.origin}
                  destination={analysis.request.destination}
                  routes={analysis.routes}
                  selectedRouteId={selectedRoute?.id || ''}
                  loadWeightLb={analysis.request.load_weight_lb}
                  onSelectRoute={setSelectedRouteId}
                  corridorTimeline={analysis.corridor_forecast}
                  forecastOffsetHours={forecastOffsetHours}
                  heatmapMetric={heatmapMetric}
                  availableLayers={availableLayers}
                  onChangeMetric={setHeatmapMetric}
                  highlightedCheckpointId={highlightedCheckpointId}
                  onSelectCheckpoint={handleSelectCheckpoint}
                  selection={mapSelection}
                  onSelectRegion={(region) =>
                    setMapSelection({ kind: 'heatmap', region })
                  }
                  onSelectSegment={(segment) =>
                    setMapSelection({ kind: 'segment', segment })
                  }
                  userLocation={userLocation}
                />
              </div>

              <div className="xl:col-span-3">
                <WeatherDetailsPanel
                  selectedRoute={selectedRoute}
                  loadWeightLb={analysis.request.load_weight_lb}
                  selection={mapSelection}
                  corridorTimeline={analysis.corridor_forecast}
                  forecastOffsetHours={forecastOffsetHours}
                  heatmapMetric={heatmapMetric}
                  weatherProvider={analysis.providers.weather}
                  onClearSelection={() => {
                    setHighlightedCheckpointId(null);
                    setMapSelection(null);
                  }}
                  onSelectCheckpoint={handleSelectCheckpoint}
                />
              </div>
            </div>

            <ForecastSliderPanel
              timeline={analysis.corridor_forecast}
              offsetHours={forecastOffsetHours}
              onChangeOffset={setForecastOffsetHours}
              metric={heatmapMetric}
              onChangeMetric={setHeatmapMetric}
              availableLayers={availableLayers}
            />

            {selectedRoute && (
              <RouteDetailsPanel
                route={selectedRoute}
                loadWeightLb={analysis.request.load_weight_lb}
                highlightedCheckpointId={highlightedCheckpointId}
                onSelectCheckpoint={handleSelectCheckpointById}
              />
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
