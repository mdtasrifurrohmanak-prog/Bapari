import React from 'react';
import type { LoginPageSettings } from '../types/loginPage';
import {
  DEFAULT_LOGIN_DESKTOP_BG_URL,
  DEFAULT_LOGIN_MOBILE_BG_URL,
} from '../utils/loginPageSettings';
import { hexToRgba, mixHex } from '../utils/themeSettings';

interface LoginPageBackdropProps {
  settings: LoginPageSettings;
  /** Optional override for Admin preview switcher ('desktop' | 'mobile' | 'auto') */
  viewportMode?: 'desktop' | 'mobile' | 'auto';
  /** Hex color that the lower gradient fades seamlessly into (matches cardBgColor) */
  fadeIntoColor?: string;
}

/**
 * Shared hero image backdrop inspired by the unified translucent card design.
 * Automatically applies soft blur, dark/light overlay, brightness, opacity,
 * and a silky fade gradient right into the login card surface — identically
 * in both LoginView and Admin Live Preview.
 */
export const LoginPageBackdrop: React.FC<LoginPageBackdropProps> = ({
  settings,
  viewportMode = 'auto',
  fadeIntoColor,
}) => {
  const showImage = !settings.bgImageRemoved;

  // Desktop prefers custom desktop photo -> bundled AI 16:9 photo
  const desktopSrc = settings.bgImageDataUrl || DEFAULT_LOGIN_DESKTOP_BG_URL;
  // Mobile prefers custom mobile photo -> custom desktop photo -> bundled AI 9:16 photo
  const mobileSrc =
    settings.bgMobileImageDataUrl || settings.bgImageDataUrl || DEFAULT_LOGIN_MOBILE_BG_URL;

  const desktopPos = `${settings.bgDesktopPositionX}% ${settings.bgDesktopPositionY}%`;
  const mobilePos = `${settings.bgMobilePositionX}% ${settings.bgMobilePositionY}%`;

  const imageFilter = `blur(${settings.bgBlurPx}px) brightness(${settings.bgBrightness}%)`;
  const imageOpacity = Math.max(0, Math.min(1, settings.bgOpacity / 100));
  const overlayAlpha = Math.max(0, Math.min(0.95, settings.bgOverlayOpacity / 100));
  const gradientRatio = Math.max(0, Math.min(1, settings.bgGradientStrength / 100));

  const isLightOverlay = settings.bgOverlayTone === 'light';
  const overlayBase = isLightOverlay ? '#F7F6F2' : settings.bgOverlayColor;
  const overlayDeep = isLightOverlay
    ? mixHex(settings.bgOverlayColor, '#FFFFFF', 0.72)
    : mixHex(settings.bgOverlayColor, '#0A1A18', 0.44);
  const fadeTarget = fadeIntoColor || settings.cardBgColor || '#F7F6F2';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background: `linear-gradient(170deg, ${overlayDeep} 0%, ${overlayBase} 62%, ${fadeTarget} 100%)`,
      }}
    >
      {/* Responsive Background Photo Layers */}
      {showImage && viewportMode === 'auto' && (
        <>
          <img
            src={desktopSrc}
            alt=""
            referrerPolicy="no-referrer"
            className="hidden md:block absolute inset-0 w-full h-full object-cover scale-[1.08] transition-[filter,opacity,object-position] duration-300"
            style={{
              objectPosition: desktopPos,
              filter: imageFilter,
              opacity: imageOpacity,
            }}
          />
          <img
            src={mobileSrc}
            alt=""
            referrerPolicy="no-referrer"
            className="block md:hidden absolute inset-0 w-full h-full object-cover scale-[1.08] transition-[filter,opacity,object-position] duration-300"
            style={{
              objectPosition: mobilePos,
              filter: imageFilter,
              opacity: imageOpacity,
            }}
          />
        </>
      )}

      {showImage && viewportMode === 'desktop' && (
        <img
          src={desktopSrc}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-[1.08] transition-[filter,opacity,object-position] duration-200"
          style={{
            objectPosition: desktopPos,
            filter: imageFilter,
            opacity: imageOpacity,
          }}
        />
      )}

      {showImage && viewportMode === 'mobile' && (
        <img
          src={mobileSrc}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-[1.08] transition-[filter,opacity,object-position] duration-200"
          style={{
            objectPosition: mobilePos,
            filter: imageFilter,
            opacity: imageOpacity,
          }}
        />
      )}

      {/* Dark or Light Tint Overlay */}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{
          background: isLightOverlay
            ? `linear-gradient(180deg, ${hexToRgba(overlayDeep, overlayAlpha * 0.65)} 0%, ${hexToRgba(
                settings.bgOverlayColor,
                overlayAlpha * 0.35
              )} 55%, rgba(247,246,242,0) 100%)`
            : `linear-gradient(180deg, ${hexToRgba(overlayDeep, Math.min(0.95, overlayAlpha * 1.05))} 0%, ${hexToRgba(
                settings.bgOverlayColor,
                overlayAlpha * 0.72
              )} 48%, rgba(21,51,47,0.08) 100%)`,
        }}
      />

      {/* Subtle Warm Burnt Orange Ambient Light */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 48% at 18% 12%, rgba(230,83,27,0.16), transparent 68%)',
        }}
      />

      {/* Signature Smooth Fade Gradient into the Off-White Login Card (from reference) */}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(180deg,
            rgba(247,246,242,0) 0%,
            rgba(247,246,242,0) ${Math.round(30 - gradientRatio * 10)}%,
            ${hexToRgba(fadeTarget, 0.56 * gradientRatio)} ${Math.round(58 - gradientRatio * 6)}%,
            ${hexToRgba(fadeTarget, 0.92 * gradientRatio)} 80%,
            ${hexToRgba(fadeTarget, Math.min(1, 0.98 * gradientRatio + 0.04))} 100%)`,
        }}
      />
    </div>
  );
};
