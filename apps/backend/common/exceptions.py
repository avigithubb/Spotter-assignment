"""Shared exceptions and safe DRF exception handler."""

import logging
from typing import Any

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


class DomainError(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "The request could not be processed."
    default_code = "domain_error"


class ExternalServiceError(APIException):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_detail = "An upstream mapping or weather service failed to respond."
    default_code = "external_service_error"


class UpstreamRateLimitError(APIException):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_detail = "Upstream provider rate limit exceeded. Please try again shortly."
    default_code = "upstream_rate_limit"


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response:
    """Return consistent, sanitized JSON error payloads without leaking internals."""
    if isinstance(exc, DjangoValidationError):
        exc = ValidationError(detail=exc.messages)

    response = exception_handler(exc, context)
    if response is not None:
        code = getattr(exc, "default_code", "error")
        if hasattr(exc, "get_codes"):
            raw_codes = exc.get_codes()
            if isinstance(raw_codes, str):
                code = raw_codes

        detail: Any = response.data
        message = "Request failed."
        if isinstance(detail, dict):
            if "detail" in detail:
                message = str(detail["detail"])
            else:
                message = "Validation failed."
        elif isinstance(detail, list) and detail:
            message = str(detail[0])
        elif isinstance(detail, str):
            message = detail

        response.data = {
            "error": {
                "code": code,
                "message": message,
                "details": detail if isinstance(detail, dict) and "detail" not in detail else None,
            }
        }
        return response

    logger.exception("Unhandled exception in API view", exc_info=exc)
    return Response(
        {
            "error": {
                "code": "internal_server_error",
                "message": "An unexpected internal error occurred.",
                "details": None,
            }
        },
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
