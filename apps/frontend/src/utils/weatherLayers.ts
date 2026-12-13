import type {
  CorridorForecastHour,
  CorridorForecastPointDetail,
  CorridorForecastTimeline,
  HeatmapMetric,
  RiskLabel,
  SelectedHeatmapRegionInfo,
  WeatherCheckpoint,
} from '../types/routing';

export interface LegendBand {
  label: string;
  range: string;
  color: string;
  symbol?: string;
}

export interface WeatherLayerMeta {
  id: HeatmapMetric;
  label: string;
  shortLabel: string;
  kind: 'risk' | 'intensity';
  kindLabel: string;
  unit: string;
  description: string;
  maxDomain: number;
  minDomain: number;
  bands: LegendBand[];
}

export const WEATHER_LAYER_META: Record<HeatmapMetric, WeatherLayerMeta> = {
  risk: {
    id: 'risk',
    label: 'Truck Driving Risk',
    shortLabel: 'Driving Risk',
    kind: 'risk',
    kindLabel: 'Truck Driving Risk Classification',
    unit: 'Risk Level (1–5)',
    description:
      'Combined backend risk from wind, rain, snow, and cargo weight escalation rules (>30k lb and >40k lb).',
    minDomain: 1,
    maxDomain: 5,
    bands: [
      { label: 'Low', range: 'Score 1 · Calm', color: '#22c55e', symbol: 'L' },
      { label: 'Moderate', range: 'Score 2 · Caution', color: '#eab308', symbol: 'M' },
      { label: 'High', range: 'Score 3 · Alert', color: '#f97316', symbol: 'H' },
      { label: 'Severe', range: 'Score 4 · Danger', color: '#ef4444', symbol: 'S' },
      { label: 'No Travel', range: 'Score 5 · Unsafe', color: '#881337', symbol: '!' },
    ],
  },
  precipitation: {
    id: 'precipitation',
    label: 'Precipitation',
    shortLabel: 'Precipitation',
    kind: 'intensity',
    kindLabel: 'Meteorological Weather Intensity',
    unit: 'in/hr',
    description: 'Total liquid-equivalent precipitation intensity (rain + melted snow) averaged over the hour.',
    minDomain: 0,
    maxDomain: 0.9,
    bands: [
      { label: 'Very Low', range: '< 0.05 in/hr', color: '#cffafe' },
      { label: 'Light', range: '0.05 – 0.14 in/hr', color: '#67e8f9' },
      { label: 'Moderate', range: '0.15 – 0.34 in/hr', color: '#06b6d4' },
      { label: 'Heavy', range: '0.35 – 0.74 in/hr', color: '#2563eb' },
      { label: 'Very Heavy', range: '0.75+ in/hr', color: '#1e3a8a' },
    ],
  },
  rain: {
    id: 'rain',
    label: 'Rainfall Intensity',
    shortLabel: 'Rainfall',
    kind: 'intensity',
    kindLabel: 'Meteorological Weather Intensity',
    unit: 'in/hr',
    description: 'Hourly rainfall accumulation rate. Does not include cargo wind-escalation rules.',
    minDomain: 0,
    maxDomain: 0.7,
    bands: [
      { label: 'Very Low', range: '< 0.05 in/hr', color: '#d1fae5' },
      { label: 'Light', range: '0.05 – 0.09 in/hr', color: '#5eead4' },
      { label: 'Moderate', range: '0.10 – 0.24 in/hr', color: '#0ea5e9' },
      { label: 'Heavy', range: '0.25 – 0.49 in/hr', color: '#1d4ed8' },
      { label: 'Very Heavy', range: '0.50+ in/hr', color: '#312e81' },
    ],
  },
  snow: {
    id: 'snow',
    label: 'Snowfall Intensity',
    shortLabel: 'Snowfall',
    kind: 'intensity',
    kindLabel: 'Meteorological Weather Intensity',
    unit: 'in/hr',
    description: 'Hourly snowfall accumulation rate along the route corridor.',
    minDomain: 0,
    maxDomain: 2.8,
    bands: [
      { label: 'Low Snowfall', range: '< 0.25 in/hr', color: '#f1f5f9' },
      { label: 'Moderate Snowfall', range: '0.25 – 0.74 in/hr', color: '#bae6fd' },
      { label: 'High Snowfall', range: '0.75 – 1.49 in/hr', color: '#60a5fa' },
      { label: 'Severe Snowfall', range: '1.50 – 2.49 in/hr', color: '#818cf8' },
      { label: 'Extreme Snowfall', range: '2.50+ in/hr', color: '#c084fc' },
    ],
  },
  wind: {
    id: 'wind',
    label: 'Wind Speed',
    shortLabel: 'Wind Speed',
    kind: 'intensity',
    kindLabel: 'Meteorological Weather Intensity',
    unit: 'mph',
    description: '10-meter sustained wind speed in mph. High-profile loads require extra caution above 35 mph.',
    minDomain: 0,
    maxDomain: 60,
    bands: [
      { label: 'Low Wind', range: '< 15 mph', color: '#bae6fd' },
      { label: 'Moderate Wind', range: '15 – 24.9 mph', color: '#38bdf8' },
      { label: 'High Wind', range: '25 – 39.9 mph', color: '#6366f1' },
      { label: 'Severe Wind', range: '40 – 54.9 mph', color: '#9333ea' },
      { label: 'Extreme Wind', range: '55+ mph', color: '#db2777' },
    ],
  },
  temperature: {
    id: 'temperature',
    label: 'Temperature',
    shortLabel: 'Temperature',
    kind: 'intensity',
    kindLabel: 'Meteorological Thermal Field',
    unit: '°F',
    description: 'Air temperature at 2 meters. Sub-freezing temperatures (< 32 °F) increase icing risk.',
    minDomain: 0,
    maxDomain: 100,
    bands: [
      { label: 'Freezing', range: '< 32 °F (< 0 °C)', color: '#3b82f6' },
      { label: 'Cold', range: '32 – 49 °F (0–9 °C)', color: '#06b6d4' },
      { label: 'Mild', range: '50 – 69 °F (10–20 °C)', color: '#22c55e' },
      { label: 'Warm', range: '70 – 84 °F (21–29 °C)', color: '#f59e0b' },
      { label: 'Hot', range: '85+ °F (29+ °C)', color: '#ef4444' },
    ],
  },
};

