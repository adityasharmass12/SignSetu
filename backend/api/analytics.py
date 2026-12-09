"""
Analytics module for SignSetu API.
Computes aggregated statistics using pandas.
"""
import pandas as pd
from django.db.models import Count, Avg
from django.db.models.functions import TruncDate

from .models import Session, Prediction, Feedback, Sample


def compute_stats():
    """
    Compute aggregated statistics for the dashboard.
    Returns a dict with:
    - total_sessions
    - total_committed_letters
    - average_confidence
    - most_used_letters
    - per_letter_error_rate
    - feedback_count
    - sample_counts_per_label
    """
    # Total sessions
    total_sessions = Session.objects.count()

    # Total committed letters (predictions)
    total_committed_letters = Prediction.objects.count()

    # Average confidence
    avg_conf = Prediction.objects.aggregate(avg=Avg('confidence'))['avg']
    average_confidence = round(avg_conf, 4) if avg_conf is not None else 0.0

    # Most used letters (from predictions)
    most_used = (
        Prediction.objects
        .values('label')
        .annotate(count=Count('id'))
        .order_by('-count')
    )
    most_used_letters = list(most_used)

    # Per-letter error rate from feedback
    # For each predicted label, compute: feedback_count / total_predictions_for_that_label
    per_letter_error_rate = []
    for item in most_used_letters:
        label = item['label']
        total_for_label = item['count']
        feedback_count = Feedback.objects.filter(predicted_label=label).count()
        error_rate = feedback_count / total_for_label if total_for_label > 0 else 0.0
        per_letter_error_rate.append({
            'label': label,
            'total_predictions': total_for_label,
            'feedback_count': feedback_count,
            'error_rate': round(error_rate, 4)
        })

    # Feedback count
    feedback_count = Feedback.objects.count()

    # Sample counts per label
    sample_counts = (
        Sample.objects
        .values('label')
        .annotate(count=Count('id'))
        .order_by('label')
    )
    sample_counts_per_label = list(sample_counts)

    return {
        'total_sessions': total_sessions,
        'total_committed_letters': total_committed_letters,
        'average_confidence': average_confidence,
        'most_used_letters': most_used_letters,
        'per_letter_error_rate': per_letter_error_rate,
        'feedback_count': feedback_count,
        'sample_counts_per_label': sample_counts_per_label,
    }