"""Unit tests for checkpoint sampling, ETA interpolation, and weather unit conversion."""

from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest

from common.exceptions import ExternalServiceError
from routing.checkpoints import generate_route_checkpoints
from routing.providers.directions import OSRMRoutingProvider, RawRoute
from weather.providers import HourlyForecastSlot, LocationWeatherForecast
from weather.providers.open_meteo import OpenMeteoWeatherProvider
from weather.services import match_forecast_slot


def test_checkpoint_generation_intervals_and_etas_with_provider_annotations():
    # Straight line roughly ~100 miles along latitude
    route = RawRoute(
        route_index=1,
        name="Route 1",
        summary_text="I-80",
        distance_miles=100.0,
        duration_minutes=120.0,
        coordinates_lat_lon=[(41.0, -88.0), (41.0, -89.0), (41.0, -90.0)],
        # First half takes 30 min (1800s), second half takes 90 min (5400s) -> non-uniform speed
        segment_durations_sec=[1800.0, 5400.0],
        segment_distances_miles=[50.0, 50.0],
    )
    dep = datetime(2026, 5, 1, 12, 0, tzinfo=timezone.utc)
    res = generate_route_checkpoints(route, interval_miles=25, departure_utc=dep)

    assert res.eta_method == "provider_segment_durations"
    dists = [c.distance_miles for c in res.checkpoints]
    assert dists == [0.0, 25.0, 50.0, 75.0, 100.0]
    # At 25 mi (halfway through first 50-mi segment taking 30 min) -> +15 min
    assert res.checkpoints[1].estimated_arrival_utc == dep + timedelta(minutes=15)
    # At 50 mi -> +30 min
    assert res.checkpoints[2].estimated_arrival_utc == dep + timedelta(minutes=30)
    # At 75 mi (halfway through second 50-mi segment taking 90 min) -> +30 + 45 = +75 min
    assert res.checkpoints[3].estimated_arrival_utc == dep + timedelta(minutes=75)
    assert res.checkpoints[4].estimated_arrival_utc == dep + timedelta(minutes=120)


def test_checkpoint_generation_fallback_proportional_approximation():
    route = RawRoute(
        route_index=1,
        name="Route 1",
        summary_text="Fallback",
        distance_miles=60.0,
        duration_minutes=60.0,
        coordinates_lat_lon=[(40.0, -80.0), (40.0, -81.0)],
        segment_durations_sec=None,
        segment_distances_miles=None,
    )
    dep = datetime(2026, 5, 1, 8, 0, tzinfo=timezone.utc)
    res = generate_route_checkpoints(route, interval_miles=50, departure_utc=dep)
    assert res.eta_method == "distance_proportional_approximation"
    assert [c.distance_miles for c in res.checkpoints] == [0.0, 50.0, 60.0]
    assert res.checkpoints[1].estimated_arrival_utc == dep + timedelta(minutes=50)


def test_open_meteo_unit_conversions():
    provider = OpenMeteoWeatherProvider()
    payload = {
        "hourly_units": {
            "wind_speed_10m": "km/h",
            "rain": "mm",
            "snowfall": "cm",
        },
        "hourly": {
            "time": ["2026-05-01T12:00"],
            "wind_speed_10m": [100.0],
            "rain": [25.4],
            "snowfall": [2.54],
        },
    }
    fc = provider._parse_single_location(41.0, -88.0, payload)
    slot = fc.hourly[0]
    assert pytest.approx(slot.wind_mph, abs=0.1) == 62.137
    assert pytest.approx(slot.rain_in_hr, abs=1e-4) == 1.0
    assert pytest.approx(slot.snow_in_hr, abs=1e-4) == 1.0


def test_match_forecast_slot_handles_horizon_exceeded():
    fc = LocationWeatherForecast(
        lat=41.0,
        lon=-88.0,
        provider="open_meteo",
        hourly=[
            HourlyForecastSlot(
                timestamp_utc=datetime(2026, 5, 1, 12, 0, tzinfo=timezone.utc),
                wind_mph=10.0,
                rain_in_hr=0.0,
                snow_in_hr=0.0,
            )
        ],
        measurement_note="test",
    )
    slot, reason = match_forecast_slot(
        fc, datetime(2026, 5, 25, 12, 0, tzinfo=timezone.utc)
    )
    assert slot is None
    assert reason is not None
    assert "horizon" in reason.lower()


def _fake_osrm_payload(coords_lon_lat: list[list[float]], dist_miles: float, dur_min: float, summary: str) -> dict:
    dist_m = dist_miles * 1609.344
    dur_s = dur_min * 60.0
    n_edges = len(coords_lon_lat) - 1
    return {
        "code": "Ok",
        "routes": [
            {
                "distance": dist_m,
                "duration": dur_s,
                "geometry": {"coordinates": coords_lon_lat},
                "legs": [
                    {
                        "summary": summary,
                        "annotation": {
                            "duration": [dur_s / n_edges] * n_edges,
                            "distance": [dist_m / n_edges] * n_edges,
                        },
                        "steps": [],
                    }
                ],
            }
        ],
    }


def test_osrm_discovers_third_distinct_corridor_when_direct_returns_two():
    direct_payload = {
        "code": "Ok",
        "routes": [
            _fake_osrm_payload(
                [[-88.0, 41.0], [-92.0, 41.0], [-96.0, 41.0], [-100.0, 41.0]],
                650.0,
                600.0,
                "I 80",
            )["routes"][0],
            _fake_osrm_payload(
                [[-88.0, 41.0], [-92.0, 39.5], [-96.0, 39.5], [-100.0, 41.0]],
                700.0,
                660.0,
                "I 70",
            )["routes"][0],
        ],
    }

    def fake_request(method, url, **kwargs):
        if ";" in url and url.count(";") == 1:
            return direct_payload
        # Southern candidate duplicates Route 1 (near lat 41.05); northern candidate (lat > 42) is distinct
        if ";-94.000000,42." in url or ";-94.000000,43." in url:
            return _fake_osrm_payload(
                [[-88.0, 41.0], [-92.0, 42.8], [-96.0, 42.8], [-100.0, 41.0]],
                740.0,
                710.0,
                "I 90, I 90",
            )
        return _fake_osrm_payload(
            [[-88.0, 41.0], [-92.0, 41.05], [-96.0, 41.05], [-100.0, 41.0]],
            655.0,
            610.0,
            "I 80",
        )

    with patch("routing.providers.directions.request_json", side_effect=fake_request):
        res = OSRMRoutingProvider().get_routes((41.0, -88.0), (41.0, -100.0), alternatives=3)

    assert len(res.routes) == 3
    assert [r.route_index for r in res.routes] == [1, 2, 3]
    assert res.routes[2].name == "Route 3 via I 90"
    assert res.availability_note == ""


def test_osrm_handles_supplementary_via_errors_gracefully():
    direct_payload = _fake_osrm_payload(
        [[-88.0, 41.0], [-94.0, 41.0], [-100.0, 41.0]],
        650.0,
        600.0,
        "I 80",
    )

    def fake_request(method, url, **kwargs):
        if url.count(";") == 1:
            return direct_payload
        raise ExternalServiceError("OSRM via query timed out")

    with patch("routing.providers.directions.request_json", side_effect=fake_request):
        res = OSRMRoutingProvider().get_routes((41.0, -88.0), (41.0, -100.0), alternatives=3)

    assert len(res.routes) == 1
    assert "1 distinct road alternative(s)" in res.availability_note
