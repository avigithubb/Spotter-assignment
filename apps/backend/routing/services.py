"""End-to-end route analysis orchestration service."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from django.db import transaction

from recommendations.services import RouteCandidate, recommend_routes
from risk_engine.services import RiskLevel, aggregate_route_risk, evaluate_checkpoint_risk
from routing.checkpoints import CheckpointGenerationResult, generate_route_checkpoints
from routing.models import RouteAnalysis, RouteOption, RouteRecommendation, WeatherCheckpoint
from routing.providers.directions import RoutingProvider, fetch_routes_cached
from weather.providers import WeatherProvider
from weather.services import (
    build_corridor_forecast_timeline,
    get_weather_provider,
    match_forecast_slot,
    sample_corridor_points,
)


def _simplify_geometry(
    coords: list[tuple[float, float]], max_points: int = 350
) -> list[list[float]]:
    if len(coords) <= max_points:
        return [[round(lat, 5), round(lon, 5)] for lat, lon in coords]
    stride = (len(coords) - 1) / (max_points - 1)
    indices = [int(round(i * stride)) for i in range(max_points - 1)] + [len(coords) - 1]
    return [[round(coords[i][0], 5), round(coords[i][1], 5)] for i in indices]


def analyze_routes(
    *,
    origin_label: str,
    origin_lat: float,
    origin_lon: float,
    destination_label: str,
    destination_lat: float,
    destination_lon: float,
    departure_datetime_utc: datetime,
    load_weight_lb: float,
    checkpoint_interval_miles: int,
    routing_provider: RoutingProvider | None = None,
    weather_provider: WeatherProvider | None = None,
) -> dict[str, Any]:
    """Execute routing -> checkpoint sampling -> weather fetch -> risk -> recommendation."""
    if departure_datetime_utc.tzinfo is None:
        dep_utc = departure_datetime_utc.replace(tzinfo=timezone.utc)
    else:
        dep_utc = departure_datetime_utc.astimezone(timezone.utc)

    routing_res = fetch_routes_cached(
        (origin_lat, origin_lon),
        (destination_lat, destination_lon),
        alternatives=3,
        provider=routing_provider,
    )

    # Generate checkpoints for every returned route
    cp_results: list[CheckpointGenerationResult] = [
        generate_route_checkpoints(
            r,
            interval_miles=checkpoint_interval_miles,
            departure_utc=dep_utc,
        )
        for r in routing_res.routes
    ]

    # Collect all checkpoint coords for one deduplicated batched weather call
    all_coords: list[tuple[float, float]] = []
    coord_index_map: dict[tuple[int, int], int] = {}
    max_eta = dep_utc
    for r_idx, cp_res in enumerate(cp_results):
        for c_idx, cp in enumerate(cp_res.checkpoints):
            coord_index_map[(r_idx, c_idx)] = len(all_coords)
            all_coords.append((cp.latitude, cp.longitude))
            if cp.estimated_arrival_utc > max_eta:
                max_eta = cp.estimated_arrival_utc

    active_weather_provider = weather_provider or get_weather_provider()
    forecasts = active_weather_provider.fetch_forecasts(
        all_coords, start_utc=dep_utc, end_utc=max_eta
    )

    # Evaluate checkpoint risk and route summaries
    route_payloads: list[dict[str, Any]] = []
    candidates: list[RouteCandidate] = []

    for r_idx, (raw_route, cp_res) in enumerate(zip(routing_res.routes, cp_results)):
        eval_rows: list[dict[str, Any]] = []
        cp_distances: list[float] = []
        cp_risks: list[RiskLevel | None] = []
        cp_missing: list[tuple[str, ...]] = []

        for c_idx, cp in enumerate(cp_res.checkpoints):
            fc = forecasts[coord_index_map[(r_idx, c_idx)]]
            slot, unavail_reason = match_forecast_slot(fc, cp.estimated_arrival_utc)

            if slot is None:
                risk_eval = evaluate_checkpoint_risk(
                    wind_mph=None,
                    rain_in_hr=None,
                    snow_in_hr=None,
                    load_weight_lb=load_weight_lb,
                )
                weather_available = False
                forecast_ts = None
                wind_val = None
                rain_val = None
                snow_val = None
                weather_details = {}
            else:
                risk_eval = evaluate_checkpoint_risk(
                    wind_mph=slot.wind_mph,
                    rain_in_hr=slot.rain_in_hr,
                    snow_in_hr=slot.snow_in_hr,
                    load_weight_lb=load_weight_lb,
                )
                weather_available = True
                forecast_ts = slot.timestamp_utc
                wind_val = slot.wind_mph
                rain_val = slot.rain_in_hr
                snow_val = slot.snow_in_hr
                weather_details = {
                    k: v
                    for k, v in {
                        "temperature_c": slot.temperature_c,
                        "temperature_f": slot.temperature_f,
                        "relative_humidity_pct": slot.relative_humidity_pct,
                        "wind_direction_deg": slot.wind_direction_deg,
                        "wind_direction_cardinal": slot.wind_direction_cardinal,
                        "wind_gusts_mph": (
                            round(slot.wind_gusts_mph, 2)
                            if slot.wind_gusts_mph is not None
                            else None
                        ),
                        "precipitation_in_hr": (
                            round(slot.precipitation_in_hr, 3)
                            if slot.precipitation_in_hr is not None
                            else None
                        ),
                        "weather_code": slot.weather_code,
                        "weather_condition": slot.weather_condition,
                    }.items()
                    if v is not None
                }
                if risk_eval.missing_fields:
                    unavail_reason = (
                        f"Missing weather field(s): {', '.join(risk_eval.missing_fields)}"
                    )

            cp_distances.append(cp.distance_miles)
            cp_risks.append(risk_eval.final_risk)
            cp_missing.append(risk_eval.missing_fields)

            eval_rows.append(
                {
                    "spec": cp,
                    "weather_available": weather_available,
                    "weather_unavailable_reason": unavail_reason or "",
                    "forecast_timestamp_utc": forecast_ts,
                    "wind_mph": round(wind_val, 2) if wind_val is not None else None,
                    "rain_in_hr": round(rain_val, 3) if rain_val is not None else None,
                    "snow_in_hr": round(snow_val, 3) if snow_val is not None else None,
                    "weather_details": weather_details,
                    "risk_eval": risk_eval,
                }
            )

        summary, seg_miles = aggregate_route_risk(
            checkpoint_distances=cp_distances,
            checkpoint_risks=cp_risks,
            total_distance_miles=raw_route.distance_miles,
            duration_minutes=raw_route.duration_minutes,
            checkpoint_missing_fields=cp_missing,
        )

        route_key = f"route-{raw_route.route_index}"
        candidates.append(
            RouteCandidate(route_id=route_key, name=raw_route.name, summary=summary)
        )
        route_payloads.append(
            {
                "route_key": route_key,
                "raw_route": raw_route,
                "cp_res": cp_res,
                "eval_rows": eval_rows,
                "summary": summary,
                "seg_miles": seg_miles,
            }
        )

    rec_result = recommend_routes(candidates)

    corridor_pts = sample_corridor_points(
        [r.coordinates_lat_lon for r in routing_res.routes],
        max_points=26,
    )
    corridor_timeline = build_corridor_forecast_timeline(
        corridor_pts,
        departure_utc=dep_utc,
        load_weight_lb=load_weight_lb,
        horizon_hours=48,
        provider=active_weather_provider,
    )

    # Persist analysis & return serialized API payload
    with transaction.atomic():
        analysis = RouteAnalysis.objects.create(
            origin_label=origin_label,
            origin_lat=origin_lat,
            origin_lon=origin_lon,
            destination_label=destination_label,
            destination_lat=destination_lat,
            destination_lon=destination_lon,
            departure_datetime_utc=dep_utc,
            load_weight_lb=load_weight_lb,
            checkpoint_interval_miles=checkpoint_interval_miles,
            routing_provider=routing_res.provider,
            weather_provider=active_weather_provider.name,
            alternatives_requested=routing_res.alternatives_requested,
            alternatives_returned=len(route_payloads),
            availability_note=routing_res.availability_note,
            corridor_points_json=[[lat, lon] for lat, lon in corridor_pts],
        )

        key_to_db_option: dict[str, RouteOption] = {}
        for item in route_payloads:
            raw = item["raw_route"]
            cp_res = item["cp_res"]
            s = item["summary"]
            simplified_geom = _simplify_geometry(raw.coordinates_lat_lon)
            db_option = RouteOption.objects.create(
                analysis=analysis,
                route_index=raw.route_index,
                name=raw.name,
                summary_text=raw.summary_text,
                geometry_lat_lon=simplified_geom,
                total_distance_miles=round(s.total_distance_miles, 2),
                duration_minutes=round(s.duration_minutes, 1),
                eta_method=cp_res.eta_method,
                eta_method_note=cp_res.eta_method_note,
                steps_json=[st.to_dict() for st in raw.steps[:80]],
                low_count=s.low_count,
                moderate_count=s.moderate_count,
                high_count=s.high_count,
                severe_count=s.severe_count,
                no_travel_count=s.no_travel_count,
                unknown_count=s.unknown_count,
                low_miles=round(s.low_miles, 2),
                moderate_miles=round(s.moderate_miles, 2),
                high_miles=round(s.high_miles, 2),
                severe_miles=round(s.severe_miles, 2),
                no_travel_miles=round(s.no_travel_miles, 2),
                unknown_miles=round(s.unknown_miles, 2),
                average_risk=round(s.average_risk, 3) if s.average_risk is not None else None,
                highest_risk=s.highest_risk,
                has_no_travel=s.has_no_travel,
                has_incomplete_weather=s.has_incomplete_weather,
            )
            key_to_db_option[item["route_key"]] = db_option

            checkpoint_objs = []
            for row, seg_m in zip(item["eval_rows"], item["seg_miles"]):
                spec = row["spec"]
                reval = row["risk_eval"].to_dict()
                checkpoint_objs.append(
                    WeatherCheckpoint(
                        route_option=db_option,
                        sequence_index=spec.sequence_index,
                        latitude=spec.latitude,
                        longitude=spec.longitude,
                        distance_miles=spec.distance_miles,
                        segment_miles=round(seg_m, 2),
                        estimated_arrival_utc=spec.estimated_arrival_utc,
                        forecast_timestamp_utc=row["forecast_timestamp_utc"],
                        weather_available=row["weather_available"],
                        weather_unavailable_reason=row["weather_unavailable_reason"],
                        wind_mph=row["wind_mph"],
                        rain_in_hr=row["rain_in_hr"],
                        snow_in_hr=row["snow_in_hr"],
                        wind_risk=reval["wind_risk"],
                        rain_risk=reval["rain_risk"],
                        snow_risk=reval["snow_risk"],
                        adjusted_wind_risk=reval["adjusted_wind_risk"],
                        final_risk=reval["final_risk"],
                        final_risk_score=reval["final_risk_score"],
                        applied_load_rules_json=reval["applied_load_rules"],
                        missing_fields_json=reval["missing_fields"],
                        weather_details_json=row["weather_details"],
                    )
                )
            WeatherCheckpoint.objects.bulk_create(checkpoint_objs)

        rec_dict = rec_result.to_dict()
        # Remap synthetic route_keys to persisted RouteOption UUIDs
        for ranked in rec_dict["ranked_routes"]:
            db_opt = key_to_db_option[ranked["route_id"]]
            ranked["route_id"] = str(db_opt.id)

        rec_db_opt = key_to_db_option[rec_dict["recommended_route_id"]]
        rec_dict["recommended_route_id"] = str(rec_db_opt.id)

        RouteRecommendation.objects.create(
            analysis=analysis,
            recommended_route=rec_db_opt,
            safety_status=rec_dict["safety_status"],
            headline=rec_dict["headline"],
            rationale=rec_dict["rationale"],
            comparisons_json=rec_dict["comparisons"],
            all_routes_unsafe=rec_dict["all_routes_unsafe"],
            warnings_json=rec_dict["warnings"],
            ranked_routes_json=rec_dict["ranked_routes"],
        )

    return serialize_analysis_response(analysis, corridor_timeline=corridor_timeline)


def serialize_analysis_response(
    analysis: RouteAnalysis,
    *,
    corridor_timeline: dict | None = None,
) -> dict[str, Any]:
    """Serialize a persisted RouteAnalysis into the clean REST API contract."""
    routes_data: list[dict[str, Any]] = []
    rec = getattr(analysis, "recommendation", None)
    ranked_lookup: dict[str, dict] = {}
    if rec:
        ranked_lookup = {item["route_id"]: item for item in rec.ranked_routes_json}

    for opt in analysis.route_options.prefetch_related("checkpoints").all():
        opt_id = str(opt.id)
        rank_info = ranked_lookup.get(opt_id, {})
        routes_data.append(
            {
                "id": opt_id,
                "route_index": opt.route_index,
                "name": opt.name,
                "summary_text": opt.summary_text,
                "rank": rank_info.get("rank", opt.route_index),
                "is_recommended": rank_info.get("is_recommended", False),
                "safety_status": rank_info.get("safety_status", "unknown"),
                "warning_message": rank_info.get("warning_message"),
                "geometry": opt.geometry_lat_lon,
                "total_distance_miles": opt.total_distance_miles,
                "duration_minutes": opt.duration_minutes,
                "eta_method": opt.eta_method,
                "eta_method_note": opt.eta_method_note,
                "steps": opt.steps_json,
                "risk_summary": {
                    "total_distance_miles": opt.total_distance_miles,
                    "duration_minutes": opt.duration_minutes,
                    "checkpoint_count": opt.checkpoints.count(),
                    "counts": {
                        "low": opt.low_count,
                        "moderate": opt.moderate_count,
                        "high": opt.high_count,
                        "severe": opt.severe_count,
                        "no_travel": opt.no_travel_count,
                        "unknown": opt.unknown_count,
                    },
                    "exposure_miles": {
                        "low": opt.low_miles,
                        "moderate": opt.moderate_miles,
                        "high": opt.high_miles,
                        "severe": opt.severe_miles,
                        "no_travel": opt.no_travel_miles,
                        "unknown": opt.unknown_miles,
                    },
                    "average_risk": opt.average_risk,
                    "highest_risk": opt.highest_risk,
                    "has_no_travel": opt.has_no_travel,
                    "has_incomplete_weather": opt.has_incomplete_weather,
                },
                "checkpoints": [
                    {
                        "id": cp.id,
                        "sequence_index": cp.sequence_index,
                        "latitude": cp.latitude,
                        "longitude": cp.longitude,
                        "distance_miles": cp.distance_miles,
                        "segment_miles": cp.segment_miles,
                        "estimated_arrival_utc": cp.estimated_arrival_utc.isoformat(),
                        "forecast_timestamp_utc": (
                            cp.forecast_timestamp_utc.isoformat()
                            if cp.forecast_timestamp_utc
                            else None
                        ),
                        "weather_available": cp.weather_available,
                        "weather_unavailable_reason": cp.weather_unavailable_reason,
                        "wind_mph": cp.wind_mph,
                        "rain_in_hr": cp.rain_in_hr,
                        "snow_in_hr": cp.snow_in_hr,
                        "wind_risk": cp.wind_risk,
                        "rain_risk": opt_val_or_none(cp.rain_risk),
                        "snow_risk": opt_val_or_none(cp.snow_risk),
                        "adjusted_wind_risk": cp.adjusted_wind_risk,
                        "final_risk": cp.final_risk,
                        "final_risk_score": cp.final_risk_score,
                        "applied_load_rules": cp.applied_load_rules_json,
                        "missing_fields": cp.missing_fields_json,
                        "temperature_c": (cp.weather_details_json or {}).get("temperature_c"),
                        "temperature_f": (cp.weather_details_json or {}).get("temperature_f"),
                        "relative_humidity_pct": (cp.weather_details_json or {}).get("relative_humidity_pct"),
                        "wind_direction_deg": (cp.weather_details_json or {}).get("wind_direction_deg"),
                        "wind_direction_cardinal": (cp.weather_details_json or {}).get("wind_direction_cardinal"),
                        "wind_gusts_mph": (cp.weather_details_json or {}).get("wind_gusts_mph"),
                        "precipitation_in_hr": (cp.weather_details_json or {}).get("precipitation_in_hr"),
                        "weather_code": (cp.weather_details_json or {}).get("weather_code"),
                        "weather_condition": (cp.weather_details_json or {}).get("weather_condition"),
                    }
                    for cp in opt.checkpoints.all()
                ],
            }
        )

    routes_data.sort(key=lambda r: r["rank"])

    recommendation_payload = None
    if rec:
        recommendation_payload = {
            "recommended_route_id": str(rec.recommended_route_id),
            "recommended_route_name": rec.recommended_route.name,
            "safety_status": rec.safety_status,
            "headline": rec.headline,
            "rationale": rec.rationale,
            "comparisons": rec.comparisons_json,
            "all_routes_unsafe": rec.all_routes_unsafe,
            "warnings": rec.warnings_json,
            "ranked_routes": rec.ranked_routes_json,
        }

    return {
        "analysis_id": str(analysis.id),
        "created_at": analysis.created_at.isoformat(),
        "request": {
            "origin": {
                "label": analysis.origin_label,
                "lat": analysis.origin_lat,
                "lon": analysis.origin_lon,
            },
            "destination": {
                "label": analysis.destination_label,
                "lat": analysis.destination_lat,
                "lon": analysis.destination_lon,
            },
            "departure_datetime_utc": analysis.departure_datetime_utc.isoformat(),
            "load_weight_lb": analysis.load_weight_lb,
            "checkpoint_interval_miles": analysis.checkpoint_interval_miles,
        },
        "providers": {
            "routing": analysis.routing_provider,
            "weather": analysis.weather_provider,
        },
        "alternatives_requested": analysis.alternatives_requested,
        "alternatives_returned": analysis.alternatives_returned,
        "availability_note": analysis.availability_note,
        "recommendation": recommendation_payload,
        "routes": routes_data,
        "corridor_forecast": corridor_timeline,
    }


def opt_val_or_none(val: str | None) -> str | None:
    return val if val else None
