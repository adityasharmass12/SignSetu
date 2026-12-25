"""
Tests for SignSetu API.
"""
from django.conf import settings
from django.core.cache import cache
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from .models import Session, Prediction, Feedback, Sample, SequenceSample


class SignSetuApiTests(APITestCase):

    def setUp(self):
        cache.clear()
        self.expected_features = [0.1] * 131
        settings.DEBUG = True
        settings.WRITE_TOKEN = None
        settings.EXPORT_TOKEN = None

    def tearDown(self):
        cache.clear()

    def test_health_check(self):
        url = reverse('health_check')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"status": "ok"})

    def test_create_session(self):
        url = reverse('create_session')
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn('id', response.data)

    def test_log_prediction(self):
        session = Session.objects.create()
        url = reverse('log_prediction')
        data = {
            'session': session.id,
            'label': 'A',
            'confidence': 0.95
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Prediction.objects.count(), 1)
        self.assertEqual(Prediction.objects.first().label, 'A')

    def test_submit_feedback(self):
        session = Session.objects.create()
        prediction = Prediction.objects.create(session=session, label='A', confidence=0.90)
        url = reverse('submit_feedback')
        data = {
            'prediction': prediction.id,
            'predicted_label': 'A',
            'correct_label': 'B'
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Feedback.objects.count(), 1)
        self.assertEqual(Feedback.objects.first().correct_label, 'B')

    def test_collect_sample_valid(self):
        url = reverse('collect_sample')
        data = {
            'label': 'A',
            'session_name': 'test_session',
            'n_hands': 1,
            'features': self.expected_features,
            'source': 'browser_collect'
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Sample.objects.count(), 1)

    def test_collect_sample_invalid_length(self):
        url = reverse('collect_sample')
        data = {
            'label': 'A',
            'session_name': 'test_session',
            'n_hands': 1,
            'features': [0.1, 0.2],  # Wrong length
            'source': 'browser_collect'
        }
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_collect_sample_bulk(self):
        url = reverse('collect_sample')
        data = [
            {
                'label': 'A',
                'session_name': 'bulk_1',
                'n_hands': 1,
                'features': self.expected_features,
            },
            {
                'label': 'B',
                'session_name': 'bulk_1',
                'n_hands': 2,
                'features': self.expected_features,
            }
        ]
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Sample.objects.count(), 2)

    def test_collect_sample_bulk_atomic_failure(self):
        url = reverse('collect_sample')
        data = [
            {
                'label': 'A',
                'session_name': 'bulk_fail',
                'n_hands': 1,
                'features': self.expected_features,
            },
            {
                'label': 'B',
                'session_name': 'bulk_fail',
                'n_hands': 1,
                'features': [0.1, 0.2],  # Invalid length at index 1
            }
        ]
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Sample 1', response.data['error'])
        # Atomic rollback: none should be saved
        self.assertEqual(Sample.objects.count(), 0)

    def test_collect_sample_bulk_exceed_limit(self):
        url = reverse('collect_sample')
        data = [
            {
                'label': 'A',
                'session_name': 'bulk_limit',
                'n_hands': 1,
                'features': self.expected_features,
            }
        ] * 501
        response = self.client.post(url, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('500', response.data['error'])

    def test_export_samples_csv(self):
        Sample.objects.create(
            label='A',
            session_name='test_session_name',
            n_hands=1,
            features=self.expected_features
        )
        url = reverse('export_samples')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response['Content-Type'].startswith('text/csv'))

        content = response.content.decode('utf-8')
        lines = content.splitlines()
        self.assertGreaterEqual(len(lines), 2)
        # Check header
        header = lines[0].split(',')
        self.assertEqual(header[0], 'label')
        self.assertEqual(header[1], 'session_id')
        self.assertEqual(header[2], 'n_hands')
        self.assertEqual(header[3], 'f0')
        self.assertEqual(header[133], 'f130')  # label, session_id, n_hands + 131 features = 134 columns

        # Check row
        row = lines[1].split(',')
        self.assertEqual(row[0], 'A')
        self.assertEqual(row[1], 'test_session_name')
        self.assertEqual(row[2], '1')
        self.assertEqual(float(row[3]), 0.1)

    def test_export_token_enforcement(self):
        settings.DEBUG = False
        settings.EXPORT_TOKEN = 'secret-token-123'
        url = reverse('export_samples')

        # Without token -> 403
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        # With correct token -> 200
        response = self.client.get(url, HTTP_X_EXPORT_TOKEN='secret-token-123')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_write_token_enforcement(self):
        settings.WRITE_TOKEN = 'write-token-456'
        url = reverse('create_session')

        # Without token -> 401
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        # With correct token -> 201
        response = self.client.post(url, HTTP_X_WRITE_TOKEN='write-token-456')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_public_writes_disabled_when_debug_false_and_no_token(self):
        settings.DEBUG = False
        settings.WRITE_TOKEN = None
        url = reverse('create_session')
        response = self.client.post(url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_get_stats_empty(self):
        url = reverse('get_stats')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total_sessions'], 0)
        self.assertEqual(response.data['total_committed_letters'], 0)
        self.assertEqual(response.data['average_confidence'], 0.0)

    def test_get_stats_filled(self):
        session = Session.objects.create()
        pred = Prediction.objects.create(session=session, label='A', confidence=0.92)
        Feedback.objects.create(prediction=pred, predicted_label='A', correct_label='B')
        Sample.objects.create(label='A', session_name='s1', n_hands=1, features=self.expected_features)

        url = reverse('get_stats')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['total_sessions'], 1)
        self.assertEqual(response.data['total_committed_letters'], 1)
        self.assertEqual(response.data['average_confidence'], 0.92)
        self.assertEqual(response.data['feedback_count'], 1)

    def test_delete_last_samples_for_session(self):
        Sample.objects.bulk_create([
            Sample(
                label='A',
                session_name='session_target',
                n_hands=1,
                features=self.expected_features,
            )
            for _ in range(60)
        ])
        Sample.objects.bulk_create([
            Sample(
                label='B',
                session_name='session_other',
                n_hands=2,
                features=self.expected_features,
            )
            for _ in range(5)
        ])

        url = reverse('delete_last_samples')
        response = self.client.delete(
            f"{url}?limit=50&session_name=session_target"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['deleted'], 50)
        self.assertEqual(Sample.objects.filter(session_name='session_target').count(), 10)
        deleted_count = Sample.objects.filter(session_name='session_other').count()
        self.assertEqual(deleted_count, 5)

    def _valid_frames(self, fill=0.25):
        return [[fill] * 135 for _ in range(30)]

    def test_collect_sequence_valid(self):
        url = reverse('collect_sequence')
        payload = {
            'word': 'hello',
            'session_name': 'seq_s1',
            'n_frames': 30,
            'frame_dim': 135,
            'frames': self._valid_frames(),
        }
        response = self.client.post(url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(SequenceSample.objects.count(), 1)

    def test_collect_sequence_invalid_dims(self):
        url = reverse('collect_sequence')
        bad_frames = self._valid_frames()
        bad_frames[10] = [0.1] * 131
        response = self.client.post(
            url,
            {
                'word': 'hello',
                'session_name': 'seq_s1',
                'n_frames': 30,
                'frame_dim': 135,
                'frames': bad_frames,
            },
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        bad_n = self.client.post(
            url,
            {
                'word': 'hello',
                'session_name': 'seq_s1',
                'n_frames': 10,
                'frame_dim': 135,
                'frames': self._valid_frames(),
            },
            format='json',
        )
        self.assertEqual(bad_n.status_code, status.HTTP_400_BAD_REQUEST)

    def test_collect_sequence_bulk_atomic_and_limit(self):
        url = reverse('collect_sequence')
        good = {
            'word': 'water',
            'session_name': 'seq_b1',
            'n_frames': 30,
            'frame_dim': 135,
            'frames': self._valid_frames(),
        }
        bad = {
            'word': 'food',
            'session_name': 'seq_b1',
            'n_frames': 30,
            'frame_dim': 135,
            'frames': [[True] * 135 for _ in range(30)],
        }
        resp = self.client.post(url, [good, bad], format='json')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Take 1', resp.data['error'])
        self.assertEqual(SequenceSample.objects.count(), 0)

        too_many = [good] * 101
        resp_limit = self.client.post(url, too_many, format='json')
        self.assertEqual(resp_limit.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('100', resp_limit.data['error'])

        resp_ok = self.client.post(url, [good, good], format='json')
        self.assertEqual(resp_ok.status_code, status.HTTP_201_CREATED)
        self.assertEqual(SequenceSample.objects.count(), 2)

    def test_export_sequences_csv_and_token(self):
        SequenceSample.objects.create(
            word='hello',
            session_name='test_seq_1',
            n_frames=30,
            frame_dim=135,
            frames=self._valid_frames(0.5),
        )
        url = reverse('export_sequences')
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response['Content-Type'].startswith('text/csv'))
        lines = response.content.decode('utf-8').splitlines()
        self.assertEqual(len(lines), 2)
        header = lines[0].split(',')
        self.assertEqual(header[:4], ['word', 'session_id', 'n_frames', 'f0'])
        self.assertEqual(header[-1], 'f4049')
        self.assertEqual(len(header), 3 + 30 * 135)
        row = lines[1].split(',')
        self.assertEqual(row[:3], ['hello', 'test_seq_1', '30'])
        self.assertEqual(float(row[3]), 0.5)

        settings.DEBUG = False
        settings.EXPORT_TOKEN = 'seq-secret'
        self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.get(url, HTTP_X_EXPORT_TOKEN='seq-secret').status_code,
            status.HTTP_200_OK,
        )

    def test_delete_last_sequences(self):
        frames = self._valid_frames()
        SequenceSample.objects.bulk_create([
            SequenceSample(
                word='yes',
                session_name='seq_s1',
                n_frames=30,
                frame_dim=135,
                frames=frames,
            )
            for _ in range(12)
        ])
        SequenceSample.objects.create(
            word='no',
            session_name='seq_s2',
            n_frames=30,
            frame_dim=135,
            frames=frames,
        )
        url = reverse('delete_last_sequences')
        resp = self.client.delete(f"{url}?limit=10&session_name=seq_s1")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['deleted'], 10)
        self.assertEqual(SequenceSample.objects.filter(session_name='seq_s1').count(), 2)
        self.assertEqual(SequenceSample.objects.filter(session_name='seq_s2').count(), 1)

    def test_all_write_and_export_endpoints_rejected_when_debug_false_without_tokens(self):
        settings.DEBUG = False
        settings.WRITE_TOKEN = None
        settings.EXPORT_TOKEN = None
        valid_seq = {
            'word': 'hello',
            'session_name': 'seq_s1',
            'n_frames': 30,
            'frame_dim': 135,
            'frames': self._valid_frames(),
        }
        valid_sample = {
            'label': 'A',
            'session_name': 's1',
            'n_hands': 2,
            'features': self.expected_features,
        }
        self.assertEqual(self.client.post(reverse('create_session')).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(reverse('log_prediction'), {}, format='json').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(reverse('submit_feedback'), {}, format='json').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(reverse('collect_sample'), valid_sample, format='json').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.delete(reverse('delete_last_samples')).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(reverse('collect_sequence'), valid_seq, format='json').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.delete(reverse('delete_last_sequences')).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get(reverse('export_samples')).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(reverse('export_sequences')).status_code, status.HTTP_403_FORBIDDEN)

    def test_non_ascii_token_headers_do_not_crash_with_500(self):
        settings.DEBUG = False
        settings.WRITE_TOKEN = 'secret-write'
        settings.EXPORT_TOKEN = 'secret-export'
        resp_write = self.client.post(
            reverse('create_session'),
            HTTP_X_WRITE_TOKEN='bad-\u00e9-token',
        )
        self.assertEqual(resp_write.status_code, status.HTTP_401_UNAUTHORIZED)
        resp_bearer = self.client.post(
            reverse('create_session'),
            HTTP_AUTHORIZATION='Bearer bad-\u00e9-token',
        )
        self.assertEqual(resp_bearer.status_code, status.HTTP_401_UNAUTHORIZED)
        resp_export = self.client.get(
            reverse('export_samples'),
            HTTP_X_EXPORT_TOKEN='bad-\u00e9-export',
        )
        self.assertEqual(resp_export.status_code, status.HTTP_403_FORBIDDEN)

    def test_rejects_malformed_bool_nan_and_disallowed_labels(self):
        session = Session.objects.create()
        # Bad label & out-of-range confidence on prediction
        self.assertEqual(
            self.client.post(
                reverse('log_prediction'),
                {'session': session.id, 'label': 'BAD', 'confidence': 0.8},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                reverse('log_prediction'),
                {'session': session.id, 'label': 'A', 'confidence': 1.5},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        # Disallowed feedback label
        self.assertEqual(
            self.client.post(
                reverse('submit_feedback'),
                {'predicted_label': 'A', 'correct_label': 'INVALID'},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        # Bool feature, bad n_hands, disallowed source, formula session_name, non-dict bulk element
        bad_features = list(self.expected_features)
        bad_features[0] = True
        self.assertEqual(
            self.client.post(
                reverse('collect_sample'),
                {'label': 'A', 'session_name': 's1', 'n_hands': 1, 'features': bad_features},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                reverse('collect_sample'),
                {'label': 'A', 'session_name': '=cmd|calc', 'n_hands': 1, 'features': self.expected_features},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                reverse('collect_sample'),
                {'label': 'A', 'session_name': 's1', 'n_hands': 3, 'features': self.expected_features},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                reverse('collect_sample'),
                [{'label': 'A', 'session_name': 's1', 'n_hands': 1, 'features': self.expected_features}, 'not-a-dict'],
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(Sample.objects.count(), 0)
        # Disallowed word in sequence sample
        self.assertEqual(
            self.client.post(
                reverse('collect_sequence'),
                {
                    'word': 'not_in_vocab',
                    'session_name': 'seq_s1',
                    'n_frames': 30,
                    'frame_dim': 135,
                    'frames': self._valid_frames(),
                },
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    @override_settings(MAX_API_BODY_BYTES=256, DATA_UPLOAD_MAX_MEMORY_SIZE=256)
    def test_oversized_body_rejected_cleanly(self):
        payload = '{"label":"A","session_name":"s1","n_hands":1,"features":' + ('[0.1,' * 50) + '0.1]}'
        resp = self.client.post(
            reverse('collect_sample'),
            data=payload,
            content_type='application/json',
        )
        self.assertEqual(resp.status_code, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
        self.assertIn('error', resp.json())

    def test_cors_blocks_foreign_origin_and_allows_configured_origin(self):
        foreign_resp = self.client.get(
            reverse('health_check'),
            HTTP_ORIGIN='https://evil.example',
        )
        self.assertEqual(foreign_resp.status_code, status.HTTP_200_OK)
        self.assertNotIn('Access-Control-Allow-Origin', foreign_resp)

        preflight_foreign = self.client.options(
            reverse('collect_sample'),
            HTTP_ORIGIN='https://evil.example',
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',
        )
        self.assertNotIn('Access-Control-Allow-Origin', preflight_foreign)

        allowed_resp = self.client.get(
            reverse('health_check'),
            HTTP_ORIGIN='http://localhost:5173',
        )
        self.assertEqual(allowed_resp.get('Access-Control-Allow-Origin'), 'http://localhost:5173')
        self.assertNotIn('Access-Control-Allow-Credentials', allowed_resp)

    def test_write_endpoint_rate_limiting_anon_and_per_token(self):
        from api.throttles import WriteAnonRateThrottle, WriteTokenRateThrottle

        orig_anon = WriteAnonRateThrottle.THROTTLE_RATES.copy()
        try:
            WriteAnonRateThrottle.THROTTLE_RATES['write_anon'] = '2/min'
            WriteTokenRateThrottle.THROTTLE_RATES['write_token'] = '2/min'
            settings.DEBUG = True
            settings.WRITE_TOKEN = 'token-one'
            url = reverse('create_session')

            self.assertEqual(self.client.post(url, HTTP_X_WRITE_TOKEN='token-one').status_code, status.HTTP_201_CREATED)
            self.assertEqual(self.client.post(url, HTTP_X_WRITE_TOKEN='token-one').status_code, status.HTTP_201_CREATED)
            self.assertEqual(self.client.post(url, HTTP_X_WRITE_TOKEN='token-one').status_code, status.HTTP_429_TOO_MANY_REQUESTS)

            # Same IP without token is blocked separately by write_anon
            cache.clear()
            self.assertEqual(self.client.post(url).status_code, status.HTTP_401_UNAUTHORIZED)
            self.assertEqual(self.client.post(url).status_code, status.HTTP_401_UNAUTHORIZED)
            self.assertEqual(self.client.post(url).status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        finally:
            WriteAnonRateThrottle.THROTTLE_RATES = orig_anon
            WriteTokenRateThrottle.THROTTLE_RATES = orig_anon

    def test_vercel_env_hosts_and_origins_extraction(self):
        import os
        from unittest.mock import patch
        from core.settings import _extract_vercel_endpoints

        with patch.dict(
            os.environ,
            {
                'VERCEL_URL': 'preview-123.vercel.app',
                'VERCEL_BRANCH_URL': '*.vercel.app',
                'VERCEL_PROJECT_PRODUCTION_URL': 'https://signsetu.vercel.app/ignored-path',
            },
            clear=False,
        ):
            hosts, origins = _extract_vercel_endpoints()

        self.assertEqual(hosts, ['preview-123.vercel.app', 'signsetu.vercel.app'])
        self.assertEqual(
            origins,
            ['https://preview-123.vercel.app', 'https://signsetu.vercel.app'],
        )
