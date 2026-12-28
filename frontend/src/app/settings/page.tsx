"use client";

/** Standalone /settings route reusing the shared SettingsPanel component. */

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Menu } from "lucide-react";
import { SETTINGS_TABS, SettingsPanel } from "@/components/SettingsPanel";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useI18n } from "@/lib/i18n";
import type { SettingsTab } from "@/lib/types";

function SettingsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { setMobileSidebarOpen } = useWorkspace();
  const { t } = useI18n();

  const paramTab = searchParams.get("tab") as SettingsTab | null;
  const activeTab: SettingsTab =
    paramTab && SETTINGS_TABS.some((tab) => tab.id === paramTab) ? paramTab : "appearance";

  const setActiveTab = (tab: SettingsTab) => {
    router.replace(tab === "appearance" ? "/settings" : `/settings?tab=${tab}`, {
      scroll: false,
    });
  };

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
          <h1 className="text-sm font-semibold text-foreground">{t.settings.title}</h1>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          {t.common.backToChat}
        </Link>
      </header>

      <div className="flex-1 min-h-0 flex max-w-4xl w-full mx-auto">
        <SettingsPanel activeTab={activeTab} onTabChange={setActiveTab} />
      </div>
    </div>
  );
}

function SettingsFallback() {
  const { t } = useI18n();
  return (
    <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
      {t.settings.loading}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsContent />
    </Suspense>
  );
}
