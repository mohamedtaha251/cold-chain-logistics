"use client";

/** Shared sidebar navigation, model/reasoning controls, metadata badges, and session reset. */

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Cpu,
  Database,
  ShieldCheck,
  Snowflake,
  Trash2,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import type { ThinkingLevel } from "@/lib/types";

export function Sidebar() {
  const pathname = usePathname();
  const {
    threadId,
    models,
    thinkingLevels,
    selectedModelId,
    setSelectedModelId,
    thinkingLevel,
    setThinkingLevel,
    activeSpec,
    activeModelBadge,
    qdrantCollection,
    apiOnline,
    configError,
    isStreaming,
    resetSession,
  } = useWorkspace();

  const navItems = [
    { href: "/", label: "Dispatch Console", icon: Snowflake },
    { href: "/audit", label: "Security & Audit Logs", icon: ShieldCheck },
  ];

  return (
    <aside className="w-72 shrink-0 bg-[#111622] border-r border-[#1E293B] flex flex-col min-h-screen">
      {/* Brand header */}
      <div className="p-5 border-b border-[#1E293B]">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center">
            <Snowflake className="h-5 w-5 text-[#38BDF8]" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-100 leading-tight">
              FDE Command Center
            </h1>
            <p className="text-xs text-slate-400">Cold-Chain Logistics</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="p-4 space-y-1.5 border-b border-[#1E293B]">
        <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
          System Mode
        </p>
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? "bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30"
                  : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Model & Reasoning Controls */}
      <div className="p-4 space-y-4 border-b border-[#1E293B]">
        <div>
          <label
            htmlFor="model-selector"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5"
          >
            <Cpu className="h-3.5 w-3.5 text-[#38BDF8]" />
            Model Selector
          </label>
          <select
            id="model-selector"
            value={selectedModelId}
            onChange={(e) => setSelectedModelId(e.target.value)}
            disabled={models.length === 0 || isStreaming}
            className="w-full rounded-lg bg-[#0B0E14] border border-[#1E293B] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#38BDF8] disabled:opacity-50"
          >
            {models.length === 0 ? (
              <option value="">
                {configError ? "Backend offline" : "Loading models..."}
              </option>
            ) : (
              models.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.label}
                </option>
              ))
            )}
          </select>
          <p className="mt-1 text-[11px] text-slate-500">
            Switch models mid-conversation without losing chat history.
          </p>
        </div>

        {activeSpec?.supports_thinking && (
          <div>
            <label
              htmlFor="reasoning-effort"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Reasoning Effort
            </label>
            <select
              id="reasoning-effort"
              value={thinkingLevel ?? activeSpec.default_thinking_level ?? "high"}
              onChange={(e) => setThinkingLevel(e.target.value as ThinkingLevel)}
              disabled={isStreaming}
              className="w-full rounded-lg bg-[#0B0E14] border border-[#1E293B] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#38BDF8] disabled:opacity-50"
            >
              {thinkingLevels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Metadata Badges */}
      <div className="p-4 space-y-2.5 text-xs border-b border-[#1E293B]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-400">API Status</span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${
              apiOnline === true
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : apiOnline === false
                ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                : "bg-slate-700/40 text-slate-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiOnline === true
                  ? "bg-emerald-400"
                  : apiOnline === false
                  ? "bg-rose-400"
                  : "bg-slate-400"
              }`}
            />
            {apiOnline === true ? "Online" : apiOnline === false ? "Offline" : "Checking"}
          </span>
        </div>

        <div className="rounded-md bg-[#0B0E14] border border-[#1E293B] px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Session Token</span>
            <code className="text-[#38BDF8] font-mono">
              {threadId ? `${threadId.slice(0, 8)}...` : "initializing"}
            </code>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="text-slate-400 shrink-0">Active Model</span>
            <code className="text-[#38BDF8] font-mono text-right break-all">
              {activeModelBadge}
            </code>
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-[#1E293B]">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Database className="h-3 w-3 text-[#38BDF8]" />
              Vector Store
            </span>
            <code className="text-[#38BDF8] font-mono truncate max-w-[140px]">
              Qdrant ({qdrantCollection})
            </code>
          </div>
        </div>

        {configError && (
          <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-md p-2">
            {configError}
          </p>
        )}
      </div>

      {/* Purge Session */}
      <div className="p-4 mt-auto">
        <button
          type="button"
          onClick={resetSession}
          disabled={isStreaming}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Purge Dispatch Workspace Session
        </button>
      </div>
    </aside>
  );
}
