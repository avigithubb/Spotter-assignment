"""REST API views for location search, route analysis, and retrieval."""

import uuid

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from routing.models import RouteAnalysis, RouteOption
from routing.providers.geocoding import search_locations_cached
from routing.serializers import RouteAnalyzeRequestSerializer
from routing.services import analyze_routes, serialize_analysis_response
from weather.services import build_corridor_forecast_timeline


@api_view(["GET"])
def location_search_view(request):
    """GET /api/locations/search/?q=... - geocoding autocomplete proxy."""
    query = (request.query_params.get("q") or "").strip()
    if len(query) < 2:
        raise ValidationError({"q": "Search query must be at least 2 characters."})
    if len(query) > 160:
        raise ValidationError({"q": "Search query must be 160 characters or fewer."})

    places = search_locations_cached(query, limit=6)
    return Response(
        {"results": [p.to_dict() for p in places]},
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
def route_analyze_view(request):
    """POST /api/routes/analyze/ - generate routes, checkpoints, weather, risks, recommendation."""
    serializer = RouteAnalyzeRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data

    origin = data["origin"]
    dest = data["destination"]

    payload = analyze_routes(
        origin_label=origin.get("label") or f"{origin['lat']:.4f}, {origin['lon']:.4f}",
        origin_lat=origin["lat"],
        origin_lon=origin["lon"],
        destination_label=dest.get("label") or f"{dest['lat']:.4f}, {dest['lon']:.4f}",
        destination_lat=dest["lat"],
        destination_lon=dest["lon"],
        departure_datetime_utc=data["departure_datetime"],
        load_weight_lb=data["load_weight_lb"],
        checkpoint_interval_miles=data["checkpoint_interval_miles"],
    )
    return Response(payload, status=status.HTTP_200_OK)


@api_view(["GET"])
def route_detail_view(request, route_id: str):
    """GET /api/routes/{route_id}/ - retrieve a persisted analysis by analysis_id or route_id."""
    try:
        parsed_uuid = uuid.UUID(route_id)
    except ValueError as exc:
        raise ValidationError({"route_id": "Invalid UUID format."}) from exc

    analysis = RouteAnalysis.objects.filter(id=parsed_uuid).first()
    if analysis is None:
        option = get_object_or_404(RouteOption.objects.select_related("analysis"), id=parsed_uuid)
        analysis = option.analysis

    corridor_pts = [
        (float(pt[0]), float(pt[1])) for pt in (analysis.corridor_points_json or [])
    ]
    corridor_timeline = build_corridor_forecast_timeline(
        corridor_pts,
        departure_utc=analysis.departure_datetime_utc,
        load_weight_lb=analysis.load_weight_lb,
        horizon_hours=48,
    )
    return Response(
        serialize_analysis_response(analysis, corridor_timeline=corridor_timeline),
        status=status.HTTP_200_OK,
    )
