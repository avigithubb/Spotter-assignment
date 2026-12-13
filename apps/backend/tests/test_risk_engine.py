"""Unit tests for weather risk thresholds, load rules, and segment mileage aggregation."""

import pytest

from risk_engine.services import (
    RiskLevel,
    aggregate_route_risk,
    classify_rain_risk,
    classify_snow_risk,
    classify_wind_risk,
    compute_segment_miles,
    evaluate_checkpoint_risk,
)


class TestWindThresholds:
    @pytest.mark.parametrize(
        "wind_mph,expected",
        [
            (0.0, RiskLevel.LOW),
            (24.99, RiskLevel.LOW),
            (25.0, RiskLevel.MODERATE),
            (34.0, RiskLevel.MODERATE),
            (34.99, RiskLevel.MODERATE),
            (35.0, RiskLevel.HIGH),
            (44.0, RiskLevel.HIGH),
            (44.99, RiskLevel.HIGH),
            (45.0, RiskLevel.SEVERE),
            (54.0, RiskLevel.SEVERE),
            (54.99, RiskLevel.SEVERE),
            (55.0, RiskLevel.NO_TRAVEL),
            (72.5, RiskLevel.NO_TRAVEL),
        ],
    )
    def test_wind_boundaries(self, wind_mph, expected):
        assert classify_wind_risk(wind_mph) == expected


class TestRainThresholds:
    @pytest.mark.parametrize(
        "rain_in_hr,expected",
        [
            (0.0, RiskLevel.LOW),
            (0.099, RiskLevel.LOW),
            (0.10, RiskLevel.MODERATE),
            (0.249, RiskLevel.MODERATE),
            (0.25, RiskLevel.HIGH),
            (0.499, RiskLevel.HIGH),
            (0.50, RiskLevel.SEVERE),
            (1.00, RiskLevel.SEVERE),
            (1.01, RiskLevel.NO_TRAVEL),
            (2.25, RiskLevel.NO_TRAVEL),
        ],
    )
    def test_rain_boundaries(self, rain_in_hr, expected):
        assert classify_rain_risk(rain_in_hr) == expected


class TestSnowThresholds:
    @pytest.mark.parametrize(
        "snow_in_hr,expected",
        [
            (0.0, RiskLevel.LOW),
            (0.499, RiskLevel.LOW),
            (0.5, RiskLevel.MODERATE),
            (0.999, RiskLevel.MODERATE),
            (1.0, RiskLevel.HIGH),
            (1.999, RiskLevel.HIGH),
            (2.0, RiskLevel.SEVERE),
            (3.0, RiskLevel.SEVERE),
            (3.01, RiskLevel.NO_TRAVEL),
            (4.5, RiskLevel.NO_TRAVEL),
        ],
    )
    def test_snow_boundaries(self, snow_in_hr, expected):
        assert classify_snow_risk(snow_in_hr) == expected


class TestLoadRulesAndCombinedWeather:
    def test_wind_55_no_travel_even_light_load(self):
        res = evaluate_checkpoint_risk(
            wind_mph=55.0, rain_in_hr=0.0, snow_in_hr=0.0, load_weight_lb=5000.0
        )
        assert res.wind_risk == RiskLevel.NO_TRAVEL
        assert res.adjusted_wind_risk == RiskLevel.NO_TRAVEL
        assert res.final_risk == RiskLevel.NO_TRAVEL
        assert len(res.applied_load_rules) == 1

    def test_wind_45_to_54_exact_30000_does_not_escalate(self):
        res = evaluate_checkpoint_risk(
            wind_mph=45.0, rain_in_hr=0.0, snow_in_hr=0.0, load_weight_lb=30000.0
        )
        assert res.wind_risk == RiskLevel.SEVERE
        assert res.adjusted_wind_risk == RiskLevel.SEVERE
        assert res.final_risk == RiskLevel.SEVERE
        assert res.applied_load_rules == ()

    def test_wind_45_to_54_above_30000_escalates_to_no_travel(self):
        res = evaluate_checkpoint_risk(
            wind_mph=54.0, rain_in_hr=0.0, snow_in_hr=0.0, load_weight_lb=30001.0
        )
        assert res.wind_risk == RiskLevel.SEVERE
        assert res.adjusted_wind_risk == RiskLevel.NO_TRAVEL
        assert res.final_risk == RiskLevel.NO_TRAVEL
        assert res.applied_load_rules[0].code == "WIND_45_54_HEAVY_LOAD_30K"

    def test_wind_35_to_44_exact_40000_does_not_escalate(self):
        res = evaluate_checkpoint_risk(
            wind_mph=35.0, rain_in_hr=0.0, snow_in_hr=0.0, load_weight_lb=40000.0
        )
        assert res.wind_risk == RiskLevel.HIGH
        assert res.adjusted_wind_risk == RiskLevel.HIGH
        assert res.final_risk == RiskLevel.HIGH
        assert res.applied_load_rules == ()

    def test_wind_35_to_44_above_40000_escalates_to_severe(self):
        res = evaluate_checkpoint_risk(
            wind_mph=44.0, rain_in_hr=0.0, snow_in_hr=0.0, load_weight_lb=40001.0
        )
        assert res.wind_risk == RiskLevel.HIGH
        assert res.adjusted_wind_risk == RiskLevel.SEVERE
        assert res.final_risk == RiskLevel.SEVERE
        assert res.applied_load_rules[0].code == "WIND_35_44_HEAVY_LOAD_40K"

    def test_combined_conditions_pick_highest_severity(self):
        res = evaluate_checkpoint_risk(
            wind_mph=38.0, rain_in_hr=0.60, snow_in_hr=3.2, load_weight_lb=45000.0
        )
        assert res.wind_risk == RiskLevel.HIGH
        assert res.adjusted_wind_risk == RiskLevel.SEVERE
        assert res.rain_risk == RiskLevel.SEVERE
        assert res.snow_risk == RiskLevel.NO_TRAVEL
        assert res.final_risk == RiskLevel.NO_TRAVEL

    def test_missing_weather_observations_never_fabricated(self):
        res = evaluate_checkpoint_risk(
            wind_mph=None, rain_in_hr=None, snow_in_hr=None, load_weight_lb=35000.0
        )
        assert res.final_risk is None
        assert res.missing_fields == ("wind_mph", "rain_in_hr", "snow_in_hr")


class TestSegmentAggregation:
    def test_segment_miles_sum_equals_total_with_partial_final_segment(self):
        distances = [0.0, 25.0, 50.0, 75.0, 83.4]
        segments = compute_segment_miles(distances, 83.4)
        assert pytest.approx(sum(segments), abs=1e-3) == 83.4
        # 0->12.5, 25->25.0, 50->25.0, 75->16.7, 83.4->4.2
        assert segments == [12.5, 25.0, 25.0, 16.7, 4.2]

    def test_route_risk_aggregation_weighted_by_segment_miles(self):
        distances = [0.0, 50.0, 100.0]
        risks = [RiskLevel.LOW, RiskLevel.SEVERE, RiskLevel.LOW]
        summary, segs = aggregate_route_risk(
            checkpoint_distances=distances,
            checkpoint_risks=risks,
            total_distance_miles=100.0,
            duration_minutes=120.0,
        )
        assert segs == [25.0, 50.0, 25.0]
        assert summary.low_count == 2
        assert summary.severe_count == 1
        assert summary.low_miles == 50.0
        assert summary.severe_miles == 50.0
        # Weighted avg = (1*25 + 4*50 + 1*25) / 100 = 2.5
        assert pytest.approx(summary.average_risk, abs=1e-4) == 2.5
