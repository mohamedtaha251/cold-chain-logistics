"""FastAPI backend wrapping the Cold-Chain Logistics LangGraph agent and SQL audit logs."""

from __future__ import annotations

import hmac
import json
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage
from pydantic import BaseModel, Field
from sqlalchemy import text

# ==========================================
# 1. PATH & ENVIRONMENT RESOLUTION
# ==========================================
script_dir = Path(__file__).resolve().parent  # src/
project_root = script_dir.parent              # repo root

if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

load_dotenv(project_root / ".env")

from src.auth.context import get_current_user
from src.auth.middleware import AuthMiddleware, CSRFMiddleware
from src.auth.router import router as auth_router
from src.config import get_settings
from src.conversations.router import active_user_id, router as threads_router
from src.conversations.store import get_thread_store
from src.db import get_admin_engine, get_audit_engine
from src.llm_registry import THINKING_LEVELS, list_available_models
from src.mcp.router import router as mcp_router
from src.orchestrator import close_checkpointer, fde_agent, get_checkpointer

settings = get_settings()
log_engine = get_audit_engine()


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    """Initialize persistent checkpointer and thread store; close cleanly on shutdown."""
    get_checkpointer()
    get_thread_store()
    yield
    close_checkpointer()


# ==========================================
# 2. FASTAPI APP & CORS CONFIGURATION
# ==========================================
app = FastAPI(
    title="Cold-Chain Logistics FDE API",
    description="FastAPI + SSE backend for the Cold-Chain Dispatch Console and Audit Logs.",
    version="1.0.0",
    lifespan=_lifespan,
)

# Comma-separated list of allowed frontend origins (defaults to local Next.js dev server)
raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")
allowed_origins = [origin.strip().rstrip("/") for origin in raw_origins.split(",") if origin.strip()]

# Middleware order (Starlette executes last-added first):
# CORSMiddleware -> AuthMiddleware -> CSRFMiddleware -> route handler
app.add_middleware(CSRFMiddleware)
app.add_middleware(AuthMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth_router)
app.include_router(mcp_router)
app.include_router(threads_router)


# ==========================================
# 3. REQUEST / RESPONSE SCHEMAS (PYDANTIC)
# ==========================================
class ChatRequest(BaseModel):
    thread_id: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1)
    model_id: str | None = None
    thinking_level: str | None = None
    first_turn: bool = False


class AuditRequest(BaseModel):
    username: str
    password: str
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=10, ge=1, le=100)


# ==========================================
# 4. HELPERS
# ==========================================
def _extract_text(content: Any) -> str:
    """Normalize string or multimodal content blocks into plain text."""
    if isinstance(content, list):
        return "".join(
            block.get("text", "")
            for block in content
            if isinstance(block, dict) and block.get("type") == "text"
        )
    return str(content) if content is not None else ""


def _load_system_prompt() -> str:
    """Load the business-structured system prompt used on the first conversation turn."""
    prompt_path = project_root / "src" / "prompts" / "system_prompt.txt"
    try:
        return prompt_path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return "You are a helpful AI assistant."


def _write_audit_log(
    session_id: str,
    node_name: str,
    tool_name: str,
    content: str,
    model_id: str | None = None,
) -> None:
    """Silently insert agent execution traces into FDE_VIEWS.AgentAuditLog."""
    logged_tool = f"{tool_name} [model={model_id}]" if model_id else tool_name
    try:
        with log_engine.connect() as conn:
            conn.execute(
                text(
                    """
                    INSERT INTO FDE_VIEWS.AgentAuditLog (SessionID, NodeExecuted, ToolName, Content)
                    VALUES (:session_id, :node_name, :tool_name, :content)
                    """
                ),
                {
                    "session_id": session_id,
                    "node_name": node_name,
                    "tool_name": logged_tool,
                    "content": str(content) if content is not None else "",
                },
            )
            conn.commit()
    except Exception as exc:
        print(f"Audit Log Failed (Silent): {exc}")


def _format_sse(event: str, data: dict[str, Any]) -> str:
    """Format a single Server-Sent Event frame."""
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


