"""Weather provider interfaces and normalized domain models."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class HourlyForecastSlot:
    timestamp_utc: datetime
    wind_mph: float | None
    rain_in_hr: float | None
    snow_in_hr: float | None
    temperature_c: float | None = None
    temperature_f: float | None = None
    relative_humidity_pct: float | None = None
    wind_direction_deg: float | None = None
    wind_direction_cardinal: str | None = None
    wind_gusts_mph: float | None = None
    precipitation_in_hr: float | None = None
    weather_code: int | None = None
    weather_condition: str | None = None


@dataclass(frozen=True)
class LocationWeatherForecast:
    lat: float
    lon: float
    provider: str
    hourly: list[HourlyForecastSlot]
    measurement_note: str


class WeatherProvider(ABC):
    """Abstract weather forecast provider."""

    name: str

    @abstractmethod
    def fetch_forecasts(
        self,
        coordinates: list[tuple[float, float]],
        *,
        start_utc: datetime,
        end_utc: datetime,
    ) -> list[LocationWeatherForecast]:
        """Fetch hourly forecasts in UTC for each (lat, lon) coordinate pair."""

    def fetch_location_weather(
        self,
        lat: float,
        lon: float,
        *,
        variables: list[str] | None = None,
        forecast_hours: int = 24,
        forecast_days: int = 2,
        past_days: int = 0,
        timezone_name: str = "UTC",
        include_current: bool = True,
    ) -> dict[str, Any]:
        """Fetch model-based current conditions and/or short-term hourly forecast for one coordinate."""
        raise NotImplementedError(
            f"{self.__class__.__name__} does not implement single-location weather lookup."
        )