export const LAYER_DISPLAY_ORDER: HeatmapMetric[] = [
  'risk',
  'precipitation',
  'rain',
  'snow',
  'wind',
  'temperature',
];

export function getAvailableWeatherLayers(
  timeline: CorridorForecastTimeline | null,
): HeatmapMetric[] {
  if (!timeline || timeline.hours.length === 0) {
    return ['risk', 'wind', 'rain', 'snow'];
  }
  if (timeline.available_layers && timeline.available_layers.length > 0) {
    return LAYER_DISPLAY_ORDER.filter((l) => timeline.available_layers?.includes(l));
  }

  let hasWind = false;
  let hasRain = false;
  let hasSnow = false;
  let hasRisk = false;
  let hasPrecip = false;
  let hasTemp = false;

  for (const h of timeline.hours) {
    for (let i = 0; i < h.values.length; i += 1) {
      const [w, r, s, score] = h.values[i];
      if (w !== null) hasWind = true;
      if (r !== null) hasRain = true;
      if (s !== null) hasSnow = true;
      if (score !== null) hasRisk = true;
      const d = h.details?.[i];
      if (d?.precipitation_in_hr !== null && d?.precipitation_in_hr !== undefined) {
        hasPrecip = true;
      }
      if (d?.temperature_f !== null && d?.temperature_f !== undefined) {
        hasTemp = true;
      }
    }
  }

  return LAYER_DISPLAY_ORDER.filter((layer) => {
    if (layer === 'risk') return hasRisk;
    if (layer === 'wind') return hasWind;
    if (layer === 'rain') return hasRain;
    if (layer === 'snow') return hasSnow;
    if (layer === 'precipitation') return hasPrecip;
    if (layer === 'temperature') return hasTemp;
    return false;
  });
}

