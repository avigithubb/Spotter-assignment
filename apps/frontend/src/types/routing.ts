export type RiskLabel = 'Low' | 'Moderate' | 'High' | 'Severe' | 'No Travel' | 'Unknown';

export interface GeocodingPlace {
  label: string;
  lat: number;
  lon: number;
  city: string;
  state: string;
  country: string;
  provider: string;
}

export interface AppliedLoadRule {
  code: string;
  description: string;
  resulting_risk: string;
}

export interface WeatherCheckpoint {
  id: number;
  sequence_index: number;
  latitude: number;
  longitude: number;
  distance_miles: number;
  segment_miles: number;
  estimated_arrival_utc: string;
  forecast_timestamp_utc: string | null;
  weather_available: boolean;
  weather_unavailable_reason: string;
  wind_mph: number | null;
  rain_in_hr: number | null;
  snow_in_hr: number | null;
  wind_risk: RiskLabel | null;
  rain_risk: RiskLabel | null;
  snow_risk: RiskLabel | null;
  adjusted_wind_risk: RiskLabel | null;
  final_risk: RiskLabel;
  final_risk_score: number | null;
  applied_load_rules: AppliedLoadRule[];
  missing_fields: string[];
  temperature_c?: number | null;
  temperature_f?: number | null;
  relative_humidity_pct?: number | null;
  wind_direction_deg?: number | null;
  wind_direction_cardinal?: string | null;
  wind_gusts_mph?: number | null;
  precipitation_in_hr?: number | null;
  weather_code?: number | null;
  weather_condition?: string | null;
}

export interface RouteStep {
  instruction: string;
  road_name: string;
  distance_miles: number;
  duration_minutes: number;
}

export interface RouteRiskSummary {
  total_distance_miles: number;
  duration_minutes: number;
  checkpoint_count: number;
  counts: {
    low: number;
    moderate: number;
    high: number;
    severe: number;
    no_travel: number;
    unknown: number;
  };
  exposure_miles: {
    low: number;
    moderate: number;
    high: number;
    severe: number;
    no_travel: number;
    unknown: number;
  };
  average_risk: number | null;
  highest_risk: RiskLabel;
  has_no_travel: boolean;
  has_incomplete_weather: boolean;
}

export interface RouteOption {
  id: string;
  route_index: number;
  name: string;
  summary_text: string;
  rank: number;
  is_recommended: boolean;
  safety_status: string;
  warning_message: string | null;
  geometry: [number, number][];
  total_distance_miles: number;
  duration_minutes: number;
  eta_method: string;
  eta_method_note: string;
  steps: RouteStep[];
  risk_summary: RouteRiskSummary;
  checkpoints: WeatherCheckpoint[];
}

export interface RankedRouteSummary {
  rank: number;
  route_id: string;
  name: string;
  is_recommended: boolean;
  safety_status: string;
  warning_message: string | null;
  ranking_metrics: {
    severe_miles: number;
    high_miles: number;
    average_risk: number;
    duration_minutes: number;
  };
}

export interface RouteRecommendation {
  recommended_route_id: string;
  recommended_route_name: string;
  safety_status: string;
  headline: string;
  rationale: string;
  comparisons: string[];
  all_routes_unsafe: boolean;
  warnings: string[];
  ranked_routes: RankedRouteSummary[];
}

export interface CorridorForecastPointDetail {
  precipitation_in_hr?: number | null;
  temperature_f?: number | null;
  temperature_c?: number | null;
  wind_direction_cardinal?: string | null;
  wind_gusts_mph?: number | null;
  relative_humidity_pct?: number | null;
  weather_condition?: string | null;
}

export interface CorridorForecastHour {
  offset_hours: number;
  timestamp_utc: string;
  available_points: number;
  // [wind_mph, rain_in_hr, snow_in_hr, score, risk_label]
  values: [number | null, number | null, number | null, number | null, RiskLabel][];
  details?: CorridorForecastPointDetail[];
}

export interface CorridorForecastTimeline {
  departure_utc: string;
  horizon_hours: number;
  interpolation_method: string;
  measurement_note: string;
  available_layers?: HeatmapMetric[];
  points: [number, number][];
  hours: CorridorForecastHour[];
}

