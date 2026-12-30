"""Lightweight SQLite store for thread metadata alongside LangGraph checkpoints."""

from __future__ import annotations

import sqlite3
import threading
import time
from functools import lru_cache
from pathlib import Path

from src.config import get_settings

_PROJECT_ROOT = Path(__file__).resolve().parents[2]


def resolve_checkpoint_db_path() -> Path:
    """Resolve the SQLite file path for LangGraph checkpoints and thread metadata."""
    settings = get_settings()
    raw = (
        settings.checkpointer_url.get_secret_value().strip()
        if settings.checkpointer_url
        else settings.checkpointer_sqlite_path
    )
    path = Path(raw)
    return path if path.is_absolute() else (_PROJECT_ROOT / path)


from typing import Any


def derive_thread_title(text: str, max_len: int = 48) -> str:
    """Create a concise sidebar title from the first user message."""
    cleaned = " ".join((text or "").split())
    if not cleaned:
        return "New Chat"
    return f"{cleaned[:max_len]}…" if len(cleaned) > max_len else cleaned


class ThreadStore:
    """Thread-safe CRUD store for per-user conversation metadata."""

    def __init__(self, db_path: Path | None = None) -> None:
        self._lock = threading.Lock()
        self._db_path = db_path or resolve_checkpoint_db_path()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self._db_path), timeout=15, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        return conn

    def _init_db(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS threads (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_threads_user_updated ON threads(user_id, updated_at DESC)"
            )

    def upsert(self, thread_id: str, user_id: str, title_hint: str) -> dict[str, Any] | None:
        """Create a thread row or bump updated_at if owned by user_id; return None on conflict."""
        now_ms = int(time.time() * 1000)
        title = derive_thread_title(title_hint)
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT id, user_id, title, created_at, updated_at FROM threads WHERE id = ?",
                (thread_id,),
            ).fetchone()
            if row is not None:
                if row["user_id"] != user_id:
                    return None
                conn.execute(
                    "UPDATE threads SET updated_at = ? WHERE id = ? AND user_id = ?",
                    (now_ms, thread_id, user_id),
                )
                return {
                    "id": row["id"],
                    "title": row["title"],
                    "created_at": row["created_at"],
                    "updated_at": now_ms,
                }
            conn.execute(
                """
                INSERT INTO threads (id, user_id, title, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (thread_id, user_id, title, now_ms, now_ms),
            )
            return {
                "id": thread_id,
                "title": title,
                "created_at": now_ms,
                "updated_at": now_ms,
            }

    def list_for_user(self, user_id: str, limit: int = 50) -> list[dict[str, Any]]:
        """Return threads owned by user_id sorted most-recent first."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, title, created_at, updated_at
                FROM threads
                WHERE user_id = ?
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (user_id, limit),
            ).fetchall()
        return [dict(r) for r in rows]

    def get_for_user(self, thread_id: str, user_id: str) -> dict[str, Any] | None:
        """Return a single thread metadata dict if owned by user_id."""
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, title, created_at, updated_at
                FROM threads
                WHERE id = ? AND user_id = ?
                """,
                (thread_id, user_id),
            ).fetchone()
        return dict(row) if row is not None else None

    def rename(self, thread_id: str, user_id: str, new_title: str) -> dict[str, Any] | None:
        """Rename a thread owned by user_id and bump updated_at."""
        title = derive_thread_title(new_title, max_len=80)
        now_ms = int(time.time() * 1000)
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                UPDATE threads
                SET title = ?, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                (title, now_ms, thread_id, user_id),
            )
            if cur.rowcount == 0:
                return None
        return self.get_for_user(thread_id, user_id)

    def delete(self, thread_id: str, user_id: str) -> bool:
        """Delete a thread metadata row owned by user_id."""
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM threads WHERE id = ? AND user_id = ?",
                (thread_id, user_id),
            )
            return cur.rowcount > 0

    def delete_all_for_user(self, user_id: str) -> list[str]:
        """Delete all metadata rows owned by user_id and return their IDs."""
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id FROM threads WHERE user_id = ?",
                (user_id,),
            ).fetchall()
            ids = [r["id"] for r in rows]
            if ids:
                conn.execute("DELETE FROM threads WHERE user_id = ?", (user_id,))
            return ids


@lru_cache(maxsize=1)
def get_thread_store() -> ThreadStore:
    """Return the singleton ThreadStore backed by the checkpointer SQLite file."""
    return ThreadStore()
