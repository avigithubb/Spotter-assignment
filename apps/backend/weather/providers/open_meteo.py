"""Open-Meteo weather forecast provider with batching, unit conversion, and Redis caching."""

from __future__ import annotations

import copy
import logging
import math
from datetime import datetime, timedelta, timezone
from typing import Any

from django.conf import settings

from common.cache import build_cache_key, safe_cache_get, safe_cache_set
from common.exceptions import DomainError, ExternalServiceError
from common.http import request_json
from weather.providers import HourlyForecastSlot, LocationWeatherForecast, WeatherProvider

logger = logging.getLogger(__name__)

_MEASUREMENT_NOTE = (
    "Open-Meteo hourly 'rain' and 'snowfall' represent accumulated totals over the "
    "preceding 1-hour interval converted to inches (hourly mean intensity in in/hr); "
    "sub-hourly peak bursts within an hour are smoothed across the 1-hour window. "
    "Wind speed is 10m wind converted to mph."
)

_CURRENT_MODEL_DISCLAIMER = (
    "Model-based current weather conditions from Open-Meteo numerical weather prediction "
    "(15-minute/hourly model assimilation), not direct ground-station sensor telemetry."
)

ALLOWED_WEATHER_VARIABLES: tuple[str, ...] = (
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "wind_speed_10m",
    "wind_direction_10m",
    "wind_gusts_10m",
    "precipitation",
    "rain",
    "snowfall",
    "weather_code",
    "cloud_cover",
)

WMO_WEATHER_CODES: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


def decode_wmo_weather_code(code: int | float | None) -> str | None:
    if code is None:
        return None
    try:
        int_code = int(code)
    except (TypeError, ValueError):
        return None
    return WMO_WEATHER_CODES.get(int_code, f"Weather code {int_code}")


def _degrees_to_cardinal(degrees: float | None) -> str | None:
    if degrees is None:
        return None
    dirs = (
        "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
        "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
    )
    idx = int((float(degrees) % 360.0) / 22.5 + 0.5) % 16
    return dirs[idx]


def _convert_temperature(value: float | None, unit: str) -> tuple[float | None, float | None]:
    if value is None:
        return None, None
    u = unit.strip().lower()
    val = float(value)
    if u in {"°c", "c", "celsius"}:
        return round(val, 1), round(val * 9.0 / 5.0 + 32.0, 1)
    if u in {"°f", "f", "fahrenheit"}:
        return round((val - 32.0) * 5.0 / 9.0, 1), round(val, 1)
    raise ValueError(f"Unsupported temperature unit from provider: {unit}")


def _convert_wind_to_mph(value: float | None, unit: str) -> float | None:
    if value is None:
        return None
    u = unit.strip().lower()
    if u in {"mp/h", "mph"}:
        return float(value)
    if u in {"km/h", "kmh"}:
        return float(value) * 0.621371
    if u in {"m/s", "ms"}:
        return float(value) * 2.236936
    if u in {"kn", "kts", "knots"}:
        return float(value) * 1.150779
    raise ValueError(f"Unsupported wind speed unit from provider: {unit}")


def _convert_wind_both(value: float | None, unit: str) -> tuple[float | None, float | None]:
    mph = _convert_wind_to_mph(value, unit)
    if mph is None:
        return None, None
    return round(mph, 1), round(mph / 0.621371, 1)


def _convert_precip_to_inches_per_hour(value: float | None, unit: str) -> float | None:
    if value is None:
        return None
    u = unit.strip().lower()
    if u in {"inch", "in", "inches", "in/h", "in/hr"}:
        return float(value)
    if u in {"mm", "mm/h"}:
        return float(value) / 25.4
    if u in {"cm", "cm/h"}:
        return float(value) / 2.54
    raise ValueError(f"Unsupported precipitation unit from provider: {unit}")


