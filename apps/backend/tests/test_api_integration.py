"""End-to-end API integration tests with mocked external routing and weather providers."""

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from routing.providers.directions import RawRoute, RoutingResult
from weather.providers import HourlyForecastSlot, LocationWeatherForecast, WeatherProvider


class MockWeatherProvider(WeatherProvider):
    name = "mock_weather"

    def fetch_forecasts(self, coordinates, *, start_utc, end_utc):
        # Route 1 passes through a high-wind coordinate around lon -88.5; Route 2 stays calm
        forecasts = []
        base_hour = start_utc.replace(minute=0, second=0, microsecond=0)
        for lat, lon in coordinates:
            slots = []
            for h in range(0, 52):
                ts = base_hour + timedelta(hours=h)
                # Make coordinates near lat 41.2 (Route 1) hazardous at +1..+4h
                is_storm_corridor = abs(lat - 41.2) < 0.05
                slots.append(
                    HourlyForecastSlot(
                        timestamp_utc=ts,
                        wind_mph=42.0 if is_storm_corridor else 12.0,
                        rain_in_hr=0.35 if is_storm_corridor else 0.02,
                        snow_in_hr=0.0,
                    )
                )
            forecasts.append(
                LocationWeatherForecast(
                    lat=lat,
                    lon=lon,
                    provider=self.name,
                    hourly=slots,
                    measurement_note="Mocked hourly weather",
                )
            )
        return forecasts


@pytest.fixture(autouse=True)
def clear_django_cache():
    cache.clear()


@pytest.mark.django_db
def test_health_endpoint():
    client = APIClient()
    resp = client.get("/api/health/")
    assert resp.status_code == 200
    assert resp.data["status"] == "ok"


@pytest.mark.django_db
def test_route_analyze_validation_rejects_identical_origin_destination():
    client = APIClient()
    resp = client.post(
        "/api/routes/analyze/",
        {
            "origin": {"label": "Chicago, IL", "lat": 41.8781, "lon": -87.6298},
            "destination": {"label": "Chicago, IL", "lat": 41.8785, "lon": -87.6299},
            "departure_datetime": "2026-06-01T12:00:00Z",
            "load_weight_lb": 42000,
            "checkpoint_interval_miles": 25,
        },
        format="json",
    )
    assert resp.status_code == 400
    assert "error" in resp.data


@pytest.mark.django_db
def test_full_analyze_and_retrieve_flow():
    dep = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(hours=2)
    mock_routes = RoutingResult(
        routes=[
            RawRoute(
                route_index=1,
                name="Route 1 via Storm Corridor",
                summary_text="I-80 W",
                distance_miles=100.0,
                duration_minutes=100.0,
                coordinates_lat_lon=[(41.2, -87.6), (41.2, -88.6), (41.2, -89.6)],
            ),
            RawRoute(
                route_index=2,
                name="Route 2 via Southern Bypass",
                summary_text="I-88 W",
                distance_miles=112.0,
                duration_minutes=118.0,
                coordinates_lat_lon=[(41.8, -87.6), (41.8, -88.6), (41.8, -89.6)],
            ),
        ],
        provider="mock_osrm",
        alternatives_requested=3,
        availability_note="Routing provider returned 2 distinct road alternative(s) out of 3 requested.",
    )

    client = APIClient()
    with (
        patch("routing.services.fetch_routes_cached", return_value=mock_routes),
        patch("routing.services.get_weather_provider", return_value=MockWeatherProvider()),
    ):
        resp = client.post(
            "/api/routes/analyze/",
            {
                "origin": {"label": "Chicago, IL", "lat": 41.8781, "lon": -87.6298},
                "destination": {"label": "Davenport, IA", "lat": 41.5236, "lon": -90.5776},
                "departure_datetime": dep.isoformat(),
                "load_weight_lb": 42000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )

    assert resp.status_code == 200
    body = resp.data
    assert body["alternatives_returned"] == 2
    assert body["recommendation"]["recommended_route_name"] == "Route 2 via Southern Bypass"
    # Route 1 with 42 mph wind + 42,000 lb load must be escalated to Severe
    r1 = next(r for r in body["routes"] if "Storm" in r["name"])
    assert r1["risk_summary"]["counts"]["severe"] > 0
    assert r1["checkpoints"][0]["wind_risk"] == "High"
    assert r1["checkpoints"][0]["adjusted_wind_risk"] == "Severe"
    assert r1["checkpoints"][0]["final_risk"] == "Severe"

    # Corridor 0-48h forecast timeline must be included
    assert len(body["corridor_forecast"]["hours"]) == 49

    # Retrieve persisted analysis by UUID
    with patch("weather.services.get_weather_provider", return_value=MockWeatherProvider()):
        get_resp = client.get(f"/api/routes/{body['analysis_id']}/")
    assert get_resp.status_code == 200
    assert get_resp.data["analysis_id"] == body["analysis_id"]
