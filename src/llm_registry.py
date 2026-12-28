"""Typed model registry and cached LangChain client factory."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from langchain_core.language_models.chat_models import BaseChatModel
from pydantic import SecretStr

if TYPE_CHECKING:
    from src.config import Settings

ThinkingLevel = Literal["low", "medium", "high", "xhigh"]
THINKING_LEVELS: tuple[ThinkingLevel, ...] = ("low", "medium", "high", "xhigh")

_CLIENT_CACHE: dict[tuple[str, str | None], BaseChatModel] = {}


@dataclass(frozen=True)
class ModelSpec:
    """Declarative specification for a supported chat model."""

    id: str
    label: str
    provider: str
    model_name: str
    api_key_env: str
    base_url: str | None = None
    supports_thinking: bool = False
    default_thinking_level: ThinkingLevel | None = None
    description: str = ""


MODEL_REGISTRY: dict[str, ModelSpec] = {
    "gemini-3.5-flash-lite": ModelSpec(
        id="gemini-3.5-flash-lite",
        label="Gemini 3.5 Flash-Lite",
        provider="GEMINI",
        model_name="gemini-3.5-flash-lite",
        api_key_env="gemini_api_key",
        supports_thinking=False,
        default_thinking_level=None,
        description="Default fast, low-latency Gemini model for routine dispatch queries.",
    ),
    "gemini-4-hydrogen": ModelSpec(
        id="gemini-4-hydrogen",
        label="Gemini 4 Hydrogen",
        provider="GEMINI",
        model_name="gemini-4-hydrogen",
        api_key_env="gemini_api_key",
        supports_thinking=True,
        default_thinking_level="high",
        description="Stronger reasoning Gemini model with configurable thinking effort.",
    ),
    "gpt-4o": ModelSpec(
        id="gpt-4o",
        label="GPT-4o",
        provider="OPENAI",
        model_name="gpt-4o",
        api_key_env="openai_api_key",
        supports_thinking=False,
        default_thinking_level=None,
        description="OpenAI GPT-4o model (available when OPENAI_API_KEY is configured).",
    ),
    "openrouter/auto": ModelSpec(
        id="openrouter/auto",
        label="OpenRouter Auto (Best)",
        provider="OPENROUTER",
        model_name="openrouter/auto",
        api_key_env="openrouter_api_key",
        base_url="https://openrouter.ai/api/v1",
        supports_thinking=False,
        default_thinking_level=None,
        description="Automatically routes each query to the best available OpenRouter model.",
    ),
    "openrouter/anthropic/claude-sonnet-4": ModelSpec(
        id="openrouter/anthropic/claude-sonnet-4",
        label="Claude Sonnet 4",
        provider="OPENROUTER",
        model_name="anthropic/claude-sonnet-4",
        api_key_env="openrouter_api_key",
        base_url="https://openrouter.ai/api/v1",
        supports_thinking=False,
        default_thinking_level=None,
        description="Anthropic Claude Sonnet 4 via OpenRouter.",
    ),
    "openrouter/openai/gpt-4o-mini": ModelSpec(
        id="openrouter/openai/gpt-4o-mini",
        label="GPT-4o Mini",
        provider="OPENROUTER",
        model_name="openai/gpt-4o-mini",
        api_key_env="openrouter_api_key",
        base_url="https://openrouter.ai/api/v1",
        supports_thinking=False,
        default_thinking_level=None,
        description="Fast, low-cost OpenAI GPT-4o Mini via OpenRouter.",
    ),
    "openrouter/deepseek/deepseek-chat": ModelSpec(
        id="openrouter/deepseek/deepseek-chat",
        label="DeepSeek V3",
        provider="OPENROUTER",
        model_name="deepseek/deepseek-chat",
        api_key_env="openrouter_api_key",
        base_url="https://openrouter.ai/api/v1",
        supports_thinking=False,
        default_thinking_level=None,
        description="DeepSeek V3 chat model via OpenRouter.",
    ),
    "openrouter/meta-llama/llama-3.3-70b-instruct": ModelSpec(
        id="openrouter/meta-llama/llama-3.3-70b-instruct",
        label="Llama 3.3 70B",
        provider="OPENROUTER",
        model_name="meta-llama/llama-3.3-70b-instruct",
        api_key_env="openrouter_api_key",
        base_url="https://openrouter.ai/api/v1",
        supports_thinking=False,
        default_thinking_level=None,
        description="Meta Llama 3.3 70B Instruct via OpenRouter.",
    ),
}


def _extract_api_key(spec: ModelSpec, cfg: Settings) -> str | None:
    """Read and unwrap the API key referenced by ``spec.api_key_env``."""
    raw = getattr(cfg, spec.api_key_env, None)
    if isinstance(raw, SecretStr):
        value = raw.get_secret_value().strip()
        return value or None
    if isinstance(raw, str):
        value = raw.strip()
        return value or None
    return None


def list_available_models(cfg: Settings) -> list[ModelSpec]:
    """Return models whose required API key is configured in ``cfg``."""
    return [spec for spec in MODEL_REGISTRY.values() if _extract_api_key(spec, cfg)]


def get_model_spec(model_id: str) -> ModelSpec:
    """Return the ``ModelSpec`` for ``model_id`` or raise a clear ``ValueError``."""
    if model_id not in MODEL_REGISTRY:
        valid = ", ".join(MODEL_REGISTRY.keys())
        raise ValueError(f"Unknown model_id '{model_id}'. Valid options: {valid}")
    return MODEL_REGISTRY[model_id]


def resolve_thinking_level(spec: ModelSpec, thinking_level: str | None = None) -> ThinkingLevel | None:
    """Normalize and validate the effective thinking level for ``spec``."""
    if not spec.supports_thinking:
        return None
    effective = (thinking_level or spec.default_thinking_level or "high").strip().lower()
    if effective not in THINKING_LEVELS:
        valid = ", ".join(THINKING_LEVELS)
        raise ValueError(
            f"Invalid thinking_level '{thinking_level}' for model '{spec.id}'. Valid options: {valid}"
        )
    return effective  # type: ignore[return-value]


def clear_model_cache() -> None:
    """Clear the cached chat model client instances."""
    _CLIENT_CACHE.clear()


def build_chat_model(
    spec: ModelSpec,
    cfg: Settings,
    thinking_level: str | None = None,
) -> BaseChatModel:
    """Build (or reuse from cache) a deterministic LangChain chat client for ``spec``."""
    effective_thinking = resolve_thinking_level(spec, thinking_level)
    cache_key = (spec.id, effective_thinking)
    if cache_key in _CLIENT_CACHE:
        return _CLIENT_CACHE[cache_key]

    api_key = _extract_api_key(spec, cfg)
    if not api_key:
        raise ValueError(
            f"Missing API key '{spec.api_key_env.upper()}' required for model '{spec.id}'."
        )

    provider = spec.provider.upper()
    if provider == "GEMINI":
        from langchain_google_genai import ChatGoogleGenerativeAI

        kwargs: dict[str, object] = {
            "model": spec.model_name,
            "google_api_key": api_key,
            "temperature": 0,
            "timeout": cfg.llm_timeout_seconds,
            "max_retries": cfg.llm_max_retries,
        }
        if effective_thinking is not None:
            kwargs["reasoning_effort"] = effective_thinking
        client: BaseChatModel = ChatGoogleGenerativeAI(**kwargs)
    elif provider in {"OPENAI", "OPENROUTER", "GROQ"} or spec.base_url:
        from langchain_openai import ChatOpenAI

        kwargs = {
            "model": spec.model_name,
            "api_key": api_key,
            "temperature": 0,
            "timeout": cfg.llm_timeout_seconds,
            "max_retries": cfg.llm_max_retries,
        }
        if spec.base_url:
            kwargs["base_url"] = spec.base_url
        if effective_thinking is not None:
            kwargs["reasoning_effort"] = effective_thinking
        client = ChatOpenAI(**kwargs)
    else:
        raise ValueError(f"Unsupported LLM provider '{spec.provider}' for model '{spec.id}'.")

    _CLIENT_CACHE[cache_key] = client
    return client