def _resolve_model(requested_model_id: str | None, requested_thinking: str | None):
    """Pick a valid configured model and thinking level, defaulting gracefully."""
    available_models = list_available_models(settings)
    if not available_models:
        raise HTTPException(
            status_code=500,
            detail="No LLM models are available. Check API keys in .env.",
        )
    by_id = {spec.id: spec for spec in available_models}
    default_id = settings.default_model_id if settings.default_model_id in by_id else available_models[0].id
    chosen_id = requested_model_id if requested_model_id in by_id else default_id
    spec = by_id[chosen_id]

    if spec.supports_thinking:
        effort = (requested_thinking or spec.default_thinking_level or "high").strip().lower()
        if effort not in THINKING_LEVELS:
            effort = spec.default_thinking_level or "high"
    else:
        effort = None

    return spec, effort


# ==========================================
# 5. ENDPOINTS
# ==========================================
@app.get("/health")
def health_check() -> dict[str, str]:
    """Return lightweight API health and runtime metadata."""
    return {
        "status": "ok",
        "environment": settings.environment,
        "qdrant_collection": settings.qdrant_collection,
    }


@app.get("/api/models")
def get_models() -> dict[str, Any]:
    """Return available LLM models, default model ID, and supported thinking levels."""
    available_models = list_available_models(settings)
    by_id = {spec.id for spec in available_models}
    default_id = (
        settings.default_model_id
        if settings.default_model_id in by_id
        else (available_models[0].id if available_models else "")
    )
    return {
        "models": [
            {
                "id": spec.id,
                "label": spec.label,
                "provider": spec.provider,
                "model_name": spec.model_name,
                "supports_thinking": spec.supports_thinking,
                "default_thinking_level": spec.default_thinking_level,
                "description": spec.description,
            }
            for spec in available_models
        ],
        "default_model_id": default_id,
        "thinking_levels": list(THINKING_LEVELS),
    }


@app.post("/api/chat")
def chat_stream(payload: ChatRequest) -> StreamingResponse:
    """Stream LangGraph agent execution traces and final answer over SSE."""
    active_spec, active_thinking = _resolve_model(payload.model_id, payload.thinking_level)
    user_id = active_user_id()

    if get_thread_store().upsert(payload.thread_id, user_id, payload.message) is None:
        raise HTTPException(status_code=404, detail="Thread not found.")

    thread_config = {
        "configurable": {
            "thread_id": payload.thread_id,
            "model_id": active_spec.id,
            "thinking_level": active_thinking,
        }
    }

    existing_state = fde_agent.get_state({"configurable": {"thread_id": payload.thread_id}})
    has_history = bool(existing_state and (existing_state.values or {}).get("messages"))
    if not has_history:
        turn_messages = [
            SystemMessage(content=_load_system_prompt()),
            HumanMessage(content=payload.message),
        ]
    else:
        turn_messages = [HumanMessage(content=payload.message)]

    def event_generator():
        final_response = ""
        try:
            yield _format_sse(
                "status",
                {
                    "label": "Initializing Core Reasoner Node...",
                    "state": "running",
                    "model_id": active_spec.id,
                    "thinking_level": active_thinking,
                },
            )

            events = fde_agent.stream(
                {"messages": turn_messages},
                config=thread_config,
                stream_mode="updates",
            )

            for event in events:
                for node_name, node_state in event.items():
                    if node_name == "reasoner":
                        latest_msg = node_state["messages"][-1]

                        if hasattr(latest_msg, "tool_calls") and latest_msg.tool_calls:
                            yield _format_sse(
                                "status",
                                {"label": "Agent generated tool parameters...", "state": "running"},
                            )
                            for tool_call in latest_msg.tool_calls:
                                yield _format_sse(
                                    "tool_input",
                                    {
                                        "name": tool_call["name"],
                                        "args": tool_call["args"],
                                    },
                                )
                                _write_audit_log(
                                    session_id=payload.thread_id,
                                    node_name="reasoner",
                                    tool_name=tool_call["name"],
                                    content=json.dumps(tool_call["args"], default=str),
                                    model_id=active_spec.id,
                                )

                        text_content = _extract_text(latest_msg.content)
                        if text_content.strip():
                            final_response = text_content
                            yield _format_sse(
                                "status",
                                {"label": "Generating Operational Resolution Report...", "state": "running"},
                            )
                            _write_audit_log(
                                session_id=payload.thread_id,
                                node_name="reasoner_final",
                                tool_name="LLM Text Synthesis",
                                content=final_response,
                                model_id=active_spec.id,
                            )

                    elif node_name == "tools":
                        yield _format_sse(
                            "status",
                            {"label": "Executing Enterprise Subsystem Tools...", "state": "running"},
                        )
                        for msg in node_state.get("messages", []):
                            if isinstance(msg, ToolMessage):
                                tool_output = _extract_text(msg.content)
                                yield _format_sse(
                                    "tool_output",
                                    {
                                        "name": msg.name,
                                        "content": tool_output,
                                    },
                                )
                                _write_audit_log(
                                    session_id=payload.thread_id,
                                    node_name="tools",
                                    tool_name=msg.name,
                                    content=tool_output,
                                    model_id=active_spec.id,
                                )

            if final_response:
                yield _format_sse(
                    "status",
                    {"label": "Incident Matrix Evaluation Complete", "state": "complete"},
                )
                yield _format_sse(
                    "final",
                    {
                        "content": final_response,
                        "model_id": active_spec.id,
                        "thinking_level": active_thinking,
                    },
                )
            else:
                yield _format_sse(
                    "error",
                    {
                        "message": "Execution Timeout: System engine encountered an unresolved processing edge case."
                    },
                )
        except Exception as exc:
            yield _format_sse("error", {"message": str(exc)})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # Prevents Nginx from buffering SSE chunks
        },
    )


