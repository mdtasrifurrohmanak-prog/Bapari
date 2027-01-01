import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, isDesktopSafari, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'card'
            ? 'w-full flex items-center justify-center gap-2.5 rounded-xl bg-[var(--theme-btn-primary)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--theme-btn-primary-hover)] active:scale-[0.99] transition whitespace-nowrap'
            : 'flex items-center gap-1.5 rounded-lg bg-[var(--theme-btn-secondary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--theme-btn-secondary-hover)] transition whitespace-nowrap shrink-0 min-h-[36px]'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>অ্যাপ ইনস্টল করুন</span>
      </button>
    );
  }

  if (isIOS || isDesktopSafari || variant === 'card') {
    const buttonLabel = isIOS
      ? 'হোম স্ক্রিনে সেভ করুন'
      : isDesktopSafari
      ? 'Dock-এ সেভ করুন'
      : 'অ্যাপ ইনস্টল গাইড';

    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={
            variant === 'card'
              ? 'w-full flex items-center justify-center gap-2 rounded-xl border border-[var(--theme-btn-secondary)]/25 bg-[var(--theme-btn-primary)]/5 px-4 py-3 text-sm font-semibold text-[var(--theme-heading)] hover:bg-[var(--theme-btn-secondary-hover)]/10 transition whitespace-nowrap'
              : 'flex items-center gap-1.5 rounded-lg border border-[var(--theme-btn-secondary)]/60 bg-[var(--theme-btn-primary)]/60 px-2.5 py-1.5 text-xs font-medium text-[var(--theme-on-dark-accent)] hover:bg-[var(--theme-footer-bg)] transition whitespace-nowrap shrink-0 min-h-[36px]'
          }
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{buttonLabel}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4">
            <div className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] p-6 shadow-2xl border border-[var(--theme-border)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[var(--theme-heading)]">
                    {isIOS
                      ? 'iPhone / iPad হোম স্ক্রিনে ইনস্টল করুন'
                      : isDesktopSafari
                      ? 'Mac Safari Dock-এ যুক্ত করুন'
                      : 'ডিভাইসে অ্যাপ হিসেবে ইনস্টল করুন'}
                  </h3>
                  <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                    স্বতন্ত্র অ্যাপের মতো ফুল-স্ক্রিন ও অফলাইন সাপোর্ট সহ ব্যবহার করুন
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg)]"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isIOS ? (
                <ol className="mt-4 space-y-3 text-sm text-[var(--theme-heading)]">
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ১
                    </span>
                    <span>
                      <strong>Safari</strong> ব্রাউজারে নিচে (iPhone) বা উপরে ডানদিকে (iPad) থাকা{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--theme-heading)]">
                        <Share className="w-3.5 h-3.5" /> Share
                      </span>{' '}
                      আইকনে ট্যাপ করুন।
                    </span>
                  </li>
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ২
                    </span>
                    <span>
                      মেনু থেকে নিচে স্ক্রল করে <strong>“Add to Home Screen”</strong>-এ ট্যাপ করুন।
                    </span>
                  </li>
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ৩
                    </span>
                    <span>
                      উপরের ডানদিকে <strong>“Add”</strong> চাপুন। এরপর হোম স্ক্রিন থেকে সরাসরি অ্যাপ খুলতে পারবেন।
                    </span>
                  </li>
                </ol>
              ) : isDesktopSafari ? (
                <ol className="mt-4 space-y-3 text-sm text-[var(--theme-heading)]">
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ১
                    </span>
                    <span>
                      Mac Safari মেনু বার থেকে <strong>File → Add to Dock</strong> অথবা Address Bar-এর{' '}
                      <strong>Share</strong> বোতামে ক্লিক করুন।
                    </span>
                  </li>
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ২
                    </span>
                    <span>
                      <strong>“Add”</strong> নিশ্চিত করলে অ্যাপটি স্বতন্ত্র উইন্ডোতে Dock-এ সংরক্ষিত হবে।
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-3 text-sm text-[var(--theme-heading)]">
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ১
                    </span>
                    <span>
                      Android বা Desktop-এ <strong>Chrome / Microsoft Edge</strong> ব্রাউজার দিয়ে সাইটটি খুলুন।
                    </span>
                  </li>
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
                    <span className="w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      ২
                    </span>
                    <span>
                      Address bar-এর ডানদিকে <strong>Install</strong> আইকন অথবা ব্রাউজার মেনু (<strong>⋮</strong>) থেকে{' '}
                      <strong>“Install app / Add to Home screen”</strong> নির্বাচন করুন।
                    </span>
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-semibold hover:bg-[var(--theme-btn-primary-hover)] transition"
              >
                বুঝেছি
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print bg-[#9A3412] text-white px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>অফলাইন মোড — আপনার সকল ডেটা নিরাপদে ডিভাইসে সংরক্ষিত আছে</span>
    </div>
  );
};
