import React from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { useLanguage } from '../i18n/languageContext';
import type { AppLanguage } from '../i18n/bnEnDictionary';

interface AdminLanguageSelectorProps {
  variant?: 'header' | 'compact' | 'light';
}

/**
 * Compact Language Selector Dropdown (বাংলা / English) for the Admin Header.
 * Changes the active language across both the Admin Panel and Customer Website
 * and persists it in localStorage so reloads and other tabs stay in sync.
 */
export const AdminLanguageSelector: React.FC<AdminLanguageSelectorProps> = ({
  variant = 'header',
}) => {
  const { lang, setLang } = useLanguage();

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next: AppLanguage = e.target.value === 'en' ? 'en' : 'bn';
    setLang(next);
  };

  const isCompact = variant === 'compact';
  const isLight = variant === 'light';

  return (
    <div
      data-no-translate="true"
      className="relative inline-flex items-center shrink-0"
      title={lang === 'en' ? 'Select Language' : 'ভাষা নির্বাচন করুন'}
    >
      <Globe
        aria-hidden="true"
        className={`pointer-events-none absolute left-2.5 ${
          isLight ? 'w-3.5 h-3.5 text-[#C84B31]' : isCompact ? 'w-3.5 h-3.5 text-[#F2A48E]' : 'w-4 h-4 text-[#F2A48E]'
        }`}
      />
      <select
        value={lang}
        onChange={handleChange}
        aria-label={lang === 'en' ? 'Select Language' : 'ভাষা নির্বাচন করুন'}
        className={`appearance-none rounded-lg border font-semibold transition cursor-pointer focus:outline-none ${
          isLight
            ? 'h-[36px] pl-7 pr-6 text-[11px] border-[#E5E1DA] bg-[#F8F7F4] hover:bg-[#F4F1EC] focus:border-[#C84B31] focus:ring-2 focus:ring-[#F9EAE5] text-[#202020]'
            : isCompact
              ? 'h-[38px] pl-7 pr-6 text-[11px] border-[#C84B31]/45 bg-white/10 hover:bg-white/15 focus:bg-[#202020] focus:border-[#C84B31] text-white'
              : 'h-[36px] pl-8 pr-7 text-xs border-[#C84B31]/45 bg-white/10 hover:bg-white/15 focus:bg-[#202020] focus:border-[#C84B31] text-white'
        }`}
      >
        <option value="bn" className={isLight ? 'bg-white text-[#202020]' : 'bg-[#202020] text-white'}>
          বাংলা
        </option>
        <option value="en" className={isLight ? 'bg-white text-[#202020]' : 'bg-[#202020] text-white'}>
          English
        </option>
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-2 ${
          isLight ? 'w-3 h-3 text-[#68645F]' : isCompact ? 'w-3 h-3 text-[#F2A48E]' : 'w-3.5 h-3.5 text-[#F2A48E]'
        }`}
      />
    </div>
  );
};
