"""Versioned password hashing (SHA-256 pre-hash + bcrypt), mirroring DeerFlow."""

from __future__ import annotations

import asyncio
import base64
import hashlib

import bcrypt

_PREFIX_V2 = "$ccv2$"


def _pre_hash_v2(password: str) -> bytes:
    """SHA-256 pre-hash bypasses bcrypt's 72-byte silent truncation limit."""
    return base64.b64encode(hashlib.sha256(password.encode("utf-8")).digest())


def hash_password(password: str) -> str:
    """Hash a password using versioned v2 format."""
    raw = bcrypt.hashpw(_pre_hash_v2(password), bcrypt.gensalt()).decode("utf-8")
    return f"{_PREFIX_V2}{raw}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against a v2 hash (or legacy bare bcrypt hash)."""
    try:
        if hashed_password.startswith(_PREFIX_V2):
            bcrypt_hash = hashed_password[len(_PREFIX_V2):]
            return bcrypt.checkpw(_pre_hash_v2(plain_password), bcrypt_hash.encode("utf-8"))
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        return False


async def hash_password_async(password: str) -> str:
    """Run bcrypt hashing off the asyncio event loop."""
    return await asyncio.to_thread(hash_password, password)


async def verify_password_async(plain_password: str, hashed_password: str) -> bool:
    """Run bcrypt verification off the asyncio event loop."""
    return await asyncio.to_thread(verify_password, plain_password, hashed_password)
