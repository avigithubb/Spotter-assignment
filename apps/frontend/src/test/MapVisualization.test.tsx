import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CorridorForecastTimeline, RouteOption, WeatherCheckpoint } from '../types/routing';
import {
  describeLayerBand,
  explainCheckpointRisk,
  getAvailableWeatherLayers,
  sampleCorridorAtLatLon,
} from '../utils/weatherLayers';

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
  CircleMarker: ({
    children,
    eventHandlers,
  }: {
    children: React.ReactNode;
    eventHandlers?: { click?: () => void };
  }) => (
    <div
      data-testid="mock-checkpoint-marker"
      onClick={() => eventHandlers?.click?.()}
    >
      {children}
    </div>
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
    DomEvent: { stopPropagation: vi.fn() },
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

import { RouteMap } from '../features/map/RouteMap';
import { WeatherDetailsPanel } from '../features/map/WeatherDetailsPanel';
import { ForecastSliderPanel } from '../features/weather/ForecastSliderPanel';

const CHECKPOINT_SEVERE: WeatherCheckpoint = {
  id: 501,
  sequence_index: 1,
  latitude: 41.5,
  longitude: -96.0,
  distance_miles: 125,
  segment_miles: 50,
  estimated_arrival_utc: '2026-06-01T18:00:00Z',
  forecast_timestamp_utc: '2026-06-01T18:00:00Z',
  weather_available: true,
  weather_unavailable_reason: '',
  wind_mph: 41.5,
  rain_in_hr: 0.12,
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
      description: 'Wind 41.5 mph with > 40,000 lb load escalates to Severe.',
      resulting_risk: 'Severe',
    },
  ],
  missing_fields: [],
  temperature_f: 58.2,
  temperature_c: 14.6,
  relative_humidity_pct: 64,
  wind_direction_deg: 290,
  wind_direction_cardinal: 'WNW',
  wind_gusts_mph: 52.0,
  precipitation_in_hr: 0.12,
  weather_condition: 'Slight rain',
};

const CHECKPOINT_MISSING: WeatherCheckpoint = {
  ...CHECKPOINT_SEVERE,
  id: 502,
  sequence_index: 2,
  distance_miles: 200,
  weather_available: false,
  weather_unavailable_reason: 'Forecast horizon exceeded.',
  wind_mph: null,
  rain_in_hr: null,
  snow_in_hr: null,
  wind_risk: null,
  rain_risk: null,
  snow_risk: null,
  adjusted_wind_risk: null,
  final_risk: 'Unknown',
  final_risk_score: null,
  applied_load_rules: [],
  missing_fields: ['wind_mph', 'rain_in_hr', 'snow_in_hr'],
  temperature_f: null,
  temperature_c: null,
  weather_condition: null,
};

const SAMPLE_ROUTE: RouteOption = {
  id: 'route-1',
  route_index: 1,
  name: 'Route 1 via I-80',
  summary_text: 'I-80 W',
  rank: 1,
  is_recommended: true,
  safety_status: 'caution_severe',
  warning_message: null,
  geometry: [
    [41.87, -87.62],
    [41.5, -96.0],
  ],
  total_distance_miles: 300,
  duration_minutes: 280,
  eta_method: 'provider_segment_durations',
  eta_method_note: 'OSRM segments',
  steps: [],
  risk_summary: {
    total_distance_miles: 300,
    duration_minutes: 280,
    checkpoint_count: 2,
    counts: { low: 0, moderate: 0, high: 0, severe: 1, no_travel: 0, unknown: 1 },
    exposure_miles: { low: 0, moderate: 0, high: 0, severe: 50, no_travel: 0, unknown: 250 },
    average_risk: 4.0,
    highest_risk: 'Severe',
    has_no_travel: false,
    has_incomplete_weather: true,
  },
  checkpoints: [CHECKPOINT_SEVERE, CHECKPOINT_MISSING],
};

