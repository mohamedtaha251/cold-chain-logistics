"use client";

/** Dispatch Console page (/) styled after DeerFlow with centered empty state and SSE streaming. */

import { useState } from "react";
import { Menu, Settings2, Snowflake, ThermometerSnowflake, Truck, ShieldAlert } from "lucide-react";
import { ChatInput } from "@/components/ChatInput";
import { ChatMessages } from "@/components/ChatMessages";
import { useWorkspace } from "@/context/WorkspaceContext";
import { streamChat } from "@/lib/api";
import type { ToolTrace } from "@/lib/types";

const PROMPT_SUGGESTIONS = [
  {
    icon: ThermometerSnowflake,
    label: "Check active temperature excursions",
    prompt: "Which cold-chain shipments currently have temperature excursions or compliance warnings?",
  },
  {
    icon: Truck,
    label: "Fleet corridor status",
    prompt: "Give me a quick summary of current fleet status and delayed corridors.",
  },
  {
    icon: ShieldAlert,
    label: "Compliance thresholds",
    prompt: "What are the FDA/GDP temperature compliance thresholds for pharmaceutical cold-chain loads?",
  },
];

export default function DispatchConsolePage() {
  const {
    threadId,
    firstTurn,
    setFirstTurn,
    messages,
    setMessages,
    selectedModelId,
    thinkingLevel,
    activeModelBadge,
    apiOnline,
    isStreaming,
    setIsStreaming,
    setMobileSidebarOpen,
    openSettings,
  } = useWorkspace();

  const [statusLabel, setStatusLabel] = useState("");
  const [liveTraces, setLiveTraces] = useState<ToolTrace[]>([]);

  const handleSend = async (userMessage: string) => {
    const userMsgId = `${Date.now()}-user`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: userMessage },
    ]);

    const capturedFirstTurn = firstTurn;
    if (firstTurn) setFirstTurn(false);

    setIsStreaming(true);
    setStatusLabel("Initializing Core Reasoner Node...");
    setLiveTraces([]);

    const collectedTraces: ToolTrace[] = [];
    let finalContent = "";
    let errorMessage = "";

    try {
      await streamChat(
        {
          thread_id: threadId,
          message: userMessage,
          model_id: selectedModelId || null,
          thinking_level: thinkingLevel,
          first_turn: capturedFirstTurn,
        },
        {
          onStatus: (data) => {
            setStatusLabel(data.label);
          },
          onToolInput: (data) => {
            const trace: ToolTrace = {
              type: "tool_input",
              name: data.name,
              args: data.args,
            };
            collectedTraces.push(trace);
            setLiveTraces([...collectedTraces]);
          },
          onToolOutput: (data) => {
            const trace: ToolTrace = {
              type: "tool_output",
              name: data.name,
              content: data.content,
            };
            collectedTraces.push(trace);
            setLiveTraces([...collectedTraces]);
          },
          onFinal: (data) => {
            finalContent = data.content;
          },
          onError: (data) => {
            errorMessage = data.message;
          },
        }
      );
    } catch (err) {
      errorMessage =
        err instanceof Error ? err.message : "Stream connection failed.";
    } finally {
      setIsStreaming(false);
      setStatusLabel("");
      setLiveTraces([]);
    }

    const assistantMsgId = `${Date.now()}-assistant`;
    setMessages((prev) => [
      ...prev,
      {
        id: assistantMsgId,
        role: "assistant",
        content: finalContent,
        traces: collectedTraces,
        error:
          errorMessage || (!finalContent ? "No response returned by agent." : undefined),
      },
    ]);
  };

  const isEmpty = messages.length === 0 && !isStreaming;

  return (
    <div className="flex flex-col h-full">
      {/* Minimal top header */}
      <header className="h-14 px-4 md:px-6 border-b border-border/70 bg-background/80 backdrop-blur-sm flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label="Open sidebar"
            className="md:hidden h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer shrink-0"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-medium text-foreground truncate">
            Cold-Chain Dispatch
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-secondary text-muted-foreground border border-border">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiOnline === true
                  ? "bg-emerald-500"
                  : apiOnline === false
                  ? "bg-rose-500"
                  : "bg-muted-foreground"
              }`}
            />
            {apiOnline === true ? "Live" : apiOnline === false ? "Offline" : "Connecting"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <code className="hidden sm:inline-block text-[11px] font-mono text-muted-foreground bg-secondary border border-border px-2 py-1 rounded-md">
            {activeModelBadge}
          </code>
          <button
            type="button"
            onClick={() => openSettings("appearance")}
            title="Settings"
            aria-label="Open settings"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main area: centered hero composer when empty, or chat stream */}
      {isEmpty ? (
        <div className="flex-1 flex flex-col items-center justify-center px-4 md:px-6 pb-12">
          <div className="h-12 w-12 rounded-2xl bg-accent-soft border border-accent/25 flex items-center justify-center mb-5">
            <Snowflake className="h-6 w-6 text-accent" />
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground text-center">
            How can I help with dispatch today?
          </h1>
          <p className="mt-2 text-sm text-muted-foreground text-center max-w-md mb-8">
            Ask about live fleet telemetry, temperature compliance, or corridor incidents.
          </p>

          <ChatInput
            disabled={isStreaming || !threadId}
            onSend={handleSend}
            centered
          />

          <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-3xl">
            {PROMPT_SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
              <button
                key={label}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={isStreaming || !threadId}
                className="inline-flex items-center gap-2 rounded-full bg-card hover:bg-secondary border border-border px-3.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
              >
                <Icon className="h-3.5 w-3.5 text-accent shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <ChatMessages
            messages={messages}
            isStreaming={isStreaming}
            statusLabel={statusLabel}
            liveTraces={liveTraces}
          />
          <ChatInput disabled={isStreaming || !threadId} onSend={handleSend} />
        </>
      )}
    </div>
  );
}
