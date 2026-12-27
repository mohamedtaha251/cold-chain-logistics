"use client";

/** Admin authentication gate and scrollable table for FDE_VIEWS.AgentAuditLog. */

import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { ApiError, fetchAuditLogs } from "@/lib/api";
import type { AuditRow } from "@/lib/types";

function formatTimestamp(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString();
}

export function AuditViewer() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAuditLogs(username, password);
      setRows(data.rows);
      setAuthenticated(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthenticated(false);
        setRows(null);
        setError("401 Unauthorized: Invalid Administrator Credentials.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to load audit logs.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadLogs();
  };

  return (
    <div className="p-6 space-y-6 max-w-6xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#38BDF8]" />
            Enterprise Agent Audit Trail
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Secure database inspection of <code className="text-[#38BDF8]">FDE_VIEWS.AgentAuditLog</code>
          </p>
        </div>

        {authenticated && (
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#111622] border border-[#1E293B] hover:border-[#38BDF8]/50 text-xs font-medium text-slate-200 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Logs
          </button>
        )}
      </div>

      {/* Admin Login Gate */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl bg-[#111622] border border-[#1E293B] p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <KeyRound className="h-4 w-4 text-[#38BDF8]" />
          Database Authorization Gate
        </div>
        <p className="text-xs text-slate-400">
          Enter administrative credentials configured as{" "}
          <code className="text-[#38BDF8]">SQL_ADMIN_USER</code> and{" "}
          <code className="text-[#38BDF8]">SQL_ADMIN_PASSWORD</code> in the backend{" "}
          <code className="text-[#38BDF8]">.env</code>.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="audit-user" className="block text-xs text-slate-300 mb-1.5">
              Admin Username
            </label>
            <input
              id="audit-user"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              className="w-full rounded-lg bg-[#0B0E14] border border-[#1E293B] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
          <div>
            <label htmlFor="audit-pass" className="block text-xs text-slate-300 mb-1.5">
              Admin Password
            </label>
            <input
              id="audit-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="w-full rounded-lg bg-[#0B0E14] border border-[#1E293B] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#38BDF8] hover:bg-[#38BDF8]/90 text-[#0B0E14] font-semibold text-sm px-4 py-2 transition-colors disabled:opacity-50 cursor-pointer"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Authenticate & Load Logs
        </button>
      </form>

      {error && (
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {authenticated && rows && (
        <div className="rounded-xl bg-[#111622] border border-[#1E293B] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#1E293B] text-xs text-slate-400">
            <span className="text-emerald-300 font-medium">
              Authenticated as Admin
            </span>
            <span>{rows.length} rows</span>
          </div>

          {rows.length === 0 ? (
            <p className="p-6 text-sm text-slate-400 text-center">
              No audit logs found in the database. Run a query in the Dispatch Console first.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[#0B0E14] text-slate-300 border-b border-[#1E293B]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">LogID</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Timestamp</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">SessionID</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">NodeExecuted</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">ToolName</th>
                    <th className="px-3 py-2.5 font-semibold">Content</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-slate-300">
                  {rows.map((row) => (
                    <tr key={row.LogID} className="hover:bg-slate-800/40 align-top">
                      <td className="px-3 py-2.5 font-mono text-[#38BDF8] whitespace-nowrap">
                        {row.LogID}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-400">
                        {formatTimestamp(row.Timestamp)}
                      </td>
                      <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                        {row.SessionID}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-[#1E293B] font-mono">
                          {row.NodeExecuted}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono whitespace-nowrap text-slate-200">
                        {row.ToolName}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] max-w-md whitespace-pre-wrap break-words text-slate-300">
                        {row.Content}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
