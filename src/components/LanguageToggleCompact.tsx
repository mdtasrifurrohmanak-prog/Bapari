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
      className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E1DA] bg-[#F8F7F4] px-3 py-2"
    >
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#202020]">
        <Globe className="w-3.5 h-3.5 text-[#202020]" />
        <span>{lang === 'en' ? 'Language' : 'ভাষা'}</span>
      </span>

      <div
        role="group"
        aria-label="Language switch"
        className="inline-flex items-center rounded-lg bg-white p-0.5 border border-[#D8D2C9] shadow-2xs"
      >
        <button
          type="button"
          onClick={() => setLang('bn')}
          aria-pressed={lang === 'bn'}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold leading-none transition ${
            lang === 'bn'
              ? 'bg-[#F9EAE5] text-[#202020] ring-1 ring-[#C84B31]/60'
              : 'text-[#68645F] hover:text-[#202020]'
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
              ? 'bg-[#F9EAE5] text-[#202020] ring-1 ring-[#C84B31]/60'
              : 'text-[#68645F] hover:text-[#202020]'
          }`}
        >
          EN
        </button>
      </div>
    </div>
  );
};
