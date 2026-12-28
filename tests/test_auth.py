"""Offline end-to-end tests for DeerFlow-style auth in Cold-Chain Logistics."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.auth import login_throttle
from src.auth.context import get_current_user
from src.auth.jwt import reset_jwt_secret_cache
from src.auth.middleware import AuthMiddleware, CSRFMiddleware
from src.auth.password import hash_password, verify_password
from src.auth.repository import UserRepository, set_user_repository
from src.auth.router import router as auth_router
from src.auth.session_cookie import CSRF_COOKIE_NAME
from src.config import get_settings


def _build_test_app() -> FastAPI:
    app = FastAPI()
    app.add_middleware(CSRFMiddleware)
    app.add_middleware(AuthMiddleware)
    app.include_router(auth_router)

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/protected")
    def protected():
        user = get_current_user()
        return {"email": user.email if user else None, "role": user.system_role if user else None}

    @app.post("/api/protected-action")
    def protected_action():
        return {"ok": True}

    return app


@pytest.fixture()
def auth_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SQL_AGENT_PASSWORD", "test-pass")
    monkeypatch.setenv("QDRANT_URL", "http://localhost:6333")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("JWT_SECRET", "unit-test-secret-key-with-sufficient-entropy-123456")
    monkeypatch.setenv("AUTH_ENABLED", "true")
    monkeypatch.setenv("AUTH_MAX_LOGIN_ATTEMPTS", "3")
    monkeypatch.setenv("AUTH_LOCKOUT_SECONDS", "60")
    get_settings.cache_clear()
    reset_jwt_secret_cache()
    login_throttle.reset_all()

    repo = UserRepository(sqlite_path=tmp_path / "users.sqlite3")
    set_user_repository(repo)
    client = TestClient(_build_test_app())
    yield client
    set_user_repository(None)
    login_throttle.reset_all()
    get_settings.cache_clear()
    reset_jwt_secret_cache()


def test_password_hash_handles_long_passwords():
    long_pw = "a" * 120 + "!"
    hashed = hash_password(long_pw)
    assert hashed.startswith("$ccv2$")
    assert verify_password(long_pw, hashed)
    assert not verify_password("a" * 120 + "?", hashed)


def test_unauthenticated_blocked_and_health_public(auth_client: TestClient):
    assert auth_client.get("/health").status_code == 200
    assert auth_client.get("/api/protected").status_code == 401
    assert auth_client.get("/api/v1/auth/me").status_code == 401


def test_initialize_login_csrf_and_token_version_revocation(auth_client: TestClient):
    status_res = auth_client.get("/api/v1/auth/setup-status")
    assert status_res.status_code == 200
    assert status_res.json()["needs_setup"] is True

    # Initialize first admin
    init_res = auth_client.post(
        "/api/v1/auth/initialize",
        json={"email": "admin@example.com", "password": "strongpassword123"},
    )
    assert init_res.status_code == 201
    assert init_res.json()["user"]["system_role"] == "admin"

    # Second initialize must return 409
    second_init = auth_client.post(
        "/api/v1/auth/initialize",
        json={"email": "other@example.com", "password": "strongpassword123"},
    )
    assert second_init.status_code == 409

    # Authenticated GET works
    prot = auth_client.get("/api/protected")
    assert prot.status_code == 200
    assert prot.json() == {"email": "admin@example.com", "role": "admin"}

    # Save old access_token cookie to test token_version revocation later
    old_access_token = auth_client.cookies.get("access_token")
    csrf = auth_client.cookies.get(CSRF_COOKIE_NAME)
    assert old_access_token and csrf

    # POST without CSRF header fails with 403
    assert auth_client.post("/api/protected-action").status_code == 403

    # POST with matching X-CSRF-Token succeeds
    ok_res = auth_client.post("/api/protected-action", headers={"X-CSRF-Token": csrf})
    assert ok_res.status_code == 200

    # Change password bumps token_version
    pw_res = auth_client.post(
        "/api/v1/auth/change-password",
        headers={"X-CSRF-Token": csrf},
        json={"current_password": "strongpassword123", "new_password": "newstrongpassword456"},
    )
    assert pw_res.status_code == 200

    # Replaying old cookie must now return 401
    auth_client.cookies.clear()
    assert auth_client.get("/api/protected", cookies={"access_token": old_access_token}).status_code == 401


def test_login_throttle_locks_after_max_attempts(auth_client: TestClient):
    auth_client.post(
        "/api/v1/auth/initialize",
        json={"email": "admin@example.com", "password": "strongpassword123"},
    )
    for _ in range(3):
        res = auth_client.post(
            "/api/v1/auth/login",
            json={"email": "admin@example.com", "password": "wrong"},
        )
        assert res.status_code == 401
    locked = auth_client.post(
        "/api/v1/auth/login",
        json={"email": "admin@example.com", "password": "strongpassword123"},
    )
    assert locked.status_code == 429
