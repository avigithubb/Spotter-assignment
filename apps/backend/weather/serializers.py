"""DRF serializers for current-location weather and forecast APIs."""

from __future__ import annotations

import math

from rest_framework import serializers

from weather.providers.open_meteo import ALLOWED_WEATHER_VARIABLES


def _validate_finite_float(value: float, label: str) -> float:
    if not math.isfinite(value):
        raise serializers.ValidationError(f"{label} must be a finite number.")
    return value


def _validate_variables_list(raw_vars: list[str] | None) -> list[str] | None:
    if raw_vars is None:
        return None
    cleaned = [v.strip() for v in raw_vars if v.strip()]
    invalid = [v for v in cleaned if v not in ALLOWED_WEATHER_VARIABLES]
    if invalid:
        raise serializers.ValidationError(
            f"Unsupported weather variable(s): {', '.join(invalid)}. "
            f"Allowed: {', '.join(ALLOWED_WEATHER_VARIABLES)}."
        )
    return cleaned or None


class CurrentLocationWeatherRequestSerializer(serializers.Serializer):
    latitude = serializers.FloatField(min_value=-90.0, max_value=90.0)
    longitude = serializers.FloatField(min_value=-180.0, max_value=180.0)
    location_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    timezone = serializers.CharField(max_length=64, required=False, default="UTC")
    forecast_hours = serializers.IntegerField(min_value=1, max_value=72, required=False, default=24)
    variables = serializers.ListField(
        child=serializers.CharField(max_length=64),
        required=False,
        allow_empty=True,
    )

    def validate_latitude(self, value: float) -> float:
        return _validate_finite_float(value, "latitude")

    def validate_longitude(self, value: float) -> float:
        return _validate_finite_float(value, "longitude")

    def validate_variables(self, value: list[str]) -> list[str] | None:
        return _validate_variables_list(value)


class PointForecastQuerySerializer(serializers.Serializer):
    latitude = serializers.FloatField(min_value=-90.0, max_value=90.0)
    longitude = serializers.FloatField(min_value=-180.0, max_value=180.0)
    forecast_hours = serializers.IntegerField(min_value=1, max_value=168, required=False, default=24)
    forecast_days = serializers.IntegerField(min_value=1, max_value=16, required=False, default=2)
    past_days = serializers.IntegerField(min_value=0, max_value=2, required=False, default=0)
    timezone = serializers.CharField(max_length=64, required=False, default="UTC")
    variables = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_latitude(self, value: float) -> float:
        return _validate_finite_float(value, "latitude")

    def validate_longitude(self, value: float) -> float:
        return _validate_finite_float(value, "longitude")

    def validate_variables(self, value: str) -> list[str] | None:
        if not value.strip():
            return None
        return _validate_variables_list(value.split(","))


class CorridorForecastQuerySerializer(serializers.Serializer):
    departure_datetime = serializers.DateTimeField()
    load_weight_lb = serializers.FloatField(min_value=1.0, max_value=200000.0, default=35000.0)
    offset_hours = serializers.IntegerField(min_value=0, max_value=48, required=False)
    points = serializers.CharField(
        help_text="Semicolon-separated lat,lon pairs, e.g. '41.88,-87.63;41.60,-93.61'"
    )

    def validate_points(self, value: str) -> list[tuple[float, float]]:
        pairs: list[tuple[float, float]] = []
        raw_parts = [p.strip() for p in value.split(";") if p.strip()]
        if not raw_parts or len(raw_parts) > 40:
            raise serializers.ValidationError("Provide between 1 and 40 coordinate pairs.")
        for part in raw_parts:
            coords = [c.strip() for c in part.split(",")]
            if len(coords) != 2:
                raise serializers.ValidationError(f"Invalid coordinate pair: {part}")
            try:
                lat = float(coords[0])
                lon = float(coords[1])
            except ValueError as exc:
                raise serializers.ValidationError(f"Non-numeric coordinate: {part}") from exc
            if not (math.isfinite(lat) and math.isfinite(lon)):
                raise serializers.ValidationError(f"Non-finite coordinate: {part}")
            if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
                raise serializers.ValidationError(f"Coordinate out of bounds: {part}")
            pairs.append((lat, lon))
        return pairs
