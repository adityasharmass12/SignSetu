"""
URL configuration for SignSetu API.
"""
from django.urls import path
from . import views

urlpatterns = [
    path('health/', views.health_check, name='health_check'),
    path('sessions/', views.create_session, name='create_session'),
    path('predictions/', views.log_prediction, name='log_prediction'),
    path('feedback/', views.submit_feedback, name='submit_feedback'),
    path('samples/', views.collect_sample, name='collect_sample'),
    path('samples/export/', views.export_samples, name='export_samples'),
    path('samples/delete-last/', views.delete_last_samples, name='delete_last_samples'),
    path('sequences/', views.collect_sequence, name='collect_sequence'),
    path('sequences/export/', views.export_sequences, name='export_sequences'),
    path('sequences/delete-last/', views.delete_last_sequences, name='delete_last_sequences'),
    path('stats/', views.get_stats, name='get_stats'),
]