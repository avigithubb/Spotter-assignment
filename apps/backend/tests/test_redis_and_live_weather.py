"""Tests for Redis caching, fallback resilience, deterministic keys, and live location weather APIs."""

from __future__ import annotations

from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from common.cache import (
    build_cache_key,
    check_redis_health,
    is_cacheable_value,
    normalize_coordinates,
    safe_cache_delete,
    safe_cache_get,
    safe_cache_set,
)
from common.exceptions import ExternalServiceError
from routing.providers.geocoding import GeocodingPlace
from weather.providers.open_meteo import OpenMeteoWeatherProvider


@pytest.fixture(autouse=True)
def clear_cache_before_each():
    cache.clear()
    yield
    cache.clear()


def _sample_open_meteo_payload(*, include_missing_fields: bool = False) -> dict:
    return {
        "latitude": 22.72,
        "longitude": 75.86,
        "utc_offset_seconds": 0,
        "timezone": "UTC",
        "current_units": {
            "temperature_2m": "°C",
            "apparent_temperature": "°C",
            "relative_humidity_2m": "%",
            "wind_speed_10m": "mp/h",
            "wind_direction_10m": "°",
            "wind_gusts_10m": "mp/h",
            "precipitation": "inch",
            "rain": "inch",
            "snowfall": "inch",
            "weather_code": "wmo code",
            "cloud_cover": "%",
        },
        "current": {
            "time": "2026-12-13T14:00",
            "temperature_2m": 24.5,
            "apparent_temperature": 25.0,
            "relative_humidity_2m": 58,
            "wind_speed_10m": 11.2,
            "wind_direction_10m": 315,
            "wind_gusts_10m": None if include_missing_fields else 18.4,
            "precipitation": 0.04,
            "rain": 0.04,
            "snowfall": 0.0,
            "weather_code": 61,
            "cloud_cover": 75,
        },
        "hourly_units": {
            "temperature_2m": "°C",
            "apparent_temperature": "°C",
            "relative_humidity_2m": "%",
            "wind_speed_10m": "mp/h",
            "wind_direction_10m": "°",
            "wind_gusts_10m": "mp/h",
            "precipitation": "inch",
            "rain": "inch",
            "snowfall": "inch",
            "weather_code": "wmo code",
            "cloud_cover": "%",
        },
        "hourly": {
            "time": ["2099-01-01T15:00", "2099-01-01T16:00"],
            "temperature_2m": [23.8, 22.9],
            "apparent_temperature": [24.2, 23.1],
            "relative_humidity_2m": [62, 65],
            "wind_speed_10m": [10.0, 9.5],
            "wind_direction_10m": [310, 305],
            "wind_gusts_10m": [16.0, 15.0],
            "precipitation": [0.02, 0.0],
            "rain": [0.02, 0.0],
            "snowfall": [0.0, 0.0],
            "weather_code": [61, 3],
            "cloud_cover": [80, 60],
        },
    }


def _sample_place() -> GeocodingPlace:
    return GeocodingPlace(
        label="Indore, Madhya Pradesh, India",
        lat=22.7196,
        lon=75.8577,
        city="Indore",
        state="Madhya Pradesh",
        country="India",
        provider="photon",
    )


