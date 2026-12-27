"""Centralized, pooled SQL Server engine management."""

from __future__ import annotations

from functools import lru_cache

from sqlalchemy import URL, create_engine
from sqlalchemy.engine import Engine

from src.config import Settings, get_settings


def build_sql_url(user: str, password: str, cfg: Settings | None = None) -> URL:
    """Build a safely escaped mssql+pyodbc URL using SQLAlchemy URL.create."""
    settings = cfg or get_settings()
    if not user or not user.strip():
        raise ValueError("SQL username is required.")
    if not password or not password.strip():
        raise ValueError("SQL password is required.")

    return URL.create(
        drivername="mssql+pyodbc",
        username=user,
        password=password,
        host=settings.sql_server_host,
        port=settings.sql_server_port,
        database=settings.sql_server_db,
        query={
            "driver": "ODBC Driver 18 for SQL Server",
            "Encrypt": "yes" if settings.sql_encrypt else "no",
            "TrustServerCertificate": "yes" if settings.sql_trust_server_certificate else "no",
            "Connection Timeout": str(settings.sql_timeout_seconds),
        },
    )


def _build_engine(user: str, password: str, cfg: Settings) -> Engine:
    url = build_sql_url(user, password, cfg)
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_recycle=cfg.sql_pool_recycle_seconds,
        pool_size=cfg.sql_pool_size,
        max_overflow=cfg.sql_max_overflow,
        connect_args={"timeout": cfg.sql_timeout_seconds},
    )


@lru_cache(maxsize=1)
def get_ro_engine() -> Engine:
    """Return cached pooled engine for read-only agent SELECT queries."""
    cfg = get_settings()
    return _build_engine(
        cfg.sql_agent_user,
        cfg.sql_agent_password.get_secret_value(),
        cfg,
    )


@lru_cache(maxsize=1)
def get_audit_engine() -> Engine:
    """Return cached pooled engine for audit INSERT writes.

    Uses SQL_AUDIT_USER/SQL_AUDIT_PASSWORD when configured; temporarily falls
    back to SQL_AGENT_USER until Step 8 splits the SQL logins.
    """
    cfg = get_settings()
    if cfg.sql_audit_user and cfg.sql_audit_password:
        return _build_engine(
            cfg.sql_audit_user,
            cfg.sql_audit_password.get_secret_value(),
            cfg,
        )
    return get_ro_engine()


def get_admin_engine(user: str, password: str, cfg: Settings | None = None) -> Engine:
    """Create a short-lived admin engine; callers should dispose() it after use."""
    settings = cfg or get_settings()
    return create_engine(
        build_sql_url(user, password, settings),
        pool_pre_ping=True,
        pool_size=1,
        max_overflow=0,
        connect_args={"timeout": settings.sql_timeout_seconds},
    )


def dispose_all_engines() -> None:
    """Dispose cached engines and clear singleton caches (useful for shutdown/tests)."""
    for cached in (get_audit_engine, get_ro_engine):
        if cached.cache_info().currsize:
            cached().dispose()
        cached.cache_clear()
