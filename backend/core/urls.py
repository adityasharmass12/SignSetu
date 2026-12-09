"""
URL configuration for SignSetu project.
"""
from django.urls import path, include

urlpatterns = [
    path('api/', include('api.urls')),
]