"use client";

/** React Context providing locale, translations, direction (LTR/RTL), and cookie persistence. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  detectLocale,
  getLocaleDirection,
  getLocaleFromCookie,
  normalizeLocale,
  setLocaleInCookie,
  type Locale,
} from "./locale";
import { ar } from "./locales/ar";
import { en } from "./locales/en";
import type { Translations } from "./locales/types";

export const TRANSLATIONS: Record<Locale, Translations> = {
  en,
  ar,
};

export interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  isRtl: boolean;
  t: Translations;
  changeLocale: (next: Locale) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  initialLocale = "en",
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocale] = useState<Locale>(initialLocale);

  const changeLocale = useCallback((next: Locale) => {
    setLocale(next);
    setLocaleInCookie(next);
  }, []);

  // Reconcile cookie or browser locale on mount if not already set.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = getLocaleFromCookie();
      if (saved) {
        const normalized = normalizeLocale(saved);
        if (normalized !== initialLocale) {
          setLocale(normalized);
        }
        if (saved !== normalized) {
          setLocaleInCookie(normalized);
        }
        return;
      }
      const detected = detectLocale();
      if (detected !== initialLocale) {
        setLocale(detected);
      }
      setLocaleInCookie(detected);
    });
    return () => {
      active = false;
    };
  }, [initialLocale]);

  // Keep <html lang="..." dir="..."> synchronized with the active locale.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = getLocaleDirection(locale);
  }, [locale]);

  const dir = getLocaleDirection(locale);
  const value: I18nContextValue = {
    locale,
    dir,
    isRtl: dir === "rtl",
    t: TRANSLATIONS[locale],
    changeLocale,
  };

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider.");
  }
  return ctx;
}
