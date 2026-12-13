"""Routing provider abstraction supporting OSRM, OpenRouteService, and Mapbox."""

from __future__ import annotations

import hashlib
import logging
import math
from abc import ABC, abstractmethod
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace

from django.conf import settings

from common.cache import build_cache_key, safe_cache_get, safe_cache_set
from common.exceptions import DomainError, ExternalServiceError, UpstreamRateLimitError
from common.http import request_json

logger = logging.getLogger(__name__)

METERS_PER_MILE = 1609.344


@dataclass(frozen=True)
class RouteStep:
    instruction: str
    road_name: str
    distance_miles: float
    duration_minutes: float

    def to_dict(self) -> dict:
        return {
            "instruction": self.instruction,
            "road_name": self.road_name,
            "distance_miles": round(self.distance_miles, 2),
            "duration_minutes": round(self.duration_minutes, 1),
        }


@dataclass(frozen=True)
class RawRoute:
    route_index: int
    name: str
    summary_text: str
    distance_miles: float
    duration_minutes: float
    coordinates_lat_lon: list[tuple[float, float]]
    segment_durations_sec: list[float] | None = None
    segment_distances_miles: list[float] | None = None
    steps: list[RouteStep] = field(default_factory=list)
    provider: str = "osrm"


@dataclass(frozen=True)
class RoutingResult:
    routes: list[RawRoute]
    provider: str
    alternatives_requested: int
    availability_note: str


class RoutingProvider(ABC):
    name: str

    @abstractmethod
    def get_routes(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        *,
        alternatives: int = 3,
    ) -> RoutingResult:
        """Return up to `alternatives` driving routes between (lat, lon) points."""


def _format_osrm_instruction(step: dict) -> str:
    maneuver = step.get("maneuver") or {}
    m_type = (maneuver.get("type") or "continue").replace("_", " ").capitalize()
    modifier = maneuver.get("modifier") or ""
    road = step.get("name") or step.get("ref") or "unnamed road"
    if modifier:
        return f"{m_type} {modifier} onto {road}"
    return f"{m_type} onto {road}"


def _dedupe_summary_parts(leg_summaries: list[str], fallback: str) -> str:
    seen: set[str] = set()
    ordered: list[str] = []
    for raw in leg_summaries:
        for part in raw.split(","):
            cleaned = part.strip()
            if cleaned and cleaned not in seen:
                seen.add(cleaned)
                ordered.append(cleaned)
    return ", ".join(ordered) if ordered else fallback


def _parse_osrm_route(raw_route: dict, route_index: int, provider_name: str) -> RawRoute | None:
    geom_coords = (raw_route.get("geometry") or {}).get("coordinates") or []
    if len(geom_coords) < 2:
        return None
    lat_lon = [(float(c[1]), float(c[0])) for c in geom_coords]
    dist_miles = float(raw_route.get("distance", 0.0)) / METERS_PER_MILE
    dur_minutes = float(raw_route.get("duration", 0.0)) / 60.0

    seg_durs: list[float] = []
    seg_dists: list[float] = []
    steps: list[RouteStep] = []
    leg_summaries: list[str] = []

    for leg in raw_route.get("legs") or []:
        if leg.get("summary"):
            leg_summaries.append(leg["summary"])
        ann = leg.get("annotation") or {}
        if ann.get("duration") and ann.get("distance"):
            seg_durs.extend(float(x) for x in ann["duration"])
            seg_dists.extend(float(x) / METERS_PER_MILE for x in ann["distance"])
        for st in leg.get("steps") or []:
            steps.append(
                RouteStep(
                    instruction=_format_osrm_instruction(st),
                    road_name=st.get("name") or st.get("ref") or "",
                    distance_miles=float(st.get("distance", 0.0)) / METERS_PER_MILE,
                    duration_minutes=float(st.get("duration", 0.0)) / 60.0,
                )
            )

    expected_edges = len(lat_lon) - 1
    valid_annotations = len(seg_durs) == expected_edges and len(seg_dists) == expected_edges

    summary_str = _dedupe_summary_parts(leg_summaries, f"Route Option {route_index}")
    label = f"Route {route_index}" + (f" via {summary_str}" if leg_summaries else "")

    return RawRoute(
        route_index=route_index,
        name=label[:120],
        summary_text=summary_str[:250],
        distance_miles=dist_miles,
        duration_minutes=dur_minutes,
        coordinates_lat_lon=lat_lon,
        segment_durations_sec=seg_durs if valid_annotations else None,
        segment_distances_miles=seg_dists if valid_annotations else None,
        steps=steps,
        provider=provider_name,
    )


