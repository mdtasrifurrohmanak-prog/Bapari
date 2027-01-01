import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ThemePanelKey, ThemeSettings } from '../types/theme';
import {
  buildDarkPaletteFromLight,
  buildPanelCssVars,
  cssVarsToBlock,
  getDefaultThemeSettings,
  loadCachedThemeSettings,
} from '../utils/themeSettings';

export type ThemeColorMode = 'light' | 'dark';

const CUSTOMER_COLOR_MODE_KEY = 'bapari_appearance_customer_v1';
const ADMIN_COLOR_MODE_KEY = 'bapari_appearance_admin_v1';
const STYLE_TAG_ID = 'bapari-dynamic-theme-vars';

function readStoredColorMode(key: string): ThemeColorMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const val = window.localStorage.getItem(key);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function writeStoredColorMode(key: string, mode: ThemeColorMode): void {
  try {
    window.localStorage.setItem(key, mode);
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}

interface ThemeContextValue {
  /** Authoritative theme loaded from Firestore (or cached/default before sync) */
  savedTheme: ThemeSettings;
  /** Currently applied theme (uses live preview draft when Admin enables live shell preview) */
  activeTheme: ThemeSettings;
  /** Active draft override set by Admin Theme Customization screen */
  previewDraft: ThemeSettings | null;
  /** Panel currently active for root/meta theme-color and document dark class sync */
  activePanel: ThemePanelKey;
  /** Separate Customer Panel Dark/Light mode preference */
  customerColorMode: ThemeColorMode;
  /** Separate Admin Panel Dark/Light mode preference */
  adminColorMode: ThemeColorMode;
  /** Effective mode for the currently active panel */
  activeColorMode: ThemeColorMode;
  /** Updates the authoritative theme from Firestore subscription */
  setSavedTheme: (next: ThemeSettings) => void;
  /** Enables/updates live preview on the running app shell without saving to Firestore */
  setPreviewDraft: (next: ThemeSettings | null) => void;
  /** Tells ThemeProvider which panel is currently active for root/meta theme-color sync */
  setActivePanel: (panel: ThemePanelKey) => void;
  /** Sets Customer Panel Dark/Light mode independently */
  setCustomerColorMode: (mode: ThemeColorMode) => void;
  /** Toggles Customer Panel Dark/Light mode independently */
  toggleCustomerColorMode: () => void;
  /** Sets Admin Panel Dark/Light mode independently */
  setAdminColorMode: (mode: ThemeColorMode) => void;
  /** Toggles Admin Panel Dark/Light mode independently */
  toggleAdminColorMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [savedTheme, setSavedThemeState] = useState<ThemeSettings>(() => {
    if (typeof window !== 'undefined') {
      return loadCachedThemeSettings() ?? getDefaultThemeSettings();
    }
    return getDefaultThemeSettings();
  });
  const [previewDraft, setPreviewDraftState] = useState<ThemeSettings | null>(null);
  const [activePanel, setActivePanel] = useState<ThemePanelKey>('customer');

  const [customerColorMode, setCustomerColorModeState] = useState<ThemeColorMode>(() =>
    readStoredColorMode(CUSTOMER_COLOR_MODE_KEY)
  );
  const [adminColorMode, setAdminColorModeState] = useState<ThemeColorMode>(() =>
    readStoredColorMode(ADMIN_COLOR_MODE_KEY)
  );

  const setSavedTheme = useCallback((next: ThemeSettings) => {
    setSavedThemeState(next);
  }, []);

  const setPreviewDraft = useCallback((next: ThemeSettings | null) => {
    setPreviewDraftState(next);
  }, []);

  const setCustomerColorMode = useCallback((mode: ThemeColorMode) => {
    setCustomerColorModeState(mode);
    writeStoredColorMode(CUSTOMER_COLOR_MODE_KEY, mode);
  }, []);

  const toggleCustomerColorMode = useCallback(() => {
    setCustomerColorModeState((prev) => {
      const next: ThemeColorMode = prev === 'dark' ? 'light' : 'dark';
      writeStoredColorMode(CUSTOMER_COLOR_MODE_KEY, next);
      return next;
    });
  }, []);

  const setAdminColorMode = useCallback((mode: ThemeColorMode) => {
    setAdminColorModeState(mode);
    writeStoredColorMode(ADMIN_COLOR_MODE_KEY, mode);
  }, []);

  const toggleAdminColorMode = useCallback(() => {
    setAdminColorModeState((prev) => {
      const next: ThemeColorMode = prev === 'dark' ? 'light' : 'dark';
      writeStoredColorMode(ADMIN_COLOR_MODE_KEY, next);
      return next;
    });
  }, []);

  // Keep separate tabs in sync without ever cross-contaminating Customer and Admin keys
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === CUSTOMER_COLOR_MODE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        setCustomerColorModeState(e.newValue);
      } else if (e.key === ADMIN_COLOR_MODE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        setAdminColorModeState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const activeTheme = previewDraft ?? savedTheme;
  const activeColorMode: ThemeColorMode =
    activePanel === 'admin' ? adminColorMode : customerColorMode;

  // Inject scoped CSS variables for :root, [data-panel="customer"], and [data-panel="admin"]
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const effectiveCustomerPalette =
      customerColorMode === 'dark'
        ? buildDarkPaletteFromLight(activeTheme.customer)
        : activeTheme.customer;
    const effectiveAdminPalette =
      adminColorMode === 'dark'
        ? buildDarkPaletteFromLight(activeTheme.admin)
        : activeTheme.admin;

    const customerVars = buildPanelCssVars(effectiveCustomerPalette);
    const adminVars = buildPanelCssVars(effectiveAdminPalette);
    const rootVars = activePanel === 'admin' ? adminVars : customerVars;

    const cssText = [
      cssVarsToBlock(':root', rootVars),
      cssVarsToBlock('[data-panel="customer"]', customerVars),
      cssVarsToBlock('[data-panel="admin"]', adminVars),
    ].join('\n\n');

    let styleEl = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_TAG_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = cssText;

    // Sync document dark class and data-appearance attribute for Tailwind dark: and fallback rules
    const rootEl = document.documentElement;
    rootEl.classList.toggle('dark', activeColorMode === 'dark');
    rootEl.setAttribute('data-appearance', activeColorMode);
    rootEl.setAttribute('data-customer-appearance', customerColorMode);
    rootEl.setAttribute('data-admin-appearance', adminColorMode);
    rootEl.style.colorScheme = activeColorMode;

    // Keep browser mobile toolbar tint in sync with active panel header/sidebar color
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        activePanel === 'admin'
          ? effectiveAdminPalette.sidebarBg
          : effectiveCustomerPalette.headerBg
      );
    }
  }, [activeTheme, activePanel, customerColorMode, adminColorMode, activeColorMode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      savedTheme,
      activeTheme,
      previewDraft,
      activePanel,
      customerColorMode,
      adminColorMode,
      activeColorMode,
      setSavedTheme,
      setPreviewDraft,
      setActivePanel,
      setCustomerColorMode,
      toggleCustomerColorMode,
      setAdminColorMode,
      toggleAdminColorMode,
    }),
    [
      savedTheme,
      activeTheme,
      previewDraft,
      activePanel,
      customerColorMode,
      adminColorMode,
      activeColorMode,
      setSavedTheme,
      setPreviewDraft,
      setCustomerColorMode,
      toggleCustomerColorMode,
      setAdminColorMode,
      toggleAdminColorMode,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useThemeSettings(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useThemeSettings must be used inside a ThemeProvider');
  }
  return ctx;
}
