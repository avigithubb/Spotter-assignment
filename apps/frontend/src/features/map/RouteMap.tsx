import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Eye, EyeOff, Layers } from 'lucide-react';
import { MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type {
  CorridorForecastTimeline,
  HeatmapMetric,
  MapSelection,
  MapStyleId,
  RouteOption,
  SelectedHeatmapRegionInfo,
  SelectedSegmentInfo,
  WeatherCheckpoint,
} from '../../types/routing';
import { ROUTE_PALETTE, formatUtcAndLocal } from '../../utils/risk';
import { sampleCorridorAtLatLon } from '../../utils/weatherLayers';
import { CorridorHeatmapLayer } from './CorridorHeatmapLayer';
import { MapControls } from './MapControls';
import { MapHelpDialog } from './MapHelpDialog';
import { MapLegend } from './MapLegend';
import { RouteLayer } from './RouteLayer';
import { WeatherCheckpointMarker, declutterCheckpoints } from './WeatherCheckpointMarker';
import { WeatherLayerSelector } from './WeatherLayerSelector';

const CARTO_TILE_BASE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

export function getCartoTileUrl(
  apiKey: string | undefined = import.meta.env.VITE_CARTO_API_KEY,
): string {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) return CARTO_TILE_BASE_URL;
  return `${CARTO_TILE_BASE_URL}?key=${encodeURIComponent(trimmed)}`;
}

