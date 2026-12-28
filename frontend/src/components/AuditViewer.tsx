"use client";

/** Admin authentication gate and scrollable table for FDE_VIEWS.AgentAuditLog. */

import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Loader2,
  Menu,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

const PAGE_SIZE = 10;
import { useWorkspace } from "@/context/WorkspaceContext";
import { ApiError, fetchAuditLogs } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { AuditRow } from "@/lib/types";

function formatTimestamp(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString();
}

export function AuditViewer() {
  const { t } = useI18n();
  const { setMobileSidebarOpen } = useWorkspace();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasPrev, setHasPrev] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAuditLogs(username, password, targetPage, PAGE_SIZE);
      setRows(data.rows);
      setPage(data.page);
      setTotal(data.total);
      setTotalPages(data.total_pages);
      setHasPrev(data.has_prev);
      setHasNext(data.has_next);
      setAuthenticated(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthenticated(false);
        setRows(null);
        setTotal(0);
        setPage(1);
        setTotalPages(1);
        setHasPrev(false);
        setHasNext(false);
        setError(t.audit.unauthorized);
      } else {
        setError(err instanceof Error ? err.message : t.audit.loadFailed);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadLogs(1);
  };

  const startIndex = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(total, (page - 1) * PAGE_SIZE + (rows?.length ?? 0));

  return (
    <div className="flex flex-col h-full">
      <header className="h-14 px-4 md:px-6 border-b border-border/70 bg-background/80 backdrop-blur-sm flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label={t.common.openSidebar}
            className="md:hidden h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
          <ShieldCheck className="h-4 w-4 text-accent shrink-0" />
          <h1 className="text-sm font-semibold text-foreground">{t.audit.headerTitle}</h1>
        </div>

        {authenticated && (
          <button
            type="button"
            onClick={() => void loadLogs(page)}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-card border border-border hover:bg-secondary text-xs font-medium text-foreground transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {t.audit.refresh}
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-6xl w-full mx-auto space-y-6">
          <div>
            <h2 className="text-xl font-semibold text-foreground">
              {t.audit.pageTitle}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {t.audit.pageSubtitlePrefix}{" "}
              <code className="text-accent font-mono text-xs bg-accent-soft px-1.5 py-0.5 rounded">
                FDE_VIEWS.AgentAuditLog
              </code>
            </p>
          </div>

          {/* Admin Login Gate */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-card border border-border p-5 space-y-4 composer-shadow"
          >
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <KeyRound className="h-4 w-4 text-accent" />
              {t.audit.gateTitle}
            </div>
            <p className="text-xs text-muted-foreground">
              {t.audit.gateDescPrefix}{" "}
              <code className="text-accent font-mono">SQL_ADMIN_USER</code>{" "}
              {t.audit.gateDescAnd}{" "}
              <code className="text-accent font-mono">SQL_ADMIN_PASSWORD</code>{" "}
              {t.audit.gateDescSuffix}{" "}
              <code className="text-accent font-mono">.env</code>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="audit-user"
                  className="block text-xs font-medium text-foreground mb-1.5"
                >
                  {t.audit.usernameLabel}
                </label>
                <input
                  id="audit-user"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label
                  htmlFor="audit-pass"
                  className="block text-xs font-medium text-foreground mb-1.5"
                >
                  {t.audit.passwordLabel}
                </label>
                <input
                  id="audit-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full rounded-lg bg-background border border-border px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary hover:opacity-90 text-primary-foreground font-semibold text-sm px-4 py-2 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {t.audit.submit}
            </button>
          </form>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {authenticated && rows && (
            <div className="rounded-2xl bg-card border border-border overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border text-xs text-muted-foreground">
                <span className="text-emerald-500 font-medium">
                  {t.audit.authenticated}
                </span>
                <span>
                  {total} {t.audit.rowsLabel}
                </span>
              </div>

              {rows.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground text-center">
                  {t.audit.empty}
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                    <table className="w-full text-start text-xs border-collapse">
                      <thead className="sticky top-0 bg-secondary text-foreground border-b border-border">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">LogID</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Timestamp</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">SessionID</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">NodeExecuted</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">ToolName</th>
                          <th className="px-3 py-2.5 font-semibold">Content</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-foreground">
                        {rows.map((row) => (
                          <tr key={row.LogID} className="hover:bg-secondary/40 align-top">
                            <td className="px-3 py-2.5 font-mono text-accent whitespace-nowrap">
                              {row.LogID}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                              {formatTimestamp(row.Timestamp)}
                            </td>
                            <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                              {row.SessionID}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-secondary border border-border font-mono">
                                {row.NodeExecuted}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                              {row.ToolName}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-[11px] max-w-md whitespace-pre-wrap break-words text-muted-foreground">
                              {row.Content}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border bg-secondary/30 text-xs text-muted-foreground">
                    <span>
                      {t.audit.showing} {startIndex}-{endIndex} {t.audit.of} {total}{" "}
                      {t.audit.rowsLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadLogs(page - 1)}
                        disabled={!hasPrev || loading}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-card border border-border text-foreground font-medium hover:bg-secondary transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                        {t.audit.previous}
                      </button>
                      <span className="px-2 font-medium text-foreground whitespace-nowrap">
                        {t.audit.page} {page} {t.audit.of} {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => void loadLogs(page + 1)}
                        disabled={!hasNext || loading}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-card border border-border text-foreground font-medium hover:bg-secondary transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {t.audit.next}
                        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
