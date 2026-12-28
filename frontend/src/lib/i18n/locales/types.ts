/** Strongly typed translation dictionary shared by en and ar locales. */

import type { Locale } from "../locale";

export interface Translations {
  locale: {
    code: Locale;
    localName: string;
    dir: "ltr" | "rtl";
  };
  common: {
    settings: string;
    openSettings: string;
    closeSettings: string;
    closeEsc: string;
    openSidebar: string;
    collapseSidebar: string;
    expandSidebar: string;
    closeSidebar: string;
    loading: string;
    live: string;
    online: string;
    offline: string;
    connecting: string;
    checking: string;
    backToChat: string;
  };
  sidebar: {
    brandName: string;
    brandSubtitle: string;
    newChat: string;
    chats: string;
    auditLogs: string;
    recentChats: string;
    emptyHistory: string;
    deleteChat: string;
    settingsAndMore: string;
    lightMode: string;
    darkMode: string;
    securityAndAudit: string;
    about: string;
    backendOnline: string;
    backendOffline: string;
    checkingBackend: string;
  };
  chat: {
    headerTitle: string;
    heroTitle: string;
    heroSubtitle: string;
    inputPlaceholder: string;
    inputHint: string;
    selectModel: string;
    reasoningEffort: string;
    sendMessage: string;
    copy: string;
    copied: string;
    copyResponse: string;
    thinking: string;
    initializing: string;
    noResponse: string;
    streamFailed: string;
    toolCallSingular: string;
    toolCallPlural: string;
    traceStepSingular: string;
    traceStepPlural: string;
    input: string;
    output: string;
    suggestions: {
      excursionsLabel: string;
      excursionsPrompt: string;
      corridorsLabel: string;
      corridorsPrompt: string;
      complianceLabel: string;
      compliancePrompt: string;
    };
  };
  settings: {
    title: string;
    loading: string;
    tabs: {
      appearance: string;
      models: string;
      connection: string;
      workspace: string;
      about: string;
    };
    appearance: {
      title: string;
      description: string;
      themeHeading: string;
      light: string;
      lightDesc: string;
      dark: string;
      darkDesc: string;
      system: string;
      systemDesc: string;
      languageTitle: string;
      languageDescription: string;
      languageLabel: string;
      collapsedSidebarTitle: string;
      collapsedSidebarDesc: string;
    };
    models: {
      title: string;
      description: string;
      activeModel: string;
      backendOffline: string;
      loadingModels: string;
      reasoningEffort: string;
      currentBadge: string;
    };
    connection: {
      title: string;
      description: string;
      fastapiStatus: string;
      environment: string;
      qdrantCollection: string;
      activeThreadId: string;
      initializing: string;
    };
    workspace: {
      title: string;
      description: string;
      resetTitle: string;
      resetDesc: string;
      newSession: string;
      clearHistoryTitle: string;
      clearHistoryDesc: string;
      clearAll: string;
    };
    about: {
      title: string;
      subtitle: string;
      paragraph1: string;
      paragraph2: string;
    };
  };
  audit: {
    headerTitle: string;
    refresh: string;
    pageTitle: string;
    pageSubtitlePrefix: string;
    gateTitle: string;
    gateDescPrefix: string;
    gateDescAnd: string;
    gateDescSuffix: string;
    usernameLabel: string;
    passwordLabel: string;
    submit: string;
    unauthorized: string;
    loadFailed: string;
    authenticated: string;
    rowsLabel: string;
    empty: string;
    showing: string;
    of: string;
    page: string;
    previous: string;
    next: string;
  };
}
