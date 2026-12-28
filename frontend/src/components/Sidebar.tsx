"use client";

/** Collapsible DeerFlow-style sidebar with thread history and Settings & More menu. */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronsUpDown,
  Info,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Settings2,
  ShieldCheck,
  Snowflake,
  SquarePen,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    threadId,
    threads,
    selectThread,
    deleteThread,
    resetSession,
    apiOnline,
    isStreaming,
    resolvedTheme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    openSettings,
  } = useWorkspace();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the Settings & More popover when clicking outside.
  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  const handleNewChat = () => {
    resetSession();
    if (pathname !== "/") {
      router.push("/");
    }
  };

  const handleSelectThread = (id: string) => {
    selectThread(id);
    if (pathname !== "/") {
      router.push("/");
    }
  };

  const navigateTo = (href: string) => {
    setMenuOpen(false);
    setMobileSidebarOpen(false);
    router.push(href);
  };

  const renderSidebarBody = (collapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground border-r border-sidebar-border select-none">
      {/* Header: Brand + Collapse toggle */}
      <div
        className={`h-14 shrink-0 flex items-center border-b border-sidebar-border ${
          collapsed ? "justify-center px-2" : "justify-between px-3"
        }`}
      >
        {!collapsed ? (
          <Link
            href="/"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex items-center gap-2.5 min-w-0 px-1"
          >
            <div className="h-8 w-8 rounded-lg bg-accent-soft border border-accent/25 flex items-center justify-center shrink-0">
              <Snowflake className="h-4 w-4 text-accent" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight leading-none truncate">
                Cold-Chain
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                Dispatch Console
              </p>
            </div>
          </Link>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        {!collapsed && !isMobile && (
          <button
            type="button"
            onClick={toggleSidebar}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors cursor-pointer shrink-0"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}

        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close sidebar"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary actions */}
      <div className={`p-2 space-y-1 ${collapsed ? "flex flex-col items-center" : ""}`}>
        <button
          type="button"
          onClick={handleNewChat}
          disabled={isStreaming}
          title="New chat"
          className={`flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 ${
            collapsed
              ? "h-10 w-10 justify-center bg-accent-soft text-accent hover:bg-accent/20"
              : "w-full px-3 py-2 bg-card border border-border text-foreground hover:bg-sidebar-accent"
          }`}
        >
          <SquarePen className="h-4 w-4 shrink-0 text-accent" />
          {!collapsed && <span className="truncate">New chat</span>}
        </button>

        <Link
          href="/"
          onClick={() => setMobileSidebarOpen(false)}
          title="Dispatch Console"
          className={`flex items-center gap-2.5 rounded-lg text-sm transition-colors ${
            collapsed ? "h-10 w-10 justify-center" : "w-full px-3 py-2"
          } ${
            pathname === "/"
              ? "bg-sidebar-accent text-foreground font-medium"
              : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          }`}
        >
          <MessageSquare className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">Chats</span>}
        </Link>

        <Link
          href="/audit"
          onClick={() => setMobileSidebarOpen(false)}
          title="Audit Logs"
          className={`flex items-center gap-2.5 rounded-lg text-sm transition-colors ${
            collapsed ? "h-10 w-10 justify-center" : "w-full px-3 py-2"
          } ${
            pathname === "/audit"
              ? "bg-sidebar-accent text-foreground font-medium"
              : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">Audit Logs</span>}
        </Link>
      </div>

      {/* Recent Chats (hidden when collapsed) */}
      <div className="flex-1 overflow-y-auto px-2 py-2 min-h-0">
        {!collapsed && (
          <>
            <div className="flex items-center justify-between px-2.5 pb-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Recent chats
              </span>
              <span
                title={
                  apiOnline === true
                    ? "FastAPI backend online"
                    : apiOnline === false
                    ? "FastAPI backend offline"
                    : "Checking backend..."
                }
                className={`h-2 w-2 rounded-full ${
                  apiOnline === true
                    ? "bg-emerald-500"
                    : apiOnline === false
                    ? "bg-rose-500"
                    : "bg-muted-foreground/50 animate-pulse"
                }`}
              />
            </div>

            {threads.length === 0 ? (
              <p className="px-2.5 py-3 text-xs text-muted-foreground/80">
                No conversations yet. Start a dispatch query to see history here.
              </p>
            ) : (
              <div className="space-y-0.5">
                {threads.map((thread) => {
                  const active = pathname === "/" && thread.id === threadId;
                  return (
                    <div
                      key={thread.id}
                      className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                        active
                          ? "bg-sidebar-accent text-foreground font-medium"
                          : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectThread(thread.id)}
                        className="flex-1 text-left truncate text-[13px] cursor-pointer"
                        title={thread.title}
                      >
                        {thread.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteThread(thread.id)}
                        aria-label={`Delete ${thread.title}`}
                        title="Delete chat"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-background text-muted-foreground hover:text-destructive transition-all cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer: Settings & More menu (matching DeerFlow) */}
      <div
        ref={menuRef}
        className={`relative p-2 border-t border-sidebar-border shrink-0 ${
          collapsed ? "flex justify-center" : ""
        }`}
      >
        {menuOpen && (
          <div
            role="menu"
            className={`absolute bottom-full mb-2 z-50 w-56 rounded-xl bg-popover border border-border p-1.5 shadow-lg ${
              collapsed ? "left-2" : "left-2 right-2 w-auto"
            }`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                openSettings("appearance");
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-popover-foreground hover:bg-secondary transition-colors cursor-pointer"
            >
              <Settings2 className="h-4 w-4 text-muted-foreground" />
              <span>Settings</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                toggleTheme();
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-popover-foreground hover:bg-secondary transition-colors cursor-pointer"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-muted-foreground" />
              ) : (
                <Moon className="h-4 w-4 text-muted-foreground" />
              )}
              <span>{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</span>
            </button>

            <div className="my-1 border-t border-border" />

            <button
              type="button"
              role="menuitem"
              onClick={() => navigateTo("/audit")}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-popover-foreground hover:bg-secondary transition-colors cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              <span>Security & Audit</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                openSettings("about");
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-popover-foreground hover:bg-secondary transition-colors cursor-pointer"
            >
              <Info className="h-4 w-4 text-muted-foreground" />
              <span>About</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title="Settings & more"
          aria-expanded={menuOpen}
          className={`flex items-center gap-2.5 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors cursor-pointer ${
            menuOpen ? "bg-sidebar-accent text-foreground" : ""
          } ${collapsed ? "h-10 w-10 justify-center" : "w-full px-3 py-2.5"}`}
        >
          <Settings className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="truncate font-medium">Settings & more</span>
              <ChevronsUpDown className="h-4 w-4 ml-auto shrink-0 opacity-70" />
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:block shrink-0 h-screen transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? "w-[64px]" : "w-[264px]"
        }`}
      >
        {renderSidebarBody(sidebarCollapsed, false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-xl">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
