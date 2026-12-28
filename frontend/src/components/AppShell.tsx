"use client";

/** Conditionally renders the app chrome (Sidebar + SettingsDialog) only on authenticated pages. */

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { SettingsDialog } from "@/components/SettingsDialog";
import { Sidebar } from "@/components/Sidebar";
import { useAuth } from "@/context/AuthContext";

const STANDALONE_ROUTES = new Set(["/login", "/setup"]);

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isLoading, isAuthenticated } = useAuth();

  if (STANDALONE_ROUTES.has(pathname || "")) {
    return <main className="min-h-screen bg-background">{children}</main>;
  }

  if (isLoading && !isAuthenticated) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin me-2 text-accent" />
        <span className="text-sm">Checking session...</span>
      </div>
    );
  }

  return (
    <>
      <div className="flex h-screen overflow-hidden">
        <Sidebar />
        <main className="flex-1 flex flex-col min-w-0 bg-background overflow-hidden">
          {children}
        </main>
      </div>
      <SettingsDialog />
    </>
  );
}