export function extractRawMetricValue(
  metric: HeatmapMetric,
  hourSlice: CorridorForecastHour,
  pointIndex: number,
): number | null {
  const entry = hourSlice.values[pointIndex];
  const detail: CorridorForecastPointDetail | undefined = hourSlice.details?.[pointIndex];
  if (!entry) return null;
  const [wind, rain, snow, score] = entry;

  if (metric === 'risk') return score;
  if (metric === 'wind') return wind;
  if (metric === 'rain') return rain;
  if (metric === 'snow') return snow;
  if (metric === 'precipitation') return detail?.precipitation_in_hr ?? null;
  if (metric === 'temperature') return detail?.temperature_f ?? null;
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpColor(
  stops: { at: number; hex: string }[],
  t: number,
  alphaMin: number,
  alphaMax: number,
): [number, number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clamped >= a.at && clamped <= b.at) {
      const k = (clamped - a.at) / Math.max(0.0001, b.at - a.at);
      const [r1, g1, b1] = hexToRgb(a.hex);
      const [r2, g2, b2] = hexToRgb(b.hex);
      return [
        Math.round(r1 + (r2 - r1) * k),
        Math.round(g1 + (g2 - g1) * k),
        Math.round(b1 + (b2 - b1) * k),
        Math.round(alphaMin + (alphaMax - alphaMin) * clamped),
      ];
    }
  }
  const last = hexToRgb(stops[stops.length - 1].hex);
  return [last[0], last[1], last[2], alphaMax];
}

const LAYER_STOPS: Record<HeatmapMetric, { at: number; hex: string }[]> = {
  risk: [
    { at: 0, hex: '#22c55e' },
    { at: 0.25, hex: '#eab308' },
    { at: 0.5, hex: '#f97316' },
    { at: 0.75, hex: '#ef4444' },
    { at: 1, hex: '#881337' },
  ],
  wind: [
    { at: 0, hex: '#bae6fd' },
    { at: 0.28, hex: '#38bdf8' },
    { at: 0.55, hex: '#6366f1' },
    { at: 0.8, hex: '#9333ea' },
    { at: 1, hex: '#db2777' },
  ],
  precipitation: [
    { at: 0, hex: '#cffafe' },
    { at: 0.2, hex: '#67e8f9' },
    { at: 0.45, hex: '#06b6d4' },
    { at: 0.75, hex: '#2563eb' },
    { at: 1, hex: '#1e3a8a' },
  ],
  rain: [
    { at: 0, hex: '#d1fae5' },
    { at: 0.2, hex: '#5eead4' },
    { at: 0.45, hex: '#0ea5e9' },
    { at: 0.75, hex: '#1d4ed8' },
    { at: 1, hex: '#312e81' },
  ],
  snow: [
    { at: 0, hex: '#f1f5f9' },
    { at: 0.25, hex: '#bae6fd' },
    { at: 0.55, hex: '#60a5fa' },
    { at: 0.8, hex: '#818cf8' },
    { at: 1, hex: '#c084fc' },
  ],
  temperature: [
    { at: 0, hex: '#3b82f6' },
    { at: 0.32, hex: '#06b6d4' },
    { at: 0.55, hex: '#22c55e' },
    { at: 0.78, hex: '#f59e0b' },
    { at: 1, hex: '#ef4444' },
  ],
};

export function normalizeLayerValue(metric: HeatmapMetric, raw: number | null): number | null {
  if (raw === null) return null;
  const meta = WEATHER_LAYER_META[metric];
  const span = Math.max(0.0001, meta.maxDomain - meta.minDomain);
  return Math.max(0, Math.min(1, (raw - meta.minDomain) / span));
}

