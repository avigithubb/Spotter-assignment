"""Database models for persisted route analyses, alternatives, checkpoints, and recommendations."""

import uuid
from django.db import models


class RouteAnalysis(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    origin_label = models.CharField(max_length=255)
    origin_lat = models.FloatField()
    origin_lon = models.FloatField()
    destination_label = models.CharField(max_length=255)
    destination_lat = models.FloatField()
    destination_lon = models.FloatField()
    departure_datetime_utc = models.DateTimeField(db_index=True)
    load_weight_lb = models.FloatField()
    checkpoint_interval_miles = models.PositiveSmallIntegerField()
    routing_provider = models.CharField(max_length=64)
    weather_provider = models.CharField(max_length=64)
    alternatives_requested = models.PositiveSmallIntegerField(default=3)
    alternatives_returned = models.PositiveSmallIntegerField(default=0)
    availability_note = models.TextField(blank=True, default="")
    corridor_points_json = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]


class RouteOption(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    analysis = models.ForeignKey(
        RouteAnalysis, on_delete=models.CASCADE, related_name="route_options"
    )
    route_index = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=128)
    summary_text = models.CharField(max_length=255, blank=True, default="")
    geometry_lat_lon = models.JSONField(default=list)
    total_distance_miles = models.FloatField()
    duration_minutes = models.FloatField()
    eta_method = models.CharField(max_length=64)
    eta_method_note = models.TextField(blank=True, default="")
    steps_json = models.JSONField(default=list)

    low_count = models.PositiveIntegerField(default=0)
    moderate_count = models.PositiveIntegerField(default=0)
    high_count = models.PositiveIntegerField(default=0)
    severe_count = models.PositiveIntegerField(default=0)
    no_travel_count = models.PositiveIntegerField(default=0)
    unknown_count = models.PositiveIntegerField(default=0)

    low_miles = models.FloatField(default=0.0)
    moderate_miles = models.FloatField(default=0.0)
    high_miles = models.FloatField(default=0.0)
    severe_miles = models.FloatField(default=0.0)
    no_travel_miles = models.FloatField(default=0.0)
    unknown_miles = models.FloatField(default=0.0)

    average_risk = models.FloatField(null=True, blank=True)
    highest_risk = models.CharField(max_length=32, default="Low")
    has_no_travel = models.BooleanField(default=False)
    has_incomplete_weather = models.BooleanField(default=False)

    class Meta:
        ordering = ["route_index"]


class WeatherCheckpoint(models.Model):
    id = models.BigAutoField(primary_key=True)
    route_option = models.ForeignKey(
        RouteOption, on_delete=models.CASCADE, related_name="checkpoints"
    )
    sequence_index = models.PositiveIntegerField()
    latitude = models.FloatField()
    longitude = models.FloatField()
    distance_miles = models.FloatField()
    segment_miles = models.FloatField()
    estimated_arrival_utc = models.DateTimeField()
    forecast_timestamp_utc = models.DateTimeField(null=True, blank=True)
    weather_available = models.BooleanField(default=True)
    weather_unavailable_reason = models.CharField(max_length=255, blank=True, default="")

    wind_mph = models.FloatField(null=True, blank=True)
    rain_in_hr = models.FloatField(null=True, blank=True)
    snow_in_hr = models.FloatField(null=True, blank=True)

    wind_risk = models.CharField(max_length=32, null=True, blank=True)
    rain_risk = models.CharField(max_length=32, null=True, blank=True)
    snow_risk = models.CharField(max_length=32, null=True, blank=True)
    adjusted_wind_risk = models.CharField(max_length=32, null=True, blank=True)
    final_risk = models.CharField(max_length=32, default="Unknown")
    final_risk_score = models.FloatField(null=True, blank=True)
    applied_load_rules_json = models.JSONField(default=list)
    missing_fields_json = models.JSONField(default=list)
    weather_details_json = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["sequence_index"]
        indexes = [
            models.Index(fields=["route_option", "sequence_index"]),
        ]


class RouteRecommendation(models.Model):
    id = models.BigAutoField(primary_key=True)
    analysis = models.OneToOneField(
        RouteAnalysis, on_delete=models.CASCADE, related_name="recommendation"
    )
    recommended_route = models.ForeignKey(
        RouteOption, on_delete=models.CASCADE, related_name="+"
    )
    safety_status = models.CharField(max_length=64)
    headline = models.CharField(max_length=255)
    rationale = models.TextField()
    comparisons_json = models.JSONField(default=list)
    all_routes_unsafe = models.BooleanField(default=False)
    warnings_json = models.JSONField(default=list)
    ranked_routes_json = models.JSONField(default=list)