function getTileConfig(style: MapStyleId): { url: string; attribution: string } {
  const key = (import.meta.env.VITE_CARTO_API_KEY || '').trim();
  const suffix = key ? `?key=${encodeURIComponent(key)}` : '';
  if (style === 'street') {
    return {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    };
  }
  if (style === 'voyager') {
    return {
      url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${suffix}`,
      attribution: '&copy; OSM &copy; CARTO',
    };
  }
  return {
    url: getCartoTileUrl(),
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  };
}

interface RouteMapProps {
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  routes: RouteOption[];
  selectedRouteId: string;
  loadWeightLb?: number;
  onSelectRoute: (routeId: string) => void;
  corridorTimeline: CorridorForecastTimeline | null;
  forecastOffsetHours: number;
  heatmapMetric: HeatmapMetric;
  availableLayers?: HeatmapMetric[];
  onChangeMetric?: (metric: HeatmapMetric) => void;
  highlightedCheckpointId: number | null;
  onSelectCheckpoint?: (cp: WeatherCheckpoint) => void;
  selection?: MapSelection | null;
  onSelectRegion?: (region: SelectedHeatmapRegionInfo) => void;
  onSelectSegment?: (segment: SelectedSegmentInfo) => void;
  userLocation?: { latitude: number; longitude: number; name?: string } | null;
}

function MapController({
  points,
  focusTrigger,
  userFocusTrigger,
  userLocation,
  onZoomChange,
  onMapReady,
  onMapClick,
}: {
  points: [number, number][];
  focusTrigger: number;
  userFocusTrigger: number;
  userLocation?: { latitude: number; longitude: number } | null;
  onZoomChange: (zoom: number) => void;
  onMapReady: (map: L.Map) => void;
  onMapClick: (lat: number, lon: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
    onZoomChange(map.getZoom());
  }, [map, onMapReady, onZoomChange]);

  useEffect(() => {
    if (points.length === 0) return;
    const bounds = L.latLngBounds(points.map(([lat, lon]) => [lat, lon] as [number, number]));
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 11 });
  }, [map, points, focusTrigger]);

  useEffect(() => {
    if (userFocusTrigger > 0 && userLocation) {
      map.setView([userLocation.latitude, userLocation.longitude], 9);
    }
  }, [map, userFocusTrigger, userLocation]);

  useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
    click: (e) => onMapClick(e.latlng.lat, e.latlng.lng),
  });

  return null;
}

export function RouteMap({
  origin,
  destination,
  routes,
  selectedRouteId,
  loadWeightLb = 35000,
  onSelectRoute,
  corridorTimeline,
  forecastOffsetHours,
  heatmapMetric,
  availableLayers,
  onChangeMetric,
  highlightedCheckpointId,
  onSelectCheckpoint,
  selection,
  onSelectRegion,
  onSelectSegment,
  userLocation,
}: RouteMapProps) {
  const [hiddenRouteIds, setHiddenRouteIds] = useState<Record<string, boolean>>({});
  const [showCheckpoints, setShowCheckpoints] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [userFocusTrigger, setUserFocusTrigger] = useState(0);
  const [mapStyle, setMapStyle] = useState<MapStyleId>('dark');
  const [zoomLevel, setZoomLevel] = useState(6);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [clickedRegion, setClickedRegion] = useState<SelectedHeatmapRegionInfo | null>(null);

  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || routes[0],
    [routes, selectedRouteId],
  );

  const boundsPoints = useMemo(() => {
    if (focusTrigger > 0 && selectedRoute?.geometry.length) {
      return selectedRoute.geometry;
    }
    const pts: [number, number][] = [
      [origin.lat, origin.lon],
      [destination.lat, destination.lon],
    ];
    for (const r of routes) {
      if (!hiddenRouteIds[r.id]) {
        pts.push(...r.geometry.filter((_, idx) => idx % 8 === 0));
      }
    }
    return pts;
  }, [origin, destination, routes, hiddenRouteIds, selectedRoute, focusTrigger]);

  const activeSlice = useMemo(
    () =>
      corridorTimeline?.hours.find((h) => h.offset_hours === forecastOffsetHours) ||
      corridorTimeline?.hours[0] ||
      null,
    [corridorTimeline, forecastOffsetHours],
  );

  const { visible: visibleCheckpoints, hiddenCount } = useMemo(() => {
    if (!selectedRoute || hiddenRouteIds[selectedRoute.id] || !showCheckpoints) {
      return { visible: [] as WeatherCheckpoint[], hiddenCount: 0 };
    }
    return declutterCheckpoints(selectedRoute.checkpoints, zoomLevel, highlightedCheckpointId);
  }, [selectedRoute, hiddenRouteIds, showCheckpoints, zoomLevel, highlightedCheckpointId]);

  const layers = availableLayers || ['risk', 'wind', 'rain', 'snow'];
  const tileConfig = getTileConfig(mapStyle);

  const toggleFullscreen = async () => {
    const el = mapWrapperRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleMapClick = (lat: number, lon: number) => {
    if (!showHeatmap || !corridorTimeline) return;
    const sampled = sampleCorridorAtLatLon(
      corridorTimeline,
      forecastOffsetHours,
      heatmapMetric,
      lat,
      lon,
    );
    setClickedRegion(sampled);
    if (sampled && onSelectRegion) {
      onSelectRegion(sampled);
    }
  };

  const selectedSegment = selection?.kind === 'segment' ? selection.segment : null;

  return (
    <div
      ref={mapWrapperRef}
      className={`flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 shadow-xl ${
        isFullscreen ? 'h-screen rounded-none' : ''
      }`}
    >
      {/* Top Route Switcher & Quick Toggles Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Layers className="h-3.5 w-3.5 text-teal-400" />
            Corridors
          </span>
          {routes.map((route) => {
            const color = ROUTE_PALETTE[(route.route_index - 1) % ROUTE_PALETTE.length];
            const isHidden = Boolean(hiddenRouteIds[route.id]);
            const isSelected = route.id === selectedRoute?.id;
            return (
              <div
                key={route.id}
                className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-950"
              >
                <button
                  type="button"
                  onClick={() => onSelectRoute(route.id)}
                  className={`flex items-center gap-1.5 rounded-l-lg px-2.5 py-1 text-xs font-medium transition ${
                    isSelected ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span>Option {route.route_index}</span>
                  {route.is_recommended && (
                    <span className="rounded bg-emerald-500/20 px-1 text-[10px] font-bold text-emerald-300">
                      REC
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHiddenRouteIds((prev) => ({ ...prev, [route.id]: !prev[route.id] }))
                  }
                  title={isHidden ? 'Show route' : 'Hide route'}
                  aria-label={isHidden ? `Show Option ${route.route_index}` : `Hide Option ${route.route_index}`}
                  className="border-l border-slate-800 px-1.5 py-1 text-slate-400 hover:text-white"
                >
                  {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          {hiddenCount > 0 && (
            <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] text-slate-300">
              Showing key checkpoints ({hiddenCount} minor pins decluttered — zoom in for all)
            </span>
          )}
          <span className="hidden sm:inline">
            Click a checkpoint, route line, or shaded corridor for details
          </span>
        </div>
      </div>

      {/* Interactive Map Canvas */}
      <div className={`relative w-full ${isFullscreen ? 'flex-1' : 'h-[500px] sm:h-[580px]'}`}>
        <MapContainer
          center={[origin.lat, origin.lon]}
          zoom={6}
          zoomControl={false}
          className="h-full w-full"
          preferCanvas
        >
          <TileLayer attribution={tileConfig.attribution} url={tileConfig.url} />

          <MapController
            points={boundsPoints}
            focusTrigger={focusTrigger}
            userFocusTrigger={userFocusTrigger}
            userLocation={userLocation}
            onZoomChange={setZoomLevel}
            onMapReady={(m) => {
              leafletMapRef.current = m;
            }}
            onMapClick={handleMapClick}
          />

          <CorridorHeatmapLayer
            timeline={corridorTimeline}
            offsetHours={forecastOffsetHours}
            metric={heatmapMetric}
            visible={showHeatmap}
          />

          <RouteLayer
            origin={origin}
            destination={destination}
            routes={routes}
            selectedRouteId={selectedRoute?.id || ''}
            hiddenRouteIds={hiddenRouteIds}
            selectedSegment={selectedSegment}
            userLocation={userLocation}
            onSelectRoute={onSelectRoute}
            onSelectSegment={(seg) => onSelectSegment?.(seg)}
          />

          {visibleCheckpoints.map((cp) => (
            <WeatherCheckpointMarker
              key={cp.id}
              checkpoint={cp}
              loadWeightLb={loadWeightLb}
              isHighlighted={cp.id === highlightedCheckpointId}
              onSelect={(selectedCp) => onSelectCheckpoint?.(selectedCp)}
            />
          ))}

          {clickedRegion && showHeatmap && (
            <Popup
              position={[clickedRegion.lat, clickedRegion.lon]}
              eventHandlers={{
                remove: () => setClickedRegion(null),
              }}
            >
              <div className="min-w-[220px] space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1">
                  <span className="font-bold text-white">{clickedRegion.bandLabel}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-teal-300">
                    {clickedRegion.estimatedValue !== null
                      ? `${clickedRegion.estimatedValue} ${clickedRegion.unit}`
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Forecast +{clickedRegion.offsetHours}h ·{' '}
                  {formatUtcAndLocal(clickedRegion.timestampUtc).local}
                </div>
                <p className="text-[11px] leading-snug text-slate-200">
                  {clickedRegion.explanation}
                </p>
              </div>
            </Popup>
          )}
        </MapContainer>

        {/* Floating Top-Left Weather Layer Selector */}
        {onChangeMetric && (
          <div className="pointer-events-none absolute left-3 top-3 z-[450] max-w-[calc(100%-14rem)]">
            <div className="pointer-events-auto">
              <WeatherLayerSelector
                availableLayers={layers}
                activeMetric={heatmapMetric}
                onChangeMetric={(next) => {
                  setClickedRegion(null);
                  onChangeMetric(next);
                }}
              />
            </div>
          </div>
        )}

        {/* Floating Top-Right Map Controls */}
        <div className="pointer-events-none absolute right-3 top-3 z-[450]">
          <MapControls
            mapStyle={mapStyle}
            onChangeMapStyle={setMapStyle}
            showCheckpoints={showCheckpoints}
            onToggleCheckpoints={() => setShowCheckpoints((v) => !v)}
            showHeatmap={showHeatmap}
            onToggleHeatmap={() => setShowHeatmap((v) => !v)}
            onZoomIn={() => leafletMapRef.current?.zoomIn()}
            onZoomOut={() => leafletMapRef.current?.zoomOut()}
            onFocusRoutes={() => setFocusTrigger((c) => c + 1)}
            hasUserLocation={Boolean(userLocation)}
            onFocusUserLocation={() => setUserFocusTrigger((c) => c + 1)}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />
        </div>

        {/* Persistent Dynamic Bottom-Left Legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-[450]">
          <MapLegend
            metric={heatmapMetric}
            heatmapVisible={showHeatmap}
            forecastTimestampUtc={activeSlice?.timestamp_utc ?? null}
            offsetHours={forecastOffsetHours}
            onOpenHelp={() => setHelpOpen(true)}
          />
        </div>
      </div>

      <MapHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
