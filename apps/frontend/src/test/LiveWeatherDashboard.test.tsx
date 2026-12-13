import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveWeatherDashboard } from '../features/weather/LiveWeatherDashboard';
import type { CurrentLocationWeatherResponse } from '../types/routing';

function makeWeatherResponse(
  overrides: Partial<CurrentLocationWeatherResponse> = {},
): CurrentLocationWeatherResponse {
  return {
    location: {
      latitude: 22.7196,
      longitude: 75.8577,
      name: 'Indore, Madhya Pradesh, India',
      city: 'Indore',
      state: 'Madhya Pradesh',
      country: 'India',
    },
    weather: {
      temperature_c: 24.5,
      temperature_f: 76.1,
      apparent_temperature_c: 25.0,
      apparent_temperature_f: 77.0,
      relative_humidity_pct: 58,
      wind_speed_mph: 11.2,
      wind_speed_kmh: 18.0,
      wind_direction_deg: 315,
      wind_direction_cardinal: 'NW',
      wind_gusts_mph: 18.4,
      wind_gusts_kmh: 29.6,
      precipitation_in: 0.04,
      precipitation_mm: 1.02,
      rain_in: 0.04,
      rain_mm: 1.02,
      snowfall_in: 0.0,
      snowfall_cm: 0.0,
      weather_code: 61,
      weather_condition: 'Slight rain',
      cloud_cover_pct: 75,
      observation_time_utc: '2026-12-13T14:00:00+00:00',
      timezone: 'UTC',
      utc_offset_seconds: 0,
      data_classification: 'model_based_current_conditions',
      measurement_note:
        'Model-based current weather conditions from Open-Meteo numerical weather prediction.',
    },
    hourly_forecast: [
      {
        timestamp_utc: '2026-12-13T15:00:00+00:00',
        temperature_c: 23.8,
        temperature_f: 74.8,
        apparent_temperature_c: 24.0,
        apparent_temperature_f: 75.2,
        relative_humidity_pct: 62,
        wind_speed_mph: 10.0,
        wind_speed_kmh: 16.1,
        wind_direction_deg: 310,
        wind_direction_cardinal: 'NW',
        wind_gusts_mph: 16.0,
        precipitation_in: 0.02,
        precipitation_mm: 0.51,
        rain_in: 0.02,
        snowfall_in: 0.0,
        weather_code: 61,
        weather_condition: 'Slight rain',
        cloud_cover_pct: 80,
      },
    ],
    timezone: 'UTC',
    utc_offset_seconds: 0,
    updated_at: '2026-12-13T14:05:00+00:00',
    source: 'Open-Meteo',
    provider: 'open_meteo',
    cached: false,
    data_classification: 'model_based_forecast_and_analysis',
    measurement_note:
      'Model-based current weather conditions from Open-Meteo numerical weather prediction.',
    ...overrides,
  };
}

function renderWidget() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <LiveWeatherDashboard />
    </QueryClientProvider>,
  );
}

