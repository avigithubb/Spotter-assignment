"""Root URL configuration for the Weather-Aware Truck Routing API."""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("common.urls")),
    path("api/", include("routing.urls")),
    path("api/", include("weather.urls")),
]
