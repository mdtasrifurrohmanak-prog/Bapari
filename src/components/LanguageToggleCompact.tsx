import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '../i18n/languageContext';

/**
 * Compact side-by-side Language Switcher (বাংলা | EN)
 * designed to fit unobtrusively inside the existing Profile Menu.
 */
export const LanguageToggleCompact: React.FC = () => {
  const { lang, setLang } = useLanguage();

  return (
    <div
      data-no-translate="true"
      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] px-3 py-2"
    >
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[var(--theme-heading)]">
        <Globe className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
        <span>{lang === 'en' ? 'Language' : 'ভাষা'}</span>
      </span>

      <div
        role="group"
        aria-label="Language switch"
        className="inline-flex items-center rounded-lg bg-white p-0.5 border border-[var(--theme-border-strong)] shadow-2xs"
      >
        <button
          type="button"
          onClick={() => setLang('bn')}
          aria-pressed={lang === 'bn'}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold leading-none transition ${
            lang === 'bn'
              ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] ring-1 ring-[var(--theme-btn-secondary)]/60'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
          }`}
        >
          বাংলা
        </button>
        <button
          type="button"
          onClick={() => setLang('en')}
          aria-pressed={lang === 'en'}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold leading-none transition ${
            lang === 'en'
              ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] ring-1 ring-[var(--theme-btn-secondary)]/60'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
          }`}
        >
          EN
        </button>
      </div>
    </div>
  );
};