describe('LiveWeatherDashboard', () => {
  const originalGeolocation = navigator.geolocation;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
  });

  it('requests geolocation only on user click, fetches weather, and cleans up watcher when stopped', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 22.7196,
          longitude: 75.8577,
          accuracy: 20,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    const watchPosition = vi.fn(() => 42);
    const clearWatch = vi.fn();

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch },
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(makeWeatherResponse({ cached: false })), { status: 200 }),
    );

    const user = userEvent.setup();
    renderWidget();

    // Must not silently track location before explicit user action
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(watchPosition).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Enable Live Location/i }));

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(watchPosition).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Indore, Madhya Pradesh, India')).toBeInTheDocument();
    expect(screen.getByText('Live Device Location Active')).toBeInTheDocument();
    expect(screen.getByText('Freshly Retrieved')).toBeInTheDocument();
    expect(screen.getAllByText('Slight rain').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('11.2 mph')).toBeInTheDocument();
    expect(screen.getByText('NW')).toBeInTheDocument();
    expect(screen.getByText('58%')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Stop tracking clears geolocation watcher
    await user.click(screen.getByRole('button', { name: /Stop Tracking/i }));
    expect(clearWatch).toHaveBeenCalledWith(42);
    expect(screen.getByText(/Tracking Paused/i)).toBeInTheDocument();
  });

  it('handles permission denial and unavailable GPS errors without fabricating weather', async () => {
    const getCurrentPosition = vi.fn((_success: PositionCallback, error?: PositionErrorCallback) => {
      error?.({
        code: 1,
        message: 'User denied Geolocation',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition,
        watchPosition: vi.fn(),
        clearWatch: vi.fn(),
      },
    });

    const user = userEvent.setup();
    renderWidget();

    await user.click(screen.getByRole('button', { name: /Enable Live Location/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Location permission was denied/i);
    expect(screen.queryByText(/Indore/i)).not.toBeInTheDocument();

    // Now simulate GPS unavailable (code 2)
    getCurrentPosition.mockImplementationOnce((_s, error?: PositionErrorCallback) => {
      error?.({
        code: 2,
        message: 'Position unavailable',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    });
    await user.click(screen.getByRole('button', { name: /Enable Live Location/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /GPS\/location services are currently unavailable/i,
    );
  });

  it('throttles watchPosition jitter below threshold and refreshes on meaningful movement', async () => {
    let watchSuccessCb: PositionCallback | null = null;
    let nowMs = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 22.7196,
          longitude: 75.8577,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: nowMs,
        toJSON: () => ({}),
      });
    });
    const watchPosition = vi.fn((success: PositionCallback) => {
      watchSuccessCb = success;
      return 7;
    });

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch: vi.fn() },
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        new Response(JSON.stringify(makeWeatherResponse({ cached: true })), { status: 200 }),
      );

    const user = userEvent.setup();
    renderWidget();
    await user.click(screen.getByRole('button', { name: /Enable Live Location/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // Tiny 50m GPS jitter -> ignored even after cooldown
    nowMs += 45_000;
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 22.7199,
          longitude: 75.8579,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: nowMs,
        toJSON: () => ({}),
      });
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Meaningful >5 km movement after cooldown -> triggers weather update
    nowMs += 45_000;
    act(() => {
      watchSuccessCb?.({
        coords: {
          latitude: 22.79,
          longitude: 75.92,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: nowMs,
        toJSON: () => ({}),
      });
    });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Cached (Redis)')).toBeInTheDocument();
  });

  it('supports manual location fallback, loading state, manual refresh, and API error display', async () => {
    let resolveWeather!: (res: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/weather/current-location/')) {
        return new Promise<Response>((resolve) => {
          resolveWeather = resolve;
        });
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const user = userEvent.setup();
    renderWidget();

    await user.click(screen.getByRole('button', { name: /Enter Coordinates Manually/i }));
    await user.type(screen.getByLabelText(/^Latitude$/i), '41.8781');
    await user.type(screen.getByLabelText(/^Longitude$/i), '-87.6298');
    await user.click(screen.getByRole('button', { name: /Load Weather/i }));

    expect(screen.getByText('Manual Location')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Resolve loading weather response
    await act(async () => {
      resolveWeather(
        new Response(
          JSON.stringify(
            makeWeatherResponse({
              location: {
                latitude: 41.8781,
                longitude: -87.6298,
                name: 'Chicago, Illinois, United States',
                city: 'Chicago',
                state: 'Illinois',
                country: 'United States',
              },
              cached: false,
            }),
          ),
          { status: 200 },
        ),
      );
    });

    expect(await screen.findByText('Chicago, Illinois, United States')).toBeInTheDocument();

    // Simulate API failure on manual refresh
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'external_service_error', message: 'Open-Meteo upstream error.' },
        }),
        { status: 502 },
      ),
    );
    await user.click(screen.getByRole('button', { name: /Refresh Weather/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Open-Meteo upstream error.');
  });

  it('automatically refreshes weather on the periodic interval', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        new Response(JSON.stringify(makeWeatherResponse({ cached: true })), { status: 200 }),
      );

    renderWidget();

    fireEvent.click(screen.getByRole('button', { name: /Enter Coordinates Manually/i }));
    fireEvent.change(screen.getByLabelText(/^Latitude$/i), { target: { value: '22.7196' } });
    fireEvent.change(screen.getByLabelText(/^Longitude$/i), { target: { value: '75.8577' } });
    fireEvent.click(screen.getByRole('button', { name: /Load Weather/i }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Advance by 5 minutes (300,000 ms)
    await act(async () => {
      vi.advanceTimersByTime(300_000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