def _convert_precip_in_and_mm(value: float | None, unit: str) -> tuple[float | None, float | None]:
    inches = _convert_precip_to_inches_per_hour(value, unit)
    if inches is None:
        return None, None
    return round(inches, 3), round(inches * 25.4, 2)


def _convert_snow_in_and_cm(value: float | None, unit: str) -> tuple[float | None, float | None]:
    inches = _convert_precip_to_inches_per_hour(value, unit)
    if inches is None:
        return None, None
    return round(inches, 3), round(inches * 2.54, 2)


def _parse_utc_iso(ts: str, utc_offset_seconds: int = 0) -> datetime:
    cleaned = ts.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        tz = timezone(timedelta(seconds=utc_offset_seconds))
        return dt.replace(tzinfo=tz).astimezone(timezone.utc)
    return dt.astimezone(timezone.utc)


def _validate_coordinates(lat: float, lon: float) -> tuple[float, float]:
    try:
        lat_f = float(lat)
        lon_f = float(lon)
    except (TypeError, ValueError) as exc:
        raise DomainError("Latitude and longitude must be valid numeric coordinates.") from exc
    if not (math.isfinite(lat_f) and math.isfinite(lon_f)):
        raise DomainError("Latitude and longitude must be finite numbers.")
    if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
        raise DomainError("Coordinates out of range: latitude [-90, 90], longitude [-180, 180].")
    return lat_f, lon_f


