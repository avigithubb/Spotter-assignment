"""Geocoding provider abstraction with Photon, Nominatim, and ORS support."""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass

from django.conf import settings

from common.cache import build_cache_key, safe_cache_get, safe_cache_set
from common.http import request_json

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class GeocodingPlace:
    label: str
    lat: float
    lon: float
    city: str
    state: str
    country: str
    provider: str

    def to_dict(self) -> dict:
        return {
            "label": self.label,
            "lat": round(self.lat, 6),
            "lon": round(self.lon, 6),
            "city": self.city,
            "state": self.state,
            "country": self.country,
            "provider": self.provider,
        }


class GeocodingProvider(ABC):
    name: str

    @abstractmethod
    def search(self, query: str, limit: int = 6) -> list[GeocodingPlace]:
        """Search places matching query text."""


class PhotonGeocodingProvider(GeocodingProvider):
    """Komoot Photon OSM-based autocomplete geocoder (zero API key required)."""

    name = "photon"

    def search(self, query: str, limit: int = 6) -> list[GeocodingPlace]:
        base_url = settings.PHOTON_BASE_URL.rstrip("/")
        data = request_json(
            "GET",
            f"{base_url}/api/",
            params={"q": query, "limit": limit, "lang": "en"},
            headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
            provider_name="Photon Geocoder",
        )
        features = data.get("features") or []
        results: list[GeocodingPlace] = []
        seen: set[tuple[str, float, float]] = set()
        for feat in features:
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2:
                continue
            lon, lat = float(coords[0]), float(coords[1])
            props = feat.get("properties") or {}
            name = props.get("name") or ""
            city = props.get("city") or props.get("town") or props.get("village") or ""
            state = props.get("state") or ""
            country = props.get("country") or ""
            parts = [p for p in [name, city if city != name else "", state, country] if p]
            label = ", ".join(parts) if parts else f"{lat:.4f}, {lon:.4f}"
            key = (label.lower(), round(lat, 3), round(lon, 3))
            if key in seen:
                continue
            seen.add(key)
            results.append(
                GeocodingPlace(
                    label=label,
                    lat=lat,
                    lon=lon,
                    city=city,
                    state=state,
                    country=country,
                    provider=self.name,
                )
            )
        return results[:limit]


class NominatimGeocodingProvider(GeocodingProvider):
    """OpenStreetMap Nominatim geocoder."""

    name = "nominatim"

    def search(self, query: str, limit: int = 6) -> list[GeocodingPlace]:
        base_url = settings.NOMINATIM_BASE_URL.rstrip("/")
        data = request_json(
            "GET",
            f"{base_url}/search",
            params={
                "q": query,
                "format": "jsonv2",
                "addressdetails": 1,
                "limit": limit,
            },
            headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
            provider_name="Nominatim Geocoder",
        )
        results: list[GeocodingPlace] = []
        for item in data if isinstance(data, list) else []:
            addr = item.get("address") or {}
            city = (
                addr.get("city")
                or addr.get("town")
                or addr.get("village")
                or addr.get("county")
                or ""
            )
            state = addr.get("state") or ""
            country = addr.get("country") or ""
            results.append(
                GeocodingPlace(
                    label=item.get("display_name") or query,
                    lat=float(item["lat"]),
                    lon=float(item["lon"]),
                    city=city,
                    state=state,
                    country=country,
                    provider=self.name,
                )
            )
        return results[:limit]


class ORSGeocodingProvider(GeocodingProvider):
    """OpenRouteService Pelias autocomplete geocoder (requires ORS_API_KEY)."""

    name = "ors"

    def search(self, query: str, limit: int = 6) -> list[GeocodingPlace]:
        api_key = getattr(settings, "ORS_API_KEY", "")
        if not api_key:
            raise ValueError("ORS_API_KEY is required when GEOCODING_PROVIDER=ors.")
        data = request_json(
            "GET",
            "https://api.openrouteservice.org/geocode/autocomplete",
            params={"text": query, "size": limit},
            headers={"Authorization": api_key},
            provider_name="OpenRouteService Geocoder",
        )
        results: list[GeocodingPlace] = []
        for feat in data.get("features") or []:
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2:
                continue
            lon, lat = float(coords[0]), float(coords[1])
            props = feat.get("properties") or {}
            results.append(
                GeocodingPlace(
                    label=props.get("label") or props.get("name") or query,
                    lat=lat,
                    lon=lon,
                    city=props.get("locality") or "",
                    state=props.get("region") or "",
                    country=props.get("country") or "",
                    provider=self.name,
                )
            )
        return results[:limit]


