/** Shared TypeScript interfaces matching the FastAPI backend responses and UI state. */

export type ThinkingLevel = "low" | "medium" | "high" | "xhigh";

export type ThemeMode = "light" | "dark" | "system";

export type SettingsTab = "appearance" | "models" | "connection" | "workspace" | "about";

export interface HealthResponse {
  status: string;
  environment: string;
  qdrant_collection: string;
}

export interface ModelSpec {
  id: string;
  label: string;
  provider: string;
  model_name: string;
  supports_thinking: boolean;
  default_thinking_level: ThinkingLevel | null;
  description: string;
}

export interface ModelsResponse {
  models: ModelSpec[];
  default_model_id: string;
  thinking_levels: ThinkingLevel[];
}

export type ToolTrace =
  | { type: "tool_input"; name: string; args: Record<string, unknown> }
  | { type: "tool_output"; name: string; content: string };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  traces?: ToolTrace[];
  error?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  updatedAt: number;
}

export interface ThreadSummary {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
}

export interface ThreadDetail extends ThreadSummary {
  messages: ChatMessage[];
}

export interface ChatRequestPayload {
  thread_id: string;
  message: string;
  model_id: string | null;
  thinking_level: ThinkingLevel | null;
  first_turn: boolean;
}

export interface AuditRow {
  LogID: number;
  Timestamp: string;
  SessionID: string;
  NodeExecuted: string;
  ToolName: string;
  Content: string;
}

export interface AuditResponse {
  rows: AuditRow[];
  count: number;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_prev: boolean;
  has_next: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  system_role: "admin" | "user" | string;
  needs_setup: boolean;
  disabled: boolean;
}

export interface SetupStatusResponse {
  needs_setup: boolean;
  allow_registration: boolean;
  backend: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  expires_in: number;
}

export type MCPTransport = "stdio" | "http" | "sse";

export interface MCPServerConfig {
  enabled: boolean;
  transport: MCPTransport;
  description: string;
  command: string;
  args: string[];
  url: string;
  headers: Record<string, string>;
  env: Record<string, string>;
}

export interface MCPConfig {
  mcp_servers: Record<string, MCPServerConfig>;
}
