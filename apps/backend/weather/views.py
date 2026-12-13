"""Weather forecast and current-location REST API views."""

from datetime import timezone

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from weather.serializers import (
    CorridorForecastQuerySerializer,
    CurrentLocationWeatherRequestSerializer,
    PointForecastQuerySerializer,
)
from weather.services import (
    build_corridor_forecast_timeline,
    get_current_location_weather,
    get_point_weather_forecast,
)


@api_view(["POST"])
def current_location_weather_view(request):
    """POST /api/weather/current-location/ - model-based current conditions & short-term forecast."""
    serializer = CurrentLocationWeatherRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data

    payload = get_current_location_weather(
        data["latitude"],
        data["longitude"],
        location_name=data.get("location_name"),
        timezone_name=data.get("timezone", "UTC"),
        forecast_hours=data.get("forecast_hours", 24),
        variables=data.get("variables"),
    )
    return Response(payload, status=status.HTTP_200_OK)


@api_view(["GET"])
def corridor_forecast_view(request):
    """GET /api/weather/forecast/ - supports both point forecasts (lat/lon) and 0-48h corridor grids."""
    query = request.query_params.copy()

    # Point-location forecast mode when latitude/longitude (or lat/lon) are provided without corridor points
    if "points" not in query and (
        "latitude" in query or "lat" in query or "longitude" in query or "lon" in query
    ):
        if "latitude" not in query and "lat" in query:
            query["latitude"] = query["lat"]
        if "longitude" not in query and "lon" in query:
            query["longitude"] = query["lon"]

        point_serializer = PointForecastQuerySerializer(data=query)
        point_serializer.is_valid(raise_exception=True)
        pdata = point_serializer.validated_data

        payload = get_point_weather_forecast(
            pdata["latitude"],
            pdata["longitude"],
            forecast_hours=pdata["forecast_hours"],
            forecast_days=pdata["forecast_days"],
            past_days=pdata["past_days"],
            timezone_name=pdata["timezone"],
            variables=pdata.get("variables"),
        )
        return Response(payload, status=status.HTTP_200_OK)

    # Existing corridor 0-48h forecast mode (kept 100% backwards-compatible)
    serializer = CorridorForecastQuerySerializer(data=query)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data

    dep = data["departure_datetime"]
    if dep.tzinfo is None:
        dep = dep.replace(tzinfo=timezone.utc)
    else:
        dep = dep.astimezone(timezone.utc)

    timeline = build_corridor_forecast_timeline(
        data["points"],
        departure_utc=dep,
        load_weight_lb=data["load_weight_lb"],
        horizon_hours=48,
    )

    offset = data.get("offset_hours")
    if offset is not None:
        selected = next(
            (h for h in timeline["hours"] if h["offset_hours"] == offset),
            None,
        )
        return Response(
            {
                "departure_utc": timeline["departure_utc"],
                "offset_hours": offset,
                "interpolation_method": timeline["interpolation_method"],
                "measurement_note": timeline["measurement_note"],
                "points": timeline["points"],
                "forecast": selected,
            },
            status=status.HTTP_200_OK,
        )

    return Response(timeline, status=status.HTTP_200_OK)
