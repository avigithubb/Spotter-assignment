"""Health check and status views."""

from django.conf import settings
from django.core.cache import cache
from django.db import connections
from django.db.utils import OperationalError
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response

from common.cache import check_redis_health, is_redis_configured


@api_view(["GET"])
@throttle_classes([])
def health_view(request):
    """Return service health including DB and cache/Redis connectivity (zero secrets)."""
    db_ok = True
    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except OperationalError:
        db_ok = False

    redis_status = check_redis_health()
    if is_redis_configured():
        cache_ok = redis_status["redis"] == "up"
    else:
        cache_ok = True
        try:
            cache.set("healthcheck_ping", "ok", timeout=10)
            cache_ok = cache.get("healthcheck_ping") == "ok"
        except Exception:
            cache_ok = False

    healthy = db_ok and cache_ok
    payload = {
        "status": "ok" if healthy else "degraded",
        "timestamp_utc": timezone.now().isoformat(),
        "services": {
            "database": "up" if db_ok else "down",
            "cache": "up" if cache_ok else "down",
            "redis": redis_status["redis"],
        },
        "providers": {
            "routing": settings.ROUTING_PROVIDER,
            "geocoding": settings.GEOCODING_PROVIDER,
            "weather": settings.WEATHER_PROVIDER,
        },
    }
    return Response(
        payload,
        status=status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE,
    )


@api_view(["GET"])
@throttle_classes([])
def redis_health_view(request):
    """GET /api/health/redis/ - check Redis connectivity without exposing credentials."""
    result = check_redis_health()
    result["timestamp_utc"] = timezone.now().isoformat()
    http_status = (
        status.HTTP_200_OK
        if result["redis"] == "up"
        else status.HTTP_503_SERVICE_UNAVAILABLE
    )
    return Response(result, status=http_status)
