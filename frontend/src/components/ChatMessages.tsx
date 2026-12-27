"use client";

/** Renders chat history, collapsible tool input/output traces, markdown responses, and live status. */

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronRight,
  Loader2,
  User,
  Wrench,
} from "lucide-react";
import type { ChatMessage, ToolTrace } from "@/lib/types";

function TraceItem({ trace }: { trace: ToolTrace }) {
  const [open, setOpen] = useState(false);

  if (trace.type === "tool_input") {
    return (
      <div className="rounded-lg border border-[#1E293B] bg-[#0B0E14] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800/60 transition-colors cursor-pointer"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
          )}
          <Wrench className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="font-medium">Tool Input:</span>
          <code className="text-[#38BDF8] font-mono">{trace.name}</code>
        </button>
        {open && (
          <pre className="p-3 text-xs font-mono text-slate-200 bg-[#080B10] border-t border-[#1E293B] overflow-x-auto max-h-72">
            {JSON.stringify(trace.args, null, 2)}
          </pre>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#1E293B] bg-[#0B0E14] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800/60 transition-colors cursor-pointer"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
        )}
        <span className="font-medium text-emerald-300">Tool Output:</span>
        <code className="text-[#38BDF8] font-mono">{trace.name}</code>
      </button>
      {open && (
        <pre className="p-3 text-xs font-mono text-slate-300 bg-[#080B10] border-t border-[#1E293B] overflow-x-auto max-h-72 whitespace-pre-wrap">
          {trace.content}
        </pre>
      )}
    </div>
  );
}

interface ChatMessagesProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  statusLabel: string;
  liveTraces: ToolTrace[];
}

export function ChatMessages({
  messages,
  isStreaming,
  statusLabel,
  liveTraces,
}: ChatMessagesProps) {
  if (messages.length === 0 && !isStreaming) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
        <div className="h-12 w-12 rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 flex items-center justify-center mb-4">
          <Bot className="h-6 w-6 text-[#38BDF8]" />
        </div>
        <h2 className="text-base font-semibold text-slate-100">
          Dispatch Console Ready
        </h2>
        <p className="mt-1.5 text-sm text-slate-400 max-w-md">
          Query fleet telemetry, corridor updates, or compliance thresholds. Tool
          inputs, raw outputs, and reasoning status stream live.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        return (
          <div
            key={msg.id}
            className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
          >
            {!isUser && (
              <div className="h-8 w-8 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="h-4 w-4 text-[#38BDF8]" />
              </div>
            )}

            <div
              className={`max-w-3xl w-full rounded-xl px-4 py-3 border ${
                isUser
                  ? "bg-[#162032] border-[#38BDF8]/30 text-slate-100 w-auto max-w-xl"
                  : "bg-[#111622] border-[#1E293B] text-slate-200 space-y-3"
              }`}
            >
              {!isUser && msg.traces && msg.traces.length > 0 && (
                <div className="space-y-2">
                  {msg.traces.map((trace, idx) => (
                    <TraceItem key={`${msg.id}-trace-${idx}`} trace={trace} />
                  ))}
                </div>
              )}

              {msg.error ? (
                <div className="flex items-start gap-2 text-sm text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg p-3">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{msg.error}</span>
                </div>
              ) : isUser ? (
                <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
              ) : (
                <div className="markdown-body text-sm leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>
              )}
            </div>

            {isUser && (
              <div className="h-8 w-8 rounded-lg bg-slate-800 border border-[#1E293B] flex items-center justify-center shrink-0 mt-0.5">
                <User className="h-4 w-4 text-slate-300" />
              </div>
            )}
          </div>
        );
      })}

      {/* Live streaming indicator + traces */}
      {isStreaming && (
        <div className="flex gap-3 justify-start">
          <div className="h-8 w-8 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center shrink-0 mt-0.5">
            <Loader2 className="h-4 w-4 text-[#38BDF8] animate-spin" />
          </div>
          <div className="max-w-3xl w-full rounded-xl px-4 py-3 bg-[#111622] border border-[#38BDF8]/30 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#38BDF8]">
              <span className="h-2 w-2 rounded-full bg-[#38BDF8] animate-pulse" />
              <span>{statusLabel || "Initializing Core Reasoner Node..."}</span>
            </div>
            {liveTraces.length > 0 && (
              <div className="space-y-2">
                {liveTraces.map((trace, idx) => (
                  <TraceItem key={`live-trace-${idx}`} trace={trace} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
