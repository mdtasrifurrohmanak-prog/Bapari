import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useThemeSettings } from '../context/themeContext';
import { useLanguage } from '../i18n/languageContext';

interface DarkModeToggleProps {
  /** Strictly controls only the selected panel's appearance setting */
  scope: 'customer' | 'admin';
  /** Compact variant fits inside tight modals/sidebars */
  compact?: boolean;
}

/**
 * Accessible Luxury Dark Mode Toggle Switch.
 * Customer and Admin settings are strictly independent and persisted separately.
 */
export const DarkModeToggle: React.FC<DarkModeToggleProps> = ({ scope, compact = false }) => {
  const {
    customerColorMode,
    toggleCustomerColorMode,
    adminColorMode,
    toggleAdminColorMode,
  } = useThemeSettings();
  const { lang } = useLanguage();

  const isDark = scope === 'admin' ? adminColorMode === 'dark' : customerColorMode === 'dark';
  const handleToggle = scope === 'admin' ? toggleAdminColorMode : toggleCustomerColorMode;

  const title = lang === 'en' ? 'Dark Mode' : 'ডার্ক মোড';
  const stateLabel = isDark
    ? lang === 'en'
      ? 'Dark theme active'
      : 'ডার্ক থিম চালু আছে'
    : lang === 'en'
      ? 'Light theme active'
      : 'লাইট থিম চালু আছে';

  return (
    <div
      data-no-translate="true"
      className={`flex items-center justify-between gap-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] transition-colors duration-200 ${
        compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors duration-200 ${
            isDark
              ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)]'
              : 'bg-[var(--theme-bg-soft)] text-[var(--theme-heading)]'
          }`}
        >
          {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </span>
        <div className="min-w-0 leading-tight">
          <div className="text-[12px] font-bold text-[var(--theme-heading)] truncate">{title}</div>
          <div className="text-[10.5px] text-[var(--theme-text-secondary)] truncate">
            {stateLabel}
          </div>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label={isDark ? (lang === 'en' ? 'Turn off Dark Mode' : 'ডার্ক মোড বন্ধ করুন') : (lang === 'en' ? 'Turn on Dark Mode' : 'ডার্ক মোড চালু করুন')}
        onClick={handleToggle}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-btn-secondary)] ${
          isDark
            ? 'bg-[var(--theme-btn-secondary)] border-[var(--theme-btn-secondary)]'
            : 'bg-[var(--theme-border-strong)] border-[var(--theme-border-strong)]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${
            isDark ? 'translate-x-[23px] text-[#E6531B]' : 'translate-x-[3px] text-[#15332F]'
          }`}
        >
          {isDark ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
        </span>
      </button>
    </div>
  );
};
