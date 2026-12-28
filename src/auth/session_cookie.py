"""Browser session cookie and CSRF cookie policies (HttpOnly + SameSite=Lax)."""

from __future__ import annotations

import secrets
from ipaddress import ip_address

from fastapi import Request, Response

from src.config import get_settings

ACCESS_TOKEN_COOKIE_NAME = "access_token"
CSRF_COOKIE_NAME = "csrf_token"
CSRF_HEADER_NAME = "x-csrf-token"


def is_secure_request(request: Request) -> bool:
    """Return True when the request arrived over HTTPS (directly or via proxy)."""
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    if proto == "https":
        return True
    return request.url.scheme == "https"


def is_local_origin(request: Request) -> bool:
    """Return True for loopback hosts where HTTP cookies work in browsers."""
    host = (request.url.hostname or "").lower()
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return False


def generate_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def set_auth_cookies(
    response: Response,
    request: Request,
    token: str,
    *,
    remember_me: bool = True,
) -> str:
    """Set HttpOnly access_token cookie and JS-readable csrf_token cookie."""
    settings = get_settings()
    secure = is_secure_request(request)
    max_age = settings.auth_token_expiry_days * 24 * 3600 if remember_me else None
    csrf_token = generate_csrf_token()

    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,  # Must be readable by browser JS for double-submit header
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    return csrf_token


def clear_auth_cookies(response: Response, request: Request) -> None:
    """Clear both session and CSRF cookies on logout."""
    secure = is_secure_request(request)
    response.delete_cookie(key=ACCESS_TOKEN_COOKIE_NAME, path="/", secure=secure, samesite="lax")
    response.delete_cookie(key=CSRF_COOKIE_NAME, path="/", secure=secure, samesite="lax")
