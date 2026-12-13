import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteAnalyzeResponse } from '../types/routing';

// Mock react-leaflet & leaflet so jsdom tests render cleanly without WebGL/Canvas layout issues
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-leaflet-map">{children}</div>
  ),
  TileLayer: ({ url }: { url?: string }) => (
    <div data-testid="mock-tile-layer" data-url={url} />
  ),
  Polyline: ({ pathOptions }: { pathOptions?: { opacity?: number } }) => (
    <div data-testid="mock-polyline" data-opacity={pathOptions?.opacity} />
  ),
  CircleMarker: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-checkpoint-marker">{children}</div>
  ),
  Marker: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-endpoint-marker">{children}</div>
  ),
  Popup: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-popup">{children}</div>
  ),
  useMap: () => ({
    fitBounds: vi.fn(),
    setView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    getSize: () => ({ x: 800, y: 500 }),
    containerPointToLayerPoint: () => ({ x: 0, y: 0 }),
    getZoom: () => 6,
    latLngToContainerPoint: () => ({ x: 100, y: 100 }),
    getPanes: () => ({ overlayPane: document.createElement('div') }),
    on: vi.fn(),
    off: vi.fn(),
    removeLayer: vi.fn(),
  }),
  useMapEvents: () => null,
}));

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn(() => ({})),
    latLngBounds: vi.fn(() => ({})),
    DomEvent: {
      stopPropagation: vi.fn(),
    },
    Layer: {
      extend: vi.fn(() =>
        function MockLayer() {
          return { addTo: vi.fn(), _draw: vi.fn() };
        },
      ),
    },
    DomUtil: {
      create: vi.fn(() => document.createElement('canvas')),
      setPosition: vi.fn(),
    },
  },
}));

import { getCartoTileUrl } from '../features/map/RouteMap';
import { DashboardPage } from '../pages/DashboardPage';

const MOCK_ANALYSIS: RouteAnalyzeResponse = {
  analysis_id: '11111111-1111-1111-1111-111111111111',
  created_at: '2026-06-01T10:00:00Z',
  request: {
    origin: { label: 'Chicago, Illinois, United States', lat: 41.8781, lon: -87.6298 },
    destination: { label: 'Denver, Colorado, United States', lat: 39.7392, lon: -104.9903 },
    departure_datetime_utc: '2026-06-01T12:00:00Z',
    load_weight_lb: 42000,
    checkpoint_interval_miles: 25,
  },
  providers: { routing: 'osrm', weather: 'open_meteo' },
  alternatives_requested: 3,
  alternatives_returned: 2,
  availability_note: 'Returned 2 distinct routes out of 3 requested.',
  recommendation: {
    recommended_route_id: 'route-2',
    recommended_route_name: 'Route 2 via I-70',
    safety_status: 'recommended_safe',
    headline: 'Safest Recommended Route: Route 2 via I-70',
    rationale: 'Selected Route 2 via I-70 with 0.0 Severe miles.',
    comparisons: ['Outranks Route 1 via I-80 due to fewer Severe-risk miles.'],
    all_routes_unsafe: false,
    warnings: [],
    ranked_routes: [],
  },
  routes: [
    {
      id: 'route-2',
      route_index: 2,
      name: 'Route 2 via I-70',
      summary_text: 'I-70 W',
      rank: 1,
      is_recommended: true,
      safety_status: 'recommended_safe',
      warning_message: null,
      geometry: [
        [41.87, -87.62],
        [39.73, -104.99],
      ],
      total_distance_miles: 1020,
      duration_minutes: 910,
      eta_method: 'provider_segment_durations',
      eta_method_note: 'Computed from OSRM segment durations.',
      steps: [],
      risk_summary: {
        total_distance_miles: 1020,
        duration_minutes: 910,
        checkpoint_count: 1,
        counts: { low: 1, moderate: 0, high: 0, severe: 0, no_travel: 0, unknown: 0 },
        exposure_miles: { low: 1020, moderate: 0, high: 0, severe: 0, no_travel: 0, unknown: 0 },
        average_risk: 1.0,
        highest_risk: 'Low',
        has_no_travel: false,
        has_incomplete_weather: false,
      },
      checkpoints: [
        {
          id: 101,
          sequence_index: 0,
          latitude: 41.87,
          longitude: -87.62,
          distance_miles: 0,
          segment_miles: 510,
          estimated_arrival_utc: '2026-06-01T12:00:00Z',
          forecast_timestamp_utc: '2026-06-01T12:00:00Z',
          weather_available: true,
          weather_unavailable_reason: '',
          wind_mph: 12,
          rain_in_hr: 0.0,
          snow_in_hr: 0.0,
          wind_risk: 'Low',
          rain_risk: 'Low',
          snow_risk: 'Low',
          adjusted_wind_risk: 'Low',
          final_risk: 'Low',
          final_risk_score: 1,
          applied_load_rules: [],
          missing_fields: [],
        },
      ],
    },
    {
      id: 'route-1',
      route_index: 1,
      name: 'Route 1 via I-80',
      summary_text: 'I-80 W',
      rank: 2,
      is_recommended: false,
      safety_status: 'caution_severe',
      warning_message: 'Contains 100.0 Severe-risk miles.',
      geometry: [
        [41.87, -87.62],
        [41.5, -96.0],
        [39.73, -104.99],
      ],
      total_distance_miles: 1000,
      duration_minutes: 880,
      eta_method: 'provider_segment_durations',
      eta_method_note: 'Computed from OSRM segment durations.',
      steps: [],
      risk_summary: {
        total_distance_miles: 1000,
        duration_minutes: 880,
        checkpoint_count: 1,
        counts: { low: 0, moderate: 0, high: 0, severe: 1, no_travel: 0, unknown: 0 },
        exposure_miles: { low: 0, moderate: 0, high: 0, severe: 100, no_travel: 0, unknown: 0 },
        average_risk: 4.0,
        highest_risk: 'Severe',
        has_no_travel: false,
        has_incomplete_weather: false,
      },
      checkpoints: [
        {
          id: 201,
          sequence_index: 0,
          latitude: 41.5,
          longitude: -96.0,
          distance_miles: 500,
          segment_miles: 100,
          estimated_arrival_utc: '2026-06-01T19:00:00Z',
          forecast_timestamp_utc: '2026-06-01T19:00:00Z',
          weather_available: true,
          weather_unavailable_reason: '',
          wind_mph: 42,
          rain_in_hr: 0.1,
          snow_in_hr: 0,
          wind_risk: 'High',
          rain_risk: 'Moderate',
          snow_risk: 'Low',
          adjusted_wind_risk: 'Severe',
          final_risk: 'Severe',
          final_risk_score: 4,
          applied_load_rules: [
            {
              code: 'WIND_35_44_HEAVY_LOAD_40K',
              description: 'Wind 42.0 mph with > 40,000 lb load escalates to Severe.',
              resulting_risk: 'Severe',
            },
          ],
          missing_fields: [],
        },
      ],
    },
  ],
  corridor_forecast: {
    departure_utc: '2026-06-01T12:00:00Z',
    horizon_hours: 48,
    interpolation_method: 'IDW',
    measurement_note: 'Hourly intensity in in/hr',
    points: [[41.87, -87.62]],
    hours: [
      {
        offset_hours: 0,
        timestamp_utc: '2026-06-01T12:00:00Z',
        available_points: 1,
        values: [[12, 0, 0, 1, 'Low']],
      },
      {
        offset_hours: 6,
        timestamp_utc: '2026-06-01T18:00:00Z',
        available_points: 1,
        values: [[38, 0.3, 0, 4, 'Severe']],
      },
    ],
  },
};

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <DashboardPage />
    </QueryClientProvider>,
  );
}

