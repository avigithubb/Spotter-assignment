import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, X } from 'lucide-react';
import { searchLocations } from '../../api/client';
import type { GeocodingPlace } from '../../types/routing';

export interface SelectedLocation {
  label: string;
  lat: number;
  lon: number;
}

interface LocationAutocompleteProps {
  id: string;
  label: string;
  placeholder: string;
  value: SelectedLocation | null;
  onChange: (loc: SelectedLocation | null) => void;
  error?: string;
}

export function LocationAutocomplete({
  id,
  label,
  placeholder,
  value,
  onChange,
  error,
}: LocationAutocompleteProps) {
  const [inputText, setInputText] = useState(value?.label ?? '');
  const [suggestions, setSuggestions] = useState<GeocodingPlace[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value && value.label !== inputText) {
      setInputText(value.label);
    }
    if (!value && inputText && document.activeElement?.id !== id) {
      setInputText('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = inputText.trim();
    if (value && trimmed === value.label) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      setFetchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      setFetchError(null);
      try {
        const res = await searchLocations(trimmed, controller.signal);
        setSuggestions(res);
        setIsOpen(true);
        setActiveIndex(-1);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setFetchError(err instanceof Error ? err.message : 'Location lookup failed');
          setSuggestions([]);
        }
      } finally {
        setIsLoading(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [inputText, value]);

  const handleSelect = (place: GeocodingPlace) => {
    const next: SelectedLocation = {
      label: place.label,
      lat: place.lat,
      lon: place.lon,
    };
    setInputText(place.label);
    onChange(next);
    setIsOpen(false);
    setSuggestions([]);
    setFetchError(null);
  };

  const handleInputChange = (nextText: string) => {
    setInputText(nextText);
    if (value && nextText !== value.label) {
      onChange(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleSelect(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
        {label}
      </label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="text"
          value={inputText}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => suggestions.length > 0 && setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          className={`w-full rounded-lg border bg-slate-900/90 py-2.5 pl-9 pr-9 text-sm text-slate-100 placeholder-slate-500 transition focus:outline-none focus:ring-2 ${
            error
              ? 'border-red-500/70 focus:ring-red-500/40'
              : value
              ? 'border-emerald-500/60 focus:ring-emerald-500/30'
              : 'border-slate-700 focus:border-teal-500 focus:ring-teal-500/30'
          }`}
        />
        <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {isLoading && <Loader2 className="h-4 w-4 animate-spin text-teal-400" />}
          {!isLoading && value && (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="Verified location" />
          )}
          {inputText && (
            <button
              type="button"
              onClick={() => {
                setInputText('');
                onChange(null);
                setSuggestions([]);
                setIsOpen(false);
              }}
              aria-label={`Clear ${label}`}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-50 mt-1.5 max-h-60 w-full overflow-auto rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-2xl"
        >
          {suggestions.map((place, idx) => (
            <li key={`${place.lat}-${place.lon}-${idx}`}>
              <button
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onClick={() => handleSelect(place)}
                className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm transition ${
                  idx === activeIndex
                    ? 'bg-teal-500/20 text-teal-200'
                    : 'text-slate-200 hover:bg-slate-800'
                }`}
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{place.label}</div>
                  <div className="text-xs text-slate-400">
                    {place.lat.toFixed(4)}, {place.lon.toFixed(4)}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {fetchError && <p className="mt-1 text-xs text-amber-400">{fetchError}</p>}
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}
