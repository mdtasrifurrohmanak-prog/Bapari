import React from 'react';
import { Banknote, Smartphone } from 'lucide-react';
import type { ManualPaymentBrandKey } from '../types/business';

interface PaymentBrandMarkProps {
  brandKey: ManualPaymentBrandKey | 'cod';
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string; word: string }> = {
  sm: { box: 'h-7 w-7 rounded-lg', icon: 'w-4 h-4', word: 'text-[10px]' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'w-5 h-5', word: 'text-xs' },
  lg: { box: 'h-12 w-12 rounded-2xl', icon: 'w-6 h-6', word: 'text-sm' },
};

/**
 * Crisp inline vector brand marks for bKash (magenta), Nagad (orange),
 * Rocket (purple), custom manual MFS methods, and Cash on Delivery.
 * Works 100% offline / Spark Free Plan with zero external network calls.
 */
export const PaymentBrandMark: React.FC<PaymentBrandMarkProps> = ({
  brandKey,
  accentColor = '#0D3B26',
  size = 'md',
}) => {
  const s = SIZE_CLASSES[size];

  if (brandKey === 'bkash') {
    return (
      <div
        className={`${s.box} bg-[#E2136E] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(226,19,110,0.28)]`}
        aria-label="bKash"
      >
        <svg viewBox="0 0 40 40" className={size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-8 h-8' : 'w-7 h-7'} fill="none">
          {/* Stylized bKash origami bird emblem */}
          <path d="M19.2 6L24.6 17.4L13.5 19.6L19.2 6Z" fill="#FFFFFF" />
          <path d="M24.6 17.4L33.5 18.8L22.2 26.8L24.6 17.4Z" fill="#FFE0EF" />
          <path d="M13.5 19.6L24.6 17.4L22.2 26.8L10.4 33.4L13.5 19.6Z" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M22.2 26.8L31.4 25.4L25.8 31.6L22.2 26.8Z" fill="#FFC2DE" />
          <path d="M13.5 19.6L6.5 23.2L10.4 33.4L13.5 19.6Z" fill="#FFD1E6" />
        </svg>
      </div>
    );
  }

  if (brandKey === 'nagad') {
    return (
      <div
        className={`${s.box} bg-gradient-to-br from-[#F7941D] to-[#ED1C24] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(241,90,36,0.28)]`}
        aria-label="Nagad"
      >
        <svg viewBox="0 0 40 40" className={size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-8 h-8' : 'w-7 h-7'} fill="none">
          {/* Stylized Nagad radiant swirl emblem */}
          <circle cx="20" cy="20" r="13.5" stroke="#FFFFFF" strokeWidth="2.4" strokeDasharray="6 3" opacity="0.88" />
          <path
            d="M15.5 25.5C14.2 21.6 15.8 16.5 19.8 14.3C22.4 12.9 25.4 13.5 26.6 15.8C23.5 15.6 20.5 17.4 19.5 20.4C18.8 22.6 19.6 25 21.4 26.4C19.2 27.1 16.6 26.8 15.5 25.5Z"
            fill="#FFFFFF"
          />
          <circle cx="23.8" cy="20.6" r="2.4" fill="#FFF3E0" />
        </svg>
      </div>
    );
  }

  if (brandKey === 'rocket') {
    return (
      <div
        className={`${s.box} bg-gradient-to-br from-[#8C3494] to-[#6B1F74] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(140,52,148,0.28)]`}
        aria-label="Rocket"
      >
        <svg viewBox="0 0 40 40" className={size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-8 h-8' : 'w-7 h-7'} fill="none">
          {/* Stylized Rocket DBBL mark */}
          <path d="M27.8 9.2C22.4 9.5 17.2 13.1 14.5 18.6L21.4 25.5C26.9 22.8 30.5 17.6 30.8 12.2C30.8 10.4 29.6 9.2 27.8 9.2Z" fill="#FFFFFF" />
          <circle cx="23.8" cy="16.2" r="2.5" fill="#8C3494" />
          <path d="M14.5 18.6L9.4 19.4L12.6 23.6L14.5 18.6Z" fill="#E9D5FF" />
          <path d="M21.4 25.5L20.6 30.6L16.4 27.4L21.4 25.5Z" fill="#E9D5FF" />
          <path d="M13.6 24.4L9.2 30.8L15.6 26.4L13.6 24.4Z" fill="#FDE047" />
        </svg>
      </div>
    );
  }

  if (brandKey === 'cod') {
    return (
      <div
        className={`${s.box} bg-[#0D3B26] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(13,59,38,0.22)]`}
        aria-label="Cash on Delivery"
      >
        <Banknote className={s.icon} />
      </div>
    );
  }

  return (
    <div
      className={`${s.box} text-white flex items-center justify-center shrink-0 shadow-xs`}
      style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#0D3B26' }}
      aria-label="Manual Payment"
    >
      <Smartphone className={s.icon} />
    </div>
  );
};
