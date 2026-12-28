"use client";

/** Dedicated Settings page (/settings) modeled after DeerFlow's tabbed settings dialog. */

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Database,
  Info,
  Menu,
  Monitor,
  Moon,
  Palette,
  Snowflake,
  Sun,
  Trash2,
  Wrench,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import type { ThemeMode, ThinkingLevel } from "@/lib/types";

type SettingsTab = "appearance" | "models" | "connection" | "workspace" | "about";

const TABS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "models", label: "Models", icon: Bot },
  { id: "connection", label: "Connection", icon: Database },
  { id: "workspace", label: "Workspace", icon: Wrench },
  { id: "about", label: "About", icon: Info },
];

function SettingsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const paramTab = searchParams.get("tab") as SettingsTab | null;
  const activeTab: SettingsTab =
    paramTab && TABS.some((t) => t.id === paramTab) ? paramTab : "appearance";

  const setActiveTab = (tab: SettingsTab) => {
    router.replace(tab === "appearance" ? "/settings" : `/settings?tab=${tab}`, {
      scroll: false,
    });
  };

  const {
    theme,
    setTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    setMobileSidebarOpen,
    models,
    thinkingLevels,
    selectedModelId,
    setSelectedModelId,
    thinkingLevel,
    setThinkingLevel,
    activeSpec,
    activeModelBadge,
    apiOnline,
    environment,
    qdrantCollection,
    threadId,
    threads,
    configError,
    isStreaming,
    resetSession,
    clearAllThreads,
  } = useWorkspace();

  const themeOptions: { id: ThemeMode; label: string; description: string; icon: typeof Sun }[] = [
    { id: "light", label: "Light", description: "Warm alabaster & forest pine", icon: Sun },
    { id: "dark", label: "Dark", description: "Warm obsidian & sage pine", icon: Moon },
    { id: "system", label: "System", description: "Match your device setting", icon: Monitor },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <header className="h-14 px-4 md:px-6 border-b border-border/70 bg-background/80 backdrop-blur-sm flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Open sidebar"
            className="md:hidden h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
          <h1 className="text-sm font-semibold text-foreground">Settings</h1>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to chat
        </Link>
      </header>

      {/* Two-column DeerFlow settings shell */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 md:px-6 py-6 md:py-8 flex flex-col md:flex-row gap-6 md:gap-8">
          {/* Left nav tabs */}
          <nav className="md:w-52 shrink-0 flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-secondary text-foreground font-medium"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right content pane */}
          <div className="flex-1 min-w-0 space-y-6">
            {activeTab === "appearance" && (
              <section className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">Appearance</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Choose your color theme and default sidebar layout.
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Theme
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {themeOptions.map(({ id, label, description, icon: Icon }) => {
                      const active = theme === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTheme(id)}
                          className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                            active
                              ? "border-accent bg-accent-soft"
                              : "border-border bg-card hover:bg-secondary/60"
                          }`}
                        >
                          <Icon
                            className={`h-5 w-5 mb-2.5 ${
                              active ? "text-accent" : "text-muted-foreground"
                            }`}
                          />
                          <p className="text-sm font-medium text-foreground">{label}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Collapsed sidebar</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Show only the compact icon rail on desktop screens.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sidebarCollapsed}
                    onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                    className={`relative h-6 w-11 rounded-full transition-colors cursor-pointer shrink-0 ${
                      sidebarCollapsed ? "bg-primary" : "bg-muted border border-border"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        sidebarCollapsed ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </section>
            )}

            {activeTab === "models" && (
              <section className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">Models</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Configure the active LLM and reasoning effort for dispatch queries.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                  <div>
                    <label
                      htmlFor="settings-model"
                      className="block text-xs font-medium text-foreground mb-1.5"
                    >
                      Active model
                    </label>
                    <select
                      id="settings-model"
                      value={selectedModelId}
                      onChange={(e) => setSelectedModelId(e.target.value)}
                      disabled={models.length === 0 || isStreaming}
                      className="w-full rounded-lg bg-background border border-border px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-accent disabled:opacity-50"
                    >
                      {models.length === 0 ? (
                        <option value="">
                          {configError ? "Backend offline" : "Loading models..."}
                        </option>
                      ) : (
                        models.map((spec) => (
                          <option key={spec.id} value={spec.id}>
                            {spec.label} ({spec.provider})
                          </option>
                        ))
                      )}
                    </select>
                    {activeSpec?.description && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {activeSpec.description}
                      </p>
                    )}
                  </div>

                  {activeSpec?.supports_thinking && (
                    <div>
                      <label
                        htmlFor="settings-thinking"
                        className="block text-xs font-medium text-foreground mb-1.5"
                      >
                        Reasoning effort
                      </label>
                      <select
                        id="settings-thinking"
                        value={thinkingLevel ?? activeSpec.default_thinking_level ?? "high"}
                        onChange={(e) => setThinkingLevel(e.target.value as ThinkingLevel)}
                        disabled={isStreaming}
                        className="w-full rounded-lg bg-background border border-border px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-accent capitalize disabled:opacity-50"
                      >
                        {thinkingLevels.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Current runtime badge</span>
                    <code className="font-mono text-accent bg-accent-soft px-2 py-0.5 rounded">
                      {activeModelBadge}
                    </code>
                  </div>
                </div>
              </section>
            )}

            {activeTab === "connection" && (
              <section className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">Connection</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Live backend health, vector store collection, and session diagnostics.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card divide-y divide-border">
                  <div className="p-4 flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">FastAPI status</span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        apiOnline === true
                          ? "bg-emerald-500/15 text-emerald-500"
                          : apiOnline === false
                          ? "bg-rose-500/15 text-rose-500"
                          : "bg-secondary text-muted-foreground"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          apiOnline === true
                            ? "bg-emerald-500"
                            : apiOnline === false
                            ? "bg-rose-500"
                            : "bg-muted-foreground"
                        }`}
                      />
                      {apiOnline === true ? "Online" : apiOnline === false ? "Offline" : "Checking"}
                    </span>
                  </div>
                  <div className="p-4 flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Environment</span>
                    <code className="font-mono text-xs text-foreground bg-secondary px-2 py-0.5 rounded">
                      {environment}
                    </code>
                  </div>
                  <div className="p-4 flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Qdrant collection</span>
                    <code className="font-mono text-xs text-accent bg-accent-soft px-2 py-0.5 rounded">
                      {qdrantCollection}
                    </code>
                  </div>
                  <div className="p-4 flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">Active thread ID</span>
                    <code className="font-mono text-xs text-foreground truncate max-w-[260px]">
                      {threadId || "initializing..."}
                    </code>
                  </div>
                </div>

                {configError && (
                  <p className="text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-xl p-3.5">
                    {configError}
                  </p>
                )}
              </section>
            )}

            {activeTab === "workspace" && (
              <section className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">Workspace</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Manage your current dispatch session and locally saved chat history.
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card divide-y divide-border">
                  <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">Reset active session</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Starts a fresh thread ID and clears the current message view.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={resetSession}
                      disabled={isStreaming}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-secondary hover:bg-muted border border-border text-foreground transition-colors cursor-pointer disabled:opacity-50"
                    >
                      New session
                    </button>
                  </div>

                  <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        Clear saved chat history ({threads.length})
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Permanently removes recent chats stored in this browser.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={clearAllThreads}
                      disabled={isStreaming || threads.length === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-destructive/10 hover:bg-destructive/20 border border-destructive/30 text-destructive transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear all
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === "about" && (
              <section className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-accent-soft border border-accent/25 flex items-center justify-center">
                    <Snowflake className="h-5 w-5 text-accent" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-foreground">
                      Cold-Chain Dispatch Console
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Forward Deployed Engineering Workspace
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-card p-5 space-y-3 text-sm text-muted-foreground leading-relaxed">
                  <p>
                    This frontend connects directly to the Cold-Chain Logistics FastAPI backend
                    using Server-Sent Events (SSE) for real-time agent reasoning, tool input/output
                    tracing, and compliance audit inspection.
                  </p>
                  <p>
                    The visual layout, warm neutral light/dark palette, collapsible icon sidebar,
                    floating composer, and tabbed settings are inspired by the DeerFlow frontend
                    architecture, built directly inside this Next.js 16 + Tailwind CSS v4 app.
                  </p>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
          Loading settings...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