def _sample_points(
    coords: list[tuple[float, float]],
    count: int,
    start_frac: float = 0.0,
    end_frac: float = 1.0,
) -> list[tuple[float, float]]:
    if len(coords) <= 2:
        return coords
    i0 = int((len(coords) - 1) * start_frac)
    i1 = max(i0 + 1, int((len(coords) - 1) * end_frac))
    span = i1 - i0
    if span <= count:
        return coords[i0 : i1 + 1]
    return [coords[i0 + int(round(k * span / (count - 1)))] for k in range(count)]


def _corridor_p75_separation_miles(
    cand_coords: list[tuple[float, float]],
    ref_coords: list[tuple[float, float]],
    cos_lat: float,
) -> float:
    c_pts = _sample_points(cand_coords, 24, 0.12, 0.88)
    r_pts = _sample_points(ref_coords, 45, 0.0, 1.0)
    min_dists = [
        min(math.hypot(clat - rlat, (clon - rlon) * cos_lat) for rlat, rlon in r_pts) * 69.0
        for clat, clon in c_pts
    ]
    min_dists.sort()
    return min_dists[int(0.75 * (len(min_dists) - 1))]


def _is_distinct_corridor(
    candidate: RawRoute,
    existing: list[RawRoute],
    base_route: RawRoute,
    cos_lat: float,
    p75_threshold_miles: float,
) -> bool:
    max_dist = max(base_route.distance_miles * 1.48, base_route.distance_miles + 25.0)
    max_dur = max(base_route.duration_minutes * 1.65, base_route.duration_minutes + 30.0)
    if candidate.distance_miles > max_dist or candidate.duration_minutes > max_dur:
        return False
    return all(
        _corridor_p75_separation_miles(
            candidate.coordinates_lat_lon, ref.coordinates_lat_lon, cos_lat
        )
        >= p75_threshold_miles
        for ref in existing
    )


class OSRMRoutingProvider(RoutingProvider):
    """OSRM HTTP routing provider (supports long-haul routes and up to 3 alternatives)."""

    name = "osrm"

    def _fetch_via_route(
        self,
        origin: tuple[float, float],
        via: tuple[float, float],
        destination: tuple[float, float],
        base_url: str,
    ) -> RawRoute | None:
        o_lat, o_lon = origin
        v_lat, v_lon = via
        d_lat, d_lon = destination
        url = (
            f"{base_url}/route/v1/driving/"
            f"{o_lon:.6f},{o_lat:.6f};{v_lon:.6f},{v_lat:.6f};{d_lon:.6f},{d_lat:.6f}"
        )
        params = {
            "steps": "true",
            "annotations": "duration,distance",
            "overview": "full",
            "geometries": "geojson",
        }
        try:
            data = request_json(
                "GET",
                url,
                params=params,
                max_retries=1,
                provider_name="OSRM Routing",
            )
        except (ExternalServiceError, UpstreamRateLimitError, DomainError) as exc:
            logger.debug("Supplementary OSRM via-waypoint query failed: %s", exc)
            return None

        if data.get("code") != "Ok" or not data.get("routes"):
            return None
        return _parse_osrm_route(data["routes"][0], 0, self.name)

    def _discover_additional_corridors(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        parsed: list[RawRoute],
        *,
        alternatives: int,
        base_url: str,
    ) -> list[RawRoute]:
        o_lat, o_lon = origin
        d_lat, d_lon = destination
        mid_lat = (o_lat + d_lat) / 2.0
        mid_lon = (o_lon + d_lon) / 2.0
        cos_lat = max(0.2, math.cos(math.radians(mid_lat)))
        dx = (d_lon - o_lon) * cos_lat
        dy = d_lat - o_lat
        chord = math.hypot(dx, dy)
        if chord < 0.05:
            return parsed

        px, py = -dy / chord, dx / chord
        base_route = parsed[0]
        p75_threshold = max(5.0, min(30.0, base_route.distance_miles * 0.04))

        for scales in ([0.20, -0.20], [0.32, -0.32]):
            if len(parsed) >= alternatives:
                break
            waypoints = [
                (
                    mid_lat + py * chord * s,
                    mid_lon + (px * chord * s) / cos_lat,
                )
                for s in scales
            ]
            with ThreadPoolExecutor(max_workers=len(waypoints)) as pool:
                candidates = list(
                    pool.map(
                        lambda wp: self._fetch_via_route(origin, wp, destination, base_url),
                        waypoints,
                    )
                )

            valid = [
                c
                for c in candidates
                if c is not None
                and _is_distinct_corridor(c, parsed, base_route, cos_lat, p75_threshold)
            ]
            valid.sort(key=lambda c: c.duration_minutes)

            for cand in valid:
                if len(parsed) >= alternatives:
                    break
                if _is_distinct_corridor(cand, parsed, base_route, cos_lat, p75_threshold):
                    new_idx = len(parsed) + 1
                    new_name = (
                        f"Route {new_idx} via {cand.summary_text}"
                        if cand.summary_text and not cand.summary_text.startswith("Route Option")
                        else f"Route {new_idx}"
                    )
                    parsed.append(replace(cand, route_index=new_idx, name=new_name[:120]))

        return parsed

    def get_routes(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        *,
        alternatives: int = 3,
    ) -> RoutingResult:
        o_lat, o_lon = origin
        d_lat, d_lon = destination
        base_url = settings.OSRM_BASE_URL.rstrip("/")
        url = f"{base_url}/route/v1/driving/{o_lon:.6f},{o_lat:.6f};{d_lon:.6f},{d_lat:.6f}"
        params = {
            "alternatives": str(alternatives),
            "steps": "true",
            "annotations": "duration,distance",
            "overview": "full",
            "geometries": "geojson",
        }

        data = request_json("GET", url, params=params, provider_name="OSRM Routing")
        if data.get("code") != "Ok" or not data.get("routes"):
            msg = data.get("message") or "No drivable routes found between these locations."
            raise DomainError(msg)

        raw_routes = data["routes"][:alternatives]
        parsed: list[RawRoute] = []
        for idx, r in enumerate(raw_routes):
            route = _parse_osrm_route(r, idx + 1, self.name)
            if route is not None:
                parsed.append(route)

        if not parsed:
            raise ExternalServiceError("Routing provider returned empty route geometry.")

        if len(parsed) < alternatives:
            parsed = self._discover_additional_corridors(
                origin,
                destination,
                parsed,
                alternatives=alternatives,
                base_url=base_url,
            )

        note = ""
        if len(parsed) < alternatives:
            note = (
                f"Routing provider returned {len(parsed)} distinct road alternative(s) "
                f"out of {alternatives} requested for this origin-destination pair."
            )

        return RoutingResult(
            routes=parsed,
            provider=self.name,
            alternatives_requested=alternatives,
            availability_note=note,
        )


