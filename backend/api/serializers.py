"""
Serializers for SignSetu API.
"""
from rest_framework import serializers
from .models import Session, Prediction, Feedback, Sample, SequenceSample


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


class FeedbackSerializer(serializers.ModelSerializer):
    class Meta:
        model = Feedback
        fields = ['id', 'prediction', 'predicted_label', 'correct_label', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_prediction(self, value):
        if value is not None and not Prediction.objects.filter(pk=value.pk).exists():
            raise serializers.ValidationError('Prediction does not exist.')
        return value


class SampleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Sample
        fields = ['id', 'label', 'session_name', 'n_hands', 'features', 'source', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate_features(self, value):
        expected = self.context.get('expected_count', 131)
        if not isinstance(value, list):
            raise serializers.ValidationError('Features must be a list of floats.')
        if len(value) != expected:
            raise serializers.ValidationError(f'Expected {expected} features, got {len(value)}.')
        for i, v in enumerate(value):
            if not isinstance(v, (int, float)):
                raise serializers.ValidationError(f'Feature at index {i} is not a number.')
        return value


class BulkSampleSerializer(serializers.Serializer):
    samples = SampleSerializer(many=True)

    def create(self, validated_data):
        samples_data = validated_data['samples']
        samples = []
        for sample_data in samples_data:
            samples.append(Sample.objects.create(**sample_data))
        return samples


class SequenceSampleSerializer(serializers.ModelSerializer):
    class Meta:
        model = SequenceSample
        fields = ['id', 'word', 'session_name', 'n_frames', 'frame_dim', 'frames', 'created_at']
        read_only_fields = ['id', 'created_at']


class StatsSerializer(serializers.Serializer):
    total_sessions = serializers.IntegerField()
    total_committed_letters = serializers.IntegerField()
    average_confidence = serializers.FloatField()
    most_used_letters = serializers.ListField(child=serializers.DictField())
    per_letter_error_rate = serializers.ListField(child=serializers.DictField())
    feedback_count = serializers.IntegerField()
    sample_counts_per_label = serializers.ListField(child=serializers.DictField())