"""DRF serializers for route analysis and location search."""

from datetime import timezone
from rest_framework import serializers

from routing.checkpoints import haversine_miles


class LocationInputSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=255, required=False, allow_blank=True)
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0)


class RouteAnalyzeRequestSerializer(serializers.Serializer):
    origin = LocationInputSerializer()
    destination = LocationInputSerializer()
    departure_datetime = serializers.DateTimeField()
    load_weight_lb = serializers.FloatField(min_value=1.0, max_value=200000.0)
    checkpoint_interval_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)

    def validate_departure_datetime(self, value):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    def validate(self, attrs):
        origin = attrs["origin"]
        dest = attrs["destination"]
        dist = haversine_miles(origin["lat"], origin["lon"], dest["lat"], dest["lon"])
        if dist < 1.0:
            raise serializers.ValidationError(
                "Origin and destination must be distinct locations at least 1 mile apart."
            )
        return attrs