def _query_audit_rows(
    db_user: str,
    db_pass: str,
    page: int = 1,
    page_size: int = 10,
) -> dict[str, Any]:
    """Read a paginated slice of FDE_VIEWS.AgentAuditLog using a short-lived admin engine."""
    admin_engine = None
    try:
        admin_engine = get_admin_engine(db_user, db_pass)
        with admin_engine.connect() as conn:
            total = int(
                conn.execute(text("SELECT COUNT(*) FROM FDE_VIEWS.AgentAuditLog")).scalar() or 0
            )
            total_pages = max(1, (total + page_size - 1) // page_size)
            current_page = min(page, total_pages)
            offset = (current_page - 1) * page_size

            result = conn.execute(
                text(
                    """
                    SELECT LogID, Timestamp, SessionID, NodeExecuted, ToolName, Content
                    FROM FDE_VIEWS.AgentAuditLog
                    ORDER BY Timestamp DESC, LogID DESC
                    OFFSET :offset ROWS FETCH NEXT :page_size ROWS ONLY
                    """
                ),
                {"offset": offset, "page_size": page_size},
            )
            columns = list(result.keys())
            rows = [
                {
                    col: (val.isoformat() if hasattr(val, "isoformat") else val)
                    for col, val in zip(columns, row)
                }
                for row in result.fetchall()
            ]
        return {
            "rows": rows,
            "count": len(rows),
            "total": total,
            "page": current_page,
            "page_size": page_size,
            "total_pages": total_pages,
            "has_prev": current_page > 1,
            "has_next": current_page < total_pages,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Database Query Failed: {exc}") from exc
    finally:
        if admin_engine is not None:
            admin_engine.dispose()


@app.get("/api/audit")
def get_audit_logs_as_admin(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
) -> dict[str, Any]:
    """Return paginated audit logs for an authenticated admin session."""
    user = get_current_user()
    if settings.auth_enabled and (user is None or user.system_role != "admin"):
        raise HTTPException(status_code=403, detail="Administrator role required.")
    db_user = os.getenv("SQL_ADMIN_USER") or ""
    db_pass = os.getenv("SQL_ADMIN_PASSWORD") or ""
    if not (db_user and db_pass):
        raise HTTPException(status_code=500, detail="SQL_ADMIN_USER / SQL_ADMIN_PASSWORD not configured.")
    return _query_audit_rows(db_user, db_pass, page=page, page_size=page_size)


@app.post("/api/audit")
def get_audit_logs(payload: AuditRequest) -> dict[str, Any]:
    """Authenticate admin credentials and return paginated FDE_VIEWS.AgentAuditLog rows."""
    expected_user = os.getenv("SQL_ADMIN_USER") or ""
    expected_pass = os.getenv("SQL_ADMIN_PASSWORD") or ""

    user_ok = bool(expected_user) and hmac.compare_digest(payload.username, expected_user)
    pass_ok = bool(expected_pass) and hmac.compare_digest(payload.password, expected_pass)
    if not (user_ok and pass_ok):
        raise HTTPException(status_code=401, detail="Invalid Administrator Credentials.")

    return _query_audit_rows(
        payload.username,
        payload.password,
        page=payload.page,
        page_size=payload.page_size,
    )
