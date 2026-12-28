"""User repository supporting SQL Server [FDE_VIEWS].[Users] with SQLite fallback.

Why fallback?
- Production uses SQL Server after running scripts/setup_auth_tables.sql.
- Local dev & offline pytest work immediately without extra setup.
"""

from __future__ import annotations

import logging
import sqlite3
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import Engine

from src.auth.models import User
from src.config import get_settings

logger = logging.getLogger(__name__)
_PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


class AdminAlreadyExistsError(Exception):
    """Raised when /initialize races with another admin creation."""


class EmailAlreadyExistsError(Exception):
    """Raised when creating or updating a user with a duplicate email."""


class UserRepository:
    """Thread-safe CRUD repository for authentication users."""

    def __init__(self, sqlite_path: Path | None = None, sql_engine: Engine | None = None) -> None:
        self._lock = threading.Lock()
        self._sql_engine = sql_engine
        self._sqlite_path = sqlite_path or self._default_sqlite_path()
        self._backend = "sqlserver" if sql_engine is not None else "sqlite"
        if self._backend == "sqlite":
            self._init_sqlite()

    @staticmethod
    def _default_sqlite_path() -> Path:
        raw = get_settings().auth_sqlite_fallback_path
        p = Path(raw)
        return p if p.is_absolute() else (_PROJECT_ROOT / p)

    @property
    def backend(self) -> str:
        return self._backend

    def _connect_sqlite(self) -> sqlite3.Connection:
        self._sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._sqlite_path), timeout=10, isolation_level=None)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_sqlite(self) -> None:
        with self._connect_sqlite() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    password_hash TEXT NOT NULL,
                    system_role TEXT NOT NULL DEFAULT 'user',
                    token_version INTEGER NOT NULL DEFAULT 0,
                    needs_setup INTEGER NOT NULL DEFAULT 0,
                    disabled INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                )
                """
            )

    @staticmethod
    def _row_to_user(row) -> User:
        mapping = dict(row._mapping) if hasattr(row, "_mapping") else dict(row)
        created = mapping.get("created_at", "")
        if hasattr(created, "isoformat"):
            created = created.isoformat()
        return User(
            id=str(mapping["id"]),
            email=str(mapping["email"]),
            password_hash=str(mapping["password_hash"]),
            system_role=str(mapping["system_role"]),
            token_version=int(mapping["token_version"]),
            needs_setup=bool(mapping["needs_setup"]),
            disabled=bool(mapping["disabled"]),
            created_at=str(created),
        )

    def has_admin(self) -> bool:
        if self._backend == "sqlserver":
            assert self._sql_engine is not None
            with self._sql_engine.connect() as conn:
                count = conn.execute(
                    text("SELECT COUNT(1) FROM [FDE_VIEWS].[Users] WHERE [system_role] = 'admin'")
                ).scalar_one()
                return int(count) > 0
        with self._connect_sqlite() as conn:
            row = conn.execute("SELECT COUNT(1) AS c FROM users WHERE system_role = 'admin'").fetchone()
            return int(row["c"]) > 0

    def get_by_id(self, user_id: str) -> User | None:
        if self._backend == "sqlserver":
            assert self._sql_engine is not None
            with self._sql_engine.connect() as conn:
                row = conn.execute(
                    text(
                        "SELECT id, email, password_hash, system_role, token_version, needs_setup, disabled, created_at "
                        "FROM [FDE_VIEWS].[Users] WHERE id = :id"
                    ),
                    {"id": user_id},
                ).fetchone()
                return self._row_to_user(row) if row else None
        with self._connect_sqlite() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            return self._row_to_user(row) if row else None

    def get_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        if self._backend == "sqlserver":
            assert self._sql_engine is not None
            with self._sql_engine.connect() as conn:
                row = conn.execute(
                    text(
                        "SELECT id, email, password_hash, system_role, token_version, needs_setup, disabled, created_at "
                        "FROM [FDE_VIEWS].[Users] WHERE LOWER(email) = :email"
                    ),
                    {"email": normalized},
                ).fetchone()
                return self._row_to_user(row) if row else None
        with self._connect_sqlite() as conn:
            row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (normalized,)).fetchone()
            return self._row_to_user(row) if row else None

    def create_initial_admin(self, email: str, password_hash: str) -> User:
        """Atomically create the first admin user; raises AdminAlreadyExistsError if one exists."""
        normalized = email.strip().lower()
        user_id = str(uuid.uuid4())
        created_at = datetime.now(UTC).isoformat()

        with self._lock:
            if self._backend == "sqlserver":
                assert self._sql_engine is not None
                with self._sql_engine.begin() as conn:
                    # Transaction-level exclusive app lock prevents concurrent first-admin creation
                    conn.execute(
                        text(
                            "DECLARE @res INT; "
                            "EXEC @res = sp_getapplock @Resource='coldchain_init_admin', "
                            "@LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000;"
                        )
                    )
                    count = conn.execute(
                        text("SELECT COUNT(1) FROM [FDE_VIEWS].[Users] WHERE [system_role] = 'admin'")
                    ).scalar_one()
                    if int(count) > 0:
                        raise AdminAlreadyExistsError("Administrator account already exists.")
                    existing = conn.execute(
                        text("SELECT 1 FROM [FDE_VIEWS].[Users] WHERE LOWER(email) = :email"),
                        {"email": normalized},
                    ).fetchone()
                    if existing:
                        raise EmailAlreadyExistsError("Email is already registered.")
                    conn.execute(
                        text(
                            "INSERT INTO [FDE_VIEWS].[Users] "
                            "(id, email, password_hash, system_role, token_version, needs_setup, disabled, created_at) "
                            "VALUES (:id, :email, :password_hash, 'admin', 0, 0, 0, :created_at)"
                        ),
                        {
                            "id": user_id,
                            "email": normalized,
                            "password_hash": password_hash,
                            "created_at": created_at,
                        },
                    )
            else:
                with self._connect_sqlite() as conn:
                    conn.execute("BEGIN IMMEDIATE")
                    try:
                        row = conn.execute(
                            "SELECT COUNT(1) AS c FROM users WHERE system_role = 'admin'"
                        ).fetchone()
                        if int(row["c"]) > 0:
                            raise AdminAlreadyExistsError("Administrator account already exists.")
                        conn.execute(
                            """
                            INSERT INTO users (id, email, password_hash, system_role, token_version, needs_setup, disabled, created_at)
                            VALUES (?, ?, ?, 'admin', 0, 0, 0, ?)
                            """,
                            (user_id, normalized, password_hash, created_at),
                        )
                        conn.execute("COMMIT")
                    except sqlite3.IntegrityError as exc:
                        if conn.in_transaction:
                            conn.execute("ROLLBACK")
                        raise EmailAlreadyExistsError("Email is already registered.") from exc
                    except Exception:
                        if conn.in_transaction:
                            conn.execute("ROLLBACK")
                        raise

        return User(
            id=user_id,
            email=normalized,
            password_hash=password_hash,
            system_role="admin",
            token_version=0,
            needs_setup=False,
            disabled=False,
            created_at=created_at,
        )

    def create_user(self, email: str, password_hash: str, role: str = "user") -> User:
        normalized = email.strip().lower()
        user_id = str(uuid.uuid4())
        created_at = datetime.now(UTC).isoformat()

        if self._backend == "sqlserver":
            assert self._sql_engine is not None
            with self._sql_engine.begin() as conn:
                existing = conn.execute(
                    text("SELECT 1 FROM [FDE_VIEWS].[Users] WHERE LOWER(email) = :email"),
                    {"email": normalized},
                ).fetchone()
                if existing:
                    raise EmailAlreadyExistsError("Email is already registered.")
                conn.execute(
                    text(
                        "INSERT INTO [FDE_VIEWS].[Users] "
                        "(id, email, password_hash, system_role, token_version, needs_setup, disabled, created_at) "
                        "VALUES (:id, :email, :password_hash, :role, 0, 0, 0, :created_at)"
                    ),
                    {
                        "id": user_id,
                        "email": normalized,
                        "password_hash": password_hash,
                        "role": role,
                        "created_at": created_at,
                    },
                )
        else:
            with self._connect_sqlite() as conn:
                try:
                    conn.execute(
                        """
                        INSERT INTO users (id, email, password_hash, system_role, token_version, needs_setup, disabled, created_at)
                        VALUES (?, ?, ?, ?, 0, 0, 0, ?)
                        """,
                        (user_id, normalized, password_hash, role, created_at),
                    )
                except sqlite3.IntegrityError as exc:
                    raise EmailAlreadyExistsError("Email is already registered.") from exc

        return User(
            id=user_id,
            email=normalized,
            password_hash=password_hash,
            system_role=role,
            token_version=0,
            needs_setup=False,
            disabled=False,
            created_at=created_at,
        )

    def update_password_and_bump_version(self, user_id: str, new_password_hash: str) -> User | None:
        """Update password hash, clear needs_setup, and increment token_version to revoke old JWTs."""
        if self._backend == "sqlserver":
            assert self._sql_engine is not None
            with self._sql_engine.begin() as conn:
                conn.execute(
                    text(
                        "UPDATE [FDE_VIEWS].[Users] "
                        "SET password_hash = :pw, token_version = token_version + 1, needs_setup = 0 "
                        "WHERE id = :id"
                    ),
                    {"pw": new_password_hash, "id": user_id},
                )
        else:
            with self._connect_sqlite() as conn:
                conn.execute(
                    "UPDATE users SET password_hash = ?, token_version = token_version + 1, needs_setup = 0 WHERE id = ?",
                    (new_password_hash, user_id),
                )
        return self.get_by_id(user_id)


_repo_instance: UserRepository | None = None
_repo_lock = threading.Lock()


def get_user_repository() -> UserRepository:
    """Return the singleton UserRepository (prefers SQL Server when configured & reachable)."""
    global _repo_instance
    if _repo_instance is not None:
        return _repo_instance
    with _repo_lock:
        if _repo_instance is not None:
            return _repo_instance
        cfg = get_settings()
        sql_user = cfg.sql_auth_user or cfg.sql_admin_user
        sql_pass = cfg.sql_auth_password or cfg.sql_admin_password
        if sql_user and sql_pass:
            try:
                from src.db import get_admin_engine

                engine = get_admin_engine(sql_user, sql_pass.get_secret_value(), cfg)
                with engine.connect() as conn:
                    conn.execute(text("SELECT TOP 1 id FROM [FDE_VIEWS].[Users]"))
                logger.info("Auth repository connected to SQL Server [FDE_VIEWS].[Users].")
                _repo_instance = UserRepository(sql_engine=engine)
                return _repo_instance
            except Exception as exc:
                logger.warning("SQL Server auth table unavailable (%s); falling back to local SQLite.", exc)
        _repo_instance = UserRepository()
        return _repo_instance


def set_user_repository(repo: UserRepository | None) -> None:
    """Override singleton repository (used in tests)."""
    global _repo_instance
    _repo_instance = repo
