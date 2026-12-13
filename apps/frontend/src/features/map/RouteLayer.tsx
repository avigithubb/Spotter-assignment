import { useMemo } from 'react';
import L from 'leaflet';
import { CircleMarker, Marker, Polyline, Popup } from 'react-leaflet';
import type {
  RiskLabel,
  RouteOption,
  SelectedSegmentInfo,
  WeatherCheckpoint,
} from '../../types/routing';
import { ROUTE_PALETTE } from '../../utils/risk';

interface RouteLayerProps {
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  routes: RouteOption[];
  selectedRouteId: string;
  hiddenRouteIds: Record<string, boolean>;
  selectedSegment: SelectedSegmentInfo | null;
  userLocation?: { latitude: number; longitude: number; name?: string } | null;
  onSelectRoute: (routeId: string) => void;
  onSelectSegment: (segment: SelectedSegmentInfo) => void;
}

function createPinIcon(color: string, text: string) {
  return L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${color};color:#020617;font-weight:800;font-size:12px;border:2px solid #f8fafc;box-shadow:0 4px 12px rgba(0,0,0,0.45);">${text}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

const RISK_RANK: Record<RiskLabel, number> = {
  Unknown: 0,
  Low: 1,
  Moderate: 2,
  High: 3,
  Severe: 4,
  'No Travel': 5,
};

function maxRisk(a: RiskLabel, b: RiskLabel): RiskLabel {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

function buildNearestSegment(
  route: RouteOption,
  lat: number,
  lon: number,
): SelectedSegmentInfo | null {
  const cps = route.checkpoints;
  if (cps.length === 0) return null;
  if (cps.length === 1) {
    const cp = cps[0];
    return {
      routeId: route.id,
      routeName: route.name,
      segmentIndex: 0,
      startCheckpoint: cp,
      endCheckpoint: cp,
      startDistanceMiles: cp.distance_miles,
      endDistanceMiles: route.total_distance_miles,
      segmentRisk: cp.final_risk,
      maxWindMph: cp.wind_mph,
      maxRainInHr: cp.rain_in_hr,
      maxSnowInHr: cp.snow_in_hr,
    };
  }

  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < cps.length - 1; i += 1) {
    const midLat = (cps[i].latitude + cps[i + 1].latitude) / 2;
    const midLon = (cps[i].longitude + cps[i + 1].longitude) / 2;
    const dSq = (lat - midLat) ** 2 + (lon - midLon) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  const startCp: WeatherCheckpoint = cps[bestIdx];
  const endCp: WeatherCheckpoint = cps[bestIdx + 1];
  const winds = [startCp.wind_mph, endCp.wind_mph].filter((v): v is number => v !== null);
  const rains = [startCp.rain_in_hr, endCp.rain_in_hr].filter((v): v is number => v !== null);
  const snows = [startCp.snow_in_hr, endCp.snow_in_hr].filter((v): v is number => v !== null);

  return {
    routeId: route.id,
    routeName: route.name,
    segmentIndex: bestIdx,
    startCheckpoint: startCp,
    endCheckpoint: endCp,
    startDistanceMiles: startCp.distance_miles,
    endDistanceMiles: endCp.distance_miles,
    segmentRisk: maxRisk(startCp.final_risk, endCp.final_risk),
    maxWindMph: winds.length ? Math.max(...winds) : null,
    maxRainInHr: rains.length ? Math.max(...rains) : null,
    maxSnowInHr: snows.length ? Math.max(...snows) : null,
  };
}

export function RouteLayer({
  origin,
  destination,
  routes,
  selectedRouteId,
  hiddenRouteIds,
  selectedSegment,
  userLocation,
  onSelectRoute,
  onSelectSegment,
}: RouteLayerProps) {
  const originIcon = useMemo(() => createPinIcon('#10b981', 'A'), []);
  const destIcon = useMemo(() => createPinIcon('#f43f5e', 'B'), []);

  const orderedRoutes = useMemo(() => {
    return [...routes].sort((a, b) => {
      if (a.id === selectedRouteId) return 1;
      if (b.id === selectedRouteId) return -1;
      return a.route_index - b.route_index;
    });
  }, [routes, selectedRouteId]);

  return (
    <>
      {orderedRoutes.map((route) => {
        if (hiddenRouteIds[route.id]) return null;
        const isSelected = route.id === selectedRouteId;
        const color = ROUTE_PALETTE[(route.route_index - 1) % ROUTE_PALETTE.length];
        return (
          <Polyline
            key={route.id}
            positions={route.geometry}
            pathOptions={{
              color,
              weight: isSelected ? 6 : 3.5,
              opacity: isSelected ? 0.95 : 0.42,
              dashArray: isSelected ? undefined : '7 5',
            }}
            eventHandlers={{
              click: (e) => {
                L.DomEvent.stopPropagation(e);
                onSelectRoute(route.id);
                const seg = buildNearestSegment(route, e.latlng.lat, e.latlng.lng);
                if (seg) {
                  onSelectSegment(seg);
                }
              },
            }}
          />
        );
      })}

      {selectedSegment && (
        <Polyline
          positions={[
            [selectedSegment.startCheckpoint.latitude, selectedSegment.startCheckpoint.longitude],
            [selectedSegment.endCheckpoint.latitude, selectedSegment.endCheckpoint.longitude],
          ]}
          pathOptions={{
            color: '#ffffff',
            weight: 9,
            opacity: 0.85,
          }}
        />
      )}

      <Marker position={[origin.lat, origin.lon]} icon={originIcon}>
        <Popup>
          <div className="text-xs">
            <div className="font-bold text-emerald-300">Origin (Start)</div>
            <div>{origin.label}</div>
          </div>
        </Popup>
      </Marker>

      <Marker position={[destination.lat, destination.lon]} icon={destIcon}>
        <Popup>
          <div className="text-xs">
            <div className="font-bold text-rose-300">Destination (End)</div>
            <div>{destination.label}</div>
          </div>
        </Popup>
      </Marker>

      {userLocation && (
        <CircleMarker
          center={[userLocation.latitude, userLocation.longitude]}
          radius={7}
          pathOptions={{
            color: '#ecfeff',
            weight: 2.5,
            fillColor: '#06b6d4',
            fillOpacity: 1,
          }}
        >
          <Popup>
            <div className="text-xs">
              <div className="font-bold text-cyan-300">Your Active Weather Location</div>
              <div>{userLocation.name || `${userLocation.latitude.toFixed(4)}, ${userLocation.longitude.toFixed(4)}`}</div>
            </div>
          </Popup>
        </CircleMarker>
      )}
    </>
  );
}
