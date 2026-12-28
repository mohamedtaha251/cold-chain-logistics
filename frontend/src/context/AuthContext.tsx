"use client";

/** Client auth context mirroring DeerFlow's AuthProvider (holds user DTO only, never JWT). */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ApiError,
  fetchCurrentUser,
  fetchSetupStatus,
  logoutAccount,
} from "@/lib/api";
import type { AuthUser } from "@/lib/types";

const AUTH_ROUTES = new Set(["/login", "/setup"]);

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  needsSetup: boolean;
  allowRegistration: boolean;
  applyUser: (user: AuthUser | null) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [allowRegistration, setAllowRegistration] = useState(true);

  const applyUser = useCallback((next: AuthUser | null) => {
    setUser(next);
    if (next?.system_role === "admin") {
      setNeedsSetup(false);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const [status, current] = await Promise.all([
        fetchSetupStatus().catch(() => null),
        fetchCurrentUser().catch((err) => {
          if (err instanceof ApiError && err.status === 401) return null;
          throw err;
        }),
      ]);

      if (status) {
        setNeedsSetup(status.needs_setup);
        setAllowRegistration(status.allow_registration);
      }
      setUser(current);

      const onAuthRoute = AUTH_ROUTES.has(pathname || "");
      if (!current && !onAuthRoute) {
        if (status?.needs_setup) {
          router.replace("/setup");
        } else {
          const next = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
          router.replace(`/login${next}`);
        }
      }
    } catch {
      // Backend unreachable; keep current state so UI can show offline indicator.
    } finally {
      setIsLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    await logoutAccount();
    setUser(null);
    router.replace("/login");
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        isLoading,
        needsSetup,
        allowRegistration,
        applyUser,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
