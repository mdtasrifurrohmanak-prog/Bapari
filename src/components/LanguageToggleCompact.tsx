import React from 'react';
import { Globe } from 'lucide-react';
import { type LanguageScope, useLanguage } from '../i18n/languageContext';

interface LanguageToggleCompactProps {
  /** Optional explicit scope so Customer Profile always controls only the customer language */
  scope?: LanguageScope;
}

/**
 * Compact side-by-side Language Switcher (বাংলা | English)
 * designed to fit cleanly inside Customer Profile & tight menus.
 */
export const LanguageToggleCompact: React.FC<LanguageToggleCompactProps> = ({ scope }) => {
  const { lang, setLang, setLangForScope } = useLanguage();
  const handleSelect = (next: 'bn' | 'en') => {
    if (scope) {
      setLangForScope(scope, next);
    } else {
      setLang(next);
    }
  };

  return (
    <div
      data-no-translate="true"
      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] px-3 py-2 transition-colors duration-200"
    >
      <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--theme-heading)]">
        <Globe className="w-3.5 h-3.5 text-[var(--theme-icon)]" />
        <span>{lang === 'en' ? 'Language' : 'ভাষা'}</span>
      </span>

      <div
        role="group"
        aria-label={lang === 'en' ? 'Language switch' : 'ভাষা পরিবর্তন করুন'}
        className="inline-flex items-center rounded-lg bg-[var(--theme-card)] p-0.5 border border-[var(--theme-border-strong)] shadow-2xs"
      >
        <button
          type="button"
          onClick={() => handleSelect('bn')}
          aria-pressed={lang === 'bn'}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold leading-none transition cursor-pointer ${
            lang === 'bn'
              ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] ring-1 ring-[var(--theme-btn-secondary)]/55'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
          }`}
        >
          বাংলা
        </button>
        <button
          type="button"
          onClick={() => handleSelect('en')}
          aria-pressed={lang === 'en'}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold leading-none transition cursor-pointer ${
            lang === 'en'
              ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] ring-1 ring-[var(--theme-btn-secondary)]/55'
              : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
          }`}
        >
          English
        </button>
      </div>
    </div>
  );
};
