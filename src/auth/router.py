"""Authentication API routes mirroring DeerFlow's /api/v1/auth/* contract."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field

from src.auth import login_throttle
from src.auth.context import get_current_user
from src.auth.jwt import create_access_token
from src.auth.models import UserResponse
from src.auth.password import hash_password_async, verify_password_async
from src.auth.repository import (
    AdminAlreadyExistsError,
    EmailAlreadyExistsError,
    get_user_repository,
)
from src.auth.session_cookie import clear_auth_cookies, set_auth_cookies
from src.config import get_settings

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class SetupStatusResponse(BaseModel):
    needs_setup: bool
    allow_registration: bool
    backend: str


class CredentialsRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    remember_me: bool = True


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)
    remember_me: bool = True


class AuthSessionResponse(BaseModel):
    user: UserResponse
    expires_in: int


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8)


@router.get("/setup-status", response_model=SetupStatusResponse)
def setup_status() -> SetupStatusResponse:
    repo = get_user_repository()
    return SetupStatusResponse(
        needs_setup=not repo.has_admin(),
        allow_registration=get_settings().auth_allow_registration,
        backend=repo.backend,
    )


@router.post("/initialize", response_model=AuthSessionResponse, status_code=status.HTTP_201_CREATED)
async def initialize_admin(
    payload: CredentialsRequest,
    request: Request,
    response: Response,
) -> AuthSessionResponse:
    repo = get_user_repository()
    password_hash = await hash_password_async(payload.password)
    try:
        user = repo.create_initial_admin(str(payload.email), password_hash)
    except AdminAlreadyExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except EmailAlreadyExistsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    token = create_access_token(user.id, token_version=user.token_version)
    set_auth_cookies(response, request, token, remember_me=payload.remember_me)
    expires_in = get_settings().auth_token_expiry_days * 24 * 3600
    return AuthSessionResponse(user=UserResponse.from_user(user), expires_in=expires_in)


@router.post("/register", response_model=AuthSessionResponse, status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: CredentialsRequest,
    request: Request,
    response: Response,
) -> AuthSessionResponse:
    if not get_settings().auth_allow_registration:
        raise HTTPException(status_code=403, detail="Self-registration is disabled.")
    repo = get_user_repository()
    password_hash = await hash_password_async(payload.password)
    try:
        user = repo.create_user(str(payload.email), password_hash, role="user")
    except EmailAlreadyExistsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    token = create_access_token(user.id, token_version=user.token_version)
    set_auth_cookies(response, request, token, remember_me=payload.remember_me)
    expires_in = get_settings().auth_token_expiry_days * 24 * 3600
    return AuthSessionResponse(user=UserResponse.from_user(user), expires_in=expires_in)


@router.post("/login", response_model=AuthSessionResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
) -> AuthSessionResponse:
    client_ip = login_throttle.resolve_client_ip(request)
    locked_for = login_throttle.check_locked(client_ip)
    if locked_for > 0:
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed attempts. Try again in {locked_for}s.",
        )

    repo = get_user_repository()
    user = repo.get_by_email(str(payload.email))
    valid = user is not None and await verify_password_async(payload.password, user.password_hash)
    if not valid or user is None or user.disabled:
        login_throttle.record_failure(client_ip)
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    login_throttle.clear_attempts(client_ip)
    token = create_access_token(user.id, token_version=user.token_version)
    set_auth_cookies(response, request, token, remember_me=payload.remember_me)
    expires_in = get_settings().auth_token_expiry_days * 24 * 3600
    return AuthSessionResponse(user=UserResponse.from_user(user), expires_in=expires_in)


@router.post("/logout")
def logout(request: Request, response: Response) -> dict[str, str]:
    clear_auth_cookies(response, request)
    return {"message": "Signed out."}


@router.get("/me", response_model=UserResponse)
def me() -> UserResponse:
    user = get_current_user()
    if user is None:
        raise HTTPException(status_code=401, detail="Not authenticated.")
    return UserResponse.from_user(user)


@router.post("/change-password", response_model=AuthSessionResponse)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
) -> AuthSessionResponse:
    user = get_current_user()
    if user is None:
        raise HTTPException(status_code=401, detail="Not authenticated.")

    if not await verify_password_async(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    new_hash = await hash_password_async(payload.new_password)
    updated = get_user_repository().update_password_and_bump_version(user.id, new_hash)
    if updated is None:
        raise HTTPException(status_code=404, detail="User not found.")

    token = create_access_token(updated.id, token_version=updated.token_version)
    set_auth_cookies(response, request, token, remember_me=True)
    expires_in = get_settings().auth_token_expiry_days * 24 * 3600
    return AuthSessionResponse(user=UserResponse.from_user(updated), expires_in=expires_in)
