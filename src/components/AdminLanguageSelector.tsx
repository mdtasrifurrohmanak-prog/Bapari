import React from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { useLanguage } from '../i18n/languageContext';
import type { AppLanguage } from '../i18n/bnEnDictionary';

interface AdminLanguageSelectorProps {
  variant?: 'header' | 'compact';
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

  return (
    <div
      data-no-translate="true"
      className="relative inline-flex items-center shrink-0"
      title={lang === 'en' ? 'Select Language' : 'ভাষা নির্বাচন করুন'}
    >
      <Globe
        aria-hidden="true"
        className={`pointer-events-none absolute left-2.5 text-[#F2D779] ${
          isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'
        }`}
      />
      <select
        value={lang}
        onChange={handleChange}
        aria-label={lang === 'en' ? 'Select Language' : 'ভাষা নির্বাচন করুন'}
        className={`appearance-none rounded-lg border border-[#C9A227]/45 bg-white/10 hover:bg-white/15 focus:bg-[#0D3B26] focus:border-[#E5C158] focus:outline-none text-white font-semibold transition cursor-pointer ${
          isCompact
            ? 'h-[38px] pl-7 pr-6 text-[11px]'
            : 'h-[36px] pl-8 pr-7 text-xs'
        }`}
      >
        <option value="bn" className="bg-[#0D3B26] text-white">
          বাংলা
        </option>
        <option value="en" className="bg-[#0D3B26] text-white">
          English
        </option>
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-2 text-[#E5C158] ${
          isCompact ? 'w-3 h-3' : 'w-3.5 h-3.5'
        }`}
      />
    </div>
  );
};
