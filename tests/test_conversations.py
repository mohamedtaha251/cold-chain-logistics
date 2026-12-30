"""Offline tests for SQLite thread metadata, ownership isolation, and checkpoint restart survival."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Annotated, TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import START, StateGraph
from langgraph.graph.message import add_messages

from src.conversations.router import serialize_messages
from src.conversations.store import ThreadStore, derive_thread_title


class _MiniState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]


def test_derive_thread_title() -> None:
    assert derive_thread_title("   Check shipment   SHP-101  ") == "Check shipment SHP-101"
    assert derive_thread_title("") == "New Chat"
    assert derive_thread_title("a" * 60, max_len=10).endswith("…")


def test_thread_store_crud_and_isolation(tmp_path: Path) -> None:
    store = ThreadStore(db_path=tmp_path / "threads.sqlite3")

    t1 = store.upsert("t-1", "user-a", "First question about cold chain")
    assert t1 is not None
    assert t1["title"] == "First question about cold chain"

    # Cross-user conflict must fail silently (return None) without overwriting
    assert store.upsert("t-1", "user-b", "Hijack attempt") is None
    assert store.get_for_user("t-1", "user-b") is None
    assert store.rename("t-1", "user-b", "Renamed") is None
    assert store.delete("t-1", "user-b") is False

    # User A sees their own threads sorted most-recent first
    store.upsert("t-2", "user-a", "Second question")
    listed = store.list_for_user("user-a")
    assert [r["id"] for r in listed] == ["t-2", "t-1"]
    assert store.list_for_user("user-b") == []

    # Rename & delete work for owner
    renamed = store.rename("t-1", "user-a", "Updated title")
    assert renamed is not None and renamed["title"] == "Updated title"
    assert store.delete("t-1", "user-a") is True
    assert store.get_for_user("t-1", "user-a") is None


def test_sqlite_checkpointer_survives_restart_and_deletes(tmp_path: Path) -> None:
    db_path = tmp_path / "checkpoints.sqlite3"
    cfg = {"configurable": {"thread_id": "persist-1"}}

    def _echo_node(state: _MiniState):
        last = state["messages"][-1]
        return {"messages": [AIMessage(content=f"echo:{last.content}")]}

    def _build_graph(conn: sqlite3.Connection):
        saver = SqliteSaver(conn)
        saver.setup()
        g = StateGraph(_MiniState)
        g.add_node("echo", _echo_node)
        g.add_edge(START, "echo")
        return g.compile(checkpointer=saver), saver

    # Process run #1
    conn1 = sqlite3.connect(str(db_path), check_same_thread=False)
    agent1, _ = _build_graph(conn1)
    agent1.invoke(
        {"messages": [SystemMessage(content="sys"), HumanMessage(content="hello")]},
        config=cfg,
    )
    conn1.close()

    # Process run #2 (fresh connection simulates restart)
    conn2 = sqlite3.connect(str(db_path), check_same_thread=False)
    agent2, saver2 = _build_graph(conn2)
    state = agent2.get_state(cfg)
    msgs = (state.values or {}).get("messages", [])
    assert len(msgs) == 3
    assert msgs[1].content == "hello"
    assert msgs[2].content == "echo:hello"

    # Delete removes checkpoints cleanly
    saver2.delete_thread("persist-1")
    after_delete = agent2.get_state(cfg)
    assert not (after_delete.values or {}).get("messages")
    conn2.close()


def test_serialize_messages_preserves_tool_traces_and_hides_system() -> None:
    raw: list[BaseMessage] = [
        SystemMessage(content="internal prompt"),
        HumanMessage(id="u1", content="Check corridor A"),
        AIMessage(
            id="a1",
            content="",
            tool_calls=[{"id": "tc1", "name": "fetch_corridor_conditions", "args": {"corridor": "A"}}],
        ),
        ToolMessage(name="fetch_corridor_conditions", content="Temp: 4C", tool_call_id="tc1"),
        AIMessage(id="a2", content="Corridor A is normal."),
    ]
    serialized = serialize_messages(raw)
    assert len(serialized) == 2
    assert serialized[0] == {"id": "u1", "role": "user", "content": "Check corridor A"}
    assert serialized[1]["role"] == "assistant"
    assert serialized[1]["content"] == "Corridor A is normal."
    assert serialized[1]["traces"] == [
        {"type": "tool_input", "name": "fetch_corridor_conditions", "args": {"corridor": "A"}},
        {"type": "tool_output", "name": "fetch_corridor_conditions", "content": "Temp: 4C"},
    ]
