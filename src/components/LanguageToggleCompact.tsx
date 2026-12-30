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
      className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE5DF] bg-[#F6FAF7] px-3 py-2"
    >
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#0F1F17]">
        <Globe className="w-3.5 h-3.5 text-[#0D3B26]" />
        <span>{lang === 'en' ? 'Language' : 'ভাষা'}</span>
      </span>

      <div
        role="group"
        aria-label="Language switch"
        className="inline-flex items-center rounded-lg bg-white p-0.5 border border-[#D4E2DA] shadow-2xs"
      >
        <button
          type="button"
          onClick={() => setLang('bn')}
          aria-pressed={lang === 'bn'}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold leading-none transition ${
            lang === 'bn'
              ? 'bg-[#E7F4EC] text-[#0D3B26] ring-1 ring-[#42C995]/60'
              : 'text-[#52665C] hover:text-[#0F1F17]'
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
              ? 'bg-[#E7F4EC] text-[#0D3B26] ring-1 ring-[#42C995]/60'
              : 'text-[#52665C] hover:text-[#0F1F17]'
          }`}
        >
          EN
        </button>
      </div>
    </div>
  );
};
