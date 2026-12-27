"use client";

/** Dispatch Console page (/) streaming SSE responses from FastAPI POST /api/chat. */

import { useState } from "react";
import { ChatInput } from "@/components/ChatInput";
import { ChatMessages } from "@/components/ChatMessages";
import { useWorkspace } from "@/context/WorkspaceContext";
import { streamChat } from "@/lib/api";
import type { ToolTrace } from "@/lib/types";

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
    isStreaming,
    setIsStreaming,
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
        error: errorMessage || (!finalContent ? "No response returned by agent." : undefined),
      },
    ]);
  };

  return (
    <div className="flex flex-col h-screen">
      <header className="px-6 py-4 border-b border-[#1E293B] bg-[#0B0E14] shrink-0">
        <h2 className="text-lg font-semibold text-slate-100">
          Cold-Chain Incident Control Dashboard
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Production Data Engineering Pipeline • Active Model:{" "}
          <code className="text-[#38BDF8] font-mono">{activeModelBadge}</code> •
          FastAPI SSE Live
        </p>
      </header>

      <ChatMessages
        messages={messages}
        isStreaming={isStreaming}
        statusLabel={statusLabel}
        liveTraces={liveTraces}
      />

      <ChatInput disabled={isStreaming || !threadId} onSend={handleSend} />
    </div>
  );
}
