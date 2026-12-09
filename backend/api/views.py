"""
Views for SignSetu API.
"""
import csv
import hmac
import math
from django.conf import settings
from django.db import transaction
from django.http import HttpResponse
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Session, Prediction, Feedback, Sample, SequenceSample
from .serializers import (
    SessionSerializer,
    PredictionSerializer,
    FeedbackSerializer,
    SampleSerializer,
    BulkSampleSerializer,
    SequenceSampleSerializer,
)


def _check_write_token(request):
    write_token = getattr(settings, 'WRITE_TOKEN', None)
    if write_token:
        provided = request.headers.get('X-Write-Token') or request.headers.get('Authorization') or ''
        if provided.startswith('Bearer '):
            provided = provided[len('Bearer '):]
        return hmac.compare_digest(provided, write_token)
    # Leave public writes disabled in production (DEBUG=False) unless WRITE_TOKEN is provided.
    return bool(getattr(settings, 'DEBUG', False))


def _check_export_token(request):
    debug = getattr(settings, 'DEBUG', False)
    if debug:
        return True
    export_token = getattr(settings, 'EXPORT_TOKEN', None)
    if export_token:
        provided = request.headers.get('X-Export-Token') or ''
        return hmac.compare_digest(provided, export_token)
    return False


@api_view(['GET'])
def health_check(request):
    return Response({"status": "ok"}, status=status.HTTP_200_OK)


