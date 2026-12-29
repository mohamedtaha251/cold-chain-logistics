"use client";

/** DeerFlow-style MCP Integrations window with server cards, filters, and Add/Configure modal. */

import { useEffect, useMemo, useState } from "react";
import {
  Blocks,
  Loader2,
  Mail,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Server,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  ApiError,
  deleteMCPServer,
  fetchMCPConfig,
  saveMCPServer,
  toggleMCPServer,
} from "@/lib/api";
import type { MCPServerConfig, MCPTransport } from "@/lib/types";

type StatusFilter = "all" | "enabled" | "disabled";

const GMAIL_PRESET: { name: string; config: MCPServerConfig } = {
  name: "gmail",
  config: {
    enabled: false,
    transport: "stdio",
    command: "npx",
    args: ["-y", "@gongrzhe/server-gmail-autoauth-mcp"],
    url: "",
    headers: {},
    env: {
      GMAIL_CREDENTIALS_PATH: "$GMAIL_CREDENTIALS_PATH",
      GMAIL_OAUTH_PATH: "$GMAIL_OAUTH_PATH",
    },
    description:
      "Gmail MCP server to read, search, draft, and send emails from your inbox.",
  },
};

const EMPTY_CONFIG: MCPServerConfig = {
  enabled: false,
  transport: "http",
  description: "",
  command: "",
  args: [],
  url: "",
  headers: {},
  env: {},
};

function ServerIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes("gmail") || lower.includes("mail")) {
    return (
      <div className="h-10 w-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
        <Mail className="h-5 w-5 text-rose-500" />
      </div>
    );
  }
  return (
    <div className="h-10 w-10 rounded-xl bg-accent-soft border border-accent/25 flex items-center justify-center shrink-0">
      <Server className="h-5 w-5 text-accent" />
    </div>
  );
}

