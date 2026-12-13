import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCurrentLocationWeather } from '../api/client';
import type { CurrentLocationWeatherResponse } from '../types/routing';

export type LocationMode = 'idle' | 'live' | 'manual';
export type PermissionStatus =
  | 'prompt'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported';

export interface ActiveCoordinates {
  latitude: number;
  longitude: number;
  locationName?: string;
  accuracyMeters?: number | null;
}

export const MIN_MOVEMENT_THRESHOLD_KM = 1.0;
export const MIN_LOCATION_FETCH_COOLDOWN_MS = 30_000;
export const WEATHER_AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export function haversineDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const rKm = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinLon * sinLon;
  return 2 * rKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

function mapGeolocationError(err: GeolocationPositionError): {
  permission: PermissionStatus;
  message: string;
} {
  if (err.code === 1) {
    return {
      permission: 'denied',
      message:
        'Location permission was denied. Enable browser location access or select a location manually below.',
    };
  }
  if (err.code === 2) {
    return {
      permission: 'unavailable',
      message:
        'GPS/location services are currently unavailable on this device. Use manual location search instead.',
    };
  }
  if (err.code === 3) {
    return {
      permission: 'timeout',
      message:
        'Location request timed out before acquiring a fix. Try again or enter a location manually.',
    };
  }
  return {
    permission: 'unavailable',
    message: err.message || 'Unable to determine device location.',
  };
}

export function useLiveLocationWeather(
  refreshIntervalMs: number = WEATHER_AUTO_REFRESH_INTERVAL_MS,
) {
  const [locationMode, setLocationMode] = useState<LocationMode>('idle');
  const [isTracking, setIsTracking] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>('prompt');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [coordinates, setCoordinates] = useState<ActiveCoordinates | null>(null);

  const [weather, setWeather] = useState<CurrentLocationWeatherResponse | null>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);

  const watchIdRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastFetchedCoordsRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const lastFetchTimestampRef = useRef<number>(0);

  const clearWatcher = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const cancelInFlightRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const fetchWeatherForCoords = useCallback(
    async (
      target: ActiveCoordinates,
      options: { clearPreviousOnLocationChange?: boolean } = {},
    ) => {
      cancelInFlightRequest();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (options.clearPreviousOnLocationChange) {
        setWeather(null);
      }
      setIsWeatherLoading(true);
      setWeatherError(null);

      try {
        const result = await fetchCurrentLocationWeather(
          {
            latitude: target.latitude,
            longitude: target.longitude,
            location_name: target.locationName,
            forecast_hours: 12,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;

        setWeather(result);
        lastFetchedCoordsRef.current = {
          latitude: target.latitude,
          longitude: target.longitude,
        };
        lastFetchTimestampRef.current = Date.now();
      } catch (err) {
        if ((err as Error).name === 'AbortError' || controller.signal.aborted) {
          return;
        }
        setWeatherError(
          err instanceof Error
            ? err.message
            : 'Unable to retrieve weather conditions for this location.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsWeatherLoading(false);
        }
      }
    },
    [cancelInFlightRequest],
  );

  const stopTracking = useCallback(() => {
    clearWatcher();
    setIsTracking(false);
  }, [clearWatcher]);

  const enableLiveTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPermissionStatus('unsupported');
      setLocationError(
        'Browser geolocation is not supported in this environment. Select a location manually below.',
      );
      setIsTracking(false);
      return;
    }

    clearWatcher();
    setPermissionStatus('requesting');
    setLocationError(null);

    const geoOptions: PositionOptions = {
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 15_000,
    };

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextCoords: ActiveCoordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy ?? null,
        };
        setPermissionStatus('granted');
        setLocationMode('live');
        setIsTracking(true);
        setLocationError(null);
        setCoordinates(nextCoords);

        const prevFetched = lastFetchedCoordsRef.current;
        const movedKm = prevFetched ? haversineDistanceKm(prevFetched, nextCoords) : Infinity;
        void fetchWeatherForCoords(nextCoords, {
          clearPreviousOnLocationChange: movedKm >= MIN_MOVEMENT_THRESHOLD_KM,
        });

        watchIdRef.current = navigator.geolocation.watchPosition(
          (watchPos) => {
            const updated: ActiveCoordinates = {
              latitude: watchPos.coords.latitude,
              longitude: watchPos.coords.longitude,
              accuracyMeters: watchPos.coords.accuracy ?? null,
            };
            setCoordinates(updated);
            setLocationError(null);

            const anchor = lastFetchedCoordsRef.current;
            const deltaKm = anchor ? haversineDistanceKm(anchor, updated) : Infinity;
            const elapsedMs = Date.now() - lastFetchTimestampRef.current;
            if (
              deltaKm >= MIN_MOVEMENT_THRESHOLD_KM &&
              elapsedMs >= MIN_LOCATION_FETCH_COOLDOWN_MS
            ) {
              void fetchWeatherForCoords(updated, { clearPreviousOnLocationChange: false });
            }
          },
          (watchErr) => {
            const mapped = mapGeolocationError(watchErr);
            setPermissionStatus(mapped.permission);
            setLocationError(mapped.message);
            if (watchErr.code === 1) {
              clearWatcher();
              setIsTracking(false);
            }
          },
          {
            enableHighAccuracy: false,
            timeout: 15_000,
            maximumAge: 30_000,
          },
        );
      },
      (err) => {
        const mapped = mapGeolocationError(err);
        setPermissionStatus(mapped.permission);
        setLocationError(mapped.message);
        setIsTracking(false);
      },
      geoOptions,
    );
  }, [clearWatcher, fetchWeatherForCoords]);

  const selectManualLocation = useCallback(
    (loc: { label: string; lat: number; lon: number }) => {
      clearWatcher();
      setIsTracking(false);
      setLocationMode('manual');
      setLocationError(null);

      const nextCoords: ActiveCoordinates = {
        latitude: loc.lat,
        longitude: loc.lon,
        locationName: loc.label,
      };
      setCoordinates(nextCoords);
      void fetchWeatherForCoords(nextCoords, { clearPreviousOnLocationChange: true });
    },
    [clearWatcher, fetchWeatherForCoords],
  );

  const refreshWeather = useCallback(() => {
    if (!coordinates) return;
    void fetchWeatherForCoords(coordinates, { clearPreviousOnLocationChange: false });
  }, [coordinates, fetchWeatherForCoords]);

  // Periodic weather refresh timer (distinct from GPS watchPosition)
  useEffect(() => {
    if (!coordinates || !autoRefreshEnabled) return;
    const intervalId = window.setInterval(() => {
      void fetchWeatherForCoords(coordinates, { clearPreviousOnLocationChange: false });
    }, refreshIntervalMs);
    return () => window.clearInterval(intervalId);
  }, [coordinates, autoRefreshEnabled, refreshIntervalMs, fetchWeatherForCoords]);

  // Cleanup geolocation watcher and in-flight requests on unmount
  useEffect(() => {
    return () => {
      clearWatcher();
      cancelInFlightRequest();
    };
  }, [clearWatcher, cancelInFlightRequest]);

  return {
    locationMode,
    isTracking,
    permissionStatus,
    locationError,
    coordinates,
    weather,
    isWeatherLoading,
    weatherError,
    autoRefreshEnabled,
    setAutoRefreshEnabled,
    enableLiveTracking,
    stopTracking,
    selectManualLocation,
    refreshWeather,
  };
}