class TestCacheKeysAndOperations:
    def test_coordinate_normalization_prevents_fragmentation(self):
        assert normalize_coordinates(22.7196, 75.8577, precision=2) == (22.72, 75.86)
        assert normalize_coordinates(-0.0001, 0.0001, precision=2) == (0.0, 0.0)

        ts = datetime(2026, 12, 13, 14, 0, tzinfo=timezone.utc)
        k1 = build_cache_key(
            "weather_current",
            lat=22.7196,
            lon=75.8577,
            variables=["wind_speed_10m", "temperature_2m"],
            timestamp=ts,
            params={"forecast_hours": 24, "timezone": "UTC"},
        )
        k2 = build_cache_key(
            "weather_current",
            lat=22.7211,
            lon=75.8599,
            variables=["temperature_2m", "wind_speed_10m"],
            timestamp=ts,
            params={"timezone": "UTC", "forecast_hours": 24},
        )
        assert k1 == k2

    def test_cache_keys_differ_on_variables_timestamps_and_params(self):
        ts1 = datetime(2026, 12, 13, 14, 0, tzinfo=timezone.utc)
        ts2 = datetime(2026, 12, 13, 15, 0, tzinfo=timezone.utc)
        base = build_cache_key(
            "weather_current",
            lat=22.72,
            lon=75.86,
            variables=["temperature_2m"],
            timestamp=ts1,
            params={"forecast_hours": 24},
        )
        diff_var = build_cache_key(
            "weather_current",
            lat=22.72,
            lon=75.86,
            variables=["wind_speed_10m"],
            timestamp=ts1,
            params={"forecast_hours": 24},
        )
        diff_ts = build_cache_key(
            "weather_current",
            lat=22.72,
            lon=75.86,
            variables=["temperature_2m"],
            timestamp=ts2,
            params={"forecast_hours": 24},
        )
        diff_param = build_cache_key(
            "weather_current",
            lat=22.72,
            lon=75.86,
            variables=["temperature_2m"],
            timestamp=ts1,
            params={"forecast_hours": 48},
        )
        assert len({base, diff_var, diff_ts, diff_param}) == 4

    def test_cache_set_get_delete_and_expiration(self):
        assert safe_cache_set("test:key:1", {"ok": True}, timeout=60) is True
        assert safe_cache_get("test:key:1") == {"ok": True}
        assert safe_cache_delete("test:key:1") is True
        assert safe_cache_get("test:key:1") is None

        with patch("common.cache.cache.set") as mock_set:
            safe_cache_set("test:ttl", {"temp": 70}, timeout=300)
            mock_set.assert_called_once_with("test:ttl", {"temp": 70}, timeout=300)

    def test_error_responses_are_never_cached(self):
        assert is_cacheable_value(None) is False
        assert is_cacheable_value({"error": {"code": "bad_gateway"}}) is False
        assert is_cacheable_value({"status": "error"}) is False
        assert safe_cache_set("test:err", {"error": "boom"}, timeout=60) is False
        assert safe_cache_get("test:err") is None


class TestRedisHealthAndFallback:
    def test_redis_health_not_configured_in_locmem_mode(self):
        client = APIClient()
        resp = client.get("/api/health/redis/")
        assert resp.status_code == 503
        assert resp.data["redis"] == "not_configured"
        assert resp.data["configured"] is False

    @override_settings(
        REDIS_URL="redis://secret-user:super-secret-pass@redis.example.com:6379/0",
        CACHES={
            "default": {
                "BACKEND": "django_redis.cache.RedisCache",
                "LOCATION": "redis://secret-user:super-secret-pass@redis.example.com:6379/0",
            }
        },
    )
    def test_redis_health_connected_via_mock_client_without_leaking_credentials(self):
        mock_conn = MagicMock()
        mock_conn.ping.return_value = True
        mock_conn.get.return_value = b"ok"

        with patch("django_redis.get_redis_connection", return_value=mock_conn):
            client = APIClient()
            resp = client.get("/api/health/redis/")

        assert resp.status_code == 200
        assert resp.data["status"] == "ok"
        assert resp.data["redis"] == "up"
        assert resp.data["configured"] is True
        assert "latency_ms" in resp.data
        assert "super-secret-pass" not in str(resp.data)
        assert "secret-user" not in str(resp.data)

    @override_settings(
        REDIS_URL="redis://user:my-secret-password@unreachable-redis:6379/0",
        CACHES={
            "default": {
                "BACKEND": "django_redis.cache.RedisCache",
                "LOCATION": "redis://user:my-secret-password@unreachable-redis:6379/0",
            }
        },
    )
    def test_redis_health_unavailable_reports_503_without_credentials(self):
        with patch("django_redis.get_redis_connection", side_effect=ConnectionError("refused")):
            res = check_redis_health()
            assert res["redis"] == "down"
            assert res["status"] == "degraded"
            assert "my-secret-password" not in str(res)

            client = APIClient()
            resp = client.get("/api/health/redis/")
            assert resp.status_code == 503
            assert resp.data["redis"] == "down"
            assert "my-secret-password" not in str(resp.data)

    def test_redis_unavailable_gracefully_falls_back_to_direct_weather_api(self):
        with (
            patch("common.cache.cache.get", side_effect=ConnectionError("Redis down")),
            patch("common.cache.cache.set", side_effect=ConnectionError("Redis down")),
            patch("weather.providers.open_meteo.request_json", return_value=_sample_open_meteo_payload()) as mock_req,
            patch("weather.services.reverse_geocode_cached", return_value=_sample_place()),
        ):
            client = APIClient()
            resp = client.post(
                "/api/weather/current-location/",
                {"latitude": 22.7196, "longitude": 75.8577},
                format="json",
            )

        assert resp.status_code == 200
        assert resp.data["cached"] is False
        assert resp.data["weather"]["temperature_c"] == 24.5
        assert mock_req.call_count == 1


