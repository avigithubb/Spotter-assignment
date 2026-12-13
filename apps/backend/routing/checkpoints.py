"""Distance-based checkpoint sampling and arrival-time interpolation along route geometry."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from routing.providers.directions import RawRoute

EARTH_RADIUS_MILES = 3958.7613


@dataclass(frozen=True)
class RouteCheckpointSpec:
    sequence_index: int
    latitude: float
    longitude: float
    distance_miles: float
    estimated_arrival_utc: datetime
    is_endpoint: bool = False


@dataclass(frozen=True)
class CheckpointGenerationResult:
    checkpoints: list[RouteCheckpointSpec]
    eta_method: str
    eta_method_note: str


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in statute miles between two WGS84 points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_MILES * math.asin(min(1.0, math.sqrt(a)))


def generate_route_checkpoints(
    route: RawRoute,
    *,
    interval_miles: int,
    departure_utc: datetime,
) -> CheckpointGenerationResult:
    """Sample route checkpoints at `interval_miles` (10, 25, or 50) plus origin & destination.

    Uses provider per-edge duration annotations when present so varying highway/urban
    speeds reflect realistic arrival times. Falls back to distance-proportional travel
    time approximation when only total route duration is provided.
    """
    if interval_miles not in (10, 25, 50):
        raise ValueError("checkpoint_interval_miles must be 10, 25, or 50.")

    coords = route.coordinates_lat_lon
    if len(coords) < 2:
        raise ValueError("Route geometry must contain at least two coordinates.")

    if departure_utc.tzinfo is None:
        departure_utc = departure_utc.replace(tzinfo=timezone.utc)
    else:
        departure_utc = departure_utc.astimezone(timezone.utc)

    use_annotations = (
        route.segment_durations_sec is not None
        and route.segment_distances_miles is not None
        and len(route.segment_durations_sec) == len(coords) - 1
        and len(route.segment_distances_miles) == len(coords) - 1
        and sum(route.segment_distances_miles) > 0
    )

    edge_count = len(coords) - 1
    if use_annotations:
        raw_dists = list(route.segment_distances_miles or [])
        raw_durs = list(route.segment_durations_sec or [])
        eta_method = "provider_segment_durations"
        eta_method_note = (
            "Checkpoint ETAs computed from routing provider per-segment travel durations "
            "along the road network (does not account for mandatory HOS/ELD rest stops)."
        )
    else:
        raw_dists = [
            haversine_miles(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1])
            for i in range(edge_count)
        ]
        total_raw = sum(raw_dists) or 1.0
        total_sec = route.duration_minutes * 60.0
        raw_durs = [total_sec * (d / total_raw) for d in raw_dists]
        eta_method = "distance_proportional_approximation"
        eta_method_note = (
            "Routing provider supplied only total duration; checkpoint ETAs are approximated "
            "proportionally by cumulative route distance assuming uniform average speed."
        )

    raw_dist_sum = sum(raw_dists)
    target_total_dist = route.distance_miles if route.distance_miles > 0 else raw_dist_sum
    dist_scale = (target_total_dist / raw_dist_sum) if raw_dist_sum > 0 else 1.0

    raw_dur_sum = sum(raw_durs)
    target_total_dur_sec = route.duration_minutes * 60.0
    dur_scale = (target_total_dur_sec / raw_dur_sum) if raw_dur_sum > 0 else 1.0

    cum_dist = [0.0]
    cum_dur_sec = [0.0]
    for d, t in zip(raw_dists, raw_durs):
        cum_dist.append(cum_dist[-1] + d * dist_scale)
        cum_dur_sec.append(cum_dur_sec[-1] + t * dur_scale)

    total_dist = cum_dist[-1]
    targets: list[float] = [0.0]
    next_mile = float(interval_miles)
    while next_mile < total_dist - 0.25:
        targets.append(next_mile)
        next_mile += float(interval_miles)
    if total_dist > 0.25:
        targets.append(total_dist)

    checkpoints: list[RouteCheckpointSpec] = []
    edge_idx = 0
    for seq, target_mile in enumerate(targets):
        while edge_idx < edge_count - 1 and cum_dist[edge_idx + 1] < target_mile:
            edge_idx += 1

        d0 = cum_dist[edge_idx]
        d1 = cum_dist[edge_idx + 1]
        span = d1 - d0
        frac = 0.0 if span <= 1e-9 else max(0.0, min(1.0, (target_mile - d0) / span))

        lat0, lon0 = coords[edge_idx]
        lat1, lon1 = coords[edge_idx + 1]
        lat = lat0 + (lat1 - lat0) * frac
        lon = lon0 + (lon1 - lon0) * frac

        t0 = cum_dur_sec[edge_idx]
        t1 = cum_dur_sec[edge_idx + 1]
        elapsed_sec = t0 + (t1 - t0) * frac
        eta_utc = departure_utc + timedelta(seconds=elapsed_sec)

        checkpoints.append(
            RouteCheckpointSpec(
                sequence_index=seq,
                latitude=round(lat, 6),
                longitude=round(lon, 6),
                distance_miles=round(target_mile, 2),
                estimated_arrival_utc=eta_utc,
                is_endpoint=(seq == 0 or seq == len(targets) - 1),
            )
        )

    return CheckpointGenerationResult(
        checkpoints=checkpoints,
        eta_method=eta_method,
        eta_method_note=eta_method_note,
    )
