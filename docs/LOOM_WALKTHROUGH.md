# 5–10 Minute Loom Walkthrough Outline

1. **0:00–1:00 — Problem & Architecture Overview**
   - Introduce Spotter RouteGuard (React + TypeScript + Leaflet frontend, Django + DRF + PostgreSQL backend).
   - Briefly show the monorepo layout (`apps/backend`, `apps/frontend`, `deployment/`).

2. **1:00–2:30 — Route Search & Validation**
   - Demonstrate debounced geocoding autocomplete for Origin & Destination (`Chicago, IL` → `Denver, CO`).
   - Show validation guards (same origin/destination prevention, positive cargo weight, 10/25/50-mile interval selector).

3. **2:30–4:30 — Routing, ETA-Matched Checkpoints & Load Rules**
   - Submit the analysis and highlight up to 3 alternative routes returned by the routing provider.
   - Click checkpoints on the map and checkpoint table to show that weather (`wind`, `rain`, `snow`) is fetched for each checkpoint's **estimated arrival time** in UTC, not departure time.
   - Show how load weight (`> 30,000 lb` at `45–54 mph`, `> 40,000 lb` at `35–44 mph`) escalates wind risk while preserving original weather measurements.

4. **4:30–6:30 — Lexicographical Recommendation & Map Controls**
   - Walk through the Recommendation Banner: `Severe miles → High miles → Average risk → Travel time`.
   - Toggle individual routes, toggle checkpoints/heatmap, and click "Focus Selected".
   - Explain `No Travel` safety handling (least-risk unsafe warning vs safe route).

5. **6:30–8:00 — Corridor Heatmap & 0–48h Forecast Slider**
   - Scrub and play the 0–48h forecast slider across `Combined Risk`, `Wind`, `Rain`, and `Snow` modes.
   - Point out smooth canvas IDW rendering and the clear separation between exploratory forecast scrubbing and official checkpoint-ETA ranking.

6. **8:00–9:00 — Automated Tests, Security & Docker Deployment**
   - Show `pytest` passing 54+ backend tests and `vitest` passing frontend tests.
   - Mention zero-secret frontend, backend API key isolation, Nginx security headers, and `docker compose up --build`.