@api_view(['POST'])
def create_session(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    session = Session.objects.create()
    serializer = SessionSerializer(session)
    return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def log_prediction(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    serializer = PredictionSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
def submit_feedback(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    serializer = FeedbackSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


def _validate_features(features):
    expected = getattr(settings, 'EXPECTED_FEATURE_COUNT', 131)

    if not isinstance(features, list):
        return False, 'Features must be a list of floats.'

    if len(features) != expected:
        return False, f'Expected {expected} features, got {len(features)}.'

    for i, v in enumerate(features):
        if not isinstance(v, (int, float)):
            return False, f'Feature at index {i} is not a number.'

    return True, None


@api_view(['POST'])
def collect_sample(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)

    expected_count = getattr(settings, 'EXPECTED_FEATURE_COUNT', 131)

    # Handle both single sample and bulk
    if isinstance(request.data, list):
        if len(request.data) > 500:
            return Response(
                {'error': 'Bulk upload limit is 500 samples per request.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            with transaction.atomic():
                samples = []
                for idx, sample_data in enumerate(request.data):
                    features = sample_data.get('features', [])
                    valid, err = _validate_features(features)
                    if not valid:
                        return Response(
                            {'error': f'Sample {idx}: {err}'},
                            status=status.HTTP_400_BAD_REQUEST
                        )
                    samples.append(Sample(
                        label=sample_data.get('label', ''),
                        session_name=sample_data.get('session_name', 'default_session'),
                        n_hands=sample_data.get('n_hands', 0),
                        features=features,
                        source=sample_data.get('source', 'browser_collect'),
                    ))
                Sample.objects.bulk_create(samples)
                return Response(
                    {'created': len(samples)},
                    status=status.HTTP_201_CREATED
                )
        except Exception as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_400_BAD_REQUEST
            )

    # Single sample
    valid, err = _validate_features(request.data.get('features', []))
    if not valid:
        return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)

    serializer = SampleSerializer(data=request.data, context={'expected_count': expected_count})
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
def export_samples(request):
    if not _check_export_token(request):
        return Response({'error': 'Export not allowed without debug mode or valid EXPORT_TOKEN.'}, status=status.HTTP_403_FORBIDDEN)

    expected_count = getattr(settings, 'EXPECTED_FEATURE_COUNT', 131)
    samples = Sample.objects.all().values(
        'label', 'session_name', 'n_hands', 'features'
    )

    response = HttpResponse(content_type='text/csv')
    response['Content-Disposition'] = 'attachment; filename="samples_export.csv"'

    writer = csv.writer(response)
    header = ['label', 'session_id', 'n_hands'] + [f'f{i}' for i in range(expected_count)]
    writer.writerow(header)

    for s in samples:
        features = s['features']
        if isinstance(features, list) and len(features) == expected_count:
            row = [s['label'], s['session_name'], s['n_hands']] + features
            writer.writerow(row)

    return response


@api_view(['DELETE'])
def delete_last_samples(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)

    try:
        limit = max(0, min(500, int(request.query_params.get('limit', 50))))
    except ValueError:
        limit = 50

    if limit == 0:
        return Response({'deleted': 0}, status=status.HTTP_200_OK)

    qs = Sample.objects.all()
    session_name = request.query_params.get('session_name')
    if session_name:
        qs = qs.filter(session_name=session_name)

    ids = list(
        qs.order_by('-created_at', '-id')
        .values_list('id', flat=True)[:limit]
    )
    if not ids:
        return Response({'deleted': 0}, status=status.HTTP_200_OK)

    deleted_count, _ = Sample.objects.filter(id__in=ids).delete()

    return Response(
        {'deleted': deleted_count},
        status=status.HTTP_200_OK
    )


def _validate_sequence_payload(item):
    expected_frames = getattr(settings, 'EXPECTED_SEQUENCE_FRAMES', 30)
    expected_dim = getattr(settings, 'EXPECTED_SEQUENCE_DIM', 135)

    word = item.get('word')
    session_name = item.get('session_name')
    if not isinstance(word, str) or not word.strip():
        return False, 'Missing or empty word.'
    if not isinstance(session_name, str) or not session_name.strip():
        return False, 'Missing or empty session_name.'

    n_frames = item.get('n_frames')
    frame_dim = item.get('frame_dim')
    if isinstance(n_frames, bool) or n_frames != expected_frames:
        return False, f'Expected n_frames={expected_frames}, got {n_frames}.'
    if isinstance(frame_dim, bool) or frame_dim != expected_dim:
        return False, f'Expected frame_dim={expected_dim}, got {frame_dim}.'

    frames = item.get('frames')
    if not isinstance(frames, list) or len(frames) != expected_frames:
        return False, f'Expected {expected_frames} frames.'

    for t, frame in enumerate(frames):
        if not isinstance(frame, list) or len(frame) != expected_dim:
            return False, f'Frame {t}: expected {expected_dim} floats.'
        for j, v in enumerate(frame):
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                return False, f'Frame {t}, index {j}: value must be a finite float.'

    return True, None


@api_view(['POST'])
def collect_sequence(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)

    if isinstance(request.data, list):
        if len(request.data) > 100:
            return Response(
                {'error': 'Bulk upload limit is 100 sequence takes per request.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        with transaction.atomic():
            objs = []
            for idx, item in enumerate(request.data):
                if not isinstance(item, dict):
                    return Response(
                        {'error': f'Take {idx}: expected JSON object.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                valid, err = _validate_sequence_payload(item)
                if not valid:
                    return Response(
                        {'error': f'Take {idx}: {err}'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                objs.append(SequenceSample(
                    word=item['word'].strip(),
                    session_name=item['session_name'].strip(),
                    n_frames=item['n_frames'],
                    frame_dim=item['frame_dim'],
                    frames=item['frames'],
                ))
            SequenceSample.objects.bulk_create(objs)
            return Response({'created': len(objs)}, status=status.HTTP_201_CREATED)

    if not isinstance(request.data, dict):
        return Response({'error': 'Expected JSON object or list.'}, status=status.HTTP_400_BAD_REQUEST)

    valid, err = _validate_sequence_payload(request.data)
    if not valid:
        return Response({'error': err}, status=status.HTTP_400_BAD_REQUEST)

    serializer = SequenceSampleSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
def export_sequences(request):
    if not _check_export_token(request):
        return Response({'error': 'Export not allowed without debug mode or valid EXPORT_TOKEN.'}, status=status.HTTP_403_FORBIDDEN)

    expected_frames = getattr(settings, 'EXPECTED_SEQUENCE_FRAMES', 30)
    expected_dim = getattr(settings, 'EXPECTED_SEQUENCE_DIM', 135)
    total_cols = expected_frames * expected_dim

    takes = SequenceSample.objects.all().order_by('created_at', 'id').values(
        'word', 'session_name', 'n_frames', 'frame_dim', 'frames'
    )

    response = HttpResponse(content_type='text/csv')
    response['Content-Disposition'] = 'attachment; filename="sequences_export.csv"'

    writer = csv.writer(response)
    header = ['word', 'session_id', 'n_frames'] + [f'f{i}' for i in range(total_cols)]
    writer.writerow(header)

    for take in takes:
        frames = take['frames']
        if (
            take['n_frames'] == expected_frames
            and take['frame_dim'] == expected_dim
            and isinstance(frames, list)
            and len(frames) == expected_frames
        ):
            flat = []
            for f in frames:
                flat.extend(f)
            if len(flat) == total_cols:
                writer.writerow([take['word'], take['session_name'], take['n_frames']] + flat)

    return response


@api_view(['DELETE'])
def delete_last_sequences(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)

    try:
        limit = max(0, min(100, int(request.query_params.get('limit', 1))))
    except ValueError:
        limit = 1

    if limit == 0:
        return Response({'deleted': 0}, status=status.HTTP_200_OK)

    qs = SequenceSample.objects.all()
    session_name = request.query_params.get('session_name')
    if session_name:
        qs = qs.filter(session_name=session_name)

    ids = list(
        qs.order_by('-created_at', '-id')
        .values_list('id', flat=True)[:limit]
    )
    if not ids:
        return Response({'deleted': 0}, status=status.HTTP_200_OK)

    deleted_count, _ = SequenceSample.objects.filter(id__in=ids).delete()
    return Response({'deleted': deleted_count}, status=status.HTTP_200_OK)


@api_view(['GET'])
def get_stats(request):
    from api.analytics import compute_stats
    stats = compute_stats()
    return Response(stats)
