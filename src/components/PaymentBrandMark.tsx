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

const LOGO_ASSETS: Record<
  'bkash' | 'nagad' | 'rocket' | 'upay' | 'tap',
  { src: string; alt: string; scale: 'wide' | 'square' | 'compact' }
> = {
  bkash: { src: '/assets/payment/bkash.png', alt: 'bKash', scale: 'wide' },
  nagad: { src: '/assets/payment/nagad.png', alt: 'Nagad', scale: 'wide' },
  rocket: { src: '/assets/payment/rocket.png', alt: 'Rocket', scale: 'square' },
  upay: { src: '/assets/payment/upay.png', alt: 'Upay', scale: 'compact' },
  tap: { src: '/assets/payment/tap.png', alt: 'Tap', scale: 'compact' },
};

const LOGO_FRAME_CLASSES: Record<
  'sm' | 'md' | 'lg',
  { box: string; wide: string; square: string; compact: string }
> = {
  sm: { box: 'h-7 w-11', wide: 'h-7', square: 'h-6', compact: 'h-5' },
  md: { box: 'h-10 w-[60px]', wide: 'h-10', square: 'h-9', compact: 'h-7' },
  lg: { box: 'h-12 w-[72px]', wide: 'h-12', square: 'h-11', compact: 'h-[34px]' },
};

/**
 * Official local PNG brand logos for bKash, Nagad, Rocket, Upay, and Tap
 * (transparent background, original aspect ratio and colors preserved), plus
 * icons for custom manual MFS methods and Cash on Delivery.
 */
export const PaymentBrandMark: React.FC<PaymentBrandMarkProps> = ({
  brandKey,
  accentColor = '#0D3B26',
  size = 'md',
}) => {
  const s = SIZE_CLASSES[size];

  if (
    brandKey === 'bkash' ||
    brandKey === 'nagad' ||
    brandKey === 'rocket' ||
    brandKey === 'upay' ||
    brandKey === 'tap'
  ) {
    const asset = LOGO_ASSETS[brandKey];
    const frame = LOGO_FRAME_CLASSES[size];
    const imgHeightClass = frame[asset.scale];
    return (
      <div
        className={`${frame.box} bg-transparent flex items-center justify-center shrink-0`}
      >
        <img
          src={asset.src}
          alt={asset.alt}
          loading="eager"
          decoding="async"
          draggable={false}
          className={`${imgHeightClass} w-auto max-w-full object-contain select-none`}
        />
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
