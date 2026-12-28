"use client";

/** Editorial DeerFlow-style chat message list with collapsible tool traces and copy button. */

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Snowflake,
  Wrench,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ChatMessage, ToolTrace } from "@/lib/types";

function TraceAccordion({ traces, live = false }: { traces: ToolTrace[]; live?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(live);

  if (traces.length === 0) return null;

  const toolCalls = traces.filter((tr) => tr.type === "tool_input").length;
  const label =
    toolCalls > 0
      ? `${toolCalls} ${toolCalls === 1 ? t.chat.toolCallSingular : t.chat.toolCallPlural}`
      : `${traces.length} ${traces.length === 1 ? t.chat.traceStepSingular : t.chat.traceStepPlural}`;

  return (
    <div className="mb-3 rounded-xl border border-border bg-secondary/50 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-accent shrink-0" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-accent shrink-0 rtl:rotate-180" />
        )}
        <Wrench className="h-3.5 w-3.5 text-accent shrink-0" />
        <span className="font-medium">{label}</span>
        {live && <Loader2 className="h-3 w-3 ms-auto animate-spin text-accent" />}
      </button>

      {open && (
        <div className="border-t border-border divide-y divide-border bg-background/60">
          {traces.map((trace, idx) => (
            <TraceRow key={idx} trace={trace} />
          ))}
        </div>
      )}
    </div>
  );
}

function TraceRow({ trace }: { trace: ToolTrace }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const isInput = trace.type === "tool_input";

  return (
    <div className="text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-start hover:bg-secondary/60 transition-colors cursor-pointer"
      >
        {expanded ? (
          <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0 rtl:rotate-180" />
        )}
        <span className={isInput ? "text-amber-500 font-medium" : "text-emerald-500 font-medium"}>
          {isInput ? t.chat.input : t.chat.output}
        </span>
        <code className="font-mono text-foreground truncate">{trace.name}</code>
      </button>
      {expanded && (
        <pre className="px-3 pb-3 pt-1 text-[11px] font-mono text-muted-foreground overflow-x-auto max-h-64 whitespace-pre-wrap">
          {isInput ? JSON.stringify(trace.args, null, 2) : trace.content}
        </pre>
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={t.chat.copyResponse}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-500" />
          <span>{t.chat.copied}</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          <span>{t.chat.copy}</span>
        </>
      )}
    </button>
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
  const { t } = useI18n();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isStreaming, liveTraces.length]);

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-6 py-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {messages.map((msg) => {
          const isUser = msg.role === "user";

          if (isUser) {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[82%] rounded-2xl bg-secondary border border-border px-4 py-2.5 text-[15px] text-foreground whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="group flex gap-3 items-start">
              <div className="h-7 w-7 rounded-lg bg-accent-soft border border-accent/25 flex items-center justify-center shrink-0 mt-0.5">
                <Snowflake className="h-3.5 w-3.5 text-accent" />
              </div>

              <div className="flex-1 min-w-0">
                {msg.traces && msg.traces.length > 0 && (
                  <TraceAccordion traces={msg.traces} />
                )}

                {msg.error ? (
                  <div className="flex items-start gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/30 rounded-xl p-3.5">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{msg.error}</span>
                  </div>
                ) : (
                  <>
                    <div className="markdown-body text-[15px] text-foreground leading-relaxed">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                    <div className="mt-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <CopyButton text={msg.content} />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}

        {/* Live streaming assistant state */}
        {isStreaming && (
          <div className="flex gap-3 items-start">
            <div className="h-7 w-7 rounded-lg bg-accent-soft border border-accent/25 flex items-center justify-center shrink-0 mt-0.5">
              <Loader2 className="h-3.5 w-3.5 text-accent animate-spin" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-accent mb-2.5">
                <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
                <span>{statusLabel || t.chat.thinking}</span>
              </div>
              {liveTraces.length > 0 && (
                <TraceAccordion traces={liveTraces} live />
              )}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </div>
  );
}
