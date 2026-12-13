"""Unit tests for deterministic lexicographical route recommendation ranking."""

from recommendations.services import RouteCandidate, recommend_routes
from risk_engine.services import RouteRiskSummary


def _make_summary(
    *,
    distance: float = 200.0,
    duration: float = 180.0,
    severe_miles: float = 0.0,
    high_miles: float = 0.0,
    avg_risk: float = 1.5,
    no_travel_count: int = 0,
    no_travel_miles: float = 0.0,
    severe_count: int = 0,
    high_count: int = 0,
) -> RouteRiskSummary:
    return RouteRiskSummary(
        total_distance_miles=distance,
        duration_minutes=duration,
        checkpoint_count=5,
        low_count=3,
        moderate_count=1,
        high_count=high_count,
        severe_count=severe_count,
        no_travel_count=no_travel_count,
        unknown_count=0,
        low_miles=max(0.0, distance - high_miles - severe_miles - no_travel_miles),
        moderate_miles=0.0,
        high_miles=high_miles,
        severe_miles=severe_miles,
        no_travel_miles=no_travel_miles,
        unknown_miles=0.0,
        average_risk=avg_risk,
        highest_risk="No Travel" if no_travel_count else ("Severe" if severe_count else "Low"),
        has_no_travel=no_travel_count > 0,
        has_incomplete_weather=False,
    )


def test_fewest_severe_miles_beats_shorter_duration():
    fast_risky = RouteCandidate(
        "r1", "Route 1", _make_summary(duration=150.0, severe_miles=15.0, severe_count=1)
    )
    slower_safe = RouteCandidate(
        "r2", "Route 2", _make_summary(duration=240.0, severe_miles=0.0, high_miles=40.0, high_count=2)
    )
    res = recommend_routes([fast_risky, slower_safe])
    assert res.recommended_route_id == "r2"
    assert "fewer Severe-risk miles" in res.comparisons[0]


def test_fewest_high_miles_breaks_severe_tie():
    r1 = RouteCandidate("r1", "Route 1", _make_summary(severe_miles=0.0, high_miles=25.0, duration=150.0))
    r2 = RouteCandidate("r2", "Route 2", _make_summary(severe_miles=0.0, high_miles=10.0, duration=210.0))
    res = recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_lowest_average_risk_breaks_severe_and_high_tie():
    r1 = RouteCandidate("r1", "Route 1", _make_summary(avg_risk=2.4, duration=150.0))
    r2 = RouteCandidate("r2", "Route 2", _make_summary(avg_risk=1.3, duration=190.0))
    res = recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_shortest_travel_time_breaks_identical_risk_tie():
    r1 = RouteCandidate("r1", "Route 1", _make_summary(avg_risk=1.5, duration=210.0))
    r2 = RouteCandidate("r2", "Route 2", _make_summary(avg_risk=1.5, duration=175.0))
    res = recommend_routes([r1, r2])
    assert res.recommended_route_id == "r2"


def test_all_routes_no_travel_never_labeled_safe():
    r1 = RouteCandidate(
        "r1",
        "Route 1",
        _make_summary(no_travel_count=2, no_travel_miles=30.0, avg_risk=3.4),
    )
    r2 = RouteCandidate(
        "r2",
        "Route 2",
        _make_summary(no_travel_count=1, no_travel_miles=15.0, avg_risk=2.8),
    )
    res = recommend_routes([r1, r2])
    assert res.all_routes_unsafe is True
    assert res.safety_status == "least_risk_unsafe"
    assert "Least-Risk Option" in res.headline
    assert "not as a safe route" in res.rationale
