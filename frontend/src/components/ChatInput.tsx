"use client";

/** DeerFlow-style floating chat composer with integrated model & reasoning selectors. */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, Cpu, Loader2, Sparkles } from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import type { ThinkingLevel } from "@/lib/types";

interface ChatInputProps {
  disabled: boolean;
  onSend: (message: string) => void;
  centered?: boolean;
}

export function ChatInput({ disabled, onSend, centered = false }: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const {
    models,
    thinkingLevels,
    selectedModelId,
    setSelectedModelId,
    thinkingLevel,
    setThinkingLevel,
    activeSpec,
    isStreaming,
    configError,
  } = useWorkspace();

  // Auto-resize textarea up to 180px.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={centered ? "w-full max-w-3xl mx-auto" : "w-full max-w-3xl mx-auto px-4 pb-5 pt-2"}
    >
      <div className="rounded-2xl bg-card border border-border focus-within:border-accent/60 transition-colors composer-shadow">
        <textarea
          ref={textareaRef}
          rows={centered ? 2 : 1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Ask about fleet telemetry, corridor alerts, or compliance thresholds..."
          className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 leading-relaxed max-h-[180px]"
        />

        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          {/* Left toolbar pills: model + reasoning effort */}
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-secondary hover:bg-muted border border-border px-2.5 py-1 text-xs text-secondary-foreground transition-colors cursor-pointer">
              <Cpu className="h-3.5 w-3.5 text-accent shrink-0" />
              <select
                aria-label="Select model"
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                disabled={models.length === 0 || isStreaming}
                className="bg-transparent text-xs font-medium text-foreground focus:outline-none cursor-pointer max-w-[160px] truncate disabled:opacity-50"
              >
                {models.length === 0 ? (
                  <option value="">{configError ? "Offline" : "Loading..."}</option>
                ) : (
                  models.map((spec) => (
                    <option key={spec.id} value={spec.id} className="bg-popover text-popover-foreground">
                      {spec.label}
                    </option>
                  ))
                )}
              </select>
            </label>

            {activeSpec?.supports_thinking && (
              <label className="inline-flex items-center gap-1 rounded-lg bg-secondary hover:bg-muted border border-border px-2.5 py-1 text-xs text-secondary-foreground transition-colors cursor-pointer">
                <Sparkles className="h-3 w-3 text-accent shrink-0" />
                <select
                  aria-label="Reasoning effort"
                  value={thinkingLevel ?? activeSpec.default_thinking_level ?? "high"}
                  onChange={(e) => setThinkingLevel(e.target.value as ThinkingLevel)}
                  disabled={isStreaming}
                  className="bg-transparent text-xs font-medium text-foreground focus:outline-none cursor-pointer capitalize disabled:opacity-50"
                >
                  {thinkingLevels.map((lvl) => (
                    <option key={lvl} value={lvl} className="bg-popover text-popover-foreground">
                      {lvl}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {/* Right action button */}
          <button
            type="submit"
            disabled={disabled || !value.trim()}
            aria-label="Send message"
            className="h-8 w-8 rounded-full bg-primary text-primary-foreground hover:opacity-90 flex items-center justify-center transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {!centered && (
        <p className="text-[11px] text-center text-muted-foreground/80 mt-2">
          Enter to send · Shift+Enter for new line · Connected to FastAPI SSE
        </p>
      )}
    </form>
  );
}
