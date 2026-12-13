"""Deterministic cache keys, graceful Redis fallback helpers, and Redis health checks."""

from __future__ import annotations

import hashlib
import json
import logging
import time
from collections.abc import Iterable, Mapping
from datetime import datetime, timezone
from typing import Any

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)


def normalize_coordinates(lat: float, lon: float, precision: int = 2) -> tuple[float, float]:
    """Round coordinates to a fixed decimal precision to prevent cache fragmentation."""
    norm_lat = round(float(lat), precision) + 0.0
    norm_lon = round(float(lon), precision) + 0.0
    return norm_lat, norm_lon


def build_cache_key(
    namespace: str,
    *,
    lat: float | None = None,
    lon: float | None = None,
    precision: int = 2,
    variables: Iterable[str] | None = None,
    timestamp: datetime | str | None = None,
    params: Mapping[str, Any] | None = None,
) -> str:
    """Construct a deterministic SHA-256 cache key from normalized inputs."""
    components: dict[str, Any] = {"ns": namespace}

    if lat is not None and lon is not None:
        n_lat, n_lon = normalize_coordinates(lat, lon, precision=precision)
        components["lat"] = f"{n_lat:.{precision}f}"
        components["lon"] = f"{n_lon:.{precision}f}"

    if variables is not None:
        components["vars"] = sorted({str(v).strip() for v in variables if str(v).strip()})

    if timestamp is not None:
        if isinstance(timestamp, datetime):
            ts_utc = (
                timestamp.replace(tzinfo=timezone.utc)
                if timestamp.tzinfo is None
                else timestamp.astimezone(timezone.utc)
            )
            components["ts"] = ts_utc.strftime("%Y-%m-%dT%H:%MZ")
        else:
            components["ts"] = str(timestamp).strip()

    if params:
        components["params"] = {str(k): v for k, v in params.items() if v is not None}

    canonical = json.dumps(components, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:24]
    return f"{namespace}:v1:{digest}"


def is_cacheable_value(value: Any) -> bool:
    """Reject None and error payloads so errors are never cached as valid data."""
    if value is None:
        return False
    if isinstance(value, Mapping):
        if "error" in value or value.get("status") == "error" or value.get("cached_error") is True:
            return False
    return True


def safe_cache_get(key: str, default: Any = None) -> Any:
    """Fetch a value from Django cache, falling back gracefully if Redis is unavailable."""
    try:
        value = cache.get(key)
        return default if value is None else value
    except Exception as exc:
        logger.warning("Cache read failed (%s); falling back to upstream", type(exc).__name__)
        return default


def safe_cache_set(key: str, value: Any, *, timeout: int | None = None) -> bool:
    """Store a valid non-error value in Django cache, swallowing backend outages."""
    if not is_cacheable_value(value):
        return False
    try:
        ttl = timeout if timeout is not None else int(getattr(settings, "CACHE_TTL_SECONDS", 900))
        result = cache.set(key, value, timeout=ttl)
        return True if result is None else bool(result)
    except Exception as exc:
        logger.warning("Cache write failed (%s); continuing without cache", type(exc).__name__)
        return False


def safe_cache_delete(key: str) -> bool:
    """Delete a cache key gracefully without raising if Redis is unreachable."""
    try:
        cache.delete(key)
        return True
    except Exception as exc:
        logger.warning("Cache delete failed (%s)", type(exc).__name__)
        return False


def is_redis_configured() -> bool:
    """Return True when REDIS_URL is configured and RedisCache is the default backend."""
    backend = (settings.CACHES.get("default") or {}).get("BACKEND", "")
    return bool(getattr(settings, "REDIS_URL", "")) and "RedisCache" in backend


def check_redis_health() -> dict[str, Any]:
    """Verify Redis connectivity via ping and round-trip check without exposing credentials."""
    if not is_redis_configured():
        return {
            "status": "not_configured",
            "redis": "not_configured",
            "configured": False,
            "backend": "locmem",
            "detail": "REDIS_URL is not configured; using in-memory LocMemCache.",
        }

    start = time.perf_counter()
    try:
        from django_redis import get_redis_connection

        conn = get_redis_connection("default")
        if not conn.ping():
            raise ConnectionError("Redis ping returned falsy response")

        probe_key = "routeguard:health:redis_probe"
        conn.set(probe_key, "ok", ex=10)
        probe_val = conn.get(probe_key)
        conn.delete(probe_key)
        if probe_val not in (b"ok", "ok"):
            raise ConnectionError("Redis round-trip verification failed")

        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        return {
            "status": "ok",
            "redis": "up",
            "configured": True,
            "backend": "redis",
            "latency_ms": elapsed_ms,
        }
    except Exception as exc:
        logger.warning("Redis health check failed (%s)", type(exc).__name__)
        return {
            "status": "degraded",
            "redis": "down",
            "configured": True,
            "backend": "redis",
            "detail": "Redis service is unreachable.",
        }
