"""
Custom DRF throttling classes for anonymous IP and hashed token buckets.
"""
import hashlib
from rest_framework.throttling import AnonRateThrottle, SimpleRateThrottle


def _extract_token_header(request) -> str:
    """Return any supplied write or export bearer token from headers."""
    raw = (
        request.headers.get('X-Write-Token')
        or request.headers.get('X-Export-Token')
        or request.headers.get('Authorization')
        or ''
    )
    if not isinstance(raw, str):
        return ''
    if raw.startswith('Bearer '):
        raw = raw[len('Bearer '):]
    return raw.strip()


class WriteAnonRateThrottle(AnonRateThrottle):
    scope = 'write_anon'


class TokenRateThrottle(SimpleRateThrottle):
    """Per-token rate limiter keyed by SHA-256 digest of the token."""
    scope = 'token'

    def get_cache_key(self, request, view):
        token = _extract_token_header(request)
        if not token:
            return None
        digest = hashlib.sha256(token.encode('utf-8', errors='replace')).hexdigest()[:32]
        return self.cache_format % {'scope': self.scope, 'ident': digest}


class WriteTokenRateThrottle(TokenRateThrottle):
    scope = 'write_token'
