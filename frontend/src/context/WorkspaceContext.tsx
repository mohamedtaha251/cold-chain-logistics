"use client";

/** Shared React Context keeping chat threads, model selection, theme, and sidebar state alive across routes. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/context/AuthContext";
import {
  clearThreadsApi,
  deleteThreadApi,
  fetchHealth,
  fetchModels,
  fetchThreadDetail,
  fetchThreads,
} from "@/lib/api";
import type {
  ChatMessage,
  ChatThread,
  ModelSpec,
  SettingsTab,
  ThemeMode,
  ThinkingLevel,
} from "@/lib/types";

const THEME_STORAGE_KEY = "ccl.theme.v2";
const SIDEBAR_STORAGE_KEY = "ccl.sidebarCollapsed.v1";

function readThreadIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("thread")?.trim();
  return id || null;
}

function syncThreadIdToUrl(id: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (id) {
    url.searchParams.set("thread", id);
  } else {
    url.searchParams.delete("thread");
  }
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function deriveThreadTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser) return "New Chat";
  const text = firstUser.content.trim().replace(/\s+/g, " ");
  return text.length > 44 ? `${text.slice(0, 44)}…` : text;
}

interface WorkspaceContextValue {
  threadId: string;
  firstTurn: boolean;
  setFirstTurn: (val: boolean) => void;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  threads: ChatThread[];
  refreshThreads: () => Promise<void>;
  selectThread: (id: string) => void;
  deleteThread: (id: string) => void;
  clearAllThreads: () => void;
  models: ModelSpec[];
  thinkingLevels: ThinkingLevel[];
  selectedModelId: string;
  setSelectedModelId: (id: string) => void;
  thinkingLevel: ThinkingLevel | null;
  setThinkingLevel: (level: ThinkingLevel | null) => void;
  activeSpec: ModelSpec | undefined;
  activeModelBadge: string;
  qdrantCollection: string;
  environment: string;
  apiOnline: boolean | null;
  configError: string | null;
  isStreaming: boolean;
  setIsStreaming: (val: boolean) => void;
  resetSession: () => void;
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (val: boolean) => void;
  toggleSidebar: () => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (val: boolean) => void;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [threadId, setThreadId] = useState<string>("");
  const [firstTurn, setFirstTurn] = useState(true);
  const [messages, setMessagesState] = useState<ChatMessage[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [models, setModels] = useState<ModelSpec[]>([]);
  const [thinkingLevels, setThinkingLevels] = useState<ThinkingLevel[]>([
    "low",
    "medium",
    "high",
    "xhigh",
  ]);
  const [selectedModelId, setSelectedModelIdState] = useState<string>("");
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel | null>(null);
  const [qdrantCollection, setQdrantCollection] = useState<string>("—");
  const [environment, setEnvironment] = useState<string>("local");
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const [theme, setThemeState] = useState<ThemeMode>("light");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("appearance");

  const openSettings = useCallback((tab: SettingsTab = "appearance") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
    setMobileSidebarOpen(false);
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  // Hydrate client-only UI preferences and restore ?thread=<id> on refresh.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const urlThreadId = readThreadIdFromUrl();
      setThreadId(urlThreadId || generateUuid());

      try {
        const savedTheme = localStorage.getItem(THEME_STORAGE_KEY) as ThemeMode | null;
        if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") {
          setThemeState(savedTheme);
        }
        const savedSidebar = localStorage.getItem(SIDEBAR_STORAGE_KEY);
        if (savedSidebar === "true") {
          setSidebarCollapsedState(true);
        }
      } catch {
        // Ignore storage errors (private browsing, quota, malformed JSON).
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Apply light/dark class to <html> whenever theme changes.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const effective: "light" | "dark" =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      setResolvedTheme(effective);
      document.documentElement.classList.toggle("dark", effective === "dark");
    };
    apply();
    if (theme === "system") {
      media.addEventListener("change", apply);
      return () => media.removeEventListener("change", apply);
    }
  }, [theme]);

  const refreshThreads = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const rows = await fetchThreads();
      setThreads(
        rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updated_at }))
      );
    } catch {
      // Ignore transient errors so chat UI remains usable.
    }
  }, [isAuthenticated]);

  // Load public backend health, models, and persisted threads once authenticated.
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const health = await fetchHealth();
        if (cancelled) return;
        setApiOnline(true);
        setEnvironment(health.environment);
        setQdrantCollection(health.qdrant_collection);
        setConfigError(null);

        if (!isAuthenticated) {
          setThreads([]);
          return;
        }

        const [modelData, savedThreads] = await Promise.all([
          fetchModels(),
          fetchThreads().catch(() => []),
        ]);
        if (cancelled) return;
        setModels(modelData.models);
        setThinkingLevels(modelData.thinking_levels);
        const defaultId = modelData.default_model_id || modelData.models[0]?.id || "";
        setSelectedModelIdState(defaultId);
        const defaultSpec = modelData.models.find((m) => m.id === defaultId);
        setThinkingLevel(
          defaultSpec?.supports_thinking ? (defaultSpec.default_thinking_level ?? "high") : null
        );
        setThreads(
          savedThreads.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updated_at }))
        );

        const urlThreadId = readThreadIdFromUrl();
        if (urlThreadId) {
          try {
            const detail = await fetchThreadDetail(urlThreadId);
            if (cancelled) return;
            setThreadId(detail.id);
            setMessagesState(detail.messages);
            setFirstTurn(detail.messages.length === 0);
          } catch {
            if (cancelled) return;
            setThreadId(generateUuid());
            setMessagesState([]);
            setFirstTurn(true);
            syncThreadIdToUrl(null);
          }
        }
      } catch (err) {
        if (cancelled) return;
        setApiOnline(false);
        setConfigError(
          err instanceof Error ? err.message : "Failed to connect to FastAPI backend."
        );
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>> = useCallback(
    (action) => {
      setMessagesState((prevMessages) => {
        const nextMessages =
          typeof action === "function" ? action(prevMessages) : action;

        if (threadId && nextMessages.length > 0) {
          syncThreadIdToUrl(threadId);
          setThreads((prevThreads) => {
            const existing = prevThreads.find((t) => t.id === threadId);
            const updatedThread: ChatThread = {
              id: threadId,
              title:
                existing?.title && existing.title !== "New Chat"
                  ? existing.title
                  : deriveThreadTitle(nextMessages),
              updatedAt: Date.now(),
            };
            return [
              updatedThread,
              ...prevThreads.filter((t) => t.id !== threadId),
            ].slice(0, 50);
          });
        }

        return nextMessages;
      });
    },
    [threadId]
  );

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);

  const setSidebarCollapsed = useCallback((val: boolean) => {
    setSidebarCollapsedState(val);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(val));
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed(!sidebarCollapsed);
  }, [sidebarCollapsed, setSidebarCollapsed]);

  const setSelectedModelId = useCallback(
    (id: string) => {
      setSelectedModelIdState(id);
      const spec = models.find((m) => m.id === id);
      if (spec?.supports_thinking) {
        setThinkingLevel((prev) => prev ?? spec.default_thinking_level ?? "high");
      } else {
        setThinkingLevel(null);
      }
    },
    [models]
  );

  const resetSession = useCallback(() => {
    setMessagesState([]);
    setThreadId(generateUuid());
    setFirstTurn(true);
    setMobileSidebarOpen(false);
    syncThreadIdToUrl(null);
  }, []);

  const selectThread = useCallback(
    (id: string) => {
      if (isStreaming) return;
      setMobileSidebarOpen(false);
      void (async () => {
        try {
          const detail = await fetchThreadDetail(id);
          setThreadId(detail.id);
          setMessagesState(detail.messages);
          setFirstTurn(detail.messages.length === 0);
          syncThreadIdToUrl(detail.id);
        } catch {
          void refreshThreads();
        }
      })();
    },
    [isStreaming, refreshThreads]
  );

  const deleteThread = useCallback(
    (id: string) => {
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (id === threadId) {
        setMessagesState([]);
        setThreadId(generateUuid());
        setFirstTurn(true);
        syncThreadIdToUrl(null);
      }
      void deleteThreadApi(id).catch(() => {
        void refreshThreads();
      });
    },
    [threadId, refreshThreads]
  );

  const clearAllThreads = useCallback(() => {
    setThreads([]);
    setMessagesState([]);
    setThreadId(generateUuid());
    setFirstTurn(true);
    syncThreadIdToUrl(null);
    void clearThreadsApi().catch(() => {
      void refreshThreads();
    });
  }, [refreshThreads]);

  const activeSpec = useMemo(
    () => models.find((m) => m.id === selectedModelId),
    [models, selectedModelId]
  );

  const activeModelBadge = useMemo(() => {
    if (!selectedModelId) return "Loading...";
    return activeSpec?.supports_thinking && thinkingLevel
      ? `${selectedModelId} (${thinkingLevel})`
      : selectedModelId;
  }, [activeSpec, selectedModelId, thinkingLevel]);

  const value: WorkspaceContextValue = {
    threadId,
    firstTurn,
    setFirstTurn,
    messages,
    setMessages,
    threads,
    refreshThreads,
    selectThread,
    deleteThread,
    clearAllThreads,
    models,
    thinkingLevels,
    selectedModelId,
    setSelectedModelId,
    thinkingLevel,
    setThinkingLevel,
    activeSpec,
    activeModelBadge,
    qdrantCollection,
    environment,
    apiOnline,
    configError,
    isStreaming,
    setIsStreaming,
    resetSession,
    theme,
    resolvedTheme,
    setTheme,
    toggleTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    settingsOpen,
    settingsTab,
    setSettingsTab,
    openSettings,
    closeSettings,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
