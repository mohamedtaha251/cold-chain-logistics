"use client";

/** DeerFlow-style Settings modal popup with backdrop blur, Escape close, and exit button. */

import { useEffect } from "react";
import { X } from "lucide-react";
import { SettingsPanel } from "@/components/SettingsPanel";
import { useWorkspace } from "@/context/WorkspaceContext";
import { useI18n } from "@/lib/i18n";

export function SettingsDialog() {
  const { settingsOpen, settingsTab, setSettingsTab, closeSettings } = useWorkspace();
  const { t } = useI18n();

  // Allow Escape key to close the Settings popup.
  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen, closeSettings]);

  if (!settingsOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={closeSettings}
      />

      {/* Modal card */}
      <div className="relative z-10 w-full max-w-3xl h-[min(640px,85vh)] rounded-2xl bg-card border border-border shadow-2xl flex flex-col overflow-hidden">
        <div className="h-14 px-5 border-b border-border flex items-center justify-between shrink-0 bg-background">
          <h2 id="settings-dialog-title" className="text-base font-semibold text-foreground">
            {t.settings.title}
          </h2>
          <button
            type="button"
            onClick={closeSettings}
            aria-label={t.common.closeSettings}
            title={t.common.closeEsc}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <SettingsPanel activeTab={settingsTab} onTabChange={setSettingsTab} />
      </div>
    </div>
  );
}
