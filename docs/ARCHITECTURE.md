# Architecture & Domain Design

## 1. System Overview

**Spotter RouteGuard** is a monorepo containing two independently structured applications:
- `apps/backend/`: Django 5 + Django REST Framework + PostgreSQL domain backend.
- `apps/frontend/`: React 18 + TypeScript + Vite + Tailwind CSS + Leaflet dashboard.

## 2. Backend Domain Boundaries

- `common/`: Outbound HTTP client (`request_json`) with strict timeouts, exponential backoff retries, HTTP 429 rate-limit handling, sanitized URL/query logging (never logs API keys), DRF exception handler, and `GET /api/health/`.
- `routing/`:
  - **Geocoding Providers (`routing/providers/geocoding.py`)**: `PhotonGeocodingProvider` (default, zero-key), `NominatimGeocodingProvider` (fallback), and `ORSGeocodingProvider` (when `GEOCODING_PROVIDER=ors`).
  - **Directions Providers (`routing/providers/directions.py`)**: `OSRMRoutingProvider` (default, supports long-haul routes and up to 3 road alternatives with per-edge duration annotations), `MapboxRoutingProvider`, and `OpenRouteServiceProvider`.
  - **Checkpoints (`routing/checkpoints.py`)**: Samples checkpoints every `10`, `25`, or `50` miles along the actual route polyline plus origin/destination endpoints, computing truck ETAs in UTC using provider segment duration annotations (or documented distance-proportional fallback).
- `weather/`:
  - **Weather Provider (`weather/providers/open_meteo.py`)**: Batches up to 80 coordinates per Open-Meteo call, enforces `timezone=UTC`, dynamically inspects `hourly_units`, converts wind to `mph` and precipitation to `in/hr`, and caches responses per rounded coordinate.
  - **Precipitation Mapping & Limitation**: Open-Meteo hourly `rain` and `snowfall` represent totals accumulated over the preceding 1-hour window. With `precipitation_unit=inch`, each value corresponds to the 1-hour mean intensity in `in/hr`; sub-hourly convective spikes within an hour are smoothed across that 1-hour interval.
  - **Corridor Timeline (`weather/services.py`)**: Samples up to 26 spatial nodes across the trip corridor for the 0–48h interactive slider without altering checkpoint ETA risk evaluations.
- `risk_engine/`:
  - Pure deterministic evaluation of Wind, Rain, and Snow thresholds (`Low < Moderate < High < Severe < No Travel`), followed by strict greater-than cargo weight rules (`> 30,000 lb` at `45–54 mph` -> `No Travel`; `> 40,000 lb` at `35–44 mph` -> `Severe`).
  - **Segment Mileage (`compute_segment_miles`)**: Uses Voronoi midpoint partitioning along `[0, total_distance_miles]` so every mile of the route—including any final partial segment—sums exactly to `total_distance_miles`.
  - **Ordinal Risk Scale**: `Low = 1.0`, `Moderate = 2.0`, `High = 3.0`, `Severe = 4.0`, `No Travel = 5.0` used solely for distance-weighted average risk.
- `recommendations/`:
  - Lexicographical ranking tuple: `(severe_miles, high_miles, average_risk, duration_minutes)`.
  - Flags routes containing `No Travel` checkpoints and explicitly labels the top route as `Least-Risk Option (Unsafe — Contains No Travel Conditions)` whenever all alternatives contain `No Travel` exposure.

## 3. Geospatial Heatmap & Forecast Slider Separation

1. **Checkpoint Risk Analysis (Official Ranking)**: Locked strictly to each checkpoint's estimated arrival time (`estimated_arrival_utc`).
2. **Corridor Heatmap & 0–48h Slider (Exploratory Visualization)**: Uses an HTML5 `<canvas>` Leaflet `L.Layer` rendering Inverse Distance Weighting (IDW) over sampled corridor nodes within a zoom-scaled corridor mask. Moving the slider explores future weather timing at 60fps without changing the official recommendation.
