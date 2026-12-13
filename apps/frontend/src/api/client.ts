import type {
  CurrentLocationWeatherResponse,
  GeocodingPlace,
  RedisHealthResponse,
  RouteAnalyzePayload,
  RouteAnalyzeResponse,
} from '../types/routing';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'api_error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new ApiError('Server returned an unreadable response.', res.status);
  }
  if (!res.ok) {
    const errObj = (json.error as { message?: string; code?: string } | undefined) || {};
    throw new ApiError(
      errObj.message || `Request failed with status ${res.status}`,
      res.status,
      errObj.code || 'request_failed',
    );
  }
  return json as T;
}

export async function fetchHealth(): Promise<{
  status: string;
  services?: { database: string; cache: string; redis?: string };
  providers: { routing: string; geocoding: string; weather: string };
}> {
  const res = await fetch(`${API_BASE}/health/`);
  return parseResponse(res);
}

export async function fetchRedisHealth(signal?: AbortSignal): Promise<RedisHealthResponse> {
  const res = await fetch(`${API_BASE}/health/redis/`, { signal });
  return parseResponse<RedisHealthResponse>(res);
}

export async function fetchCurrentLocationWeather(
  payload: {
    latitude: number;
    longitude: number;
    location_name?: string;
    forecast_hours?: number;
  },
  signal?: AbortSignal,
): Promise<CurrentLocationWeatherResponse> {
  const res = await fetch(`${API_BASE}/weather/current-location/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseResponse<CurrentLocationWeatherResponse>(res);
}

export async function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodingPlace[]> {
  const url = `${API_BASE}/locations/search/?q=${encodeURIComponent(query.trim())}`;
  const res = await fetch(url, { signal });
  const data = await parseResponse<{ results: GeocodingPlace[] }>(res);
  return data.results;
}

export async function analyzeRoutes(payload: RouteAnalyzePayload): Promise<RouteAnalyzeResponse> {
  const res = await fetch(`${API_BASE}/routes/analyze/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<RouteAnalyzeResponse>(res);
}

export async function fetchRouteAnalysis(analysisId: string): Promise<RouteAnalyzeResponse> {
  const res = await fetch(`${API_BASE}/routes/${encodeURIComponent(analysisId)}/`);
  return parseResponse<RouteAnalyzeResponse>(res);
}
