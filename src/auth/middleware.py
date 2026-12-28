"""Global AuthMiddleware (fail-closed) and CSRFMiddleware (double-submit cookie)."""

from __future__ import annotations

import os
import secrets
from collections.abc import Callable
from urllib.parse import urlparse

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from starlette.types import ASGIApp

from src.auth.context import reset_current_user, set_current_user
from src.auth.jwt import decode_token
from src.auth.models import TokenError
from src.auth.repository import get_user_repository
from src.auth.session_cookie import (
    ACCESS_TOKEN_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
)
from src.config import get_settings

_PUBLIC_EXACT_PATHS: frozenset[str] = frozenset(
    {
        "/health",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/api/v1/auth/setup-status",
        "/api/v1/auth/initialize",
        "/api/v1/auth/login",
        "/api/v1/auth/register",
        "/api/v1/auth/logout",
    }
)

_CSRF_BOOTSTRAP_PATHS: frozenset[str] = frozenset(
    {
        "/api/v1/auth/initialize",
        "/api/v1/auth/login",
        "/api/v1/auth/register",
        "/api/v1/auth/logout",
    }
)

_STATE_CHANGING_METHODS: frozenset[str] = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _is_public(path: str) -> bool:
    stripped = path.rstrip("/") or "/"
    return stripped in _PUBLIC_EXACT_PATHS


def _allowed_origins() -> set[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")
    return {o.strip().rstrip("/").lower() for o in raw.split(",") if o.strip()}


def _origin_matches_request(origin: str, request: Request) -> bool:
    normalized = origin.strip().rstrip("/").lower()
    if normalized in _allowed_origins():
        return True
    parsed = urlparse(normalized)
    req_host = (request.headers.get("host") or "").lower()
    if parsed.netloc and req_host and parsed.netloc.lower() == req_host:
        return True
    return False


class CSRFMiddleware(BaseHTTPMiddleware):
    """Enforce Double-Submit CSRF token on mutations and Origin check on auth bootstrap."""

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if not get_settings().auth_enabled or request.method not in _STATE_CHANGING_METHODS:
            return await call_next(request)

        path = request.url.path.rstrip("/") or "/"

        # Bootstrap endpoints don't have a csrf_token cookie yet; validate Origin if present.
        if path in _CSRF_BOOTSTRAP_PATHS:
            origin = request.headers.get("origin")
            if origin and not _origin_matches_request(origin, request):
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Cross-origin auth request rejected."},
                )
            return await call_next(request)

        cookie_token = request.cookies.get(CSRF_COOKIE_NAME)
        header_token = request.headers.get(CSRF_HEADER_NAME)
        if not cookie_token or not header_token or not secrets.compare_digest(cookie_token, header_token):
            return JSONResponse(
                status_code=403,
                content={"detail": "CSRF token missing or invalid."},
            )
        return await call_next(request)


class AuthMiddleware(BaseHTTPMiddleware):
    """Fail-closed auth gate validating HttpOnly JWT cookie + DB token_version."""

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Allow CORS preflight requests through untouched
        if request.method == "OPTIONS":
            return await call_next(request)

        if not get_settings().auth_enabled or _is_public(request.url.path):
            return await call_next(request)

        token = request.cookies.get(ACCESS_TOKEN_COOKIE_NAME)
        if not token:
            return JSONResponse(status_code=401, content={"detail": "Not authenticated."})

        decoded = decode_token(token)
        if isinstance(decoded, TokenError):
            return JSONResponse(status_code=401, content={"detail": f"Invalid token ({decoded.value})."})

        user = get_user_repository().get_by_id(decoded.sub)
        if user is None:
            return JSONResponse(status_code=401, content={"detail": "User no longer exists."})
        if user.disabled:
            return JSONResponse(status_code=401, content={"detail": "Account disabled."})
        if decoded.ver != user.token_version:
            return JSONResponse(status_code=401, content={"detail": "Session revoked; please sign in again."})

        request.state.user = user
        ctx_token = set_current_user(user)
        try:
            return await call_next(request)
        finally:
            reset_current_user(ctx_token)