@pytest.mark.django_db
class TestCurrentLocationAndForecastEndpoints:
    def test_current_location_weather_hits_provider_then_cache(self):
        client = APIClient()
        with (
            patch("weather.providers.open_meteo.request_json", return_value=_sample_open_meteo_payload()) as mock_req,
            patch("weather.services.reverse_geocode_cached", return_value=_sample_place()),
        ):
            first = client.post(
                "/api/weather/current-location/",
                {"latitude": 22.7196, "longitude": 75.8577},
                format="json",
            )
            # Slightly shifted coordinate within same 0.01 deg grid hits normalized cache key
            second = client.post(
                "/api/weather/current-location/",
                {"latitude": 22.7212, "longitude": 75.8591},
                format="json",
            )

        assert first.status_code == 200
        assert first.data["cached"] is False
        assert first.data["source"] == "Open-Meteo"
        assert first.data["location"]["name"] == "Indore, Madhya Pradesh, India"
        assert first.data["weather"]["temperature_c"] == 24.5
        assert first.data["weather"]["temperature_f"] == 76.1
        assert first.data["weather"]["wind_direction_cardinal"] == "NW"
        assert first.data["weather"]["weather_condition"] == "Slight rain"
        assert first.data["weather"]["data_classification"] == "model_based_current_conditions"
        assert "not direct ground-station sensor" in first.data["measurement_note"].lower()
        assert len(first.data["hourly_forecast"]) == 2
        assert mock_req.call_count == 1

        assert second.status_code == 200
        assert second.data["cached"] is True
        assert second.data["updated_at"] == first.data["updated_at"]

    def test_missing_weather_fields_remain_none_not_fabricated(self):
        client = APIClient()
        with (
            patch(
                "weather.providers.open_meteo.request_json",
                return_value=_sample_open_meteo_payload(include_missing_fields=True),
            ),
            patch("weather.services.reverse_geocode_cached", return_value=_sample_place()),
        ):
            resp = client.post(
                "/api/weather/current-location/",
                {"latitude": 22.7196, "longitude": 75.8577},
                format="json",
            )

        assert resp.status_code == 200
        assert resp.data["weather"]["wind_gusts_mph"] is None
        assert resp.data["weather"]["wind_gusts_kmh"] is None

    def test_invalid_coordinates_and_variables_return_400(self):
        client = APIClient()
        bad_lat = client.post(
            "/api/weather/current-location/",
            {"latitude": 95.0, "longitude": 75.85},
            format="json",
        )
        bad_lon = client.post(
            "/api/weather/current-location/",
            {"latitude": 22.7, "longitude": -181.0},
            format="json",
        )
        bad_var = client.post(
            "/api/weather/current-location/",
            {"latitude": 22.7, "longitude": 75.85, "variables": ["not_a_real_var"]},
            format="json",
        )
        assert bad_lat.status_code == 400
        assert bad_lon.status_code == 400
        assert bad_var.status_code == 400

    def test_upstream_error_is_not_cached_and_returns_502(self):
        client = APIClient()
        with patch(
            "weather.providers.open_meteo.request_json",
            side_effect=ExternalServiceError("Open-Meteo timed out"),
        ):
            err_resp = client.post(
                "/api/weather/current-location/",
                {"latitude": 22.7196, "longitude": 75.8577},
                format="json",
            )
        assert err_resp.status_code == 502

        with (
            patch("weather.providers.open_meteo.request_json", return_value=_sample_open_meteo_payload()),
            patch("weather.services.reverse_geocode_cached", return_value=_sample_place()),
        ):
            ok_resp = client.post(
                "/api/weather/current-location/",
                {"latitude": 22.7196, "longitude": 75.8577},
                format="json",
            )
        assert ok_resp.status_code == 200
        assert ok_resp.data["cached"] is False

    def test_point_forecast_get_endpoint_supports_lat_lon_and_params(self):
        client = APIClient()
        with patch("weather.providers.open_meteo.request_json", return_value=_sample_open_meteo_payload()):
            resp = client.get(
                "/api/weather/forecast/?latitude=41.8781&longitude=-87.6298&forecast_hours=12&variables=temperature_2m,wind_speed_10m"
            )
        assert resp.status_code == 200
        assert resp.data["source"] == "Open-Meteo"
        assert resp.data["forecast_hours"] == 12
        assert len(resp.data["hourly_forecast"]) == 2

    def test_open_meteo_provider_rejects_error_flag_in_json(self):
        provider = OpenMeteoWeatherProvider()
        with patch(
            "weather.providers.open_meteo.request_json",
            return_value={"error": True, "reason": "Invalid parameter"},
        ):
            with pytest.raises(ExternalServiceError):
                provider.fetch_location_weather(22.7196, 75.8577)
