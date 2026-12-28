"""In-memory per-IP login throttle respecting AUTH_TRUSTED_PROXIES."""

from __future__ import annotations

import ipaddress
import threading
import time
from dataclasses import dataclass

from fastapi import Request

from src.config import get_settings


@dataclass
class _AttemptState:
    count: int = 0
    locked_at: float | None = None


_lock = threading.Lock()
_attempts: dict[str, _AttemptState] = {}


def _is_trusted_proxy(peer_ip: str) -> bool:
    raw = get_settings().auth_trusted_proxies
    entries = [item.strip() for item in raw.split(",") if item.strip()]
    if not entries:
        return False
    try:
        addr = ipaddress.ip_address(peer_ip)
    except ValueError:
        return False
    for entry in entries:
        try:
            if "/" in entry:
                if addr in ipaddress.ip_network(entry, strict=False):
                    return True
            elif addr == ipaddress.ip_address(entry):
                return True
        except ValueError:
            continue
    return False


def resolve_client_ip(request: Request) -> str:
    """Trust X-Real-IP only when the direct TCP peer is a configured proxy."""
    peer = request.client.host if request.client else "unknown"
    if _is_trusted_proxy(peer):
        real_ip = request.headers.get("x-real-ip", "").strip()
        if real_ip:
            return real_ip
    return peer


def check_locked(ip: str) -> int:
    """Return remaining lockout seconds (0 if not locked)."""
    cfg = get_settings()
    now = time.monotonic()
    with _lock:
        state = _attempts.get(ip)
        if not state or state.locked_at is None:
            return 0
        elapsed = now - state.locked_at
        if elapsed >= cfg.auth_lockout_seconds:
            _attempts.pop(ip, None)
            return 0
        return max(1, int(cfg.auth_lockout_seconds - elapsed))


def record_failure(ip: str) -> None:
    """Increment failed login counter and lock the IP once threshold is hit."""
    cfg = get_settings()
    now = time.monotonic()
    with _lock:
        state = _attempts.get(ip)
        if state is None:
            state = _AttemptState()
            _attempts[ip] = state
        if state.locked_at is not None:
            # Do not extend locked_at on repeated hits during active lockout
            return
        state.count += 1
        if state.count >= cfg.auth_max_login_attempts:
            state.locked_at = now


def clear_attempts(ip: str) -> None:
    """Reset failed attempt counter after a successful login."""
    with _lock:
        _attempts.pop(ip, None)


def reset_all() -> None:
    """Clear all throttle state (used in tests)."""
    with _lock:
        _attempts.clear()
