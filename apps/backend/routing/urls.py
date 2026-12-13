from django.urls import path

from routing.views import location_search_view, route_analyze_view, route_detail_view

urlpatterns = [
    path("locations/search/", location_search_view, name="location-search"),
    path("routes/analyze/", route_analyze_view, name="route-analyze"),
    path("routes/<str:route_id>/", route_detail_view, name="route-detail"),
]
