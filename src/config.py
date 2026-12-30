"""Typed, fail-fast runtime settings backed by pydantic-settings."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal
from urllib.parse import urlparse

from pydantic import AliasChoices, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LLMProvider = Literal["GEMINI", "OPENAI", "OPENROUTER"]
EmbeddingsProvider = Literal["LOCAL", "OPENAI"]


def _check_url(value: str | None, name: str, required: bool = False) -> str | None:
    if not value or not value.strip():
        if required:
            raise ValueError(f"{name} is required.")
        return None
    cleaned = value.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError(f"{name} must be a valid http:// or https:// URL.")
    return cleaned


class Settings(BaseSettings):
    """Single validated source of truth for app configuration."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
        populate_by_name=True,
    )

    # Runtime
    environment: Literal["local", "dev", "staging", "prod"] = Field(default="local", validation_alias="ENVIRONMENT")
    log_level: str = Field(default="INFO", validation_alias="LOG_LEVEL")
    api_base_url: str | None = Field(default=None, validation_alias="API_BASE_URL")

    # SQL Server connection & pooling
    sql_server_host: str = Field(default="localhost", validation_alias="SQL_SERVER_HOST")
    sql_server_port: int = Field(default=1433, ge=1, le=65535, validation_alias="SQL_SERVER_PORT")
    sql_server_db: str = Field(default="master", validation_alias="SQL_SERVER_DB")
    sql_encrypt: bool = Field(default=True, validation_alias="SQL_ENCRYPT")
    sql_trust_server_certificate: bool = Field(default=False, validation_alias="SQL_TRUST_SERVER_CERTIFICATE")
    sql_timeout_seconds: int = Field(default=15, ge=1, le=300, validation_alias="SQL_TIMEOUT_SECONDS")
    sql_pool_size: int = Field(default=5, ge=1, le=50, validation_alias="SQL_POOL_SIZE")
    sql_max_overflow: int = Field(default=5, ge=0, le=50, validation_alias="SQL_MAX_OVERFLOW")
    sql_pool_recycle_seconds: int = Field(default=1800, ge=60, le=86400, validation_alias="SQL_POOL_RECYCLE_SECONDS")

    # SQL principals
    sql_agent_user: str = Field(default="USR_FDE_RO", validation_alias="SQL_AGENT_USER")
    sql_agent_password: SecretStr = Field(validation_alias="SQL_AGENT_PASSWORD")
    sql_audit_user: str | None = Field(default=None, validation_alias="SQL_AUDIT_USER")
    sql_audit_password: SecretStr | None = Field(default=None, validation_alias="SQL_AUDIT_PASSWORD")
    sql_admin_user: str | None = Field(default=None, validation_alias="SQL_ADMIN_USER")
    sql_admin_password: SecretStr | None = Field(default=None, validation_alias="SQL_ADMIN_PASSWORD")
    sql_auth_user: str | None = Field(default=None, validation_alias="SQL_AUTH_USER")
    sql_auth_password: SecretStr | None = Field(default=None, validation_alias="SQL_AUTH_PASSWORD")

    # Authentication (DeerFlow-style HttpOnly JWT cookie + double-submit CSRF)
    auth_enabled: bool = Field(default=True, validation_alias="AUTH_ENABLED")
    jwt_secret: SecretStr | None = Field(default=None, validation_alias="JWT_SECRET")
    auth_token_expiry_days: int = Field(default=7, ge=1, le=90, validation_alias="AUTH_TOKEN_EXPIRY_DAYS")
    auth_allow_registration: bool = Field(default=True, validation_alias="AUTH_ALLOW_REGISTRATION")
    auth_max_login_attempts: int = Field(default=5, ge=2, le=50, validation_alias="AUTH_MAX_LOGIN_ATTEMPTS")
    auth_lockout_seconds: int = Field(default=300, ge=10, le=86400, validation_alias="AUTH_LOCKOUT_SECONDS")
    auth_trusted_proxies: str = Field(default="127.0.0.1,::1", validation_alias="AUTH_TRUSTED_PROXIES")
    auth_sqlite_fallback_path: str = Field(
        default="data/auth_users.sqlite3",
        validation_alias="AUTH_SQLITE_FALLBACK_PATH",
    )

    # Qdrant
    qdrant_url: str = Field(validation_alias="QDRANT_URL")
    qdrant_api_key: SecretStr | None = Field(default=None, validation_alias="QDRANT_API_KEY")
    qdrant_collection: str = Field(default="cold-chain-sops", validation_alias="QDRANT_COLLECTION")
    qdrant_timeout_seconds: int = Field(default=10, ge=1, le=120, validation_alias="QDRANT_TIMEOUT_SECONDS")

    # LLM & Embeddings (canonical UPPER_SNAKE_CASE with legacy aliases)
    agent_llm: LLMProvider = Field(default="GEMINI", validation_alias=AliasChoices("AGENT_LLM", "Agent_llm"))
    default_model_id: str = Field(default="gemini-3.5-flash-lite", validation_alias="DEFAULT_MODEL_ID")
    embeddings_model: EmbeddingsProvider = Field(
        default="LOCAL",
        validation_alias=AliasChoices("EMBEDDINGS_MODEL", "Embeddings_model"),
    )
    local_embedding_model: str = Field(
        default="BAAI/bge-m3",
        validation_alias=AliasChoices("LOCAL_EMBEDDING_MODEL", "Local_Embedding_Model"),
    )
    gemini_api_key: SecretStr | None = Field(default=None, validation_alias="GEMINI_API_KEY")
    openai_api_key: SecretStr | None = Field(default=None, validation_alias="OPENAI_API_KEY")
    openrouter_api_key: SecretStr | None = Field(default=None, validation_alias="OPENROUTER_API_KEY")
    llm_timeout_seconds: int = Field(default=60, ge=5, le=300, validation_alias="LLM_TIMEOUT_SECONDS")
    llm_max_retries: int = Field(default=2, ge=0, le=5, validation_alias="LLM_MAX_RETRIES")

    # Optional LangSmith & checkpointer
    langsmith_tracing: bool = Field(default=False, validation_alias="LANGSMITH_TRACING")
    langsmith_api_key: SecretStr | None = Field(default=None, validation_alias="LANGSMITH_API_KEY")
    langsmith_project: str = Field(default="cold-chain-logistics", validation_alias="LANGSMITH_PROJECT")
    langsmith_endpoint: str | None = Field(default=None, validation_alias="LANGSMITH_ENDPOINT")
    checkpointer_url: SecretStr | None = Field(default=None, validation_alias="CHECKPOINTER_URL")
    checkpointer_sqlite_path: str = Field(
        default="data/checkpoints.sqlite3",
        validation_alias="CHECKPOINTER_SQLITE_PATH",
    )

    # Audit logging
    audit_enabled: bool = Field(default=True, validation_alias="AUDIT_ENABLED")
    audit_schema: str = Field(default="FDE_VIEWS", validation_alias="AUDIT_SCHEMA")
    audit_table: str = Field(default="AgentAuditLog", validation_alias="AUDIT_TABLE")
    audit_max_prompt_chars: int = Field(default=4000, ge=100, le=50000, validation_alias="AUDIT_MAX_PROMPT_CHARS")
    audit_max_response_chars: int = Field(default=8000, ge=100, le=100000, validation_alias="AUDIT_MAX_RESPONSE_CHARS")

    @field_validator("agent_llm", "embeddings_model", mode="before")
    @classmethod
    def _upper(cls, v: object) -> object:
        return v.strip().upper() if isinstance(v, str) else v

    @field_validator(
        "qdrant_api_key", "gemini_api_key", "openai_api_key", "openrouter_api_key",
        "sql_audit_password", "sql_admin_password", "sql_auth_password",
        "jwt_secret", "langsmith_api_key",
        "checkpointer_url", mode="before",
    )
    @classmethod
    def _blank_to_none(cls, v: object) -> object:
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("sql_agent_password")
    @classmethod
    def _require_agent_password(cls, v: SecretStr) -> SecretStr:
        if not v.get_secret_value().strip():
            raise ValueError("SQL_AGENT_PASSWORD cannot be empty.")
        return v

    @field_validator("qdrant_url")
    @classmethod
    def _valid_qdrant_url(cls, v: str) -> str:
        return _check_url(v, "QDRANT_URL", required=True)  # type: ignore[return-value]

    @field_validator("api_base_url", "langsmith_endpoint")
    @classmethod
    def _valid_optional_url(cls, v: str | None, info) -> str | None:
        return _check_url(v, info.field_name.upper())

    @model_validator(mode="after")
    def _check_provider_keys(self) -> Settings:
        from src.llm_registry import _extract_api_key, get_model_spec

        default_spec = get_model_spec(self.default_model_id)
        if not _extract_api_key(default_spec, self):
            raise ValueError(
                f"{default_spec.api_key_env.upper()} is required for DEFAULT_MODEL_ID={self.default_model_id}."
            )
        if self.embeddings_model == "OPENAI" and not self.openai_api_key:
            raise ValueError("OPENAI_API_KEY is required when EMBEDDINGS_MODEL=OPENAI.")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached, validated Settings loaded from environment / .env."""
    return Settings()
