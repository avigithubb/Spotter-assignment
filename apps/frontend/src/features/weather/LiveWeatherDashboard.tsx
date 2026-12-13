import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Compass,
  Database,
  Droplets,
  LocateFixed,
  LocateOff,
  MapPin,
  Navigation,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { LocationAutocomplete, type SelectedLocation } from '../route-search/LocationAutocomplete';
import { useLiveLocationWeather } from '../../hooks/useLiveLocationWeather';
import { formatUtcAndLocal } from '../../utils/risk';

function renderWeatherIcon(code: number | null) {
  if (code === null) return <Cloud className="h-7 w-7 text-slate-300" />;
  if (code >= 95) return <CloudLightning className="h-7 w-7 text-amber-400" />;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <CloudSnow className="h-7 w-7 text-sky-300" />;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className="h-7 w-7 text-cyan-300" />;
  }
  if (code === 0 || code === 1) return <Sun className="h-7 w-7 text-amber-300" />;
  return <Cloud className="h-7 w-7 text-slate-300" />;
}

interface LiveWeatherDashboardProps {
  onActiveLocationChange?: (
    loc: { latitude: number; longitude: number; name?: string } | null,
  ) => void;
}

export function LiveWeatherDashboard({ onActiveLocationChange }: LiveWeatherDashboardProps = {}) {
  const {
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
  } = useLiveLocationWeather();

  const [manualInput, setManualInput] = useState<SelectedLocation | null>(null);
  const [unitSystem, setUnitSystem] = useState<'imperial' | 'metric'>('imperial');
  const [showCoordEntry, setShowCoordEntry] = useState(false);
  const [coordLat, setCoordLat] = useState('');
  const [coordLon, setCoordLon] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);

  useEffect(() => {
    if (!onActiveLocationChange) return;
    if (!coordinates) {
      onActiveLocationChange(null);
      return;
    }
    onActiveLocationChange({
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      name: weather?.location.name || coordinates.locationName,
    });
  }, [coordinates, weather?.location.name, onActiveLocationChange]);

  const handleManualPlaceSelect = (loc: SelectedLocation | null) => {
    setManualInput(loc);
    if (loc) {
      setCoordError(null);
      selectManualLocation(loc);
    }
  };

  const handleManualCoordsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(coordLat);
    const lon = Number(coordLon);
    if (
      coordLat.trim() === '' ||
      coordLon.trim() === '' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      setCoordError('Enter valid coordinates: latitude (-90 to 90), longitude (-180 to 180).');
      return;
    }
    setCoordError(null);
    const label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    setManualInput({ label, lat, lon });
    selectManualLocation({ label, lat, lon });
  };

  const updatedFmt = formatUtcAndLocal(weather?.updated_at ?? null);
  const cur = weather?.weather;

  const formatTemp = (c: number | null | undefined, f: number | null | undefined) => {
    if (unitSystem === 'metric') {
      return c !== null && c !== undefined ? `${c.toFixed(1)} °C` : '—';
    }
    return f !== null && f !== undefined ? `${f.toFixed(1)} °F` : '—';
  };

  const formatWind = (mph: number | null | undefined, kmh: number | null | undefined) => {
    if (unitSystem === 'metric') {
      return kmh !== null && kmh !== undefined ? `${kmh.toFixed(1)} km/h` : '—';
    }
    return mph !== null && mph !== undefined ? `${mph.toFixed(1)} mph` : '—';
  };

  return (
    <section
      aria-label="Live Location Weather Dashboard"
      className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl backdrop-blur"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Live Location Weather Monitor
            </h2>

            {isTracking ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                Live Device Location Active
              </span>
            ) : locationMode === 'live' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                Tracking Paused (Last Device Fix)
              </span>
            ) : locationMode === 'manual' ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                <MapPin className="h-3 w-3" />
                Manual Location
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
                Location Standby
              </span>
            )}

            {weather && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  weather.cached
                    ? 'border-violet-500/40 bg-violet-500/15 text-violet-300'
                    : 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                }`}
              >
                <Database className="h-3 w-3" />
                {weather.cached ? 'Cached (Redis)' : 'Freshly Retrieved'}
              </span>
            )}
          </div>

          <p className="text-xs text-slate-400">
            Track weather conditions around your current position or inspect any manual location independently of route checkpoint ETA risk.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isTracking ? (
            <button
              type="button"
              onClick={enableLiveTracking}
              disabled={permissionStatus === 'requesting'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow transition hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              {permissionStatus === 'requesting'
                ? 'Requesting Location...'
                : 'Enable Live Location'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopTracking}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <LocateOff className="h-3.5 w-3.5" />
              Stop Tracking
            </button>
          )}

          <button
            type="button"
            onClick={refreshWeather}
            disabled={!coordinates || isWeatherLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isWeatherLoading ? 'animate-spin text-teal-400' : ''}`} />
            Refresh Weather
          </button>

          <button
            type="button"
            onClick={() => setUnitSystem((u) => (u === 'imperial' ? 'metric' : 'imperial'))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-500"
            aria-label="Toggle temperature and wind units"
          >
            {unitSystem === 'imperial' ? '°F / mph' : '°C / km/h'}
          </button>
        </div>
      </div>

      {/* Permission & Location Error Messaging */}
      {locationError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <div className="font-semibold">Location Access Notice</div>
            <p className="mt-0.5 text-amber-200/90">{locationError}</p>
          </div>
        </div>
      )}

      {weatherError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/50 bg-red-950/40 p-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div>
            <div className="font-semibold">Weather Retrieval Failed</div>
            <p className="mt-0.5 text-red-300">{weatherError}</p>
          </div>
        </div>
      )}

      {/* Manual Location Fallback & Auto-Refresh Controls */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-6">
          <LocationAutocomplete
            id="manual-weather-location"
            label="Manual Weather Location (Fallback or City Lookup)"
            placeholder="Search any city, highway hub, or terminal..."
            value={manualInput}
            onChange={handleManualPlaceSelect}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:col-span-6 lg:justify-end">
          <button
            type="button"
            onClick={() => setShowCoordEntry((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-teal-500/50 hover:text-teal-200"
          >
            {showCoordEntry ? 'Hide Coordinates Input' : 'Enter Coordinates Manually'}
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={autoRefreshEnabled}
              onChange={(e) => setAutoRefreshEnabled(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 accent-teal-500"
            />
            Auto-refresh every 5m
          </label>
        </div>
      </div>

      {showCoordEntry && (
        <form
          onSubmit={handleManualCoordsSubmit}
          className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
        >
          <div>
            <label htmlFor="manual-lat" className="mb-1 block text-[11px] font-medium text-slate-400">
              Latitude
            </label>
            <input
              id="manual-lat"
              type="number"
              step="any"
              value={coordLat}
              onChange={(e) => setCoordLat(e.target.value)}
              placeholder="e.g. 22.7196"
              className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="manual-lon" className="mb-1 block text-[11px] font-medium text-slate-400">
              Longitude
            </label>
            <input
              id="manual-lon"
              type="number"
              step="any"
              value={coordLon}
              onChange={(e) => setCoordLon(e.target.value)}
              placeholder="e.g. 75.8577"
              className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-teal-300 transition hover:bg-slate-700"
          >
            Load Weather
          </button>
          {coordError && <p className="w-full text-xs text-red-400">{coordError}</p>}
        </form>
      )}

      {/* Standby State */}
      {!coordinates && !isWeatherLoading && (
        <div className="mt-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-4 text-xs text-slate-400">
          Click <strong className="text-slate-200">Enable Live Location</strong> to request browser GPS access and monitor live weather around your position, or select a city manually above. Location is never tracked silently in the background.
        </div>
      )}

      {/* Loading State */}
      {isWeatherLoading && !weather && (
        <div
          aria-live="polite"
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-950/70"
            />
          ))}
        </div>
      )}

      {/* Weather Readout */}
      {weather && cur && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 ring-1 ring-slate-800">
                {renderWeatherIcon(cur.weather_code)}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-white">{weather.location.name}</h3>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {weather.location.latitude.toFixed(4)}, {weather.location.longitude.toFixed(4)}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  <span className="font-medium text-slate-200">
                    {cur.weather_condition ?? 'Conditions unavailable'}
                  </span>
                  <span>
                    Updated: <span className="text-slate-200">{updatedFmt.local}</span> ({updatedFmt.utc})
                  </span>
                  <span>Source: {weather.source} (Model Analysis)</span>
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-4">
              <div className="text-right">
                <div className="text-2xl font-extrabold text-white">
                  {formatTemp(cur.temperature_c, cur.temperature_f)}
                </div>
                <div className="text-xs text-slate-400">
                  Feels like {formatTemp(cur.apparent_temperature_c, cur.apparent_temperature_f)}
                </div>
              </div>
              {isWeatherLoading && (
                <RefreshCw className="h-4 w-4 animate-spin text-teal-400" aria-label="Refreshing weather" />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Wind className="h-3.5 w-3.5 text-teal-400" />
                Wind Speed
              </div>
              <div className="mt-1 text-sm font-bold text-slate-100">
                {formatWind(cur.wind_speed_mph, cur.wind_speed_kmh)}
              </div>
              <div className="text-[11px] text-slate-400">
                Gusts: {formatWind(cur.wind_gusts_mph, cur.wind_gusts_kmh)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Navigation className="h-3.5 w-3.5 text-sky-400" />
                Wind Direction
              </div>
              <div className="mt-1 text-sm font-bold text-slate-100">
                {cur.wind_direction_cardinal ?? '—'}
              </div>
              <div className="text-[11px] text-slate-400">
                {cur.wind_direction_deg !== null ? `${cur.wind_direction_deg}°` : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Droplets className="h-3.5 w-3.5 text-cyan-400" />
                Humidity
              </div>
              <div className="mt-1 text-sm font-bold text-slate-100">
                {cur.relative_humidity_pct !== null ? `${cur.relative_humidity_pct}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-400">
                Cloud cover: {cur.cloud_cover_pct !== null ? `${cur.cloud_cover_pct}%` : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <CloudRain className="h-3.5 w-3.5 text-blue-400" />
                Rainfall
              </div>
              <div className="mt-1 text-sm font-bold text-slate-100">
                {unitSystem === 'metric'
                  ? cur.rain_mm !== null
                    ? `${cur.rain_mm} mm`
                    : '—'
                  : cur.rain_in !== null
                  ? `${cur.rain_in} in`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-400">
                Precip:{' '}
                {unitSystem === 'metric'
                  ? cur.precipitation_mm !== null
                    ? `${cur.precipitation_mm} mm`
                    : '—'
                  : cur.precipitation_in !== null
                  ? `${cur.precipitation_in} in`
                  : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <CloudSnow className="h-3.5 w-3.5 text-indigo-300" />
                Snowfall
              </div>
              <div className="mt-1 text-sm font-bold text-slate-100">
                {unitSystem === 'metric'
                  ? cur.snowfall_cm !== null
                    ? `${cur.snowfall_cm} cm`
                    : '—'
                  : cur.snowfall_in !== null
                  ? `${cur.snowfall_in} in`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-400">Current interval</div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Thermometer className="h-3.5 w-3.5 text-amber-400" />
                Temperature
              </div>
              <div className="mt-1 text-sm font-bold text-slate-100">
                {formatTemp(cur.temperature_c, cur.temperature_f)}
              </div>
              <div className="text-[11px] text-slate-400">
                {cur.temperature_c !== null && cur.temperature_f !== null
                  ? unitSystem === 'imperial'
                    ? `${cur.temperature_c.toFixed(1)} °C`
                    : `${cur.temperature_f.toFixed(1)} °F`
                  : '—'}
              </div>
            </div>
          </div>

          {weather.hourly_forecast.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Short-Term Hourly Forecast (Next {Math.min(6, weather.hourly_forecast.length)} Hours)
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {weather.hourly_forecast.slice(0, 6).map((slot) => {
                  const slotTime = formatUtcAndLocal(slot.timestamp_utc);
                  return (
                    <div
                      key={slot.timestamp_utc}
                      className="rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-xs"
                    >
                      <div className="font-medium text-slate-300">{slotTime.local}</div>
                      <div className="mt-1 font-bold text-white">
                        {formatTemp(slot.temperature_c, slot.temperature_f)}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {slot.weather_condition ?? '—'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Wind: {formatWind(slot.wind_speed_mph, slot.wind_speed_kmh)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <p className="rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
            <strong className="text-slate-300">Model Notice:</strong> {weather.measurement_note}
          </p>
        </div>
      )}
    </section>
  );
}
