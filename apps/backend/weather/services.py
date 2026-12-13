"""Weather forecasting domain services and corridor 0-48h timeline builder."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Iterable

from django.conf import settings

from risk_engine.services import ORDINAL_RISK_SCORES, evaluate_checkpoint_risk
from routing.providers.geocoding import reverse_geocode_cached
from weather.providers import HourlyForecastSlot, LocationWeatherForecast, WeatherProvider
from weather.providers.open_meteo import OpenMeteoWeatherProvider


def get_weather_provider() -> WeatherProvider:
    provider_name = getattr(settings, "WEATHER_PROVIDER", "open_meteo").lower()
    if provider_name == "open_meteo":
        return OpenMeteoWeatherProvider()
    raise ValueError(f"Unsupported weather provider configured: {provider_name}")


def match_forecast_slot(
    forecast: LocationWeatherForecast,
    target_utc: datetime,
    *,
    max_delta_minutes: int = 90,
) -> tuple[HourlyForecastSlot | None, str | None]:
    """Match the hourly forecast slot closest to target_utc within max_delta_minutes."""
    if target_utc.tzinfo is None:
        target_utc = target_utc.replace(tzinfo=timezone.utc)
    else:
        target_utc = target_utc.astimezone(timezone.utc)

    if not forecast.hourly:
        return None, "Weather provider returned no hourly forecast slots for this location."

    best_slot: HourlyForecastSlot | None = None
    best_diff_sec = float("inf")
    for slot in forecast.hourly:
        diff = abs((slot.timestamp_utc - target_utc).total_seconds())
        if diff < best_diff_sec:
            best_diff_sec = diff
            best_slot = slot

    if best_slot is None or best_diff_sec > max_delta_minutes * 60:
        return (
            None,
            "Estimated arrival time is outside the weather provider's forecast horizon.",
        )
    return best_slot, None


def sample_corridor_points(
    route_geometries: Iterable[list[tuple[float, float]]],
    *,
    max_points: int = 28,
) -> list[tuple[float, float]]:
    """Select evenly distributed unique (lat, lon) points across all route corridors."""
    all_pts: list[tuple[float, float]] = []
    for geom in route_geometries:
        if not geom:
            continue
        step = max(1, len(geom) // 12)
        sampled = geom[::step]
        if geom[-1] not in sampled:
            sampled.append(geom[-1])
        all_pts.extend(sampled)

    # Deduplicate at ~0.08 deg (~5.5 mi) granularity to stay compact and cache-friendly
    seen: set[tuple[float, float]] = set()
    unique: list[tuple[float, float]] = []
    for lat, lon in all_pts:
        key = (round(lat, 1), round(lon, 1))
        if key not in seen:
            seen.add(key)
            unique.append((round(lat, 4), round(lon, 4)))

    if len(unique) <= max_points:
        return unique

    stride = len(unique) / max_points
    return [unique[int(i * stride)] for i in range(max_points)]


def build_corridor_forecast_timeline(
    corridor_points: list[tuple[float, float]],
    *,
    departure_utc: datetime,
    load_weight_lb: float,
    horizon_hours: int = 48,
    provider: WeatherProvider | None = None,
) -> dict:
    """Build a 0..48h hourly forecast grid along the trip corridor for heatmap visualization.

    This timeline is explicitly separate from checkpoint ETA risk evaluation so scrubbing
    the forecast slider explores temporal corridor conditions without altering official
    route recommendations.
    """
    if departure_utc.tzinfo is None:
        departure_utc = departure_utc.replace(tzinfo=timezone.utc)
    else:
        departure_utc = departure_utc.astimezone(timezone.utc)

    if not corridor_points:
        return {
            "departure_utc": departure_utc.isoformat(),
            "horizon_hours": horizon_hours,
            "interpolation_method": "Inverse Distance Weighting (IDW) over corridor sample points",
            "measurement_note": "",
            "points": [],
            "hours": [],
        }

    weather_provider = provider or get_weather_provider()
    end_utc = departure_utc + timedelta(hours=horizon_hours)
    forecasts = weather_provider.fetch_forecasts(
        corridor_points, start_utc=departure_utc, end_utc=end_utc
    )

    hours_payload: list[dict] = []
    has_precip = False
    has_temp = False
    has_wind = False
    has_rain = False
    has_snow = False
    has_risk = False

    for offset in range(horizon_hours + 1):
        target_ts = departure_utc + timedelta(hours=offset)
        entries: list[list[float | str | None]] = []
        details_entries: list[dict[str, float | str | None]] = []
        available_count = 0
        for fc in forecasts:
            slot, _ = match_forecast_slot(fc, target_ts)
            if slot is None:
                entries.append([None, None, None, None, "Unknown"])
                details_entries.append({})
                continue
            available_count += 1
            risk_eval = evaluate_checkpoint_risk(
                wind_mph=slot.wind_mph,
                rain_in_hr=slot.rain_in_hr,
                snow_in_hr=slot.snow_in_hr,
                load_weight_lb=load_weight_lb,
            )
            score = (
                ORDINAL_RISK_SCORES[risk_eval.final_risk]
                if risk_eval.final_risk
                else None
            )
            if slot.wind_mph is not None:
                has_wind = True
            if slot.rain_in_hr is not None:
                has_rain = True
            if slot.snow_in_hr is not None:
                has_snow = True
            if score is not None:
                has_risk = True
            if slot.precipitation_in_hr is not None:
                has_precip = True
            if slot.temperature_f is not None or slot.temperature_c is not None:
                has_temp = True

            entries.append(
                [
                    round(slot.wind_mph, 2) if slot.wind_mph is not None else None,
                    round(slot.rain_in_hr, 3) if slot.rain_in_hr is not None else None,
                    round(slot.snow_in_hr, 3) if slot.snow_in_hr is not None else None,
                    score,
                    risk_eval.final_risk.label if risk_eval.final_risk else "Unknown",
                ]
            )
            details_entries.append(
                {
                    "precipitation_in_hr": (
                        round(slot.precipitation_in_hr, 3)
                        if slot.precipitation_in_hr is not None
                        else None
                    ),
                    "temperature_f": slot.temperature_f,
                    "temperature_c": slot.temperature_c,
                    "wind_direction_cardinal": slot.wind_direction_cardinal,
                    "wind_gusts_mph": (
                        round(slot.wind_gusts_mph, 1)
                        if slot.wind_gusts_mph is not None
                        else None
                    ),
                    "relative_humidity_pct": slot.relative_humidity_pct,
                    "weather_condition": slot.weather_condition,
                }
            )
        hours_payload.append(
            {
                "offset_hours": offset,
                "timestamp_utc": target_ts.isoformat(),
                "available_points": available_count,
                "values": entries,
                "details": details_entries,
            }
        )

    available_layers = [
        layer
        for layer, present in (
            ("risk", has_risk),
            ("precipitation", has_precip),
            ("rain", has_rain),
            ("snow", has_snow),
            ("wind", has_wind),
            ("temperature", has_temp),
        )
        if present
    ]

    measurement_note = forecasts[0].measurement_note if forecasts else ""
    return {
        "departure_utc": departure_utc.isoformat(),
        "horizon_hours": horizon_hours,
        "interpolation_method": (
            "Inverse Distance Weighting (IDW) over sampled corridor forecast nodes "
            "(25-mile corridor mask)"
        ),
        "measurement_note": measurement_note,
        "available_layers": available_layers,
        "points": [[round(lat, 4), round(lon, 4)] for lat, lon in corridor_points],
        "hours": hours_payload,
    }


def get_current_location_weather(
    latitude: float,
    longitude: float,
    *,
    location_name: str | None = None,
    timezone_name: str = "UTC",
    forecast_hours: int = 24,
    variables: list[str] | None = None,
    provider: WeatherProvider | None = None,
) -> dict[str, Any]:
    """Fetch current model-based weather and short-term forecast for a location, separate from route risk."""
    weather_provider = provider or get_weather_provider()
    report = weather_provider.fetch_location_weather(
        latitude,
        longitude,
        variables=variables,
        forecast_hours=forecast_hours,
        timezone_name=timezone_name,
        include_current=True,
    )

    cleaned_name = (location_name or "").strip()
    place = reverse_geocode_cached(latitude, longitude)
    resolved_name = cleaned_name or place.label

    return {
        "location": {
            "latitude": round(float(latitude), 6),
            "longitude": round(float(longitude), 6),
            "name": resolved_name,
            "city": place.city,
            "state": place.state,
            "country": place.country,
        },
        "weather": report["weather"],
        "hourly_forecast": report["hourly_forecast"],
        "timezone": report.get("timezone", timezone_name),
        "utc_offset_seconds": report.get("utc_offset_seconds", 0),
        "updated_at": report["updated_at"],
        "source": report["source"],
        "provider": report["provider"],
        "cached": report["cached"],
        "data_classification": report["data_classification"],
        "measurement_note": report["measurement_note"],
    }


def get_point_weather_forecast(
    latitude: float,
    longitude: float,
    *,
    forecast_hours: int = 24,
    forecast_days: int = 2,
    past_days: int = 0,
    timezone_name: str = "UTC",
    variables: list[str] | None = None,
    provider: WeatherProvider | None = None,
) -> dict[str, Any]:
    """Fetch short-term hourly forecast for a single latitude/longitude coordinate."""
    weather_provider = provider or get_weather_provider()
    report = weather_provider.fetch_location_weather(
        latitude,
        longitude,
        variables=variables,
        forecast_hours=forecast_hours,
        forecast_days=forecast_days,
        past_days=past_days,
        timezone_name=timezone_name,
        include_current=True,
    )
    return {
        "location": {
            "latitude": round(float(latitude), 6),
            "longitude": round(float(longitude), 6),
        },
        "current": report["weather"],
        "hourly_forecast": report["hourly_forecast"],
        "forecast_hours": forecast_hours,
        "forecast_days": forecast_days,
        "past_days": past_days,
        "timezone": report.get("timezone", timezone_name),
        "utc_offset_seconds": report.get("utc_offset_seconds", 0),
        "updated_at": report["updated_at"],
        "source": report["source"],
        "provider": report["provider"],
        "cached": report["cached"],
        "data_classification": report["data_classification"],
        "measurement_note": report["measurement_note"],
    }
