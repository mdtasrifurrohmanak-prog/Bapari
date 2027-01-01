import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { WelcomePopupSettings } from '../types/business';
import type { ResolvedWelcomePopupAction } from '../utils/welcomePopup';

interface WelcomePopupModalProps {
  open: boolean;
  settings: WelcomePopupSettings;
  action: ResolvedWelcomePopupAction;
  shopName: string;
  onClose: () => void;
  onNavigateInternal: (action: ResolvedWelcomePopupAction) => void;
  /** Preview mode inside Admin Panel displays a subtle indicator and skips dismissal recording. */
  previewMode?: boolean;
}

/**
 * Centered, responsive Welcome Popup Banner Modal.
 * - Full banner image is ALWAYS visible without cropping on Mobile Chrome, iOS Safari, and Desktop.
 * - Dark overlay backdrop + top-right Close (X) button + Escape key support.
 * - External URLs use a real <a> element so mobile Safari/Chrome never block navigation as a popup.
 */
export const WelcomePopupModal: React.FC<WelcomePopupModalProps> = ({
  open,
  settings,
  action,
  shopName,
  onClose,
  onNavigateInternal,
  previewMode = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open || !settings.imageDataUrl) return null;

  const isClickable = action.kind !== 'none';
  const isExternalLink = action.kind === 'custom_url' && action.external;
  const altLabel = settings.altText.trim() || `${shopName} স্বাগতম অফার ব্যানার`;

  const imgStyle: React.CSSProperties = {
    maxWidth: `min(${settings.widthPx}px, calc(100vw - 32px))`,
    maxHeight: `min(${settings.heightPx}px, 80dvh)`,
    width: 'auto',
    height: 'auto',
  };

  const imageElement = (
    <img
      src={settings.imageDataUrl}
      alt={altLabel}
      referrerPolicy="no-referrer"
      draggable={false}
      style={imgStyle}
      className="block object-contain rounded-2xl select-none"
    />
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={altLabel}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px] animate-settings-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="relative inline-flex flex-col items-center justify-center max-w-[calc(100vw-32px)] max-h-[86dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top-Right Close (X) Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="পপআপ বন্ধ করুন"
          className="absolute -top-3 -right-3 sm:-top-3.5 sm:-right-3.5 z-20 w-10 h-10 rounded-full bg-white text-[var(--theme-heading)] border border-[var(--theme-border)] shadow-[0_6px_18px_rgba(0,0,0,0.35)] hover:bg-[var(--theme-btn-secondary-hover)] hover:text-white active:scale-95 transition flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Banner Frame (zero crop, clickable everywhere when destination is set) */}
        <div className="relative overflow-hidden rounded-2xl bg-black/20 shadow-[0_24px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/25">
          {isExternalLink && !previewMode ? (
            <a
              href={action.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onClose()}
              aria-label={altLabel}
              className="block cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-secondary)]"
            >
              {imageElement}
            </a>
          ) : isClickable ? (
            <button
              type="button"
              onClick={() => {
                if (previewMode) return;
                onNavigateInternal(action);
              }}
              aria-label={altLabel}
              className={`block p-0 border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-secondary)] ${
                previewMode ? 'cursor-default' : 'cursor-pointer'
              }`}
            >
              {imageElement}
            </button>
          ) : (
            imageElement
          )}
        </div>

        {previewMode && (
          <div className="mt-2.5 px-3 py-1 rounded-full bg-black/75 border border-white/20 text-white text-[11px] font-semibold">
            প্রিভিউ মোড — {settings.widthPx}×{settings.heightPx}px · দেরি {settings.delaySeconds}সে · পুনরায় {settings.repeatAfterDays === 0 ? 'প্রতি ভিজিটে' : `${settings.repeatAfterDays} দিন পর`}
          </div>
        )}
      </div>
    </div>
  );
};
