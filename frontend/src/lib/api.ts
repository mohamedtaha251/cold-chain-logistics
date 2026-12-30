/** Typed API client for communicating with the FastAPI backend. */

import type {
  AuditResponse,
  AuthSessionResponse,
  AuthUser,
  ChatRequestPayload,
  HealthResponse,
  MCPConfig,
  MCPServerConfig,
  ModelsResponse,
  SetupStatusResponse,
  ThreadDetail,
  ThreadSummary,
} from "./types";

// Only public backend URL is exposed to the browser; all secrets stay in FastAPI.
const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Read the non-HttpOnly csrf_token cookie so mutations can echo X-CSRF-Token. */
function getCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const csrf = getCsrfToken();
  if (csrf) {
    headers["X-CSRF-Token"] = csrf;
  }
  return headers;
}

async function readErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string };
    if (body.detail) return body.detail;
  } catch {
    // Keep default message
  }
  return fallback;
}

// ── Auth API ──────────────────────────────────────────────────────────────

export async function fetchSetupStatus(): Promise<SetupStatusResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/setup-status`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Setup check failed (${res.status})`));
  }
  return res.json();
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Unauthorized (${res.status})`));
  }
  return res.json();
}

export async function initializeAdmin(
  email: string,
  password: string,
  rememberMe = true
): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/initialize`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, remember_me: rememberMe }),
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Setup failed (${res.status})`));
  }
  return res.json();
}

export async function registerAccount(
  email: string,
  password: string,
  rememberMe = true
): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/register`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, remember_me: rememberMe }),
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Registration failed (${res.status})`));
  }
  return res.json();
}

export async function loginAccount(
  email: string,
  password: string,
  rememberMe = true
): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, remember_me: rememberMe }),
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Login failed (${res.status})`));
  }
  return res.json();
}

export async function logoutAccount(): Promise<void> {
  await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
    method: "POST",
    credentials: "include",
  });
}

// ── Core App API ──────────────────────────────────────────────────────────

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE_URL}/health`, { cache: "no-store" });
  if (!res.ok) {
    throw new ApiError(res.status, `Health check failed (${res.status})`);
  }
  return res.json();
}

export async function fetchModels(): Promise<ModelsResponse> {
  const res = await fetch(`${API_BASE_URL}/api/models`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiError(res.status, `Failed to load models (${res.status})`);
  }
  return res.json();
}

export async function fetchAuditLogs(
  username: string,
  password: string,
  page = 1,
  pageSize = 10
): Promise<AuditResponse> {
  const res = await fetch(`${API_BASE_URL}/api/audit`, {
    method: "POST",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ username, password, page, page_size: pageSize }),
  });

  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Request failed (${res.status})`));
  }
  return res.json();
}

export interface StreamHandlers {
  onStatus?: (data: { label: string; state: string }) => void;
  onToolInput?: (data: { name: string; args: Record<string, unknown> }) => void;
  onToolOutput?: (data: { name: string; content: string }) => void;
  onFinal?: (data: { content: string; model_id: string; thinking_level: string | null }) => void;
  onError?: (data: { message: string }) => void;
}

/** Stream Server-Sent Events (SSE) from POST /api/chat using fetch + ReadableStream. */
export async function streamChat(
  payload: ChatRequestPayload,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/chat`, {
    method: "POST",
    credentials: "include",
    headers: authHeaders({
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    }),
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let detail = `Chat request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // Keep default status message
    }
    throw new ApiError(res.status, detail);
  }

  if (!res.body) {
    throw new ApiError(500, "Response stream is unavailable.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    const parsed = JSON.parse(rawData);

    switch (eventName) {
      case "status":
        handlers.onStatus?.(parsed);
        break;
      case "tool_input":
        handlers.onToolInput?.(parsed);
        break;
      case "tool_output":
        handlers.onToolOutput?.(parsed);
        break;
      case "final":
        handlers.onFinal?.(parsed);
        break;
      case "error":
        handlers.onError?.(parsed);
        break;
      default:
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      if (frame.trim()) dispatchFrame(frame);
    }
  }

  if (buffer.trim()) {
    dispatchFrame(buffer);
  }
}

// ── MCP Config API ────────────────────────────────────────────────────────

export async function fetchMCPConfig(): Promise<MCPConfig> {
  const res = await fetch(`${API_BASE_URL}/api/mcp/config`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to load MCP servers (${res.status})`));
  }
  return res.json();
}

export async function saveMCPServer(
  serverName: string,
  server: MCPServerConfig
): Promise<MCPConfig> {
  const res = await fetch(`${API_BASE_URL}/api/mcp/config/server`, {
    method: "PUT",
    credentials: "include",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ server_name: serverName, server }),
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to save MCP server (${res.status})`));
  }
  return res.json();
}

export async function toggleMCPServer(
  serverName: string,
  enabled: boolean
): Promise<MCPConfig> {
  const res = await fetch(
    `${API_BASE_URL}/api/mcp/config/servers/${encodeURIComponent(serverName)}/state`,
    {
      method: "PATCH",
      credentials: "include",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ enabled }),
    }
  );
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to toggle MCP server (${res.status})`));
  }
  return res.json();
}

export async function deleteMCPServer(serverName: string): Promise<MCPConfig> {
  const res = await fetch(
    `${API_BASE_URL}/api/mcp/config/servers/${encodeURIComponent(serverName)}`,
    {
      method: "DELETE",
      credentials: "include",
      headers: authHeaders(),
    }
  );
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to delete MCP server (${res.status})`));
  }
  return res.json();
}

// ── Persisted Threads API ─────────────────────────────────────────────────

export async function fetchThreads(): Promise<ThreadSummary[]> {
  const res = await fetch(`${API_BASE_URL}/api/threads`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to load threads (${res.status})`));
  }
  const data = (await res.json()) as { threads: ThreadSummary[] };
  return data.threads;
}

export async function fetchThreadDetail(threadId: string): Promise<ThreadDetail> {
  const res = await fetch(`${API_BASE_URL}/api/threads/${encodeURIComponent(threadId)}`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to load thread (${res.status})`));
  }
  return res.json();
}

export async function deleteThreadApi(threadId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/threads/${encodeURIComponent(threadId)}`, {
    method: "DELETE",
    credentials: "include",
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to delete thread (${res.status})`));
  }
}

export async function clearThreadsApi(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/threads`, {
    method: "DELETE",
    credentials: "include",
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new ApiError(res.status, await readErrorDetail(res, `Failed to clear threads (${res.status})`));
  }
}