export function getLayerCanvasRgba(
  metric: HeatmapMetric,
  normalized: number,
): [number, number, number, number] {
  const stops = LAYER_STOPS[metric];
  const alphaMin = metric === 'temperature' ? 115 : 85;
  const alphaMax = metric === 'temperature' ? 185 : 215;
  return lerpColor(stops, normalized, alphaMin, alphaMax);
}

export function describeLayerBand(
  metric: HeatmapMetric,
  raw: number | null,
): { bandLabel: string; explanation: string } {
  if (raw === null) {
    return {
      bandLabel: 'Unavailable',
      explanation: 'No weather data is available for this region at the selected forecast hour.',
    };
  }

  if (metric === 'risk') {
    if (raw >= 4.5) {
      return {
        bandLabel: 'No Travel Risk',
        explanation:
          'Estimated corridor risk reaches No Travel severity; commercial travel is unsafe under active weather/load rules.',
      };
    }
    if (raw >= 3.5) {
      return {
        bandLabel: 'Severe Risk',
        explanation:
          'Estimated corridor risk is Severe due to hazardous wind, precipitation, or cargo load escalation.',
      };
    }
    if (raw >= 2.5) {
      return {
        bandLabel: 'High Risk',
        explanation: 'High driving-risk corridor; reduce speed and monitor crosswinds or traction.',
      };
    }
    if (raw >= 1.5) {
      return {
        bandLabel: 'Moderate Risk',
        explanation: 'Moderate weather conditions along this corridor; maintain heightened caution.',
      };
    }
    return {
      bandLabel: 'Low Risk',
      explanation: 'Favorable driving conditions with minimal weather hazard.',
    };
  }

  if (metric === 'wind') {
    if (raw >= 55) return { bandLabel: 'Extreme Wind', explanation: 'Extreme winds (55+ mph) pose severe rollover risk for all trucks.' };
    if (raw >= 40) return { bandLabel: 'Severe Wind', explanation: 'Strong sustained winds (40–54.9 mph); heavy loads (>30,000 lb) are particularly vulnerable.' };
    if (raw >= 25) return { bandLabel: 'High Wind', explanation: 'Breezy to high winds (25–39.9 mph); watch for crosswinds on open corridors.' };
    if (raw >= 15) return { bandLabel: 'Moderate Wind', explanation: 'Moderate breeze (15–24.9 mph) with manageable crosswind impact.' };
    return { bandLabel: 'Low Wind', explanation: 'Calm to light winds (< 15 mph).' };
  }

  if (metric === 'precipitation') {
    if (raw >= 0.75) return { bandLabel: 'Very Heavy Precipitation', explanation: 'Very heavy precipitation intensity (0.75+ in/hr) causing poor visibility and hydroplaning risk.' };
    if (raw >= 0.35) return { bandLabel: 'Heavy Precipitation', explanation: 'Heavy precipitation intensity (0.35–0.74 in/hr); allow extra stopping distance.' };
    if (raw >= 0.15) return { bandLabel: 'Moderate Precipitation', explanation: 'Moderate precipitation intensity (0.15–0.34 in/hr); wet road surfaces expected.' };
    if (raw >= 0.05) return { bandLabel: 'Light Precipitation', explanation: 'Light precipitation (0.05–0.14 in/hr).' };
    return { bandLabel: 'Very Low Precipitation', explanation: 'Dry or trace precipitation (< 0.05 in/hr).' };
  }

  if (metric === 'rain') {
    if (raw >= 0.5) return { bandLabel: 'Very Heavy Rain', explanation: 'Very heavy rainfall (0.50+ in/hr) with high standing-water and visibility hazard.' };
    if (raw >= 0.25) return { bandLabel: 'Heavy Rain', explanation: 'Heavy rainfall (0.25–0.49 in/hr); expect slick pavement and reduced visibility.' };
    if (raw >= 0.1) return { bandLabel: 'Moderate Rain', explanation: 'Moderate rainfall (0.10–0.24 in/hr).' };
    if (raw >= 0.05) return { bandLabel: 'Light Rain', explanation: 'Light rain (0.05–0.09 in/hr).' };
    return { bandLabel: 'Very Low Rain', explanation: 'Little to no rainfall (< 0.05 in/hr).' };
  }

  if (metric === 'snow') {
    if (raw >= 2.5) return { bandLabel: 'Extreme Snowfall', explanation: 'Extreme snowfall rate (2.50+ in/hr); whiteout and rapid accumulation likely.' };
    if (raw >= 1.5) return { bandLabel: 'Severe Snowfall', explanation: 'Severe snowfall rate (1.50–2.49 in/hr); expect snow-packed lanes.' };
    if (raw >= 0.75) return { bandLabel: 'High Snowfall', explanation: 'High snowfall rate (0.75–1.49 in/hr); winter traction precautions advised.' };
    if (raw >= 0.25) return { bandLabel: 'Moderate Snowfall', explanation: 'Moderate snowfall (0.25–0.74 in/hr).' };
    return { bandLabel: 'Low Snowfall', explanation: 'Little to no snowfall (< 0.25 in/hr).' };
  }

  // temperature (°F)
  if (raw < 32) return { bandLabel: 'Freezing', explanation: 'Sub-freezing air temperature (< 32 °F); watch for black ice and bridge deck freezing.' };
  if (raw < 50) return { bandLabel: 'Cold', explanation: 'Cold conditions (32–49 °F); monitor wet surfaces near freezing elevation.' };
  if (raw < 70) return { bandLabel: 'Mild', explanation: 'Mild operating temperature (50–69 °F).' };
  if (raw < 85) return { bandLabel: 'Warm', explanation: 'Warm conditions (70–84 °F); normal tire and cooling operating range.' };
  return { bandLabel: 'Hot', explanation: 'Hot conditions (85+ °F); monitor tire pressures and engine/brake temperatures on grades.' };
}

