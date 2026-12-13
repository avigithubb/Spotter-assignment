# Spotter RouteGuard — Weather-Aware Truck Routing Platform

A production-ready React + Django monorepo that helps commercial truck drivers and dispatchers select the safest driving route based on ETA-matched weather forecasts, cargo weight restrictions, and travel time.

## Features

- **Geocoded Route Search**: Debounced autocomplete location search, departure date/time picker, cargo load weight (`lb`), and selectable `10 / 25 / 50`-mile checkpoint intervals.
- **Up to 3 Real Alternative Routes**: Provider-isolated routing layer (OSRM default with per-segment duration annotations; optional Mapbox or OpenRouteService support). Never fabricates missing alternatives.
- **ETA-Matched Weather Checkpoints**: Evaluates wind (`mph`), rainfall (`in/hr`), and snowfall (`in/hr`) at each checkpoint's **estimated arrival time** in UTC via batched Open-Meteo queries.
- **Exact Risk & Load Engine**: Implements all assessment wind/rain/snow thresholds, strict greater-than cargo weight rules (`> 30,000 lb` and `> 40,000 lb`), and Voronoi segment-mileage aggregation.
- **Deterministic Recommendation Engine**: Lexicographical ranking by (1) fewest Severe miles, (2) fewest High miles, (3) lowest average risk, (4) shortest travel time, with explicit `No Travel` unsafe warnings.
- **Interactive Map & 0–48h Heatmap**: Leaflet map with route toggles, checkpoint risk popups, and a custom 60fps HTML5 Canvas IDW corridor weather heatmap with a 0–48 hour playback slider.

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, React Hook Form, Zod, React Router, Lucide React, Leaflet / React-Leaflet.
- **Backend**: Python 3.12, Django 5.2 LTS, Django REST Framework, PostgreSQL (SQLite fallback in local dev without `DATABASE_URL`), Gunicorn, WhiteNoise, `django-environ`, Redis/LocMem caching.
- **Infrastructure**: Docker, Docker Compose, Nginx reverse proxy with CSP and security headers.

## Monorepo Structure

```text
truck-navigator/
├── apps/
│   ├── backend/
│   │   ├── common/           # Health check, resilient HTTP client, safe exception handler
│   │   ├── config/           # Split dev/prod settings & root URLs
│   │   ├── recommendations/  # Lexicographical route ranking & safety rationale
│   │   ├── risk_engine/      # Weather thresholds, load rules, Voronoi segment miles
│   │   ├── routing/          # Geocoding/routing providers, checkpoints, REST views & models
│   │   ├── weather/          # Open-Meteo batch provider, unit conversion, 0-48h timeline
│   │   ├── tests/            # Pytest unit & API integration tests
│   │   └── requirements.txt
│   └── frontend/
│       ├── src/
│       │   ├── api/          # Typed fetch client
│       │   ├── features/     # route-search, map, weather, recommendations, route-results
│       │   ├── layouts/      # Dashboard header & status layout
│       │   ├── pages/        # Main DashboardPage
│       │   ├── types/        # TypeScript API contracts
│       │   └── utils/        # Risk palette & UTC/local formatters
│       └── package.json
├── deployment/
│   ├── docker/               # Backend & Frontend production Dockerfiles
│   └── nginx/                # Nginx SPA + /api reverse proxy + security headers
├── docs/                     # Architecture, API reference, Loom walkthrough outline
├── docker-compose.yml
└── .env.example
```

## Quick Start (Local Development)

1. **Configure environment**:
   ```bash
   cp .env.example .env
   ```

2. **Backend (Django)**:
   ```bash
   cd apps/backend
   python -m venv .venv
   # Windows PowerShell: .venv\Scripts\Activate.ps1
   # Linux/macOS: source .venv/bin/activate
   pip install -r requirements.txt
   python manage.py migrate
   python manage.py runserver 8000
   ```

3. **Frontend (React + Vite)**:
   ```bash
   cd apps/frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`. Vite automatically proxies `/api/*` to `http://127.0.0.1:8000`.

## Running Automated Tests

**Backend (pytest — 54 unit + integration tests)**:
```bash
apps/backend/.venv/Scripts/pytest.exe apps/backend/tests -v
```

**Frontend (TypeScript check, production build, Vitest)**:
```bash
npm --prefix apps/frontend run lint
npm --prefix apps/frontend run build
npm --prefix apps/frontend test
```

## Production Deployment (Docker Compose)

1. Set a strong `DJANGO_SECRET_KEY` (>=32 random characters), `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and PostgreSQL credentials in `.env`:
   ```bash
   cp .env.example .env
   ```
2. Build and start PostgreSQL, Redis, Gunicorn backend, and Nginx frontend:
   ```bash
   docker compose up --build -d
   ```
3. Verify health:
   ```bash
   curl http://localhost:8080/api/health/
   ```

## External Providers & Security

- **Default zero-key stack**: Photon (geocoding), OSRM (long-haul driving routes + alternatives), and Open-Meteo (hourly weather forecasts).
- **Optional keyed providers**: Set `ROUTING_PROVIDER=mapbox` (`MAPBOX_ACCESS_TOKEN`) or `ROUTING_PROVIDER=ors` (`ORS_API_KEY`) on the backend only. No provider API keys are ever passed to Vite or the browser.
- **Security hardening**: Strict CORS origins, rate throttling (`60/minute` anon default), input coordinate/weight validation, sanitized error responses, parameterized outbound base URLs, `non-root` Docker user, and Nginx CSP/frame/content-type headers.

## Known Limitations

- **Precipitation Intensity**: Open-Meteo hourly `rain` and `snowfall` represent accumulated totals over the preceding hour (1-hour average `in/hr`); brief convective bursts under 60 minutes are smoothed over the hour.
- **ETA Timing**: Provider segment durations do not incorporate mandatory FMCSA Hours-of-Service (HOS/ELD) rest breaks, weigh station stops, or live traffic incidents.
- **ORS Alternative Distance**: OpenRouteService's public `alternative_routes` endpoint only supports routes under 100 km; OSRM is used by default for long-haul freight corridors.

See [Architecture](docs/ARCHITECTURE.md), [API Reference](docs/API.md), and [Loom Walkthrough](docs/LOOM_WALKTHROUGH.md) for further details.
