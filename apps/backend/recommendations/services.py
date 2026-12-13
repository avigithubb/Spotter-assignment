"""Deterministic route recommendation engine using exact assessment priority order."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from risk_engine.services import RouteRiskSummary


@dataclass(frozen=True)
class RouteCandidate:
    route_id: str
    name: str
    summary: RouteRiskSummary


@dataclass(frozen=True)
class RankedRoute:
    rank: int
    route_id: str
    name: str
    is_recommended: bool
    safety_status: str
    warning_message: str | None
    ranking_key: tuple[float, float, float, float]


@dataclass(frozen=True)
class RecommendationResult:
    recommended_route_id: str
    recommended_route_name: str
    safety_status: str
    headline: str
    rationale: str
    comparisons: list[str]
    all_routes_unsafe: bool
    warnings: list[str]
    ranked_routes: list[RankedRoute]

    def to_dict(self) -> dict:
        return {
            "recommended_route_id": self.recommended_route_id,
            "recommended_route_name": self.recommended_route_name,
            "safety_status": self.safety_status,
            "headline": self.headline,
            "rationale": self.rationale,
            "comparisons": self.comparisons,
            "all_routes_unsafe": self.all_routes_unsafe,
            "warnings": self.warnings,
            "ranked_routes": [
                {
                    "rank": r.rank,
                    "route_id": r.route_id,
                    "name": r.name,
                    "is_recommended": r.is_recommended,
                    "safety_status": r.safety_status,
                    "warning_message": r.warning_message,
                    "ranking_metrics": {
                        "severe_miles": r.ranking_key[0],
                        "high_miles": r.ranking_key[1],
                        "average_risk": r.ranking_key[2],
                        "duration_minutes": r.ranking_key[3],
                    },
                }
                for r in self.ranked_routes
            ],
        }


def _ranking_key(candidate: RouteCandidate) -> tuple[float, float, float, float]:
    """Exact lexicographical ranking tuple mandated by the assessment:
    1. Fewest Severe miles
    2. Fewest High miles
    3. Lowest average risk (unknown treated as high penalty 999.0 so known routes win ties)
    4. Shortest travel time (duration_minutes)
    """
    s = candidate.summary
    avg = s.average_risk if s.average_risk is not None else 999.0
    return (
        round(s.severe_miles, 4),
        round(s.high_miles, 4),
        round(avg, 4),
        round(s.duration_minutes, 4),
    )


def _deciding_criterion(winner: RouteCandidate, other: RouteCandidate) -> str:
    w_key = _ranking_key(winner)
    o_key = _ranking_key(other)
    if w_key[0] < o_key[0]:
        return (
            f"fewer Severe-risk miles ({w_key[0]:.1f} mi vs {o_key[0]:.1f} mi on {other.name})"
        )
    if w_key[1] < o_key[1]:
        return (
            f"fewer High-risk miles ({w_key[1]:.1f} mi vs {o_key[1]:.1f} mi on {other.name})"
        )
    if w_key[2] < o_key[2]:
        return (
            f"lower distance-weighted average risk ({w_key[2]:.2f} vs {o_key[2]:.2f} on {other.name})"
        )
    if w_key[3] < o_key[3]:
        return (
            f"shorter travel time ({w_key[3]:.0f} min vs {o_key[3]:.0f} min on {other.name})"
        )
    return f"identical risk and duration metrics compared to {other.name}"


def recommend_routes(candidates: Sequence[RouteCandidate]) -> RecommendationResult:
    """Rank route candidates deterministically and explain the recommendation."""
    if not candidates:
        raise ValueError("At least one route candidate is required for recommendation.")

    ordered = sorted(candidates, key=_ranking_key)
    winner = ordered[0]
    all_unsafe = all(c.summary.has_no_travel for c in ordered)
    any_unsafe = any(c.summary.has_no_travel for c in ordered)

    warnings: list[str] = []
    if all_unsafe:
        warnings.append(
            "CRITICAL SAFETY WARNING: Every available route contains No Travel weather conditions. "
            "Delay departure or re-route until hazardous conditions clear."
        )
    elif any_unsafe:
        unsafe_names = [c.name for c in ordered if c.summary.has_no_travel]
        warnings.append(
            f"No Travel conditions detected on: {', '.join(unsafe_names)}. "
            "Avoid dispatching on flagged segments."
        )

    if any(c.summary.has_incomplete_weather for c in ordered):
        warnings.append(
            "Weather forecast data was unavailable for one or more checkpoints "
            "(for example, beyond the provider's forecast horizon)."
        )

    ranked_routes: list[RankedRoute] = []
    for idx, cand in enumerate(ordered, start=1):
        is_rec = idx == 1
        if cand.summary.has_no_travel:
            safety_status = (
                "least_risk_unsafe" if is_rec else "no_travel_unsafe"
            )
            warn_msg = (
                f"Contains {cand.summary.no_travel_count} No Travel checkpoint(s) "
                f"({cand.summary.no_travel_miles:.1f} mi). Not safe for travel."
            )
        elif cand.summary.severe_count > 0:
            safety_status = "caution_severe"
            warn_msg = (
                f"Contains {cand.summary.severe_miles:.1f} Severe-risk miles."
            )
        elif cand.summary.high_count > 0:
            safety_status = "caution_high"
            warn_msg = None
        else:
            safety_status = "recommended_safe" if is_rec else "low_moderate"
            warn_msg = None

        ranked_routes.append(
            RankedRoute(
                rank=idx,
                route_id=cand.route_id,
                name=cand.name,
                is_recommended=is_rec,
                safety_status=safety_status,
                warning_message=warn_msg,
                ranking_key=_ranking_key(cand),
            )
        )

    if winner.summary.has_no_travel:
        safety_status = "least_risk_unsafe"
        headline = (
            f"Least-Risk Option (Unsafe — Contains No Travel Conditions): {winner.name}"
        )
    elif winner.summary.severe_count > 0:
        safety_status = "caution_severe"
        headline = f"Recommended Route (Severe Weather Caution): {winner.name}"
    else:
        safety_status = "recommended_safe"
        headline = f"Safest Recommended Route: {winner.name}"

    comparisons: list[str] = []
    for alt in ordered[1:]:
        comparisons.append(
            f"Outranks {alt.name} due to {_deciding_criterion(winner, alt)}."
        )

    w_sum = winner.summary
    avg_str = f"{w_sum.average_risk:.2f}" if w_sum.average_risk is not None else "N/A"
    base_summary = (
        f"Selected {winner.name} ({w_sum.total_distance_miles:.1f} mi, "
        f"{w_sum.duration_minutes:.0f} min) with {w_sum.severe_miles:.1f} Severe miles, "
        f"{w_sum.high_miles:.1f} High miles, and {avg_str}/5.00 average risk."
    )
    if winner.summary.has_no_travel:
        rationale = (
            f"{base_summary} IMPORTANT: This route still includes "
            f"{w_sum.no_travel_miles:.1f} miles of No Travel conditions and is shown "
            "strictly as the least-risk option among available alternatives—not as a safe route."
        )
    else:
        rationale = base_summary

    if comparisons:
        rationale = f"{rationale} {' '.join(comparisons)}"

    return RecommendationResult(
        recommended_route_id=winner.route_id,
        recommended_route_name=winner.name,
        safety_status=safety_status,
        headline=headline,
        rationale=rationale,
        comparisons=comparisons,
        all_routes_unsafe=all_unsafe,
        warnings=warnings,
        ranked_routes=ranked_routes,
    )
