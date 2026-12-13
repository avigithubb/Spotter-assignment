"""Weather risk thresholds, load-specific escalation rules, and segment aggregation."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import IntEnum
from typing import Sequence


class RiskLevel(IntEnum):
    """Canonical categorical severity levels ordered from safest to most hazardous."""

    LOW = 1
    MODERATE = 2
    HIGH = 3
    SEVERE = 4
    NO_TRAVEL = 5

    @property
    def label(self) -> str:
        return _RISK_LABELS[self]


_RISK_LABELS: dict[RiskLevel, str] = {
    RiskLevel.LOW: "Low",
    RiskLevel.MODERATE: "Moderate",
    RiskLevel.HIGH: "High",
    RiskLevel.SEVERE: "Severe",
    RiskLevel.NO_TRAVEL: "No Travel",
}

# Ordinal numeric mapping used strictly for distance-weighted average risk calculations.
ORDINAL_RISK_SCORES: dict[RiskLevel, float] = {
    RiskLevel.LOW: 1.0,
    RiskLevel.MODERATE: 2.0,
    RiskLevel.HIGH: 3.0,
    RiskLevel.SEVERE: 4.0,
    RiskLevel.NO_TRAVEL: 5.0,
}


@dataclass(frozen=True)
class LoadRuleApplied:
    code: str
    description: str
    resulting_risk: RiskLevel


@dataclass(frozen=True)
class CheckpointRiskEvaluation:
    wind_risk: RiskLevel | None
    rain_risk: RiskLevel | None
    snow_risk: RiskLevel | None
    adjusted_wind_risk: RiskLevel | None
    final_risk: RiskLevel | None
    applied_load_rules: tuple[LoadRuleApplied, ...] = field(default_factory=tuple)
    missing_fields: tuple[str, ...] = field(default_factory=tuple)

    def to_dict(self) -> dict:
        return {
            "wind_risk": self.wind_risk.label if self.wind_risk else None,
            "rain_risk": self.rain_risk.label if self.rain_risk else None,
            "snow_risk": self.snow_risk.label if self.snow_risk else None,
            "adjusted_wind_risk": (
                self.adjusted_wind_risk.label if self.adjusted_wind_risk else None
            ),
            "final_risk": self.final_risk.label if self.final_risk else "Unknown",
            "final_risk_score": (
                ORDINAL_RISK_SCORES[self.final_risk] if self.final_risk else None
            ),
            "applied_load_rules": [
                {
                    "code": r.code,
                    "description": r.description,
                    "resulting_risk": r.resulting_risk.label,
                }
                for r in self.applied_load_rules
            ],
            "missing_fields": list(self.missing_fields),
        }


def classify_wind_risk(wind_mph: float) -> RiskLevel:
    """Classify wind speed (mph) according to assessment thresholds.

    < 25 mph       -> Low
    25 to < 35 mph -> Moderate (covers 25-34)
    35 to < 45 mph -> High (covers 35-44)
    45 to < 55 mph -> Severe (covers 45-54)
    >= 55 mph      -> No Travel
    """
    if wind_mph < 0:
        raise ValueError("Wind speed cannot be negative.")
    if wind_mph < 25.0:
        return RiskLevel.LOW
    if wind_mph < 35.0:
        return RiskLevel.MODERATE
    if wind_mph < 45.0:
        return RiskLevel.HIGH
    if wind_mph < 55.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_rain_risk(rain_in_hr: float) -> RiskLevel:
    """Classify rainfall intensity (in/hr) according to assessment thresholds.

    < 0.10          -> Low
    0.10 to < 0.25  -> Moderate
    0.25 to < 0.50  -> High
    0.50 to 1.00    -> Severe
    > 1.00          -> No Travel
    """
    if rain_in_hr < 0:
        raise ValueError("Rain intensity cannot be negative.")
    if rain_in_hr < 0.10:
        return RiskLevel.LOW
    if rain_in_hr < 0.25:
        return RiskLevel.MODERATE
    if rain_in_hr < 0.50:
        return RiskLevel.HIGH
    if rain_in_hr <= 1.00:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_snow_risk(snow_in_hr: float) -> RiskLevel:
    """Classify snowfall intensity (in/hr) according to assessment thresholds.

    < 0.5          -> Low
    0.5 to < 1.0   -> Moderate
    1.0 to < 2.0   -> High
    2.0 to 3.0     -> Severe
    > 3.0          -> No Travel
    """
    if snow_in_hr < 0:
        raise ValueError("Snowfall intensity cannot be negative.")
    if snow_in_hr < 0.5:
        return RiskLevel.LOW
    if snow_in_hr < 1.0:
        return RiskLevel.MODERATE
    if snow_in_hr < 2.0:
        return RiskLevel.HIGH
    if snow_in_hr <= 3.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def evaluate_load_rules(
    wind_mph: float,
    base_wind_risk: RiskLevel,
    load_weight_lb: float,
) -> tuple[RiskLevel, tuple[LoadRuleApplied, ...]]:
    """Apply truck cargo weight rules after evaluating base wind classification."""
    if load_weight_lb <= 0:
        raise ValueError("Load weight must be positive.")

    applied: list[LoadRuleApplied] = []
    adjusted = base_wind_risk

    if wind_mph >= 55.0:
        adjusted = RiskLevel.NO_TRAVEL
        applied.append(
            LoadRuleApplied(
                code="WIND_55_PLUS_ANY_LOAD",
                description="Wind >= 55 mph triggers No Travel regardless of load weight.",
                resulting_risk=RiskLevel.NO_TRAVEL,
            )
        )
    elif 45.0 <= wind_mph < 55.0 and load_weight_lb > 30000.0:
        adjusted = RiskLevel.NO_TRAVEL
        applied.append(
            LoadRuleApplied(
                code="WIND_45_54_HEAVY_LOAD_30K",
                description=(
                    f"Wind {wind_mph:.1f} mph (45-54 mph band) with load "
                    f"{load_weight_lb:,.0f} lb (> 30,000 lb) escalates risk to No Travel."
                ),
                resulting_risk=RiskLevel.NO_TRAVEL,
            )
        )
    elif 35.0 <= wind_mph < 45.0 and load_weight_lb > 40000.0:
        adjusted = RiskLevel.SEVERE
        applied.append(
            LoadRuleApplied(
                code="WIND_35_44_HEAVY_LOAD_40K",
                description=(
                    f"Wind {wind_mph:.1f} mph (35-44 mph band) with load "
                    f"{load_weight_lb:,.0f} lb (> 40,000 lb) escalates risk to Severe."
                ),
                resulting_risk=RiskLevel.SEVERE,
            )
        )

    return adjusted, tuple(applied)


def evaluate_checkpoint_risk(
    *,
    wind_mph: float | None,
    rain_in_hr: float | None,
    snow_in_hr: float | None,
    load_weight_lb: float,
) -> CheckpointRiskEvaluation:
    """Evaluate base weather classifications, load-adjusted wind risk, and final max risk."""
    if load_weight_lb <= 0:
        raise ValueError("Load weight must be greater than zero.")

    missing: list[str] = []

    wind_risk: RiskLevel | None = None
    adjusted_wind_risk: RiskLevel | None = None
    applied_rules: tuple[LoadRuleApplied, ...] = ()
    if wind_mph is None:
        missing.append("wind_mph")
    else:
        wind_risk = classify_wind_risk(wind_mph)
        adjusted_wind_risk, applied_rules = evaluate_load_rules(
            wind_mph, wind_risk, load_weight_lb
        )

    rain_risk: RiskLevel | None = None
    if rain_in_hr is None:
        missing.append("rain_in_hr")
    else:
        rain_risk = classify_rain_risk(rain_in_hr)

    snow_risk: RiskLevel | None = None
    if snow_in_hr is None:
        missing.append("snow_in_hr")
    else:
        snow_risk = classify_snow_risk(snow_in_hr)

    candidates = [
        risk for risk in (adjusted_wind_risk, rain_risk, snow_risk) if risk is not None
    ]
    final_risk = max(candidates) if candidates else None

    return CheckpointRiskEvaluation(
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        adjusted_wind_risk=adjusted_wind_risk,
        final_risk=final_risk,
        applied_load_rules=applied_rules,
        missing_fields=tuple(missing),
    )


def compute_segment_miles(
    checkpoint_distances: Sequence[float],
    total_distance_miles: float,
) -> list[float]:
    """Assign route mileage to each checkpoint using Voronoi midpoint partitioning.

    For checkpoints sorted by distance along [0, total_distance_miles]:
    - Checkpoint 0 covers [0, (d_0 + d_1) / 2]
    - Interior checkpoint i covers [(d_{i-1} + d_i) / 2, (d_i + d_{i+1}) / 2]
    - Final checkpoint k covers [(d_{k-1} + d_k) / 2, total_distance_miles]

    The sum of all segment lengths equals total_distance_miles, including any final
    partial segment beyond the last interval checkpoint.
    """
    if total_distance_miles < 0:
        raise ValueError("Total route distance cannot be negative.")
    n = len(checkpoint_distances)
    if n == 0:
        return []
    if n == 1:
        return [round(total_distance_miles, 4)]

    for i in range(1, n):
        if checkpoint_distances[i] < checkpoint_distances[i - 1]:
            raise ValueError("Checkpoint distances must be sorted in non-decreasing order.")

    segments: list[float] = []
    for i in range(n):
        left = 0.0 if i == 0 else (checkpoint_distances[i - 1] + checkpoint_distances[i]) / 2.0
        right = (
            total_distance_miles
            if i == n - 1
            else (checkpoint_distances[i] + checkpoint_distances[i + 1]) / 2.0
        )
        segments.append(round(max(0.0, right - left), 4))
    return segments


@dataclass(frozen=True)
class RouteRiskSummary:
    total_distance_miles: float
    duration_minutes: float
    checkpoint_count: int
    low_count: int
    moderate_count: int
    high_count: int
    severe_count: int
    no_travel_count: int
    unknown_count: int
    low_miles: float
    moderate_miles: float
    high_miles: float
    severe_miles: float
    no_travel_miles: float
    unknown_miles: float
    average_risk: float | None
    highest_risk: str
    has_no_travel: bool
    has_incomplete_weather: bool

    def to_dict(self) -> dict:
        return {
            "total_distance_miles": round(self.total_distance_miles, 2),
            "duration_minutes": round(self.duration_minutes, 1),
            "checkpoint_count": self.checkpoint_count,
            "counts": {
                "low": self.low_count,
                "moderate": self.moderate_count,
                "high": self.high_count,
                "severe": self.severe_count,
                "no_travel": self.no_travel_count,
                "unknown": self.unknown_count,
            },
            "exposure_miles": {
                "low": round(self.low_miles, 2),
                "moderate": round(self.moderate_miles, 2),
                "high": round(self.high_miles, 2),
                "severe": round(self.severe_miles, 2),
                "no_travel": round(self.no_travel_miles, 2),
                "unknown": round(self.unknown_miles, 2),
            },
            "average_risk": round(self.average_risk, 3) if self.average_risk is not None else None,
            "highest_risk": self.highest_risk,
            "has_no_travel": self.has_no_travel,
            "has_incomplete_weather": self.has_incomplete_weather,
        }


def aggregate_route_risk(
    *,
    checkpoint_distances: Sequence[float],
    checkpoint_risks: Sequence[RiskLevel | None],
    total_distance_miles: float,
    duration_minutes: float,
    checkpoint_missing_fields: Sequence[Sequence[str]] | None = None,
) -> tuple[RouteRiskSummary, list[float]]:
    """Aggregate checkpoint risks over Voronoi segment mileage."""
    if len(checkpoint_distances) != len(checkpoint_risks):
        raise ValueError("checkpoint_distances and checkpoint_risks must have equal length.")

    segments = compute_segment_miles(checkpoint_distances, total_distance_miles)

    counts: dict[RiskLevel | None, int] = {
        RiskLevel.LOW: 0,
        RiskLevel.MODERATE: 0,
        RiskLevel.HIGH: 0,
        RiskLevel.SEVERE: 0,
        RiskLevel.NO_TRAVEL: 0,
        None: 0,
    }
    miles: dict[RiskLevel | None, float] = {
        RiskLevel.LOW: 0.0,
        RiskLevel.MODERATE: 0.0,
        RiskLevel.HIGH: 0.0,
        RiskLevel.SEVERE: 0.0,
        RiskLevel.NO_TRAVEL: 0.0,
        None: 0.0,
    }

    weighted_score_sum = 0.0
    known_miles_sum = 0.0
    max_observed: RiskLevel | None = None
    has_incomplete = False

    for idx, (risk, seg_miles) in enumerate(zip(checkpoint_risks, segments)):
        counts[risk] += 1
        miles[risk] += seg_miles
        if risk is not None:
            weighted_score_sum += ORDINAL_RISK_SCORES[risk] * seg_miles
            known_miles_sum += seg_miles
            if max_observed is None or risk > max_observed:
                max_observed = risk
        else:
            has_incomplete = True

        if checkpoint_missing_fields and checkpoint_missing_fields[idx]:
            has_incomplete = True

    if known_miles_sum > 0:
        avg_risk: float | None = weighted_score_sum / known_miles_sum
    else:
        valid_risks = [r for r in checkpoint_risks if r is not None]
        avg_risk = (
            sum(ORDINAL_RISK_SCORES[r] for r in valid_risks) / len(valid_risks)
            if valid_risks
            else None
        )

    summary = RouteRiskSummary(
        total_distance_miles=total_distance_miles,
        duration_minutes=duration_minutes,
        checkpoint_count=len(checkpoint_risks),
        low_count=counts[RiskLevel.LOW],
        moderate_count=counts[RiskLevel.MODERATE],
        high_count=counts[RiskLevel.HIGH],
        severe_count=counts[RiskLevel.SEVERE],
        no_travel_count=counts[RiskLevel.NO_TRAVEL],
        unknown_count=counts[None],
        low_miles=miles[RiskLevel.LOW],
        moderate_miles=miles[RiskLevel.MODERATE],
        high_miles=miles[RiskLevel.HIGH],
        severe_miles=miles[RiskLevel.SEVERE],
        no_travel_miles=miles[RiskLevel.NO_TRAVEL],
        unknown_miles=miles[None],
        average_risk=avg_risk,
        highest_risk=max_observed.label if max_observed else "Unknown",
        has_no_travel=counts[RiskLevel.NO_TRAVEL] > 0,
        has_incomplete_weather=has_incomplete,
    )
    return summary, segments