export function sampleCorridorAtLatLon(
  timeline: CorridorForecastTimeline | null,
  offsetHours: number,
  metric: HeatmapMetric,
  lat: number,
  lon: number,
  maxRadiusDeg = 0.75,
): SelectedHeatmapRegionInfo | null {
  if (!timeline || timeline.points.length === 0) return null;
  const hourSlice =
    timeline.hours.find((h) => h.offset_hours === offsetHours) || timeline.hours[0];
  if (!hourSlice) return null;

  let weightSum = 0;
  let valueSum = 0;
  let nearestIdx = -1;
  let minDistSq = Infinity;

  for (let i = 0; i < timeline.points.length; i += 1) {
    const [pLat, pLon] = timeline.points[i];
    const dLat = lat - pLat;
    const dLon = (lon - pLon) * Math.cos((lat * Math.PI) / 180);
    const dSq = dLat * dLat + dLon * dLon;
    if (dSq < minDistSq) {
      minDistSq = dSq;
      nearestIdx = i;
    }
    if (dSq > maxRadiusDeg * maxRadiusDeg * 2.5) continue;
    const raw = extractRawMetricValue(metric, hourSlice, i);
    if (raw === null) continue;
    const w = 1 / (dSq + 0.0025);
    weightSum += w;
    valueSum += w * raw;
  }

  if (nearestIdx < 0 || minDistSq > maxRadiusDeg * maxRadiusDeg) {
    return null;
  }

  const estimatedValue = weightSum > 0 ? Number((valueSum / weightSum).toFixed(2)) : null;
  const meta = WEATHER_LAYER_META[metric];
  const { bandLabel, explanation } = describeLayerBand(metric, estimatedValue);

  const nearEntry = hourSlice.values[nearestIdx] || [null, null, null, null, 'Unknown'];
  const nearDetail = hourSlice.details?.[nearestIdx];

  return {
    lat,
    lon,
    metric,
    estimatedValue,
    unit: meta.unit,
    bandLabel,
    explanation: `${explanation} (Estimated regional intensity interpolated from corridor forecast nodes.)`,
    timestampUtc: hourSlice.timestamp_utc,
    offsetHours: hourSlice.offset_hours,
    nearbyConditions: {
      windMph: nearEntry[0],
      rainInHr: nearEntry[1],
      snowInHr: nearEntry[2],
      precipitationInHr: nearDetail?.precipitation_in_hr ?? null,
      temperatureF: nearDetail?.temperature_f ?? null,
      temperatureC: nearDetail?.temperature_c ?? null,
      windDirectionCardinal: nearDetail?.wind_direction_cardinal ?? null,
      weatherCondition: nearDetail?.weather_condition ?? null,
      riskLabel: nearEntry[4],
    },
  };
}