class MapboxRoutingProvider(RoutingProvider):
    """Mapbox Directions API v5 provider (requires MAPBOX_ACCESS_TOKEN)."""

    name = "mapbox"

    def get_routes(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        *,
        alternatives: int = 3,
    ) -> RoutingResult:
        token = getattr(settings, "MAPBOX_ACCESS_TOKEN", "")
        if not token:
            raise ExternalServiceError(
                "MAPBOX_ACCESS_TOKEN is not configured on the backend."
            )
        o_lat, o_lon = origin
        d_lat, d_lon = destination
        url = (
            f"https://api.mapbox.com/directions/v5/mapbox/driving/"
            f"{o_lon:.6f},{o_lat:.6f};{d_lon:.6f},{d_lat:.6f}"
        )
        params = {
            "alternatives": "true",
            "geometries": "geojson",
            "overview": "full",
            "steps": "true",
            "annotations": "duration,distance",
            "access_token": token,
        }
        data = request_json("GET", url, params=params, provider_name="Mapbox Directions")
        if data.get("code") != "Ok" or not data.get("routes"):
            raise DomainError(data.get("message") or "No routes returned by Mapbox.")

        parsed: list[RawRoute] = []
        for idx, r in enumerate(data["routes"][:alternatives]):
            geom_coords = (r.get("geometry") or {}).get("coordinates") or []
            if len(geom_coords) < 2:
                continue
            lat_lon = [(float(c[1]), float(c[0])) for c in geom_coords]
            seg_durs: list[float] = []
            seg_dists: list[float] = []
            steps: list[RouteStep] = []
            leg_summaries: list[str] = []
            for leg in r.get("legs") or []:
                if leg.get("summary"):
                    leg_summaries.append(leg["summary"])
                ann = leg.get("annotation") or {}
                if ann.get("duration") and ann.get("distance"):
                    seg_durs.extend(float(x) for x in ann["duration"])
                    seg_dists.extend(float(x) / METERS_PER_MILE for x in ann["distance"])
                for st in leg.get("steps") or []:
                    man = st.get("maneuver") or {}
                    steps.append(
                        RouteStep(
                            instruction=man.get("instruction") or "Continue",
                            road_name=st.get("name") or "",
                            distance_miles=float(st.get("distance", 0.0)) / METERS_PER_MILE,
                            duration_minutes=float(st.get("duration", 0.0)) / 60.0,
                        )
                    )
            expected_edges = len(lat_lon) - 1
            valid_ann = (
                len(seg_durs) == expected_edges and len(seg_dists) == expected_edges
            )
            summary_str = ", ".join(leg_summaries) or f"Route Option {idx + 1}"
            parsed.append(
                RawRoute(
                    route_index=idx + 1,
                    name=f"Route {idx + 1}" + (f" via {summary_str}" if leg_summaries else ""),
                    summary_text=summary_str[:250],
                    distance_miles=float(r.get("distance", 0.0)) / METERS_PER_MILE,
                    duration_minutes=float(r.get("duration", 0.0)) / 60.0,
                    coordinates_lat_lon=lat_lon,
                    segment_durations_sec=seg_durs if valid_ann else None,
                    segment_distances_miles=seg_dists if valid_ann else None,
                    steps=steps,
                    provider=self.name,
                )
            )
        note = ""
        if len(parsed) < alternatives:
            note = (
                f"Mapbox returned {len(parsed)} route alternative(s) out of {alternatives} requested."
            )
        return RoutingResult(
            routes=parsed,
            provider=self.name,
            alternatives_requested=alternatives,
            availability_note=note,
        )


