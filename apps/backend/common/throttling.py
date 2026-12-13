"""Resilient DRF throttling that degrades gracefully if cache/Redis is unavailable."""

from __future__ import annotations

import logging

from rest_framework.throttling import AnonRateThrottle

logger = logging.getLogger(__name__)


class ResilientAnonRateThrottle(AnonRateThrottle):
    """AnonRateThrottle that allows requests when the cache backend is unreachable."""

    def allow_request(self, request, view) -> bool:
        try:
            return super().allow_request(request, view)
        except Exception as exc:
            logger.warning(
                "Rate throttle cache unavailable (%s); allowing request without throttling",
                type(exc).__name__,
            )
            return True