export function McpIntegrations() {
  const { setMobileSidebarOpen } = useWorkspace();
  const [servers, setServers] = useState<Record<string, MCPServerConfig>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [busyName, setBusyName] = useState<string | null>(null);

  // Add/Edit dialog state
  const [editorMode, setEditorMode] = useState<"add" | "edit" | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draft, setDraft] = useState<MCPServerConfig>(EMPTY_CONFIG);
  const [argsText, setArgsText] = useState("");
  const [kvText, setKvText] = useState("{}");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchMCPConfig()
      .then((data) => {
        if (active) setServers(data.mcp_servers);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "Failed to load MCP servers.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Escape closes any open modal.
  useEffect(() => {
    if (!editorMode && !pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEditorMode(null);
        setPendingDelete(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorMode, pendingDelete]);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(servers)
      .filter(([name, cfg]) => {
        if (filter === "enabled" && !cfg.enabled) return false;
        if (filter === "disabled" && cfg.enabled) return false;
        if (!q) return true;
        return (
          name.toLowerCase().includes(q) ||
          (cfg.description || "").toLowerCase().includes(q) ||
          (cfg.transport || "").toLowerCase().includes(q)
        );
      })
      .sort(([a], [b]) => a.localeCompare(b));
  }, [servers, query, filter]);

  const openAdd = (preset?: { name: string; config: MCPServerConfig }) => {
    const base = preset ? preset.config : EMPTY_CONFIG;
    setDraftName(preset ? preset.name : "");
    setDraft({ ...base });
    setArgsText((base.args || []).join(" "));
    setKvText(
      JSON.stringify(
        base.transport === "stdio" ? base.env || {} : base.headers || {},
        null,
        2
      )
    );
    setFormError(null);
    setEditorMode("add");
  };

  const openEdit = (name: string, cfg: MCPServerConfig) => {
    setDraftName(name);
    setDraft({ ...cfg });
    setArgsText((cfg.args || []).join(" "));
    setKvText(
      JSON.stringify(
        cfg.transport === "stdio" ? cfg.env || {} : cfg.headers || {},
        null,
        2
      )
    );
    setFormError(null);
    setEditorMode("edit");
  };

  const handleToggle = async (name: string, nextEnabled: boolean) => {
    setBusyName(name);
    setError(null);
    try {
      const data = await toggleMCPServer(name, nextEnabled);
      setServers(data.mcp_servers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update server state.");
    } finally {
      setBusyName(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = draftName.trim();
    if (!name) {
      setFormError("Server name is required.");
      return;
    }

    let kv: Record<string, string> = {};
    try {
      const parsed = JSON.parse(kvText || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Expected a JSON object.");
      }
      kv = Object.fromEntries(
        Object.entries(parsed).map(([k, v]) => [k, String(v)])
      );
    } catch {
      setFormError(
        draft.transport === "stdio"
          ? "Env must be a valid JSON object of strings."
          : "Headers must be a valid JSON object of strings."
      );
      return;
    }

    const payload: MCPServerConfig = {
      ...draft,
      args: argsText
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
      env: draft.transport === "stdio" ? kv : {},
      headers: draft.transport === "stdio" ? {} : kv,
    };

    setSaving(true);
    try {
      const data = await saveMCPServer(name, payload);
      setServers(data.mcp_servers);
      setEditorMode(null);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Failed to save MCP server.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setBusyName(pendingDelete);
    setError(null);
    try {
      const data = await deleteMCPServer(pendingDelete);
      setServers(data.mcp_servers);
      setPendingDelete(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete MCP server.");
    } finally {
      setBusyName(null);
    }
  };

  const enabledCount = Object.values(servers).filter((s) => s.enabled).length;

  return (
    <div className="flex flex-col h-full min-h-0 bg-background">
      {/* Top bar matching DeerFlow Capability Center */}
      <header className="h-14 shrink-0 border-b border-border px-4 md:px-8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Open sidebar"
            className="md:hidden h-8 w-8 rounded-lg flex items-center justify-center hover:bg-secondary text-foreground cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
          <span>Workspace</span>
          <span className="opacity-40">/</span>
          <span className="text-foreground font-medium truncate">
            MCP Integrations
          </span>
        </div>

        <button
          type="button"
          onClick={() => openAdd()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 transition-opacity cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add MCP Server</span>
        </button>
      </header>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-10 space-y-6">
          {/* Title & search */}
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <h1 className="text-[26px] font-semibold tracking-tight text-foreground flex items-center gap-2.5">
                <Blocks className="h-6 w-6 text-accent" />
                MCP Integrations
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Connect external tools like Gmail over Model Context Protocol.{" "}
                <span className="text-foreground font-medium">
                  {enabledCount} enabled
                </span>{" "}
                of {Object.keys(servers).length} configured.
              </p>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search MCP servers..."
                className="w-full h-9 rounded-xl border border-border bg-card ps-9 pe-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1.5 border-b border-border pb-3">
            {(["all", "enabled", "disabled"] as StatusFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                  filter === tab
                    ? "bg-accent-soft text-accent"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          )}

          {/* Server list */}
          {loading ? (
            <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin me-2 text-accent" />
              Loading MCP servers...
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/50 py-16 px-6 text-center space-y-3">
              <Blocks className="h-8 w-8 mx-auto text-muted-foreground/60" />
              <p className="text-sm font-medium text-foreground">
                No MCP servers match your view
              </p>
              <p className="text-xs text-muted-foreground">
                Add a server manually or start with the Gmail preset.
              </p>
              <button
                type="button"
                onClick={() => openAdd(GMAIL_PRESET)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5 text-rose-500" />
                Add Gmail MCP
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {entries.map(([name, cfg]) => {
                const isBusy = busyName === name;
                return (
                  <div
                    key={name}
                    className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-4 hover:border-accent/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <ServerIcon name={name} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-foreground truncate">
                              {name}
                            </h3>
                            <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                              {cfg.transport}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                cfg.enabled
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {cfg.enabled ? "Enabled" : "Disabled"}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                            {cfg.description || "No description provided."}
                          </p>
                        </div>
                      </div>

                      {/* Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={cfg.enabled}
                        aria-label={`Toggle ${name}`}
                        disabled={isBusy}
                        onClick={() => void handleToggle(name, !cfg.enabled)}
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                          cfg.enabled ? "bg-accent" : "bg-muted-foreground/30"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                            cfg.enabled ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="rounded-lg bg-background border border-border px-3 py-2 text-[11px] font-mono text-muted-foreground truncate">
                      {cfg.transport === "stdio"
                        ? `${cfg.command} ${(cfg.args || []).join(" ")}`.trim()
                        : cfg.url || "No URL configured"}
                    </div>

                    <div className="flex items-center justify-end gap-2 mt-auto pt-1">
                      <button
                        type="button"
                        onClick={() => openEdit(name, cfg)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-secondary transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Configure
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(name)}
                        disabled={isBusy}
                        aria-label={`Delete ${name}`}
                        className="inline-flex items-center justify-center rounded-lg border border-border bg-background p-1.5 text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Add / Configure Modal Dialog */}
      {editorMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setEditorMode(null)}
          />
          <form
            onSubmit={handleSave}
            className="relative z-10 w-full max-w-lg rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="h-14 px-5 border-b border-border flex items-center justify-between bg-background shrink-0">
              <h2 className="text-base font-semibold text-foreground">
                {editorMode === "add"
                  ? "Add MCP Server"
                  : `Configure ${draftName}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                aria-label="Close modal"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-sm">
              {editorMode === "add" && (
                <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2">
                  <span className="text-xs text-muted-foreground">
                    Quick template:
                  </span>
                  <button
                    type="button"
                    onClick={() => openAdd(GMAIL_PRESET)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-500 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Load Gmail Preset
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Server Name
                </label>
                <input
                  type="text"
                  value={draftName}
                  disabled={editorMode === "edit"}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="e.g. gmail"
                  className="w-full h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, description: e.target.value }))
                  }
                  placeholder="What tools does this MCP server provide?"
                  className="w-full h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Transport
                </label>
                <select
                  value={draft.transport}
                  onChange={(e) => {
                    const next = e.target.value as MCPTransport;
                    setDraft((d) => ({ ...d, transport: next }));
                    setKvText(
                      JSON.stringify(
                        next === "stdio" ? draft.env || {} : draft.headers || {},
                        null,
                        2
                      )
                    );
                  }}
                  className="w-full h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
                >
                  <option value="http">HTTP (Streamable HTTP)</option>
                  <option value="sse">SSE</option>
                  <option value="stdio">stdio (local command)</option>
                </select>
              </div>

              {draft.transport === "stdio" ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Command
                    </label>
                    <input
                      type="text"
                      value={draft.command}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, command: e.target.value }))
                      }
                      placeholder="npx"
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Arguments (space-separated)
                    </label>
                    <input
                      type="text"
                      value={argsText}
                      onChange={(e) => setArgsText(e.target.value)}
                      placeholder="-y @gongrzhe/server-gmail-autoauth-mcp"
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Server URL
                  </label>
                  <input
                    type="url"
                    value={draft.url}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, url: e.target.value }))
                    }
                    placeholder="https://example.com/mcp"
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  {draft.transport === "stdio"
                    ? "Environment Variables (JSON)"
                    : "HTTP Headers (JSON)"}
                </label>
                <textarea
                  rows={4}
                  value={kvText}
                  onChange={(e) => setKvText(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, enabled: e.target.checked }))
                  }
                  className="rounded border-border accent-accent"
                />
                Enable server immediately after saving
              </label>

              {formError && (
                <p className="text-xs text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-border bg-background flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Server
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setPendingDelete(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-card border border-border shadow-2xl p-5 space-y-4">
            <h3 className="text-base font-semibold text-foreground">
              Remove &ldquo;{pendingDelete}&rdquo;?
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              This removes the server definition from your MCP configuration.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyName === pendingDelete}
                onClick={() => void handleDelete()}
                className="rounded-lg bg-destructive px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