export interface RouteAnalyzeResponse {
  analysis_id: string;
  created_at: string;
  request: {
    origin: { label: string; lat: number; lon: number };
    destination: { label: string; lat: number; lon: number };
    departure_datetime_utc: string;
    load_weight_lb: number;
    checkpoint_interval_miles: 10 | 25 | 50;
  };
  providers: {
    routing: string;
    weather: string;
  };
  alternatives_requested: number;
  alternatives_returned: number;
  availability_note: string;
  recommendation: RouteRecommendation;
  routes: RouteOption[];
  corridor_forecast: CorridorForecastTimeline | null;
}

export interface RouteAnalyzePayload {
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  departure_datetime: string;
  load_weight_lb: number;
  checkpoint_interval_miles: 10 | 25 | 50;
}

export type HeatmapMetric = 'risk' | 'precipitation' | 'rain' | 'snow' | 'wind' | 'temperature';

export type MapStyleId = 'dark' | 'street' | 'voyager';

export interface SelectedSegmentInfo {
  routeId: string;
  routeName: string;
  segmentIndex: number;
  startCheckpoint: WeatherCheckpoint;
  endCheckpoint: WeatherCheckpoint;
  startDistanceMiles: number;
  endDistanceMiles: number;
  segmentRisk: RiskLabel;
  maxWindMph: number | null;
  maxRainInHr: number | null;
  maxSnowInHr: number | null;
}

export interface SelectedHeatmapRegionInfo {
  lat: number;
  lon: number;
  metric: HeatmapMetric;
  estimatedValue: number | null;
  unit: string;
  bandLabel: string;
  explanation: string;
  timestampUtc: string;
  offsetHours: number;
  nearbyConditions: {
    windMph: number | null;
    rainInHr: number | null;
    snowInHr: number | null;
    precipitationInHr: number | null;
    temperatureF: number | null;
    temperatureC: number | null;
    windDirectionCardinal: string | null;
    weatherCondition: string | null;
    riskLabel: RiskLabel;
  };
}

export type MapSelection =
  | { kind: 'checkpoint'; checkpoint: WeatherCheckpoint; routeId: string }
  | { kind: 'segment'; segment: SelectedSegmentInfo }
  | { kind: 'heatmap'; region: SelectedHeatmapRegionInfo };

export interface CurrentLocationWeatherMetrics {
  temperature_c: number | null;
  temperature_f: number | null;
  apparent_temperature_c: number | null;
  apparent_temperature_f: number | null;
  relative_humidity_pct: number | null;
  wind_speed_mph: number | null;
  wind_speed_kmh: number | null;
  wind_direction_deg: number | null;
  wind_direction_cardinal: string | null;
  wind_gusts_mph: number | null;
  wind_gusts_kmh: number | null;
  precipitation_in: number | null;
  precipitation_mm: number | null;
  rain_in: number | null;
  rain_mm: number | null;
  snowfall_in: number | null;
  snowfall_cm: number | null;
  weather_code: number | null;
  weather_condition: string | null;
  cloud_cover_pct: number | null;
  observation_time_utc: string | null;
  timezone: string;
  utc_offset_seconds: number;
  data_classification: string;
  measurement_note: string;
}

export interface DetailedHourlyWeatherSlot {
  timestamp_utc: string;
  temperature_c: number | null;
  temperature_f: number | null;
  apparent_temperature_c: number | null;
  apparent_temperature_f: number | null;
  relative_humidity_pct: number | null;
  wind_speed_mph: number | null;
  wind_speed_kmh: number | null;
  wind_direction_deg: number | null;
  wind_direction_cardinal: string | null;
  wind_gusts_mph: number | null;
  precipitation_in: number | null;
  precipitation_mm: number | null;
  rain_in: number | null;
  snowfall_in: number | null;
  weather_code: number | null;
  weather_condition: string | null;
  cloud_cover_pct: number | null;
}

export interface CurrentLocationWeatherResponse {
  location: {
    latitude: number;
    longitude: number;
    name: string;
    city: string;
    state: string;
    country: string;
  };
  weather: CurrentLocationWeatherMetrics;
  hourly_forecast: DetailedHourlyWeatherSlot[];
  timezone: string;
  utc_offset_seconds: number;
  updated_at: string;
  source: string;
  provider: string;
  cached: boolean;
  data_classification: string;
  measurement_note: string;
}

export interface RedisHealthResponse {
  status: string;
  redis: 'up' | 'down' | 'not_configured';
  configured: boolean;
  backend: string;
  latency_ms?: number;
  detail?: string;
  timestamp_utc: string;
}
