"""FastAPI endpoints for listing, loading, renaming, and deleting persisted chat threads."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from pydantic import BaseModel, Field

from src.auth.context import get_current_user
from src.config import get_settings
from src.conversations.store import get_thread_store

router = APIRouter(prefix="/api/threads", tags=["threads"])


class RenameThreadRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


def active_user_id() -> str:
    """Return the authenticated user ID, or 'local' when AUTH_ENABLED=false."""
    user = get_current_user()
    if user is not None:
        return user.id
    if not get_settings().auth_enabled:
        return "local"
    raise HTTPException(status_code=401, detail="Not authenticated.")


def _extract_text(content: Any) -> str:
    if isinstance(content, list):
        return "".join(
            block.get("text", "")
            for block in content
            if isinstance(block, dict) and block.get("type") == "text"
        )
    return str(content) if content is not None else ""


def serialize_messages(messages: list[BaseMessage]) -> list[dict[str, Any]]:
    """Convert LangGraph checkpoint messages into UI ChatMessage dicts with tool traces."""
    ui_messages: list[dict[str, Any]] = []
    pending_traces: list[dict[str, Any]] = []

    def flush_pending_traces(idx: int) -> None:
        if pending_traces:
            ui_messages.append(
                {
                    "id": f"trace-{idx}",
                    "role": "assistant",
                    "content": "",
                    "traces": list(pending_traces),
                }
            )
            pending_traces.clear()

    for idx, msg in enumerate(messages):
        if isinstance(msg, SystemMessage):
            continue

        if isinstance(msg, HumanMessage):
            flush_pending_traces(idx)
            ui_messages.append(
                {
                    "id": getattr(msg, "id", None) or f"user-{idx}",
                    "role": "user",
                    "content": _extract_text(msg.content),
                }
            )
            continue

        if isinstance(msg, AIMessage):
            if getattr(msg, "tool_calls", None):
                for tc in msg.tool_calls:
                    pending_traces.append(
                        {
                            "type": "tool_input",
                            "name": tc.get("name", "tool"),
                            "args": tc.get("args", {}),
                        }
                    )
            text = _extract_text(msg.content)
            if text.strip():
                ui_messages.append(
                    {
                        "id": getattr(msg, "id", None) or f"assistant-{idx}",
                        "role": "assistant",
                        "content": text,
                        "traces": list(pending_traces),
                    }
                )
                pending_traces.clear()
            continue

        if isinstance(msg, ToolMessage):
            pending_traces.append(
                {
                    "type": "tool_output",
                    "name": msg.name or "tool",
                    "content": _extract_text(msg.content),
                }
            )

    flush_pending_traces(len(messages))
    return ui_messages


@router.get("")
def list_threads() -> dict[str, Any]:
    """List persisted threads for the current user, most recent first."""
    user_id = active_user_id()
    threads = get_thread_store().list_for_user(user_id)
    return {"threads": threads}


@router.get("/{thread_id}")
def get_thread(thread_id: str) -> dict[str, Any]:
    """Load a single thread's metadata and serialized messages from SqliteSaver."""
    user_id = active_user_id()
    meta = get_thread_store().get_for_user(thread_id, user_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="Thread not found.")

    from src.orchestrator import fde_agent

    state = fde_agent.get_state({"configurable": {"thread_id": thread_id}})
    raw_messages = (state.values or {}).get("messages", []) if state else []
    return {
        **meta,
        "messages": serialize_messages(raw_messages),
    }


@router.patch("/{thread_id}")
def rename_thread(thread_id: str, payload: RenameThreadRequest) -> dict[str, Any]:
    """Rename a thread owned by the current user."""
    user_id = active_user_id()
    updated = get_thread_store().rename(thread_id, user_id, payload.title)
    if updated is None:
        raise HTTPException(status_code=404, detail="Thread not found.")
    return updated


@router.delete("/{thread_id}")
def delete_thread(thread_id: str) -> dict[str, Any]:
    """Delete a thread's metadata and all associated LangGraph checkpoints."""
    user_id = active_user_id()
    deleted = get_thread_store().delete(thread_id, user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Thread not found.")
    from src.orchestrator import get_checkpointer

    get_checkpointer().delete_thread(thread_id)
    return {"deleted": True, "id": thread_id}


@router.delete("")
def clear_threads() -> dict[str, Any]:
    """Delete all threads and checkpoints owned by the current user."""
    user_id = active_user_id()
    ids = get_thread_store().delete_all_for_user(user_id)
    from src.orchestrator import get_checkpointer

    saver = get_checkpointer()
    for tid in ids:
        saver.delete_thread(tid)
    return {"deleted_count": len(ids)}
