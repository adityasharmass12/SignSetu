"""
Django settings for SignSetu project.
"""
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent
RUNNING_TESTS = 'test' in sys.argv

# Security
DEBUG = os.getenv('DEBUG', 'False').lower() in ('true', '1', 'yes')
SECRET_KEY = os.getenv('SECRET_KEY')

if not SECRET_KEY:
    if DEBUG or RUNNING_TESTS:
        SECRET_KEY = 'django-insecure-dev-key-change-me-in-production'
    else:
        raise RuntimeError(
            'SECRET_KEY environment variable is required when DEBUG is False.'
        )

def _extract_vercel_endpoints():
    """Extract safe hostnames and HTTPS origins from Vercel runtime env vars."""
    hosts = []
    origins = []
    for var_name in (
        'VERCEL_URL',
        'VERCEL_BRANCH_URL',
        'VERCEL_PROJECT_PRODUCTION_URL',
    ):
        raw = os.getenv(var_name, '').strip()
        if not raw or '*' in raw:
            continue
        candidate = raw if '://' in raw else f'https://{raw}'
        parsed = urlparse(candidate)
        if not parsed.hostname or '*' in parsed.hostname:
            continue
        scheme = parsed.scheme if parsed.scheme in ('http', 'https') else 'https'
        if parsed.hostname not in hosts:
            hosts.append(parsed.hostname)
        origin = f'{scheme}://{parsed.netloc}'
        if origin not in origins:
            origins.append(origin)
    return hosts, origins


_VERCEL_HOSTS, _VERCEL_ORIGINS = _extract_vercel_endpoints()

ALLOWED_HOSTS = list(dict.fromkeys([
    *[
        h.strip()
        for h in os.getenv('ALLOWED_HOSTS', 'localhost,127.0.0.1').split(',')
        if h.strip() and h.strip() != '*'
    ],
    *_VERCEL_HOSTS,
]))
if not ALLOWED_HOSTS:
    ALLOWED_HOSTS = ['localhost', '127.0.0.1']

# Tokens for API access
EXPORT_TOKEN = os.getenv('EXPORT_TOKEN')
WRITE_TOKEN = os.getenv('WRITE_TOKEN')

# Application definition
INSTALLED_APPS = [
    'django.contrib.contenttypes',
    'django.contrib.auth',
    'django.contrib.staticfiles',
    'rest_framework',
    'corsheaders',
    'api',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'core.urls'

TEMPLATES = []

WSGI_APPLICATION = 'core.wsgi.application'

# Security headers & HTTPS enforcement in non-debug deployments
X_FRAME_OPTIONS = 'DENY'
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = 'no-referrer'

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = (not RUNNING_TESTS) and (
        os.getenv('SECURE_SSL_REDIRECT', 'True').lower() in ('true', '1', 'yes')
    )
    SECURE_HSTS_SECONDS = int(os.getenv('SECURE_HSTS_SECONDS', '31536000'))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SESSION_COOKIE_SECURE = True
    SESSION_COOKIE_HTTPONLY = True
    CSRF_COOKIE_SECURE = True

# Request payload ceiling (caps bulk static/sequence JSON uploads cleanly)
MAX_API_BODY_BYTES = int(os.getenv('MAX_API_BODY_BYTES', str(5 * 1024 * 1024)))
DATA_UPLOAD_MAX_MEMORY_SIZE = MAX_API_BODY_BYTES

# Database: Postgres via DATABASE_URL in production, SQLite fallback for local dev
DATABASES = {
    'default': dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=600,
    )
}

AUTH_PASSWORD_VALIDATORS = []

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_STORAGE = 'whitenoise.storage.CompressedManifestStaticFilesStorage'

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

REST_FRAMEWORK = {
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 100,
    'DEFAULT_RENDERER_CLASSES': [
        'rest_framework.renderers.JSONRenderer',
    ],
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'api.throttles.TokenRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': os.getenv('DRF_THROTTLE_ANON', '120/min'),
        'token': os.getenv('DRF_THROTTLE_TOKEN', '240/min'),
        'write_anon': os.getenv('DRF_THROTTLE_WRITE_ANON', '30/min'),
        'write_token': os.getenv('DRF_THROTTLE_WRITE_TOKEN', '120/min'),
    },
}

_DEFAULT_DEV_ORIGINS = (
    'http://localhost:5173,http://127.0.0.1:5173,'
    'http://localhost:3000,http://127.0.0.1:3000'
)
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOWED_ORIGINS = list(dict.fromkeys([
    *[
        o.strip()
        for o in os.getenv('CORS_ALLOWED_ORIGINS', _DEFAULT_DEV_ORIGINS).split(',')
        if o.strip() and o.strip() != '*'
    ],
    *_VERCEL_ORIGINS,
]))
CSRF_TRUSTED_ORIGINS = list(dict.fromkeys([
    *[
        o.strip()
        for o in os.getenv('CSRF_TRUSTED_ORIGINS', _DEFAULT_DEV_ORIGINS).split(',')
        if o.strip() and o.strip() != '*'
    ],
    *_VERCEL_ORIGINS,
]))
CORS_ALLOW_CREDENTIALS = False
CORS_ALLOW_HEADERS = [
    'accept',
    'authorization',
    'content-type',
    'origin',
    'x-csrftoken',
    'x-export-token',
    'x-requested-with',
    'x-write-token',
]

# Feature validation
EXPECTED_FEATURE_COUNT = int(os.getenv('EXPECTED_FEATURE_COUNT', '131'))
EXPECTED_SEQUENCE_FRAMES = int(os.getenv('EXPECTED_SEQUENCE_FRAMES', '30'))
EXPECTED_SEQUENCE_DIM = int(os.getenv('EXPECTED_SEQUENCE_DIM', '135'))
