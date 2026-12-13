"""WSGI config for the Weather-Aware Truck Routing Platform."""

import os
from django.core.wsgi import get_wsgi_application

env = os.environ.get("DJANGO_ENV", "production").lower()
default_settings = "config.settings.prod" if env == "production" else "config.settings.dev"
os.environ.setdefault("DJANGO_SETTINGS_MODULE", default_settings)

application = get_wsgi_application()
