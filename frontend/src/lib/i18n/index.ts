export {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  SUPPORTED_LOCALES,
  detectLocale,
  getLocaleDirection,
  getLocaleFromCookie,
  isLocale,
  normalizeLocale,
  setLocaleInCookie,
  type Locale,
} from "./locale";
export { I18nProvider, TRANSLATIONS, useI18n, type I18nContextValue } from "./context";
export { ar } from "./locales/ar";
export { en } from "./locales/en";
export type { Translations } from "./locales/types";
