import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Calendar, Clock, Compass, Loader2, Navigation, Scale, Sparkles } from 'lucide-react';
import { LocationAutocomplete, type SelectedLocation } from './LocationAutocomplete';
import type { RouteAnalyzePayload } from '../../types/routing';

const locationSchema = z
  .object({
    label: z.string().min(1),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  })
  .nullable()
  .refine((val): val is SelectedLocation => val !== null, {
    message: 'Select a valid location from autocomplete suggestions.',
  });

const routeSearchSchema = z
  .object({
    origin: locationSchema,
    destination: locationSchema,
    departureDate: z.string().min(1, 'Departure date is required.'),
    departureTime: z.string().min(1, 'Departure time is required.'),
    loadWeightLb: z
      .number({ error: 'Enter a valid numeric load weight.' })
      .positive('Cargo weight must be greater than 0 lb.')
      .max(200000, 'Cargo weight cannot exceed 200,000 lb.'),
    checkpointIntervalMiles: z.union([z.literal(10), z.literal(25), z.literal(50)]),
  })
  .superRefine((data, ctx) => {
    if (data.origin && data.destination) {
      const dLat = Math.abs(data.origin.lat - data.destination.lat);
      const dLon = Math.abs(data.origin.lon - data.destination.lon);
      if (dLat < 0.015 && dLon < 0.015) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['destination'],
          message: 'Origin and destination cannot be the same location.',
        });
      }
    }
    const combined = new Date(`${data.departureDate}T${data.departureTime}:00`);
    if (Number.isNaN(combined.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['departureTime'],
        message: 'Departure date and time must be valid.',
      });
    }
  });

type RouteSearchFormInput = z.input<typeof routeSearchSchema>;
type RouteSearchFormOutput = z.output<typeof routeSearchSchema>;

interface RouteSearchFormProps {
  onSubmit: (payload: RouteAnalyzePayload) => void;
  isLoading: boolean;
}

function defaultDateAndTime() {
  const d = new Date(Date.now() + 3600 * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:00` };
}

const PRESET_CORRIDORS: {
  title: string;
  origin: SelectedLocation;
  destination: SelectedLocation;
  loadWeightLb: number;
}[] = [
  {
    title: 'Chicago → Denver',
    origin: { label: 'Chicago, Illinois, United States', lat: 41.8781, lon: -87.6298 },
    destination: { label: 'Denver, Colorado, United States', lat: 39.7392, lon: -104.9903 },
    loadWeightLb: 42000,
  },
  {
    title: 'Seattle → Salt Lake',
    origin: { label: 'Seattle, Washington, United States', lat: 47.6062, lon: -122.3321 },
    destination: { label: 'Salt Lake City, Utah, United States', lat: 40.7608, lon: -111.891 },
    loadWeightLb: 36000,
  },
];

export function RouteSearchForm({ onSubmit, isLoading }: RouteSearchFormProps) {
  const defaults = defaultDateAndTime();

  const {
    control,
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RouteSearchFormInput, unknown, RouteSearchFormOutput>({
    resolver: zodResolver(routeSearchSchema),
    defaultValues: {
      origin: null,
      destination: null,
      departureDate: defaults.date,
      departureTime: defaults.time,
      loadWeightLb: 38000,
      checkpointIntervalMiles: 25,
    },
  });

  const selectedInterval = watch('checkpointIntervalMiles');

  const handleFormSubmit = (values: RouteSearchFormOutput) => {
    const localDt = new Date(`${values.departureDate}T${values.departureTime}:00`);
    onSubmit({
      origin: values.origin,
      destination: values.destination,
      departure_datetime: localDt.toISOString(),
      load_weight_lb: values.loadWeightLb,
      checkpoint_interval_miles: values.checkpointIntervalMiles,
    });
  };

  const applyPreset = (preset: (typeof PRESET_CORRIDORS)[number]) => {
    setValue('origin', preset.origin, { shouldValidate: true });
    setValue('destination', preset.destination, { shouldValidate: true });
    setValue('loadWeightLb', preset.loadWeightLb, { shouldValidate: true });
  };

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit)}
      noValidate
      className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl backdrop-blur"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-teal-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Trip Parameters
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400">Quick fill:</span>
          {PRESET_CORRIDORS.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => applyPreset(preset)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1 text-xs text-slate-300 transition hover:border-teal-500/60 hover:text-teal-200"
            >
              <Sparkles className="h-3 w-3 text-teal-400" />
              {preset.title}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <Controller
            name="origin"
            control={control}
            render={({ field }) => (
              <LocationAutocomplete
                id="origin-input"
                label="Origin"
                placeholder="City, state, or terminal..."
                value={field.value ?? null}
                onChange={field.onChange}
                error={errors.origin?.message}
              />
            )}
          />
        </div>

        <div className="lg:col-span-3">
          <Controller
            name="destination"
            control={control}
            render={({ field }) => (
              <LocationAutocomplete
                id="destination-input"
                label="Destination"
                placeholder="Delivery city or hub..."
                value={field.value ?? null}
                onChange={field.onChange}
                error={errors.destination?.message}
              />
            )}
          />
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="departure-date"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Departure Date
          </label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="departure-date"
              type="date"
              {...register('departureDate')}
              className="w-full rounded-lg border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-3 text-sm text-slate-100 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>
          {errors.departureDate && (
            <p className="mt-1 text-xs text-red-400">{errors.departureDate.message}</p>
          )}
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="departure-time"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Departure Time
          </label>
          <div className="relative">
            <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="departure-time"
              type="time"
              {...register('departureTime')}
              className="w-full rounded-lg border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-3 text-sm text-slate-100 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>
          {errors.departureTime && (
            <p className="mt-1 text-xs text-red-400">{errors.departureTime.message}</p>
          )}
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="load-weight"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Cargo Weight (lb)
          </label>
          <div className="relative">
            <Scale className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="load-weight"
              type="number"
              min={1}
              max={200000}
              step={500}
              {...register('loadWeightLb', { valueAsNumber: true })}
              className="w-full rounded-lg border border-slate-700 bg-slate-900/90 py-2.5 pl-9 pr-3 text-sm text-slate-100 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>
          {errors.loadWeightLb && (
            <p className="mt-1 text-xs text-red-400">{errors.loadWeightLb.message}</p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Compass className="h-3.5 w-3.5 text-teal-400" />
            Sampling Interval
          </span>
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-1">
            {([10, 25, 50] as const).map((miles) => (
              <button
                key={miles}
                type="button"
                onClick={() =>
                  setValue('checkpointIntervalMiles', miles, { shouldValidate: true })
                }
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  selectedInterval === miles
                    ? 'bg-teal-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {miles} mi
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-400">
            Load thresholds trigger above 30,000 lb (45–54 mph) &amp; 40,000 lb (35–44 mph)
          </span>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-teal-500/20 transition hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing Routes &amp; Weather...
            </>
          ) : (
            <>
              <Navigation className="h-4 w-4" />
              Find Safest Routes
            </>
          )}
        </button>
      </div>
    </form>
  );
}
