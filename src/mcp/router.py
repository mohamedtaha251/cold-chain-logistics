"""Minimal DeerFlow-style MCP server config API backed by data/mcp_servers.json."""

from __future__ import annotations

import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/mcp/config", tags=["mcp"])

_CONFIG_PATH = Path(__file__).resolve().parents[2] / "data" / "mcp_servers.json"
_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")

# Pre-seeded example MCP integration (disabled until the operator supplies credentials).
_DEFAULT_SERVERS: dict[str, dict[str, Any]] = {
    "gmail": {
        "enabled": False,
        "transport": "stdio",
        "command": "npx",
        "args": ["-y", "@gongrzhe/server-gmail-autoauth-mcp"],
        "url": "",
        "headers": {},
        "env": {
            "GMAIL_CREDENTIALS_PATH": "$GMAIL_CREDENTIALS_PATH",
            "GMAIL_OAUTH_PATH": "$GMAIL_OAUTH_PATH",
        },
        "description": "Gmail MCP server to read, search, draft, and send emails from your inbox.",
    }
}


class MCPServerConfig(BaseModel):
    enabled: bool = False
    transport: Literal["stdio", "http", "sse"] = "http"
    description: str = ""
    command: str = ""
    args: list[str] = Field(default_factory=list)
    url: str = ""
    headers: dict[str, str] = Field(default_factory=dict)
    env: dict[str, str] = Field(default_factory=dict)


class UpsertMCPServerRequest(BaseModel):
    server_name: str
    server: MCPServerConfig


class ToggleMCPServerRequest(BaseModel):
    enabled: bool


def _read_store() -> dict[str, dict[str, Any]]:
    if not _CONFIG_PATH.exists():
        _write_store(_DEFAULT_SERVERS)
        return dict(_DEFAULT_SERVERS)
    try:
        raw = json.loads(_CONFIG_PATH.read_text(encoding="utf-8"))
        servers = raw.get("mcp_servers")
        return servers if isinstance(servers, dict) else {}
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=500, detail=f"Failed to read MCP config: {exc}") from exc


def _write_store(servers: dict[str, dict[str, Any]]) -> None:
    _CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps({"mcp_servers": servers}, indent=2)
    fd, tmp_path = tempfile.mkstemp(dir=_CONFIG_PATH.parent, prefix=".mcp_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
        os.replace(tmp_path, _CONFIG_PATH)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _validate_name(name: str) -> str:
    cleaned = name.strip()
    if not _NAME_RE.match(cleaned):
        raise HTTPException(
            status_code=400,
            detail="Server name must be 1-64 chars: letters, numbers, '-' or '_'.",
        )
    return cleaned


@router.get("")
def get_mcp_config() -> dict[str, Any]:
    """Return all configured MCP servers (seeds Gmail on first run)."""
    return {"mcp_servers": _read_store()}


@router.put("/server")
def upsert_mcp_server(payload: UpsertMCPServerRequest) -> dict[str, Any]:
    """Create or replace a single MCP server configuration."""
    name = _validate_name(payload.server_name)
    server = payload.server
    if server.transport == "stdio" and not server.command.strip():
        raise HTTPException(status_code=400, detail="stdio servers require a command.")
    if server.transport in {"http", "sse"} and not server.url.strip():
        raise HTTPException(status_code=400, detail="http/sse servers require a URL.")

    servers = _read_store()
    servers[name] = server.model_dump()
    _write_store(servers)
    return {"mcp_servers": servers}


@router.patch("/servers/{server_name}/state")
def toggle_mcp_server(server_name: str, payload: ToggleMCPServerRequest) -> dict[str, Any]:
    """Enable or disable an existing MCP server."""
    name = _validate_name(server_name)
    servers = _read_store()
    if name not in servers:
        raise HTTPException(status_code=404, detail=f"MCP server '{name}' not found.")
    servers[name]["enabled"] = payload.enabled
    _write_store(servers)
    return {"mcp_servers": servers}


@router.delete("/servers/{server_name}")
def delete_mcp_server(server_name: str) -> dict[str, Any]:
    """Delete an MCP server configuration."""
    name = _validate_name(server_name)
    servers = _read_store()
    if name not in servers:
        raise HTTPException(status_code=404, detail=f"MCP server '{name}' not found.")
    del servers[name]
    _write_store(servers)
    return {"mcp_servers": servers}
