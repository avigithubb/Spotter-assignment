"""Resilient HTTP client helper for outbound provider requests."""

import logging
import time
from typing import Any
from urllib.parse import urlparse

import requests
from django.conf import settings

from common.exceptions import ExternalServiceError, UpstreamRateLimitError

logger = logging.getLogger(__name__)

_SENSITIVE_PARAM_KEYS = {"access_token", "api_key", "apikey", "key", "token", "authorization"}


def _sanitize_url_for_log(url: str) -> str:
    parsed = urlparse(url)
    return f"{parsed.scheme}://{parsed.netloc}{parsed.path}"


def _sanitize_params_for_log(params: dict[str, Any] | None) -> dict[str, Any]:
    if not params:
        return {}
    return {
        k: ("***" if k.lower() in _SENSITIVE_PARAM_KEYS else v)
        for k, v in params.items()
    }


def request_json(
    method: str,
    url: str,
    *,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: float | None = None,
    max_retries: int | None = None,
    provider_name: str = "upstream",
) -> Any:
    """Execute an outbound HTTP JSON request with timeouts, retries, and safe logging."""
    req_timeout = timeout or float(getattr(settings, "EXTERNAL_API_TIMEOUT_SECONDS", 12.0))
    retries = (
        max_retries
        if max_retries is not None
        else int(getattr(settings, "EXTERNAL_API_MAX_RETRIES", 2))
    )

    safe_url = _sanitize_url_for_log(url)
    safe_params = _sanitize_params_for_log(params)

    last_exc: Exception | None = None
    session = requests.Session()
    session.trust_env = False
    for attempt in range(retries + 1):
        try:
            resp = session.request(
                method=method.upper(),
                url=url,
                params=params,
                json=json_body,
                headers=headers,
                timeout=req_timeout,
            )

            if resp.status_code == 429:
                if attempt < retries:
                    backoff = 0.8 * (2**attempt)
                    logger.warning(
                        "%s rate limited (429) on %s; retrying in %.1fs",
                        provider_name,
                        safe_url,
                        backoff,
                    )
                    time.sleep(backoff)
                    continue
                raise UpstreamRateLimitError(
                    f"{provider_name} rate limit reached. Please retry in a moment."
                )

            if resp.status_code in {500, 502, 503, 504} and attempt < retries:
                backoff = 0.5 * (2**attempt)
                logger.warning(
                    "%s returned HTTP %s on %s; retrying in %.1fs",
                    provider_name,
                    resp.status_code,
                    safe_url,
                    backoff,
                )
                time.sleep(backoff)
                continue

            if resp.status_code >= 400:
                logger.error(
                    "%s returned HTTP %s for %s params=%s",
                    provider_name,
                    resp.status_code,
                    safe_url,
                    safe_params,
                )
                raise ExternalServiceError(
                    f"{provider_name} service returned an error (HTTP {resp.status_code})."
                )

            return resp.json()
        except (UpstreamRateLimitError, ExternalServiceError):
            raise
        except requests.Timeout as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(0.4 * (2**attempt))
                continue
            logger.error("%s request timed out for %s", provider_name, safe_url)
            raise ExternalServiceError(
                f"{provider_name} request timed out after {req_timeout:.0f}s."
            ) from exc
        except requests.RequestException as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(0.4 * (2**attempt))
                continue
            logger.error("%s connection failure for %s: %s", provider_name, safe_url, type(exc).__name__)
            raise ExternalServiceError(
                f"Unable to reach {provider_name} service."
            ) from exc
        except ValueError as exc:
            logger.error("%s returned invalid JSON for %s", provider_name, safe_url)
            raise ExternalServiceError(
                f"{provider_name} returned malformed data."
            ) from exc

    raise ExternalServiceError(f"{provider_name} request failed.") from last_exc
