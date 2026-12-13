# REST API Reference

Base URL: `/api` (proxied to Django in Vite dev server and Nginx production reverse proxy).

## 1. Health Checks
`GET /api/health/`

Response `200 OK`:
```json
{
  "status": "ok",
  "timestamp_utc": "2026-12-10T15:00:00+00:00",
  "services": { "database": "up", "cache": "up", "redis": "up" },
  "providers": { "routing": "osrm", "geocoding": "photon", "weather": "open_meteo" }
}
```

`GET /api/health/redis/`
Verifies Redis connectivity via `PING` and a short-lived round-trip probe without exposing credentials. Returns `200 OK` when Redis is reachable, or `503 Service Unavailable` when down or unconfigured.

## 2. Location Autocomplete
`GET /api/locations/search/?q=<query>`
- `q`: 2–160 characters.
- Returns up to 6 normalized places `{ label, lat, lon, city, state, country, provider }`.

## 3. Analyze Routes & Weather Risk
`POST /api/routes/analyze/`

Request body:
```json
{
  "origin": { "label": "Chicago, IL", "lat": 41.8781, "lon": -87.6298 },
  "destination": { "label": "Denver, CO", "lat": 39.7392, "lon": -104.9903 },
  "departure_datetime": "2026-12-11T14:00:00Z",
  "load_weight_lb": 42000,
  "checkpoint_interval_miles": 25
}
```

Validation rules:
- `origin` and `destination` must be valid WGS84 coordinates at least 1 mile apart.
- `load_weight_lb` must be `> 0` and `<= 200000`.
- `checkpoint_interval_miles` must be `10`, `25`, or `50`.

Response `200 OK`:
- `analysis_id` (UUID)
- `alternatives_requested`, `alternatives_returned`, `availability_note`
- `recommendation`: `{ recommended_route_id, safety_status, headline, rationale, comparisons, all_routes_unsafe, warnings, ranked_routes }`
- `routes`: array of route options with `geometry`, `total_distance_miles`, `duration_minutes`, `eta_method`, `eta_method_note`, `steps`, `risk_summary`, and `checkpoints`.
- `corridor_forecast`: 0–48 hour corridor timeline for the interactive heatmap slider.

## 4. Retrieve Persisted Route Analysis
`GET /api/routes/{route_id}/`
- Accepts either `analysis_id` UUID or `route_option` UUID.

## 5. Weather Endpoints
### Corridor Weather Forecast Slice
`GET /api/weather/forecast/?points=41.88,-87.63;41.52,-90.58&departure_datetime=2026-12-11T14:00:00Z&load_weight_lb=42000&offset_hours=6`
- `offset_hours` is optional (`0`–`48`). When omitted, returns the full 49-hour grid.

### Point Weather Forecast
`GET /api/weather/forecast/?latitude=22.7196&longitude=75.8577&forecast_hours=24`
- Supports `latitude`, `longitude`, `forecast_hours` (`1`–`168`), `forecast_days` (`1`–`16`), `past_days` (`0`–`2`), `timezone`, and comma-separated `variables`.

### Current Location Weather
`POST /api/weather/current-location/`

Request body:
```json
{
  "latitude": 22.7196,
  "longitude": 75.8577
}
```
Returns model-based current conditions, short-term hourly forecast, reverse-geocoded location metadata, `updated_at`, `source`, and `cached` status.

## Error Contract
All errors return sanitized JSON without stack traces or credentials:
```json
{
  "error": {
    "code": "validation_error",
    "message": "Validation failed.",
    "details": { ... }
  }
}
```
