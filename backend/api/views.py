"""
Views for SignSetu API.
"""
import csv
import hmac
from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.http import HttpResponse
from rest_framework import status
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response

from .models import Session, Prediction, Feedback, Sample, SequenceSample
from .serializers import (
    SESSION_NAME_RE,
    SessionSerializer,
    PredictionSerializer,
    FeedbackSerializer,
    SampleSerializer,
    SequenceSampleSerializer,
)
from .throttles import WriteAnonRateThrottle, WriteTokenRateThrottle


def _safe_compare_token(provided, expected):
    if not expected or not isinstance(provided, str) or not provided:
        return False
    try:
        return hmac.compare_digest(
            provided.encode('utf-8'),
            str(expected).encode('utf-8'),
        )
    except UnicodeEncodeError:
        return False


def _check_write_token(request):
    write_token = getattr(settings, 'WRITE_TOKEN', None)
    if write_token:
        provided = request.headers.get('X-Write-Token') or request.headers.get('Authorization') or ''
        if isinstance(provided, str) and provided.startswith('Bearer '):
            provided = provided[len('Bearer '):]
        return _safe_compare_token(provided, write_token)
    # Leave public writes disabled in production (DEBUG=False) unless WRITE_TOKEN is provided.
    return bool(getattr(settings, 'DEBUG', False))


def _check_export_token(request):
    debug = getattr(settings, 'DEBUG', False)
    if debug:
        return True
    export_token = getattr(settings, 'EXPORT_TOKEN', None)
    if export_token:
        provided = request.headers.get('X-Export-Token') or ''
        return _safe_compare_token(provided, export_token)
    return False


def _body_too_large_response(request):
    max_bytes = getattr(settings, 'MAX_API_BODY_BYTES', 5 * 1024 * 1024)
    try:
        content_len = request.META.get('CONTENT_LENGTH')
        if content_len and int(content_len) > max_bytes:
            return Response(
                {'error': f'Request body exceeds {max_bytes} bytes.'},
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
    except (TypeError, ValueError):
        pass
    try:
        if len(request.body) > max_bytes:
            return Response(
                {'error': f'Request body exceeds {max_bytes} bytes.'},
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
    except RequestDataTooBig:
        return Response(
            {'error': f'Request body exceeds {max_bytes} bytes.'},
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
    return None


def _csv_safe(value):
    if isinstance(value, str) and value[:1] in ('=', '+', '-', '@', '\t', '\r'):
        return "'" + value
    return value


def _first_serializer_error(errors):
    for field, msgs in errors.items():
        if isinstance(msgs, list) and msgs:
            return f'{field}: {msgs[0]}'
        return f'{field}: {msgs}'
    return 'Invalid payload.'


@api_view(['GET'])
def health_check(request):
    return Response({"status": "ok"}, status=status.HTTP_200_OK)


@api_view(['POST'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
def create_session(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    too_large = _body_too_large_response(request)
    if too_large is not None:
        return too_large
    session = Session.objects.create()
    serializer = SessionSerializer(session)
    return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
def log_prediction(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    too_large = _body_too_large_response(request)
    if too_large is not None:
        return too_large
    if not isinstance(request.data, dict):
        return Response({'error': 'Expected JSON object.'}, status=status.HTTP_400_BAD_REQUEST)
    serializer = PredictionSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
def submit_feedback(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    too_large = _body_too_large_response(request)
    if too_large is not None:
        return too_large
    if not isinstance(request.data, dict):
        return Response({'error': 'Expected JSON object.'}, status=status.HTTP_400_BAD_REQUEST)
    serializer = FeedbackSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
def collect_sample(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    too_large = _body_too_large_response(request)
    if too_large is not None:
        return too_large

    expected_count = getattr(settings, 'EXPECTED_FEATURE_COUNT', 131)

    # Bulk sample creation via strict SampleSerializer allowlist inside transaction
    if isinstance(request.data, list):
        if len(request.data) > 500:
            return Response(
                {'error': 'Bulk upload limit is 500 samples per request.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        samples = []
        for idx, sample_data in enumerate(request.data):
            if not isinstance(sample_data, dict):
                return Response(
                    {'error': f'Sample {idx}: expected JSON object.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            serializer = SampleSerializer(
                data=sample_data,
                context={'expected_count': expected_count},
            )
            if not serializer.is_valid():
                return Response(
                    {'error': f'Sample {idx}: {_first_serializer_error(serializer.errors)}'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            samples.append(Sample(**serializer.validated_data))

        with transaction.atomic():
            Sample.objects.bulk_create(samples)
        return Response({'created': len(samples)}, status=status.HTTP_201_CREATED)

    if not isinstance(request.data, dict):
        return Response({'error': 'Expected JSON object or list.'}, status=status.HTTP_400_BAD_REQUEST)

    serializer = SampleSerializer(data=request.data, context={'expected_count': expected_count})
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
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
            row = [_csv_safe(s['label']), _csv_safe(s['session_name']), s['n_hands']] + features
            writer.writerow(row)

    return response


@api_view(['DELETE'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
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
    if session_name is not None:
        cleaned_session = session_name.strip()
        if cleaned_session and not SESSION_NAME_RE.fullmatch(cleaned_session):
            return Response({'error': 'Invalid session_name format.'}, status=status.HTTP_400_BAD_REQUEST)
        if cleaned_session:
            qs = qs.filter(session_name=cleaned_session)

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


@api_view(['POST'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
def collect_sequence(request):
    if not _check_write_token(request):
        return Response({"error": "Unauthorized write token."}, status=status.HTTP_401_UNAUTHORIZED)
    too_large = _body_too_large_response(request)
    if too_large is not None:
        return too_large

    if isinstance(request.data, list):
        if len(request.data) > 100:
            return Response(
                {'error': 'Bulk upload limit is 100 sequence takes per request.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        objs = []
        for idx, item in enumerate(request.data):
            if not isinstance(item, dict):
                return Response(
                    {'error': f'Take {idx}: expected JSON object.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            serializer = SequenceSampleSerializer(data=item)
            if not serializer.is_valid():
                return Response(
                    {'error': f'Take {idx}: {_first_serializer_error(serializer.errors)}'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            objs.append(SequenceSample(**serializer.validated_data))

        with transaction.atomic():
            SequenceSample.objects.bulk_create(objs)
        return Response({'created': len(objs)}, status=status.HTTP_201_CREATED)

    if not isinstance(request.data, dict):
        return Response({'error': 'Expected JSON object or list.'}, status=status.HTTP_400_BAD_REQUEST)

    serializer = SequenceSampleSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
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
                writer.writerow([_csv_safe(take['word']), _csv_safe(take['session_name']), take['n_frames']] + flat)

    return response


@api_view(['DELETE'])
@throttle_classes([WriteAnonRateThrottle, WriteTokenRateThrottle])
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
    if session_name is not None:
        cleaned_session = session_name.strip()
        if cleaned_session and not SESSION_NAME_RE.fullmatch(cleaned_session):
            return Response({'error': 'Invalid session_name format.'}, status=status.HTTP_400_BAD_REQUEST)
        if cleaned_session:
            qs = qs.filter(session_name=cleaned_session)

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
