"""
Models for SignSetu API.
"""
import uuid
from django.db import models
from django.conf import settings


class Session(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Session {self.id}"


class Prediction(models.Model):
    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name='predictions')
    label = models.CharField(max_length=10)
    confidence = models.FloatField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Prediction {self.label} ({self.confidence:.2f})"


class Feedback(models.Model):
    prediction = models.ForeignKey(
        Prediction,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='feedback'
    )
    predicted_label = models.CharField(max_length=10)
    correct_label = models.CharField(max_length=10)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Feedback: {self.predicted_label} -> {self.correct_label}"


class Sample(models.Model):
    SOURCE_CHOICES = [
        ('browser_collect', 'Browser Collection'),
        ('other', 'Other'),
    ]

    label = models.CharField(max_length=10)
    session_name = models.CharField(max_length=100)
    n_hands = models.PositiveIntegerField()
    features = models.JSONField()
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default='browser_collect')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Sample {self.label} ({self.n_hands} hands)"

    def clean(self):
        import math
        from django.core.exceptions import ValidationError
        features = self.features
        expected = getattr(settings, 'EXPECTED_FEATURE_COUNT', 131)

        if not isinstance(features, list):
            raise ValidationError({'features': 'Features must be a list of floats.'})

        if len(features) != expected:
            raise ValidationError({
                'features': f'Expected {expected} features, got {len(features)}.'
            })

        for i, v in enumerate(features):
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise ValidationError({
                    'features': f'Feature at index {i} must be a finite number.'
                })

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)


class SequenceSample(models.Model):
    word = models.CharField(max_length=50)
    session_name = models.CharField(max_length=100)
    n_frames = models.PositiveIntegerField()
    frame_dim = models.PositiveIntegerField()
    frames = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"SequenceSample {self.word} ({self.n_frames}x{self.frame_dim})"

    def clean(self):
        import math
        from django.core.exceptions import ValidationError

        expected_frames = getattr(settings, 'EXPECTED_SEQUENCE_FRAMES', 30)
        expected_dim = getattr(settings, 'EXPECTED_SEQUENCE_DIM', 135)

        if self.n_frames != expected_frames:
            raise ValidationError({
                'n_frames': f'Expected n_frames={expected_frames}, got {self.n_frames}.'
            })
        if self.frame_dim != expected_dim:
            raise ValidationError({
                'frame_dim': f'Expected frame_dim={expected_dim}, got {self.frame_dim}.'
            })
        if not isinstance(self.frames, list) or len(self.frames) != expected_frames:
            raise ValidationError({
                'frames': f'Expected {expected_frames} frames, got {len(self.frames) if isinstance(self.frames, list) else type(self.frames).__name__}.'
            })
        for t, frame in enumerate(self.frames):
            if not isinstance(frame, list) or len(frame) != expected_dim:
                raise ValidationError({
                    'frames': f'Frame {t}: expected {expected_dim} floats.'
                })
            for j, v in enumerate(frame):
                if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                    raise ValidationError({
                        'frames': f'Frame {t}, index {j}: value must be a finite number.'
                    })

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)