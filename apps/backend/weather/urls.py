from django.urls import path

from weather.views import corridor_forecast_view, current_location_weather_view

urlpatterns = [
    path(
        "weather/current-location/",
        current_location_weather_view,
        name="weather-current-location",
    ),
    path("weather/forecast/", corridor_forecast_view, name="weather-forecast"),
]