def get_geocoding_provider() -> GeocodingProvider:
    name = getattr(settings, "GEOCODING_PROVIDER", "photon").lower()
    if name == "photon":
        return PhotonGeocodingProvider()
    if name == "nominatim":
        return NominatimGeocodingProvider()
    if name == "ors":
        return ORSGeocodingProvider()
    raise ValueError(f"Unsupported geocoding provider: {name}")


def search_locations_cached(query: str, limit: int = 6) -> list[GeocodingPlace]:
    normalized = " ".join(query.strip().lower().split())
    provider = get_geocoding_provider()
    cache_key = build_cache_key(
        "geocode",
        params={"q": normalized, "limit": limit, "provider": provider.name},
    )
    cached = safe_cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        results = provider.search(query.strip(), limit=limit)
    except Exception:
        if isinstance(provider, PhotonGeocodingProvider):
            results = NominatimGeocodingProvider().search(query.strip(), limit=limit)
        else:
            raise

    ttl = int(getattr(settings, "GEOCODING_CACHE_TTL_SECONDS", 3600))
    safe_cache_set(cache_key, results, timeout=ttl)
    return results


def _parse_photon_place(feat: dict, provider_name: str, lat: float, lon: float) -> GeocodingPlace:
    props = feat.get("properties") or {}
    name = props.get("name") or ""
    city = props.get("city") or props.get("town") or props.get("village") or ""
    state = props.get("state") or ""
    country = props.get("country") or ""
    parts = [p for p in [name, city if city != name else "", state, country] if p]
    label = ", ".join(parts) if parts else f"{lat:.4f}, {lon:.4f}"
    return GeocodingPlace(
        label=label,
        lat=lat,
        lon=lon,
        city=city,
        state=state,
        country=country,
        provider=provider_name,
    )


def _reverse_photon(lat: float, lon: float) -> GeocodingPlace | None:
    base_url = settings.PHOTON_BASE_URL.rstrip("/")
    data = request_json(
        "GET",
        f"{base_url}/reverse",
        params={"lat": f"{lat:.5f}", "lon": f"{lon:.5f}", "lang": "en"},
        headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
        provider_name="Photon Reverse Geocoder",
    )
    features = data.get("features") or []
    if not features:
        return None
    return _parse_photon_place(features[0], "photon", lat, lon)


def _reverse_nominatim(lat: float, lon: float) -> GeocodingPlace | None:
    base_url = settings.NOMINATIM_BASE_URL.rstrip("/")
    data = request_json(
        "GET",
        f"{base_url}/reverse",
        params={
            "lat": f"{lat:.5f}",
            "lon": f"{lon:.5f}",
            "format": "jsonv2",
            "addressdetails": 1,
        },
        headers={"User-Agent": settings.NOMINATIM_USER_AGENT},
        provider_name="Nominatim Reverse Geocoder",
    )
    if not isinstance(data, dict) or data.get("error"):
        return None
    addr = data.get("address") or {}
    city = (
        addr.get("city")
        or addr.get("town")
        or addr.get("village")
        or addr.get("county")
        or ""
    )
    state = addr.get("state") or ""
    country = addr.get("country") or ""
    parts = [p for p in [city, state, country] if p]
    label = ", ".join(parts) if parts else (data.get("display_name") or f"{lat:.4f}, {lon:.4f}")
    return GeocodingPlace(
        label=label,
        lat=lat,
        lon=lon,
        city=city,
        state=state,
        country=country,
        provider="nominatim",
    )


def reverse_geocode_cached(lat: float, lon: float) -> GeocodingPlace:
    """Resolve coordinates to a human-readable location name with Redis caching."""
    cache_key = build_cache_key(
        "reverse_geocode",
        lat=lat,
        lon=lon,
        precision=2,
        params={"lang": "en"},
    )
    cached = safe_cache_get(cache_key)
    if cached is not None:
        return cached

    place: GeocodingPlace | None = None
    try:
        place = _reverse_photon(lat, lon)
    except Exception as exc:
        logger.debug("Photon reverse geocoding failed (%s); trying Nominatim", type(exc).__name__)

    if place is None:
        try:
            place = _reverse_nominatim(lat, lon)
        except Exception as exc:
            logger.debug("Nominatim reverse geocoding failed (%s)", type(exc).__name__)

    if place is not None:
        ttl = int(getattr(settings, "GEOCODING_CACHE_TTL_SECONDS", 3600))
        safe_cache_set(cache_key, place, timeout=ttl)
        return place

    # Do not cache fallback placeholder when reverse geocoding could not resolve a place
    return GeocodingPlace(
        label=f"{lat:.4f}, {lon:.4f}",
        lat=lat,
        lon=lon,
        city="",
        state="",
        country="",
        provider="coordinates",
    )
