"""Data models and token error variants for authentication."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import Enum

from pydantic import BaseModel


class TokenError(str, Enum):
    EXPIRED = "expired"
    INVALID_SIGNATURE = "invalid_signature"
    MALFORMED = "malformed"


class TokenPayload(BaseModel):
    """JWT claims payload."""

    sub: str
    exp: datetime
    iat: datetime | None = None
    ver: int = 0


@dataclass(frozen=True)
class User:
    """Internal user record stored in SQL Server or local SQLite fallback."""

    id: str
    email: str
    password_hash: str
    system_role: str = "user"  # "admin" | "user"
    token_version: int = 0
    needs_setup: bool = False
    disabled: bool = False
    created_at: str = ""


class UserResponse(BaseModel):
    """Public user DTO returned by /api/v1/auth/me (never exposes password_hash)."""

    id: str
    email: str
    system_role: str
    needs_setup: bool
    disabled: bool

    @classmethod
    def from_user(cls, user: User) -> UserResponse:
        return cls(
            id=user.id,
            email=user.email,
            system_role=user.system_role,
            needs_setup=user.needs_setup,
            disabled=user.disabled,
        )