const TIMELINE_WITH_ALL_LAYERS: CorridorForecastTimeline = {
  departure_utc: '2026-06-01T12:00:00Z',
  horizon_hours: 48,
  interpolation_method: 'IDW',
  measurement_note: 'Hourly intensity',
  available_layers: ['risk', 'precipitation', 'rain', 'snow', 'wind', 'temperature'],
  points: [[41.5, -96.0]],
  hours: [
    {
      offset_hours: 0,
      timestamp_utc: '2026-06-01T12:00:00Z',
      available_points: 1,
      values: [[41.5, 0.38, 0.0, 4, 'Severe']],
      details: [
        {
          precipitation_in_hr: 0.38,
          temperature_f: 58.2,
          temperature_c: 14.6,
          wind_direction_cardinal: 'WNW',
          wind_gusts_mph: 52.0,
          relative_humidity_pct: 64,
          weather_condition: 'Moderate rain',
        },
      ],
    },
    {
      offset_hours: 6,
      timestamp_utc: '2026-06-01T18:00:00Z',
      available_points: 0,
      values: [[null, null, null, null, 'Unknown']],
      details: [{}],
    },
  ],
};

describe('Weather Map Visualizations, Legends, and Explanations', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('switches weather layers dynamically and updates the persistent map legend', async () => {
    const user = userEvent.setup();
    let activeMetric: 'risk' | 'precipitation' | 'rain' | 'snow' | 'wind' | 'temperature' = 'risk';
    const onChange = vi.fn((m) => {
      activeMetric = m;
    });

    const { rerender } = render(
      <QueryClientProvider client={new QueryClient()}>
        <RouteMap
          origin={{ label: 'Chicago', lat: 41.87, lon: -87.62 }}
          destination={{ label: 'Omaha', lat: 41.25, lon: -95.93 }}
          routes={[SAMPLE_ROUTE]}
          selectedRouteId="route-1"
          loadWeightLb={42000}
          onSelectRoute={vi.fn()}
          corridorTimeline={TIMELINE_WITH_ALL_LAYERS}
          forecastOffsetHours={0}
          heatmapMetric={activeMetric}
          availableLayers={getAvailableWeatherLayers(TIMELINE_WITH_ALL_LAYERS)}
          onChangeMetric={onChange}
          highlightedCheckpointId={null}
        />
      </QueryClientProvider>,
    );

    // Legend initially explains Truck Driving Risk
    const legend = screen.getByLabelText(/Map weather legend/i);
    expect(legend).toHaveTextContent('Truck Driving Risk');
    expect(legend).toHaveTextContent('Truck Driving Risk Classification');
    expect(legend).toHaveTextContent('No Travel');

    // Switch to Precipitation intensity layer
    await user.click(screen.getByRole('button', { name: 'Precipitation' }));
    expect(onChange).toHaveBeenCalledWith('precipitation');

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <RouteMap
          origin={{ label: 'Chicago', lat: 41.87, lon: -87.62 }}
          destination={{ label: 'Omaha', lat: 41.25, lon: -95.93 }}
          routes={[SAMPLE_ROUTE]}
          selectedRouteId="route-1"
          loadWeightLb={42000}
          onSelectRoute={vi.fn()}
          corridorTimeline={TIMELINE_WITH_ALL_LAYERS}
          forecastOffsetHours={0}
          heatmapMetric="precipitation"
          availableLayers={getAvailableWeatherLayers(TIMELINE_WITH_ALL_LAYERS)}
          onChangeMetric={onChange}
          highlightedCheckpointId={null}
        />
      </QueryClientProvider>,
    );

    expect(legend).toHaveTextContent('Precipitation');
    expect(legend).toHaveTextContent('Meteorological Weather Intensity');
    expect(legend).toHaveTextContent('0.35 – 0.74 in/hr');
    expect(legend).not.toHaveTextContent('No Travel');

    // Open and close "How to read this map" dialog
    await user.click(screen.getByRole('button', { name: /How to read this map/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent(
      /Weather Intensity vs. Truck Driving Risk/i,
    );
    await user.click(screen.getByRole('button', { name: /Close map guide/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('hides unsupported weather layers when backend timeline omits precipitation and temperature', () => {
    const minimalTimeline: CorridorForecastTimeline = {
      departure_utc: '2026-06-01T12:00:00Z',
      horizon_hours: 48,
      interpolation_method: 'IDW',
      measurement_note: 'Test',
      points: [[41.5, -96.0]],
      hours: [
        {
          offset_hours: 0,
          timestamp_utc: '2026-06-01T12:00:00Z',
          available_points: 1,
          values: [[15, 0.1, 0, 1, 'Low']],
        },
      ],
    };

    const layers = getAvailableWeatherLayers(minimalTimeline);
    expect(layers).toEqual(['risk', 'rain', 'snow', 'wind']);
    expect(layers).not.toContain('temperature');
    expect(layers).not.toContain('precipitation');
  });

  it('displays accurate checkpoint weather, load escalation explanation, and graceful missing-data UI', () => {
    const { rerender } = render(
      <WeatherDetailsPanel
        selectedRoute={SAMPLE_ROUTE}
        loadWeightLb={42000}
        selection={{ kind: 'checkpoint', checkpoint: CHECKPOINT_SEVERE, routeId: 'route-1' }}
        corridorTimeline={TIMELINE_WITH_ALL_LAYERS}
        forecastOffsetHours={0}
        heatmapMetric="risk"
        weatherProvider="open_meteo"
        onClearSelection={vi.fn()}
        onSelectCheckpoint={vi.fn()}
      />,
    );

    const panel = screen.getByLabelText(/Contextual weather information panel/i);
    expect(panel).toHaveTextContent('Mile 125.0 Checkpoint');
    expect(panel).toHaveTextContent('41.5 mph');
    expect(panel).toHaveTextContent('58.2 °F');
    expect(panel).toHaveTextContent(/42,000 lb/);
    expect(panel).toHaveTextContent(/escalates to Severe/i);

    // Missing weather values must not be fabricated
    rerender(
      <WeatherDetailsPanel
        selectedRoute={SAMPLE_ROUTE}
        loadWeightLb={42000}
        selection={{ kind: 'checkpoint', checkpoint: CHECKPOINT_MISSING, routeId: 'route-1' }}
        corridorTimeline={TIMELINE_WITH_ALL_LAYERS}
        forecastOffsetHours={0}
        heatmapMetric="risk"
        weatherProvider="open_meteo"
        onClearSelection={vi.fn()}
        onSelectCheckpoint={vi.fn()}
      />,
    );

    expect(panel).toHaveTextContent(/Forecast horizon exceeded/i);
    expect(panel).not.toHaveTextContent('41.5 mph');
  });

  it('communicates unavailable forecast timeline data cleanly when scrubbing to an empty slice', () => {
    const onChangeOffset = vi.fn();
    render(
      <ForecastSliderPanel
        timeline={TIMELINE_WITH_ALL_LAYERS}
        offsetHours={6}
        onChangeOffset={onChangeOffset}
        metric="precipitation"
        onChangeMetric={vi.fn()}
        availableLayers={['risk', 'precipitation', 'rain', 'snow', 'wind', 'temperature']}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      /Forecast data is unavailable across the corridor for \+6h/i,
    );
    fireEvent.change(screen.getByLabelText(/Forecast hour offset slider/i), {
      target: { value: '0' },
    });
    expect(onChangeOffset).toHaveBeenCalledWith(0);
  });

  it('samples IDW corridor regions and explains intensity bands accurately without fabricating outside corridor', () => {
    const inside = sampleCorridorAtLatLon(
      TIMELINE_WITH_ALL_LAYERS,
      0,
      'precipitation',
      41.51,
      -96.01,
    );
    expect(inside).not.toBeNull();
    expect(inside?.estimatedValue).toBeCloseTo(0.38, 1);
    expect(inside?.bandLabel).toBe('Heavy Precipitation');
    expect(inside?.unit).toBe('in/hr');

    const outside = sampleCorridorAtLatLon(
      TIMELINE_WITH_ALL_LAYERS,
      0,
      'precipitation',
      25.0,
      -80.0,
    );
    expect(outside).toBeNull();

    const exp = explainCheckpointRisk(CHECKPOINT_SEVERE, 42000);
    expect(exp.primaryFactor).toBe('Wind & Load');
    expect(exp.summary).toContain('42,000 lb');
    expect(describeLayerBand('wind', 45).bandLabel).toBe('Severe Wind');
  });
});
