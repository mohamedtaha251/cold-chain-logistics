"use client";

/** Shared two-column tabbed Settings content used by both SettingsDialog and /settings. */

import {
  Bot,
  Database,
  Globe,
  Info,
  Monitor,
  Moon,
  Palette,
  Snowflake,
  Sun,
  Trash2,
  Wrench,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  isLocale,
  useI18n,
} from "@/lib/i18n";
import type { SettingsTab, ThemeMode, ThinkingLevel } from "@/lib/types";

export const SETTINGS_TABS: { id: SettingsTab; icon: typeof Palette }[] = [
  { id: "appearance", icon: Palette },
  { id: "models", icon: Bot },
  { id: "connection", icon: Database },
  { id: "workspace", icon: Wrench },
  { id: "about", icon: Info },
];

interface SettingsPanelProps {
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
}

export function SettingsPanel({ activeTab, onTabChange }: SettingsPanelProps) {
  const { locale, changeLocale, t } = useI18n();
  const {
    theme,
    setTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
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
    { id: "light", label: t.settings.appearance.light, description: t.settings.appearance.lightDesc, icon: Sun },
    { id: "dark", label: t.settings.appearance.dark, description: t.settings.appearance.darkDesc, icon: Moon },
    { id: "system", label: t.settings.appearance.system, description: t.settings.appearance.systemDesc, icon: Monitor },
  ];

  return (
    <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
      {/* Nav tabs */}
      <nav className="md:w-52 shrink-0 flex md:flex-col gap-1 overflow-x-auto p-3 md:p-4 border-b md:border-b-0 md:border-e border-border bg-sidebar/50">
        {SETTINGS_TABS.map(({ id, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "bg-accent-soft text-accent font-medium"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-accent" : ""}`} />
              <span>{t.settings.tabs[id]}</span>
            </button>
          );
        })}
      </nav>

      {/* Content pane */}
      <div className="flex-1 min-w-0 overflow-y-auto p-5 md:p-6 space-y-6">
        {activeTab === "appearance" && (
          <section className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {t.settings.appearance.title}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {t.settings.appearance.description}
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t.settings.appearance.themeHeading}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {themeOptions.map(({ id, label, description, icon: Icon }) => {
                  const active = theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTheme(id)}
                      className={`text-start p-4 rounded-xl border transition-all cursor-pointer ${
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

            {/* Language section mirroring DeerFlow AppearanceSettingsPage */}
            <div className="border-t border-border pt-6 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Globe className="h-4 w-4 text-accent" />
                  {t.settings.appearance.languageTitle}
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {t.settings.appearance.languageDescription}
                </p>
              </div>
              <select
                aria-label={t.settings.appearance.languageLabel}
                value={locale}
                onChange={(e) => {
                  if (isLocale(e.target.value)) {
                    changeLocale(e.target.value);
                  }
                }}
                className="w-full sm:w-[220px] rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent cursor-pointer"
              >
                {SUPPORTED_LOCALES.map((code) => (
                  <option key={code} value={code}>
                    {TRANSLATIONS[code].locale.localName}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-foreground">
                  {t.settings.appearance.collapsedSidebarTitle}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t.settings.appearance.collapsedSidebarDesc}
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
                  className={`absolute top-0.5 start-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    sidebarCollapsed
                      ? "translate-x-5 rtl:-translate-x-5"
                      : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </section>
        )}

        {activeTab === "models" && (
          <section className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {t.settings.models.title}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {t.settings.models.description}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 space-y-4">
              <div>
                <label
                  htmlFor="settings-model"
                  className="block text-xs font-medium text-foreground mb-1.5"
                >
                  {t.settings.models.activeModel}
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
                      {configError
                        ? t.settings.models.backendOffline
                        : t.settings.models.loadingModels}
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
                    {t.settings.models.reasoningEffort}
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
                <span className="text-muted-foreground">
                  {t.settings.models.currentBadge}
                </span>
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
              <h2 className="text-lg font-semibold text-foreground">
                {t.settings.connection.title}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {t.settings.connection.description}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card divide-y divide-border">
              <div className="p-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-muted-foreground">
                  {t.settings.connection.fastapiStatus}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    apiOnline === true
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : apiOnline === false
                      ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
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
                  {apiOnline === true
                    ? t.common.online
                    : apiOnline === false
                    ? t.common.offline
                    : t.common.checking}
                </span>
              </div>
              <div className="p-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-muted-foreground">
                  {t.settings.connection.environment}
                </span>
                <code className="font-mono text-xs text-foreground bg-secondary px-2 py-0.5 rounded">
                  {environment}
                </code>
              </div>
              <div className="p-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-muted-foreground">
                  {t.settings.connection.qdrantCollection}
                </span>
                <code className="font-mono text-xs text-accent bg-accent-soft px-2 py-0.5 rounded">
                  {qdrantCollection}
                </code>
              </div>
              <div className="p-4 flex items-center justify-between gap-4 text-sm">
                <span className="text-muted-foreground">
                  {t.settings.connection.activeThreadId}
                </span>
                <code className="font-mono text-xs text-foreground truncate max-w-[260px]">
                  {threadId || t.settings.connection.initializing}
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
              <h2 className="text-lg font-semibold text-foreground">
                {t.settings.workspace.title}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {t.settings.workspace.description}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card divide-y divide-border">
              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {t.settings.workspace.resetTitle}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t.settings.workspace.resetDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetSession}
                  disabled={isStreaming}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-secondary hover:bg-muted border border-border text-foreground transition-colors cursor-pointer disabled:opacity-50"
                >
                  {t.settings.workspace.newSession}
                </button>
              </div>

              <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {t.settings.workspace.clearHistoryTitle} ({threads.length})
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t.settings.workspace.clearHistoryDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearAllThreads}
                  disabled={isStreaming || threads.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-destructive/10 hover:bg-destructive/20 border border-destructive/30 text-destructive transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.settings.workspace.clearAll}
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
                  {t.settings.about.title}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {t.settings.about.subtitle}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 space-y-3 text-sm text-muted-foreground leading-relaxed">
              <p>{t.settings.about.paragraph1}</p>
              <p>{t.settings.about.paragraph2}</p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