describe('Spotter RouteGuard Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates missing origin, destination, and invalid load weight before submitting', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ status: 'ok', providers: { routing: 'osrm', geocoding: 'photon', weather: 'open_meteo' } }),
        { status: 200 },
      ),
    );

    const user = userEvent.setup();
    renderDashboard();

    const loadInput = screen.getByLabelText(/Cargo Weight/i);
    await user.clear(loadInput);
    await user.type(loadInput, '-100');

    await user.click(screen.getByRole('button', { name: /Find Safest Routes/i }));

    expect(
      await screen.findAllByText(/Select a valid location from autocomplete suggestions/i),
    ).toHaveLength(2);
    expect(await screen.findByText(/Cargo weight must be greater than 0 lb/i)).toBeInTheDocument();
  });

  it('submits preset trip, renders recommendation, map, route cards, checkpoint popups, and forecast slider', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/health/')) {
        return new Response(
          JSON.stringify({ status: 'ok', providers: { routing: 'osrm', geocoding: 'photon', weather: 'open_meteo' } }),
          { status: 200 },
        );
      }
      if (url.includes('/routes/analyze/')) {
        return new Response(JSON.stringify(MOCK_ANALYSIS), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    const user = userEvent.setup();
    renderDashboard();

    await user.click(screen.getByRole('button', { name: /Chicago → Denver/i }));
    await user.click(screen.getByRole('button', { name: /Find Safest Routes/i }));

    expect(
      await screen.findByText(/Safest Recommended Route: Route 2 via I-70/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId('mock-leaflet-map')).toBeInTheDocument();
    expect(screen.getAllByTestId('mock-polyline')).toHaveLength(2);

    // Toggle checkpoints off & back on
    const cpToggle = screen.getByRole('button', { name: /^Checkpoints$/i });
    await user.click(cpToggle);
    expect(screen.queryAllByTestId('mock-checkpoint-marker')).toHaveLength(0);
    await user.click(cpToggle);
    expect(screen.getAllByTestId('mock-checkpoint-marker')).toHaveLength(1);

    // Select alternative Route 1 card and verify details update
    await user.click(screen.getByText(/Route 1 via I-80/i));
    expect(screen.getByText(/Route 1 via I-80 — Detailed Breakdown/i)).toBeInTheDocument();

    // Move 0-48h forecast slider and verify offset badge updates without altering recommendation
    const slider = screen.getByLabelText(/Forecast hour offset slider/i);
    fireEvent.change(slider, { target: { value: '6' } });
    expect(screen.getByText(/\+6h from departure/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Safest Recommended Route: Route 2 via I-70/i),
    ).toBeInTheDocument();
  });

  it('displays API error alert when route analysis request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/health/')) {
        return new Response(
          JSON.stringify({ status: 'ok', providers: { routing: 'osrm', geocoding: 'photon', weather: 'open_meteo' } }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ error: { code: 'external_service_error', message: 'OSRM upstream timed out.' } }),
        { status: 502 },
      );
    });

    const user = userEvent.setup();
    renderDashboard();
    await user.click(screen.getByRole('button', { name: /Chicago → Denver/i }));
    await user.click(screen.getByRole('button', { name: /Find Safest Routes/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('OSRM upstream timed out.');
  });

  it('appends CARTO API key to tile URL only when provided', () => {
    expect(getCartoTileUrl('')).toBe(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    );
    expect(getCartoTileUrl('  cb1_demo_key  ')).toBe(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_demo_key',
    );
  });
});