export function explainCheckpointRisk(
  cp: WeatherCheckpoint,
  loadWeightLb: number,
): {
  summary: string;
  primaryFactor: string;
  recommendation: string;
} {
  if (!cp.weather_available) {
    return {
      summary:
        cp.weather_unavailable_reason ||
        'Weather forecast data is unavailable for this checkpoint at the estimated arrival time.',
      primaryFactor: 'Unavailable',
      recommendation: 'Verify regional forecast closer to departure before committing this leg.',
    };
  }

  const factorRisks: { name: string; label: RiskLabel | null; detail: string }[] = [
    {
      name: 'Wind & Load',
      label: cp.adjusted_wind_risk,
      detail: cp.wind_mph !== null ? `${cp.wind_mph.toFixed(1)} mph wind` : 'wind',
    },
    {
      name: 'Rainfall',
      label: cp.rain_risk,
      detail: cp.rain_in_hr !== null ? `${cp.rain_in_hr.toFixed(2)} in/hr rain` : 'rain',
    },
    {
      name: 'Snowfall',
      label: cp.snow_risk,
      detail: cp.snow_in_hr !== null ? `${cp.snow_in_hr.toFixed(2)} in/hr snow` : 'snow',
    },
  ];

  const rankMap: Record<RiskLabel, number> = {
    Unknown: 0,
    Low: 1,
    Moderate: 2,
    High: 3,
    Severe: 4,
    'No Travel': 5,
  };

  let top = factorRisks[0];
  for (const item of factorRisks) {
    const curScore = item.label ? rankMap[item.label] : 0;
    const topScore = top.label ? rankMap[top.label] : 0;
    if (curScore > topScore) top = item;
  }

  const parts: string[] = [];
  if (cp.applied_load_rules.length > 0) {
    parts.push(
      `${top.detail} expected at arrival. Because cargo weight (${loadWeightLb.toLocaleString()} lb) exceeds the load-wind threshold, this checkpoint is classified as ${cp.final_risk} risk.`,
    );
  } else {
    parts.push(
      `${cp.final_risk} driving risk driven primarily by ${top.detail} at estimated truck arrival.`,
    );
  }

  let recommendation = 'Proceed with standard highway spacing and speed.';
  if (cp.final_risk === 'No Travel') {
    recommendation = 'Do not dispatch or hold at a safe truck stop until hazardous conditions clear.';
  } else if (cp.final_risk === 'Severe') {
    recommendation = 'Avoid if an alternative corridor is available; expect severe crosswind or traction hazards.';
  } else if (cp.final_risk === 'High') {
    recommendation = 'Reduce speed, increase following distance, and monitor crosswind gusts.';
  } else if (cp.final_risk === 'Moderate') {
    recommendation = 'Exercise normal caution for moderate weather conditions.';
  }

  return {
    summary: parts.join(' '),
    primaryFactor: top.name,
    recommendation,
  };
}
