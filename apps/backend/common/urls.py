from django.urls import path

from common.views import health_view, redis_health_view

urlpatterns = [
    path("health/", health_view, name="health"),
    path("health/redis/", redis_health_view, name="redis-health"),
]