class OpenRouteServiceProvider(RoutingProvider):
    """OpenRouteService Directions v2 provider (requires ORS_API_KEY; alternatives <= 100 km)."""

    name = "ors"

    def get_routes(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        *,
        alternatives: int = 3,
    ) -> RoutingResult:
        api_key = getattr(settings, "ORS_API_KEY", "")
        if not api_key:
            raise ExternalServiceError("ORS_API_KEY is not configured on the backend.")
        o_lat, o_lon = origin
        d_lat, d_lon = destination
        url = "https://api.openrouteservice.org/v2/directions/driving-hgv/geojson"
        body = {
            "coordinates": [[o_lon, o_lat], [d_lon, d_lat]],
            "alternative_routes": {
                "target_count": alternatives,
                "weight_factor": 1.4,
                "share_factor": 0.6,
            },
            "instructions": True,
        }
        try:
            data = request_json(
                "POST",
                url,
                json_body=body,
                headers={"Authorization": api_key},
                provider_name="OpenRouteService",
            )
        except ExternalServiceError:
            # Public ORS rejects alternative_routes > 100 km; fallback cleanly to single route
            body.pop("alternative_routes", None)
            data = request_json(
                "POST",
                url,
                json_body=body,
                headers={"Authorization": api_key},
                provider_name="OpenRouteService",
            )

        features = data.get("features") or []
        if not features:
            raise DomainError("OpenRouteService returned no routes.")

        parsed: list[RawRoute] = []
        for idx, feat in enumerate(features[:alternatives]):
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2:
                continue
            lat_lon = [(float(c[1]), float(c[0])) for c in coords]
            props = feat.get("properties") or {}
            summary = props.get("summary") or {}
            steps: list[RouteStep] = []
            for seg in props.get("segments") or []:
                for st in seg.get("steps") or []:
                    steps.append(
                        RouteStep(
                            instruction=st.get("instruction") or "Continue",
                            road_name=st.get("name") or "",
                            distance_miles=float(st.get("distance", 0.0)) / METERS_PER_MILE,
                            duration_minutes=float(st.get("duration", 0.0)) / 60.0,
                        )
                    )
            parsed.append(
                RawRoute(
                    route_index=idx + 1,
                    name=f"Route {idx + 1}",
                    summary_text=f"Heavy Goods Vehicle Route {idx + 1}",
                    distance_miles=float(summary.get("distance", 0.0)) / METERS_PER_MILE,
                    duration_minutes=float(summary.get("duration", 0.0)) / 60.0,
                    coordinates_lat_lon=lat_lon,
                    segment_durations_sec=None,
                    segment_distances_miles=None,
                    steps=steps,
                    provider=self.name,
                )
            )
        note = ""
        if len(parsed) < alternatives:
            note = (
                f"OpenRouteService returned {len(parsed)} route(s) (public ORS limits "
                f"alternative_routes to corridors under 100 km)."
            )
        return RoutingResult(
            routes=parsed,
            provider=self.name,
            alternatives_requested=alternatives,
            availability_note=note,
        )


def get_routing_provider() -> RoutingProvider:
    name = getattr(settings, "ROUTING_PROVIDER", "osrm").lower()
    if name == "osrm":
        return OSRMRoutingProvider()
    if name == "mapbox":
        return MapboxRoutingProvider()
    if name == "ors":
        return OpenRouteServiceProvider()
    raise ValueError(f"Unsupported routing provider: {name}")


def fetch_routes_cached(
    origin: tuple[float, float],
    destination: tuple[float, float],
    *,
    alternatives: int = 3,
    provider: RoutingProvider | None = None,
) -> RoutingResult:
    active = provider or get_routing_provider()
    key = build_cache_key(
        "routing",
        params={
            "provider": active.name,
            "origin": f"{origin[0]:.4f},{origin[1]:.4f}",
            "destination": f"{destination[0]:.4f},{destination[1]:.4f}",
            "alternatives": alternatives,
        },
    )
    cached = safe_cache_get(key)
    if cached is not None:
        return cached
    result = active.get_routes(origin, destination, alternatives=alternatives)
    ttl = int(getattr(settings, "ROUTING_CACHE_TTL_SECONDS", 900))
    safe_cache_set(key, result, timeout=ttl)
    return result
