import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ThemePanelKey, ThemeSettings } from '../types/theme';
import {
  buildPanelCssVars,
  cssVarsToBlock,
  getDefaultThemeSettings,
  loadCachedThemeSettings,
} from '../utils/themeSettings';

interface ThemeContextValue {
  /** Authoritative theme loaded from Firestore (or cached/default before sync) */
  savedTheme: ThemeSettings;
  /** Currently applied theme (uses live preview draft when Admin enables live shell preview) */
  activeTheme: ThemeSettings;
  /** Active draft override set by Admin Theme Customization screen */
  previewDraft: ThemeSettings | null;
  /** Updates the authoritative theme from Firestore subscription */
  setSavedTheme: (next: ThemeSettings) => void;
  /** Enables/updates live preview on the running app shell without saving to Firestore */
  setPreviewDraft: (next: ThemeSettings | null) => void;
  /** Tells ThemeProvider which panel is currently active for root/meta theme-color sync */
  setActivePanel: (panel: ThemePanelKey) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STYLE_TAG_ID = 'bapari-dynamic-theme-vars';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [savedTheme, setSavedThemeState] = useState<ThemeSettings>(() => {
    if (typeof window !== 'undefined') {
      return loadCachedThemeSettings() ?? getDefaultThemeSettings();
    }
    return getDefaultThemeSettings();
  });
  const [previewDraft, setPreviewDraftState] = useState<ThemeSettings | null>(null);
  const [activePanel, setActivePanel] = useState<ThemePanelKey>('customer');

  const setSavedTheme = useCallback((next: ThemeSettings) => {
    setSavedThemeState(next);
  }, []);

  const setPreviewDraft = useCallback((next: ThemeSettings | null) => {
    setPreviewDraftState(next);
  }, []);

  const activeTheme = previewDraft ?? savedTheme;

  // Inject scoped CSS variables for :root, [data-panel="customer"], and [data-panel="admin"]
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const customerVars = buildPanelCssVars(activeTheme.customer);
    const adminVars = buildPanelCssVars(activeTheme.admin);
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

    // Keep browser mobile toolbar tint in sync with active panel header color
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        activePanel === 'admin' ? activeTheme.admin.sidebarBg : activeTheme.customer.headerBg
      );
    }
  }, [activeTheme, activePanel]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      savedTheme,
      activeTheme,
      previewDraft,
      setSavedTheme,
      setPreviewDraft,
      setActivePanel,
    }),
    [savedTheme, activeTheme, previewDraft, setSavedTheme, setPreviewDraft]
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