def _floor_utc_bucket(dt: datetime, interval_minutes: int) -> datetime:
    utc = dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    floored_min = (utc.minute // interval_minutes) * interval_minutes
    return utc.replace(minute=floored_min, second=0, microsecond=0)


class OpenMeteoWeatherProvider(WeatherProvider):
    """Fetches hourly and current model-based weather from Open-Meteo."""

    name = "open_meteo"
    MAX_BATCH_SIZE = 80

    def _cache_key(self, lat: float, lon: float, past_days: int, forecast_days: int) -> str:
        hour_bucket = _floor_utc_bucket(datetime.now(timezone.utc), 60)
        return build_cache_key(
            "weather",
            lat=lat,
            lon=lon,
            precision=2,
            variables=[
                "wind_speed_10m",
                "rain",
                "snowfall",
                "temperature_2m",
                "relative_humidity_2m",
                "wind_direction_10m",
                "wind_gusts_10m",
                "precipitation",
                "weather_code",
            ],
            timestamp=hour_bucket,
            params={
                "provider": self.name,
                "past_days": past_days,
                "forecast_days": forecast_days,
                "units": "imperial_c_utc",
            },
        )

    def _parse_single_location(
        self, lat: float, lon: float, payload: dict[str, Any]
    ) -> LocationWeatherForecast:
        units = payload.get("hourly_units") or {}
        wind_unit = units.get("wind_speed_10m", "mp/h")
        gust_unit = units.get("wind_gusts_10m", wind_unit)
        rain_unit = units.get("rain", "inch")
        snow_unit = units.get("snowfall", "inch")
        precip_unit = units.get("precipitation", "inch")
        temp_unit = units.get("temperature_2m", "°C")
        utc_offset = int(payload.get("utc_offset_seconds") or 0)

        hourly = payload.get("hourly") or {}
        times = hourly.get("time") or []
        winds = hourly.get("wind_speed_10m") or []
        rains = hourly.get("rain") or []
        snows = hourly.get("snowfall") or []
        temps = hourly.get("temperature_2m") or []
        hums = hourly.get("relative_humidity_2m") or []
        wdirs = hourly.get("wind_direction_10m") or []
        gusts = hourly.get("wind_gusts_10m") or []
        precips = hourly.get("precipitation") or []
        wcodes = hourly.get("weather_code") or []

        slots: list[HourlyForecastSlot] = []
        for idx, time_str in enumerate(times):
            raw_w = winds[idx] if idx < len(winds) else None
            raw_r = rains[idx] if idx < len(rains) else None
            raw_s = snows[idx] if idx < len(snows) else None
            raw_t = temps[idx] if idx < len(temps) else None
            raw_h = hums[idx] if idx < len(hums) else None
            raw_d = wdirs[idx] if idx < len(wdirs) else None
            raw_g = gusts[idx] if idx < len(gusts) else None
            raw_p = precips[idx] if idx < len(precips) else None
            raw_wc = wcodes[idx] if idx < len(wcodes) else None

            temp_c, temp_f = _convert_temperature(raw_t, temp_unit) if raw_t is not None else (None, None)
            wdir_deg = round(float(raw_d), 0) if raw_d is not None else None
            wcode = int(raw_wc) if raw_wc is not None else None

            slots.append(
                HourlyForecastSlot(
                    timestamp_utc=_parse_utc_iso(time_str, utc_offset),
                    wind_mph=_convert_wind_to_mph(raw_w, wind_unit),
                    rain_in_hr=_convert_precip_to_inches_per_hour(raw_r, rain_unit),
                    snow_in_hr=_convert_precip_to_inches_per_hour(raw_s, snow_unit),
                    temperature_c=temp_c,
                    temperature_f=temp_f,
                    relative_humidity_pct=round(float(raw_h), 0) if raw_h is not None else None,
                    wind_direction_deg=wdir_deg,
                    wind_direction_cardinal=_degrees_to_cardinal(wdir_deg),
                    wind_gusts_mph=_convert_wind_to_mph(raw_g, gust_unit),
                    precipitation_in_hr=_convert_precip_to_inches_per_hour(raw_p, precip_unit),
                    weather_code=wcode,
                    weather_condition=decode_wmo_weather_code(wcode),
                )
            )

        return LocationWeatherForecast(
            lat=lat,
            lon=lon,
            provider=self.name,
            hourly=slots,
            measurement_note=_MEASUREMENT_NOTE,
        )

    def fetch_forecasts(
        self,
        coordinates: list[tuple[float, float]],
        *,
        start_utc: datetime,
        end_utc: datetime,
    ) -> list[LocationWeatherForecast]:
        if not coordinates:
            return []

        now_utc = datetime.now(timezone.utc)
        past_days = 1 if start_utc < now_utc - timedelta(hours=1) else 0
        days_ahead = max(1, min(16, int((end_utc - now_utc).total_seconds() // 86400) + 3))

        results: list[LocationWeatherForecast | None] = [None] * len(coordinates)
        missing_indices: list[int] = []
        coord_keys: list[str] = []

        for i, (lat, lon) in enumerate(coordinates):
            key = self._cache_key(lat, lon, past_days, days_ahead)
            coord_keys.append(key)
            cached = safe_cache_get(key)
            if cached is not None:
                results[i] = cached
            else:
                missing_indices.append(i)

        base_url = settings.OPEN_METEO_BASE_URL.rstrip("/")
        url = f"{base_url}/v1/forecast"

        for batch_start in range(0, len(missing_indices), self.MAX_BATCH_SIZE):
            batch_idx = missing_indices[batch_start : batch_start + self.MAX_BATCH_SIZE]
            lats = ",".join(f"{coordinates[i][0]:.4f}" for i in batch_idx)
            lons = ",".join(f"{coordinates[i][1]:.4f}" for i in batch_idx)
            params: dict[str, Any] = {
                "latitude": lats,
                "longitude": lons,
                "hourly": (
                    "wind_speed_10m,rain,snowfall,temperature_2m,relative_humidity_2m,"
                    "wind_direction_10m,wind_gusts_10m,precipitation,weather_code"
                ),
                "temperature_unit": "celsius",
                "precipitation_unit": "inch",
                "wind_speed_unit": "mph",
                "timezone": "UTC",
                "forecast_days": days_ahead,
            }
            if past_days:
                params["past_days"] = past_days

            data = request_json(
                "GET",
                url,
                params=params,
                provider_name="Open-Meteo",
            )

            if isinstance(data, dict) and data.get("error"):
                raise ExternalServiceError(
                    str(data.get("reason") or "Open-Meteo returned an error response.")
                )

            items = data if isinstance(data, list) else [data]
            if len(items) != len(batch_idx):
                logger.warning(
                    "Open-Meteo returned %d items for %d requested coords",
                    len(items),
                    len(batch_idx),
                )

            ttl = int(
                getattr(
                    settings,
                    "WEATHER_FORECAST_CACHE_TTL_SECONDS",
                    getattr(settings, "CACHE_TTL_SECONDS", 900),
                )
            )
            for pos, orig_idx in enumerate(batch_idx):
                lat, lon = coordinates[orig_idx]
                item_payload = items[pos] if pos < len(items) else {}
                if not isinstance(item_payload, dict) or item_payload.get("error"):
                    continue
                forecast = self._parse_single_location(lat, lon, item_payload)
                results[orig_idx] = forecast
                if forecast.hourly:
                    safe_cache_set(coord_keys[orig_idx], forecast, timeout=ttl)

        return [
            r
            if r is not None
            else LocationWeatherForecast(
                lat=coordinates[i][0],
                lon=coordinates[i][1],
                provider=self.name,
                hourly=[],
                measurement_note=_MEASUREMENT_NOTE,
            )
            for i, r in enumerate(results)
        ]

    def _parse_current_conditions(self, payload: dict[str, Any]) -> dict[str, Any]:
        units = payload.get("current_units") or {}
        cur = payload.get("current") or {}
        utc_offset = int(payload.get("utc_offset_seconds") or 0)

        temp_c, temp_f = _convert_temperature(
            cur.get("temperature_2m"), units.get("temperature_2m", "°C")
        )
        app_c, app_f = _convert_temperature(
            cur.get("apparent_temperature"), units.get("apparent_temperature", "°C")
        )
        wind_mph, wind_kmh = _convert_wind_both(
            cur.get("wind_speed_10m"), units.get("wind_speed_10m", "mp/h")
        )
        gust_mph, gust_kmh = _convert_wind_both(
            cur.get("wind_gusts_10m"), units.get("wind_gusts_10m", "mp/h")
        )
        precip_in, precip_mm = _convert_precip_in_and_mm(
            cur.get("precipitation"), units.get("precipitation", "inch")
        )
        rain_in, rain_mm = _convert_precip_in_and_mm(
            cur.get("rain"), units.get("rain", "inch")
        )
        snow_in, snow_cm = _convert_snow_in_and_cm(
            cur.get("snowfall"), units.get("snowfall", "inch")
        )

        wind_dir_raw = cur.get("wind_direction_10m")
        wind_dir_deg = round(float(wind_dir_raw), 0) if wind_dir_raw is not None else None
        humidity_raw = cur.get("relative_humidity_2m")
        cloud_raw = cur.get("cloud_cover")
        w_code_raw = cur.get("weather_code")
        w_code = int(w_code_raw) if w_code_raw is not None else None

        obs_time_raw = cur.get("time")
        obs_time_utc = (
            _parse_utc_iso(str(obs_time_raw), utc_offset).isoformat()
            if obs_time_raw
            else None
        )

        return {
            "temperature_c": temp_c,
            "temperature_f": temp_f,
            "apparent_temperature_c": app_c,
            "apparent_temperature_f": app_f,
            "relative_humidity_pct": round(float(humidity_raw), 0) if humidity_raw is not None else None,
            "wind_speed_mph": wind_mph,
            "wind_speed_kmh": wind_kmh,
            "wind_direction_deg": wind_dir_deg,
            "wind_direction_cardinal": _degrees_to_cardinal(wind_dir_deg),
            "wind_gusts_mph": gust_mph,
            "wind_gusts_kmh": gust_kmh,
            "precipitation_in": precip_in,
            "precipitation_mm": precip_mm,
            "rain_in": rain_in,
            "rain_mm": rain_mm,
            "snowfall_in": snow_in,
            "snowfall_cm": snow_cm,
            "weather_code": w_code,
            "weather_condition": decode_wmo_weather_code(w_code),
            "cloud_cover_pct": round(float(cloud_raw), 0) if cloud_raw is not None else None,
            "observation_time_utc": obs_time_utc,
            "timezone": payload.get("timezone") or "UTC",
            "utc_offset_seconds": utc_offset,
            "data_classification": "model_based_current_conditions",
            "measurement_note": _CURRENT_MODEL_DISCLAIMER,
        }

    def _parse_detailed_hourly(
        self, payload: dict[str, Any], *, forecast_hours: int
    ) -> list[dict[str, Any]]:
        units = payload.get("hourly_units") or {}
        hourly = payload.get("hourly") or {}
        utc_offset = int(payload.get("utc_offset_seconds") or 0)
        times = hourly.get("time") or []

        def _at(field: str, idx: int):
            arr = hourly.get(field)
            if not isinstance(arr, list) or idx >= len(arr):
                return None
            return arr[idx]

        now_floor = _floor_utc_bucket(datetime.now(timezone.utc), 60)
        slots: list[dict[str, Any]] = []
        for idx, time_str in enumerate(times):
            ts_utc = _parse_utc_iso(str(time_str), utc_offset)
            if ts_utc < now_floor - timedelta(hours=1):
                continue

            temp_c, temp_f = _convert_temperature(
                _at("temperature_2m", idx), units.get("temperature_2m", "°C")
            )
            app_c, app_f = _convert_temperature(
                _at("apparent_temperature", idx), units.get("apparent_temperature", "°C")
            )
            wind_mph, wind_kmh = _convert_wind_both(
                _at("wind_speed_10m", idx), units.get("wind_speed_10m", "mp/h")
            )
            gust_mph, _ = _convert_wind_both(
                _at("wind_gusts_10m", idx), units.get("wind_gusts_10m", "mp/h")
            )
            precip_in, precip_mm = _convert_precip_in_and_mm(
                _at("precipitation", idx), units.get("precipitation", "inch")
            )
            rain_in, _ = _convert_precip_in_and_mm(
                _at("rain", idx), units.get("rain", "inch")
            )
            snow_in, _ = _convert_snow_in_and_cm(
                _at("snowfall", idx), units.get("snowfall", "inch")
            )
            wind_dir_raw = _at("wind_direction_10m", idx)
            wind_dir_deg = round(float(wind_dir_raw), 0) if wind_dir_raw is not None else None
            hum_raw = _at("relative_humidity_2m", idx)
            cloud_raw = _at("cloud_cover", idx)
            w_code_raw = _at("weather_code", idx)
            w_code = int(w_code_raw) if w_code_raw is not None else None

            slots.append(
                {
                    "timestamp_utc": ts_utc.isoformat(),
                    "temperature_c": temp_c,
                    "temperature_f": temp_f,
                    "apparent_temperature_c": app_c,
                    "apparent_temperature_f": app_f,
                    "relative_humidity_pct": round(float(hum_raw), 0) if hum_raw is not None else None,
                    "wind_speed_mph": wind_mph,
                    "wind_speed_kmh": wind_kmh,
                    "wind_direction_deg": wind_dir_deg,
                    "wind_direction_cardinal": _degrees_to_cardinal(wind_dir_deg),
                    "wind_gusts_mph": gust_mph,
                    "precipitation_in": precip_in,
                    "precipitation_mm": precip_mm,
                    "rain_in": rain_in,
                    "snowfall_in": snow_in,
                    "weather_code": w_code,
                    "weather_condition": decode_wmo_weather_code(w_code),
                    "cloud_cover_pct": round(float(cloud_raw), 0) if cloud_raw is not None else None,
                }
            )
            if len(slots) >= forecast_hours:
                break

        return slots

    def fetch_location_weather(
        self,
        lat: float,
        lon: float,
        *,
        variables: list[str] | None = None,
        forecast_hours: int = 24,
        forecast_days: int = 2,
        past_days: int = 0,
        timezone_name: str = "UTC",
        include_current: bool = True,
    ) -> dict[str, Any]:
        lat_f, lon_f = _validate_coordinates(lat, lon)
        active_vars = [v for v in (variables or ALLOWED_WEATHER_VARIABLES) if v in ALLOWED_WEATHER_VARIABLES]
        if not active_vars:
            active_vars = list(ALLOWED_WEATHER_VARIABLES)

        now_utc = datetime.now(timezone.utc)
        bucket_minutes = 5 if include_current else 60
        bucket_ts = _floor_utc_bucket(now_utc, bucket_minutes)
        tz_param = (timezone_name or "UTC").strip() or "UTC"
        req_days = max(forecast_days, min(16, (forecast_hours // 24) + 2))

        cache_key = build_cache_key(
            "weather_current" if include_current else "weather_point_forecast",
            lat=lat_f,
            lon=lon_f,
            precision=2,
            variables=active_vars,
            timestamp=bucket_ts,
            params={
                "provider": self.name,
                "forecast_hours": forecast_hours,
                "forecast_days": req_days,
                "past_days": past_days,
                "timezone": tz_param,
                "include_current": include_current,
            },
        )

        cached_payload = safe_cache_get(cache_key)
        if isinstance(cached_payload, dict) and "weather" in cached_payload:
            hit = copy.deepcopy(cached_payload)
            hit["cached"] = True
            return hit

        base_url = settings.OPEN_METEO_BASE_URL.rstrip("/")
        url = f"{base_url}/v1/forecast"
        vars_csv = ",".join(active_vars)
        params: dict[str, Any] = {
            "latitude": f"{lat_f:.4f}",
            "longitude": f"{lon_f:.4f}",
            "hourly": vars_csv,
            "temperature_unit": "celsius",
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timezone": tz_param,
            "forecast_days": req_days,
        }
        if include_current:
            params["current"] = vars_csv
        if past_days > 0:
            params["past_days"] = past_days

        data = request_json("GET", url, params=params, provider_name="Open-Meteo")
        if not isinstance(data, dict) or data.get("error"):
            reason = data.get("reason") if isinstance(data, dict) else "Invalid response"
            raise ExternalServiceError(f"Open-Meteo error: {reason}")
        if include_current and not data.get("current") and not data.get("hourly"):
            raise ExternalServiceError("Open-Meteo returned no weather observations or forecast data.")

        current_data = self._parse_current_conditions(data) if include_current else {}
        hourly_slots = self._parse_detailed_hourly(data, forecast_hours=forecast_hours)
        updated_at = datetime.now(timezone.utc).isoformat()

        report: dict[str, Any] = {
            "latitude": round(lat_f, 6),
            "longitude": round(lon_f, 6),
            "source": "Open-Meteo",
            "provider": self.name,
            "weather": current_data,
            "hourly_forecast": hourly_slots,
            "timezone": data.get("timezone") or tz_param,
            "utc_offset_seconds": int(data.get("utc_offset_seconds") or 0),
            "updated_at": updated_at,
            "cached": False,
            "data_classification": "model_based_forecast_and_analysis",
            "measurement_note": _CURRENT_MODEL_DISCLAIMER,
        }

        ttl = int(
            getattr(
                settings,
                "CURRENT_WEATHER_CACHE_TTL_SECONDS" if include_current else "WEATHER_FORECAST_CACHE_TTL_SECONDS",
                300 if include_current else 900,
            )
        )
        safe_cache_set(cache_key, report, timeout=ttl)
        return report
