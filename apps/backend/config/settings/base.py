"""Base Django settings for the Weather-Aware Truck Routing Platform."""

from pathlib import Path
import environ

BASE_DIR = Path(__file__).resolve().parent.parent.parent
MONOREPO_ROOT = BASE_DIR.parent.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    DJANGO_ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    CORS_ALLOWED_ORIGINS=(list, ["http://localhost:5173", "http://127.0.0.1:5173"]),
    CSRF_TRUSTED_ORIGINS=(list, ["http://localhost:5173", "http://127.0.0.1:5173"]),
    CACHE_TTL_SECONDS=(int, 900),
    CURRENT_WEATHER_CACHE_TTL_SECONDS=(int, 300),
    WEATHER_FORECAST_CACHE_TTL_SECONDS=(int, 900),
    GEOCODING_CACHE_TTL_SECONDS=(int, 3600),
    ROUTING_CACHE_TTL_SECONDS=(int, 900),
    REDIS_CONNECT_TIMEOUT_SECONDS=(float, 3.0),
    REDIS_SOCKET_TIMEOUT_SECONDS=(float, 3.0),
    EXTERNAL_API_TIMEOUT_SECONDS=(float, 12.0),
    EXTERNAL_API_MAX_RETRIES=(int, 2),
    API_THROTTLE_ANON=(str, "60/minute"),
    LOG_LEVEL=(str, "INFO"),
)

# Load .env from monorepo root if present (without overriding explicit OS env vars)
dotenv_path = MONOREPO_ROOT / ".env"
if dotenv_path.exists():
    environ.Env.read_env(str(dotenv_path))

SECRET_KEY = env(
    "DJANGO_SECRET_KEY",
    default="dev-only-insecure-secret-key-change-me-before-deploying",
)

DEBUG = env("DJANGO_DEBUG")
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "common",
    "routing",
    "weather",
    "risk_engine",
    "recommendations",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Database configuration: PostgreSQL via DATABASE_URL (SQLite only if explicitly omitted in dev/test)
if env("DATABASE_URL", default=""):
    DATABASES = {
        "default": env.db("DATABASE_URL"),
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# Cache configuration: Redis if REDIS_URL is provided, else in-process LocMemCache
REDIS_URL = env("REDIS_URL", default="").strip()
REDIS_CONNECT_TIMEOUT_SECONDS = env("REDIS_CONNECT_TIMEOUT_SECONDS")
REDIS_SOCKET_TIMEOUT_SECONDS = env("REDIS_SOCKET_TIMEOUT_SECONDS")
CACHE_TTL_SECONDS = env("CACHE_TTL_SECONDS")
CURRENT_WEATHER_CACHE_TTL_SECONDS = env("CURRENT_WEATHER_CACHE_TTL_SECONDS")
WEATHER_FORECAST_CACHE_TTL_SECONDS = env("WEATHER_FORECAST_CACHE_TTL_SECONDS")
GEOCODING_CACHE_TTL_SECONDS = env("GEOCODING_CACHE_TTL_SECONDS")
ROUTING_CACHE_TTL_SECONDS = env("ROUTING_CACHE_TTL_SECONDS")

if REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django_redis.cache.RedisCache",
            "LOCATION": REDIS_URL,
            "OPTIONS": {
                "CLIENT_CLASS": "django_redis.client.DefaultClient",
                "SOCKET_CONNECT_TIMEOUT": REDIS_CONNECT_TIMEOUT_SECONDS,
                "SOCKET_TIMEOUT": REDIS_SOCKET_TIMEOUT_SECONDS,
                "IGNORE_EXCEPTIONS": True,
                "CONNECTION_POOL_KWARGS": {
                    "retry_on_timeout": True,
                    "max_connections": 20,
                },
            },
            "KEY_PREFIX": "routeguard",
            "TIMEOUT": CACHE_TTL_SECONDS,
        }
    }
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "truck-routing-cache",
            "TIMEOUT": CACHE_TTL_SECONDS,
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS & CSRF
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS")
CORS_ALLOW_ALL_ORIGINS = False
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS")

# DRF Configuration
REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
    ],
    "DEFAULT_THROTTLE_CLASSES": [
        "common.throttling.ResilientAnonRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("API_THROTTLE_ANON"),
    },
    "EXCEPTION_HANDLER": "common.exceptions.custom_exception_handler",
}

# External Provider Settings (Backend-only; never exposed to clients)
ROUTING_PROVIDER = env("ROUTING_PROVIDER", default="osrm")
OSRM_BASE_URL = env("OSRM_BASE_URL", default="https://router.project-osrm.org")
ORS_API_KEY = env("ORS_API_KEY", default="")
MAPBOX_ACCESS_TOKEN = env("MAPBOX_ACCESS_TOKEN", default="")

GEOCODING_PROVIDER = env("GEOCODING_PROVIDER", default="photon")
PHOTON_BASE_URL = env("PHOTON_BASE_URL", default="https://photon.komoot.io")
NOMINATIM_BASE_URL = env("NOMINATIM_BASE_URL", default="https://nominatim.openstreetmap.org")
NOMINATIM_USER_AGENT = env(
    "NOMINATIM_USER_AGENT",
    default="SpotterWeatherTruckRouting/1.0",
)

WEATHER_PROVIDER = env("WEATHER_PROVIDER", default="open_meteo")
OPEN_METEO_BASE_URL = env("OPEN_METEO_BASE_URL", default="https://api.open-meteo.com")

EXTERNAL_API_TIMEOUT_SECONDS = env("EXTERNAL_API_TIMEOUT_SECONDS")
EXTERNAL_API_MAX_RETRIES = env("EXTERNAL_API_MAX_RETRIES")

# Security Headers
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
REFERRER_POLICY = "strict-origin-when-cross-origin"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "structured": {
            "format": "[%(asctime)s] %(levelname)s %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "structured",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": env("LOG_LEVEL"),
    },
}
