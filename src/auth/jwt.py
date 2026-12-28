"""JWT creation and validation (HS256) with token_version revocation."""

from __future__ import annotations

import os
import secrets
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
from pydantic import ValidationError

from src.auth.models import TokenError, TokenPayload
from src.config import get_settings

_SECRET_CACHE: str | None = None
_PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
_LOCAL_SECRET_FILE = _PROJECT_ROOT / "data" / ".jwt-secret"


def get_jwt_secret() -> str:
    """Return JWT secret from env/Settings, or auto-generate a local dev secret."""
    global _SECRET_CACHE
    settings = get_settings()
    if settings.jwt_secret is not None:
        return settings.jwt_secret.get_secret_value()
    env_val = os.getenv("JWT_SECRET", "").strip()
    if env_val:
        return env_val
    if _SECRET_CACHE is not None:
        return _SECRET_CACHE

    _LOCAL_SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
    if _LOCAL_SECRET_FILE.exists():
        stored = _LOCAL_SECRET_FILE.read_text(encoding="utf-8").strip()
        if stored:
            _SECRET_CACHE = stored
            return stored

    generated = secrets.token_urlsafe(48)
    _LOCAL_SECRET_FILE.write_text(generated, encoding="utf-8")
    try:
        os.chmod(_LOCAL_SECRET_FILE, 0o600)
    except OSError:
        pass
    _SECRET_CACHE = generated
    return generated


def reset_jwt_secret_cache() -> None:
    """Clear cached JWT secret (used in tests)."""
    global _SECRET_CACHE
    _SECRET_CACHE = None


def create_access_token(
    user_id: str,
    expires_delta: timedelta | None = None,
    token_version: int = 0,
) -> str:
    """Sign an HS256 JWT carrying user_id (sub) and token_version (ver)."""
    settings = get_settings()
    expiry = expires_delta or timedelta(days=settings.auth_token_expiry_days)
    now = datetime.now(UTC)
    payload = {
        "sub": user_id,
        "exp": now + expiry,
        "iat": now,
        "ver": token_version,
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm="HS256")


def decode_token(token: str) -> TokenPayload | TokenError:
    """Decode and validate a JWT; returns a typed TokenError on failure."""
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=["HS256"])
        return TokenPayload(**payload)
    except jwt.ExpiredSignatureError:
        return TokenError.EXPIRED
    except jwt.InvalidSignatureError:
        return TokenError.INVALID_SIGNATURE
    except (jwt.PyJWTError, ValidationError):
        return TokenError.MALFORMED
