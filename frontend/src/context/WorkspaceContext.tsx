"use client";

/** Shared React Context keeping chat session, model selection, and metadata alive across routes. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { fetchHealth, fetchModels } from "@/lib/api";
import type { ChatMessage, ModelSpec, ThinkingLevel } from "@/lib/types";

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

interface WorkspaceContextValue {
  threadId: string;
  firstTurn: boolean;
  setFirstTurn: (val: boolean) => void;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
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
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [threadId, setThreadId] = useState<string>("");
  const [firstTurn, setFirstTurn] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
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

  useEffect(() => {
    setThreadId(generateUuid());
    let cancelled = false;
    async function init() {
      try {
        const [health, modelData] = await Promise.all([fetchHealth(), fetchModels()]);
        if (cancelled) return;
        setApiOnline(true);
        setEnvironment(health.environment);
        setQdrantCollection(health.qdrant_collection);
        setModels(modelData.models);
        setThinkingLevels(modelData.thinking_levels);
        const defaultId = modelData.default_model_id || modelData.models[0]?.id || "";
        setSelectedModelIdState(defaultId);
        const defaultSpec = modelData.models.find((m) => m.id === defaultId);
        setThinkingLevel(defaultSpec?.supports_thinking ? defaultSpec.default_thinking_level ?? "high" : null);
        setConfigError(null);
      } catch (err) {
        if (cancelled) return;
        setApiOnline(false);
        setConfigError(err instanceof Error ? err.message : "Failed to connect to FastAPI backend.");
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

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
    setMessages([]);
    setThreadId(generateUuid());
    setFirstTurn(true);
  }, []);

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
