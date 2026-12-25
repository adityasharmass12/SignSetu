"""
Serializers for SignSetu API.
"""
import math
import re
from django.conf import settings
from rest_framework import serializers
from .models import Session, Prediction, Feedback, Sample, SequenceSample

ALLOWED_LETTER_LABELS = frozenset({
    *(chr(code) for code in range(ord('A'), ord('Z') + 1)),
    'NONE',
})
ALLOWED_WORD_LABELS = frozenset({
    'hello', 'yes', 'no', 'help', 'water', 'food', 'good', 'please', 'idle',
})
ALLOWED_SOURCES = frozenset(choice[0] for choice in Sample.SOURCE_CHOICES)
SESSION_NAME_RE = re.compile(r'^[A-Za-z0-9_.-]{1,100}$')


def _validate_letter_label(value: str) -> str:
    cleaned = str(value).strip().upper()
    if cleaned not in ALLOWED_LETTER_LABELS:
        raise serializers.ValidationError('Label must be a supported letter (A-Z) or NONE.')
    return cleaned


def _validate_session_name(value: str) -> str:
    cleaned = str(value).strip()
    if not SESSION_NAME_RE.fullmatch(cleaned):
        raise serializers.ValidationError(
            'Session name must be 1-100 characters of letters, digits, _, -, or .'
        )
    return cleaned


class SessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Session
        fields = ['id', 'created_at']
        read_only_fields = ['id', 'created_at']


class PredictionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Prediction
        fields = ['id', 'session', 'label', 'confidence', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_session(self, value):
        if not Session.objects.filter(pk=value.pk).exists():
            raise serializers.ValidationError('Session does not exist.')
        return value

    def validate_label(self, value):
        return _validate_letter_label(value)

    def validate_confidence(self, value):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise serializers.ValidationError('Confidence must be a finite float.')
        if value < 0.0 or value > 1.0:
            raise serializers.ValidationError('Confidence must be between 0.0 and 1.0.')
        return float(value)


class FeedbackSerializer(serializers.ModelSerializer):
    class Meta:
        model = Feedback
        fields = ['id', 'prediction', 'predicted_label', 'correct_label', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_prediction(self, value):
        if value is not None and not Prediction.objects.filter(pk=value.pk).exists():
            raise serializers.ValidationError('Prediction does not exist.')
        return value

    def validate_predicted_label(self, value):
        return _validate_letter_label(value)

    def validate_correct_label(self, value):
        return _validate_letter_label(value)


class SampleSerializer(serializers.ModelSerializer):
    source = serializers.ChoiceField(
        choices=list(ALLOWED_SOURCES),
        default='browser_collect',
        required=False,
    )

    class Meta:
        model = Sample
        fields = ['id', 'label', 'session_name', 'n_hands', 'features', 'source', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_label(self, value):
        return _validate_letter_label(value)

    def validate_session_name(self, value):
        return _validate_session_name(value)

    def validate_n_hands(self, value):
        if isinstance(value, bool) or not isinstance(value, int) or value < 0 or value > 2:
            raise serializers.ValidationError('n_hands must be an integer 0, 1, or 2.')
        return value

    def validate_features(self, value):
        expected = self.context.get(
            'expected_count',
            getattr(settings, 'EXPECTED_FEATURE_COUNT', 131),
        )
        if not isinstance(value, list):
            raise serializers.ValidationError('Features must be a list of floats.')
        if len(value) != expected:
            raise serializers.ValidationError(f'Expected {expected} features, got {len(value)}.')
        for i, v in enumerate(value):
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise serializers.ValidationError(f'Feature at index {i} must be a finite float.')
        return [float(v) for v in value]


class SequenceSampleSerializer(serializers.ModelSerializer):
    class Meta:
        model = SequenceSample
        fields = ['id', 'word', 'session_name', 'n_frames', 'frame_dim', 'frames', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_word(self, value):
        cleaned = str(value).strip().lower()
        if cleaned not in ALLOWED_WORD_LABELS:
            raise serializers.ValidationError('Word is not in the supported vocabulary.')
        return cleaned

    def validate_session_name(self, value):
        return _validate_session_name(value)

    def validate_n_frames(self, value):
        expected_frames = getattr(settings, 'EXPECTED_SEQUENCE_FRAMES', 30)
        if isinstance(value, bool) or value != expected_frames:
            raise serializers.ValidationError(f'Expected n_frames={expected_frames}.')
        return value

    def validate_frame_dim(self, value):
        expected_dim = getattr(settings, 'EXPECTED_SEQUENCE_DIM', 135)
        if isinstance(value, bool) or value != expected_dim:
            raise serializers.ValidationError(f'Expected frame_dim={expected_dim}.')
        return value

    def validate_frames(self, value):
        expected_frames = getattr(settings, 'EXPECTED_SEQUENCE_FRAMES', 30)
        expected_dim = getattr(settings, 'EXPECTED_SEQUENCE_DIM', 135)
        if not isinstance(value, list) or len(value) != expected_frames:
            raise serializers.ValidationError(f'Expected {expected_frames} frames.')
        cleaned_frames = []
        for t, frame in enumerate(value):
            if not isinstance(frame, list) or len(frame) != expected_dim:
                raise serializers.ValidationError(f'Frame {t}: expected {expected_dim} floats.')
            cleaned_row = []
            for j, v in enumerate(frame):
                if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                    raise serializers.ValidationError(
                        f'Frame {t}, index {j}: value must be a finite float.'
                    )
                cleaned_row.append(float(v))
            cleaned_frames.append(cleaned_row)
        return cleaned_frames


class StatsSerializer(serializers.Serializer):
    total_sessions = serializers.IntegerField()
    total_committed_letters = serializers.IntegerField()
    average_confidence = serializers.FloatField()
    most_used_letters = serializers.ListField(child=serializers.DictField())
    per_letter_error_rate = serializers.ListField(child=serializers.DictField())
    feedback_count = serializers.IntegerField()
    sample_counts_per_label = serializers.ListField(child=serializers.DictField())