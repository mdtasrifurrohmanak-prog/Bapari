import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Headset,
  LifeBuoy,
  Mail,
  MessageSquare,
  Phone,
  X,
} from 'lucide-react';
import type { WebsiteFooterSettings } from '../types/footer';
import type { FloatingSupportSettings, SupportButtonIcon } from '../types/support';
import {
  buildSupportEmailHref,
  buildSupportPhoneHref,
  buildSupportWhatsAppHref,
  clampSupportCoords,
  extractSupportContactsFromFooter,
  getCornerCoordinates,
  getSafeMessengerChatUrl,
  loadStoredSupportPosition,
  saveStoredSupportPosition,
  SUPPORT_BTN_SIZE_PX,
  SUPPORT_VIEWPORT_MARGIN_PX,
} from '../utils/supportSettings';

const DRAG_THRESHOLD_PX = 6;
const MOBILE_BREAKPOINT_PX = 768;

export const SupportTriggerIcon: React.FC<{
  icon: SupportButtonIcon;
  className?: string;
}> = ({ icon, className = 'w-6 h-6' }) => {
  if (icon === 'message') return <MessageSquare className={className} />;
  if (icon === 'phone') return <Phone className={className} />;
  if (icon === 'support') return <LifeBuoy className={className} />;
  return <Headset className={className} />;
};

export const WhatsAppBrandLogo: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2a9.9 9.9 0 0 0-8.49 15l-1.32 4.82 4.94-1.3A9.9 9.9 0 1 0 12.04 2Zm5.8 14.07c-.24.68-1.4 1.3-1.93 1.36-.5.05-1.12.07-1.81-.15-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.02-2.41.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.93-1.14.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
  </svg>
);

export const MessengerBrandLogo: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 2C6.48 2 2 6.14 2 11.26c0 2.9 1.44 5.48 3.69 7.18V22l3.38-1.86c.92.26 1.91.4 2.93.4 5.52 0 10-4.14 10-9.28C22 6.14 17.52 2 12 2Zm1.02 12.49-2.55-2.72-4.98 2.72 5.48-5.82 2.61 2.72 4.92-2.72-5.48 5.82Z" />
  </svg>
);

interface FloatingSupportWidgetProps {
  supportSettings: FloatingSupportSettings;
  footerSettings: WebsiteFooterSettings;
}

function getInitialCoords(settings: FloatingSupportSettings): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 20, y: 20 };
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isMobile = w < MOBILE_BREAKPOINT_PX;
  const bucket = isMobile ? 'mobile' : 'desktop';
  const stored = loadStoredSupportPosition(bucket);
  if (stored) {
    const usableW = Math.max(1, w - SUPPORT_BTN_SIZE_PX - SUPPORT_VIEWPORT_MARGIN_PX * 2);
    const usableH = Math.max(1, h - SUPPORT_BTN_SIZE_PX - SUPPORT_VIEWPORT_MARGIN_PX * 2);
    return clampSupportCoords(
      SUPPORT_VIEWPORT_MARGIN_PX + stored.xRatio * usableW,
      SUPPORT_VIEWPORT_MARGIN_PX + stored.yRatio * usableH,
      w,
      h
    );
  }
  const preferredPos = isMobile
    ? settings.mobilePosition || settings.defaultPosition
    : settings.desktopPosition || settings.defaultPosition;
  return getCornerCoordinates(preferredPos, w, h, isMobile);
}

export const FloatingSupportWidget: React.FC<FloatingSupportWidgetProps> = ({
  supportSettings,
  footerSettings,
}) => {
  const [open, setOpen] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<'phone' | 'whatsapp' | 'email' | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number }>(() =>
    getInitialCoords(supportSettings)
  );
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1200, h: 800 }
  );

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Live contact extraction from Footer Settings (zero duplicate storage)
  const { phones, whatsapps, emails } = useMemo(
    () => extractSupportContactsFromFooter(footerSettings),
    [footerSettings]
  );
  const safeMessengerUrl = useMemo(
    () => getSafeMessengerChatUrl(supportSettings.messengerUrl),
    [supportSettings.messengerUrl]
  );

  const showPhone = supportSettings.phoneEnabled && phones.length > 0;
  const showWhatsApp = supportSettings.whatsappEnabled && whatsapps.length > 0;
  const showMessenger = supportSettings.messengerEnabled && Boolean(safeMessengerUrl);
  const showEmail = supportSettings.emailEnabled && emails.length > 0;
  const hasAnyOption = showPhone || showWhatsApp || showMessenger || showEmail;

  // Keep button safely clamped when viewport resizes or admin changes default corner
  useEffect(() => {
    const syncPosition = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewport({ w, h });
      const isMobile = w < MOBILE_BREAKPOINT_PX;
      const bucket = isMobile ? 'mobile' : 'desktop';
      const stored = loadStoredSupportPosition(bucket);
      if (stored) {
        const usableW = Math.max(1, w - SUPPORT_BTN_SIZE_PX - SUPPORT_VIEWPORT_MARGIN_PX * 2);
        const usableH = Math.max(1, h - SUPPORT_BTN_SIZE_PX - SUPPORT_VIEWPORT_MARGIN_PX * 2);
        setCoords(
          clampSupportCoords(
            SUPPORT_VIEWPORT_MARGIN_PX + stored.xRatio * usableW,
            SUPPORT_VIEWPORT_MARGIN_PX + stored.yRatio * usableH,
            w,
            h
          )
        );
      } else {
        const preferred = isMobile
          ? supportSettings.mobilePosition || supportSettings.defaultPosition
          : supportSettings.desktopPosition || supportSettings.defaultPosition;
        setCoords(getCornerCoordinates(preferred, w, h, isMobile));
      }
    };

    syncPosition();
    window.addEventListener('resize', syncPosition);
    return () => window.removeEventListener('resize', syncPosition);
  }, [
    supportSettings.defaultPosition,
    supportSettings.mobilePosition,
    supportSettings.desktopPosition,
  ]);

  // Close panel on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setExpandedGroup(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setExpandedGroup(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (!supportSettings.enabled || !supportSettings.visible) {
    return null;
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    suppressNextClickRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: coords.x,
      origY: coords.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      suppressNextClickRef.current = true;
      setOpen(false);
    }
    if (drag.moved) {
      const next = clampSupportCoords(
        drag.origX + dx,
        drag.origY + dy,
        window.innerWidth,
        window.innerHeight
      );
      setCoords(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    dragRef.current = null;
    if (drag.moved) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const bucket = w < MOBILE_BREAKPOINT_PX ? 'mobile' : 'desktop';
      const usableW = Math.max(1, w - SUPPORT_BTN_SIZE_PX - SUPPORT_VIEWPORT_MARGIN_PX * 2);
      const usableH = Math.max(1, h - SUPPORT_BTN_SIZE_PX - SUPPORT_VIEWPORT_MARGIN_PX * 2);
      saveStoredSupportPosition(bucket, {
        xRatio: (coords.x - SUPPORT_VIEWPORT_MARGIN_PX) / usableW,
        yRatio: (coords.y - SUPPORT_VIEWPORT_MARGIN_PX) / usableH,
      });
    }
  };

  const handleToggleClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    setOpen((prev) => {
      if (prev) setExpandedGroup(null);
      return !prev;
    });
  };

  // Smart quadrant-aware panel placement so it never clips off mobile or desktop screens
  const panelWidth = Math.min(316, Math.max(250, viewport.w - 24));
  const openLeft = coords.x + SUPPORT_BTN_SIZE_PX / 2 > viewport.w / 2;
  const openAbove = coords.y + SUPPORT_BTN_SIZE_PX / 2 > viewport.h / 2;

  const panelHorizontalStyle: React.CSSProperties = openLeft
    ? {
        right: Math.max(12, viewport.w - (coords.x + SUPPORT_BTN_SIZE_PX)),
        left: 'auto',
      }
    : {
        left: Math.max(12, coords.x),
        right: 'auto',
      };

  const panelVerticalStyle: React.CSSProperties = openAbove
    ? {
        bottom: Math.max(12, viewport.h - coords.y + 10),
        top: 'auto',
      }
    : {
        top: Math.max(12, coords.y + SUPPORT_BTN_SIZE_PX + 10),
        bottom: 'auto',
      };

  const panelRadiusClass =
    supportSettings.panelStyle === 'sharp'
      ? 'rounded-lg shadow-lg border border-black/15'
      : supportSettings.panelStyle === 'elevated'
      ? 'rounded-2xl shadow-2xl border border-black/10'
      : 'rounded-2xl shadow-xl border border-[var(--theme-border)]';

  return (
    <div ref={rootRef} className="no-print">
      {/* Contact Support Panel */}
      {open && (
        <div
          role="dialog"
          aria-label={supportSettings.panelHeading || 'Contact Support'}
          style={{
            position: 'fixed',
            width: `${panelWidth}px`,
            maxHeight: 'min(72vh, 460px)',
            backgroundColor: supportSettings.panelBgColor,
            color: supportSettings.panelTextColor,
            zIndex: 39,
            ...panelHorizontalStyle,
            ...panelVerticalStyle,
          }}
          className={`overflow-hidden flex flex-col animate-settings-in ${panelRadiusClass}`}
        >
          {/* Panel Header */}
          <div
            style={{ backgroundColor: supportSettings.buttonBgColor, color: supportSettings.buttonIconColor }}
            className="px-4 py-3.5 flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm font-bold leading-tight truncate">
                {supportSettings.panelHeading || 'Contact Support'}
              </h3>
              {supportSettings.panelDescription && (
                <p className="text-[11px] opacity-90 leading-snug">
                  {supportSettings.panelDescription}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setExpandedGroup(null);
              }}
              aria-label="বন্ধ করুন"
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Contact Options */}
          <div className="p-3 space-y-2 overflow-y-auto">
            {!hasAnyOption ? (
              <p className="py-5 px-2 text-center text-xs opacity-70">
                বর্তমানে কোনো যোগাযোগের মাধ্যম চালু নেই।
              </p>
            ) : (
              <>
                {/* Option 1: Phone Call */}
                {showPhone && (
                  <div className="rounded-xl border border-black/10 overflow-hidden bg-black/[0.02]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroup((prev) => (prev === 'phone' ? null : 'phone'))
                      }
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-black/[0.04] transition cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shrink-0">
                          <Phone className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">Phone Call</div>
                          <div className="text-[11px] opacity-70 truncate">
                            {phones.length > 1
                              ? `${phones.length}টি নম্বর উপলব্ধ`
                              : phones[0].value}
                          </div>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 opacity-60 shrink-0 transition-transform duration-150 ${
                          expandedGroup === 'phone' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {expandedGroup === 'phone' && (
                      <div className="px-3 pb-2.5 pt-1 space-y-1.5 border-t border-black/10">
                        {phones.map((item) => {
                          const href = buildSupportPhoneHref(item.value);
                          return (
                            <a
                              key={item.id}
                              href={href || undefined}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white border border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)] text-[var(--theme-heading)] transition"
                            >
                              <div className="min-w-0">
                                {item.label && (
                                  <div className="text-[10px] font-semibold text-[var(--theme-text-secondary)] truncate">
                                    {item.label}
                                  </div>
                                )}
                                <div className="text-xs font-mono-num font-bold tabular-nums truncate">
                                  {item.value}
                                </div>
                              </div>
                              <span className="text-[11px] font-bold text-[var(--theme-heading)] shrink-0">
                                Call
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Option 2: WhatsApp */}
                {showWhatsApp &&
                  (whatsapps.length === 1 ? (
                    <a
                      href={buildSupportWhatsAppHref(
                        whatsapps[0],
                        supportSettings.whatsappDefaultMessage
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full px-3 py-2.5 rounded-xl border border-black/10 bg-black/[0.02] hover:bg-[#16A34A]/10 hover:border-[#16A34A]/40 flex items-center gap-2.5 transition"
                    >
                      <span className="w-9 h-9 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                        <WhatsAppBrandLogo className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold leading-tight">WhatsApp</div>
                        <div className="text-[11px] opacity-70 font-mono-num tabular-nums truncate">
                          {whatsapps[0].value}
                        </div>
                      </div>
                    </a>
                  ) : (
                    <div className="rounded-xl border border-black/10 overflow-hidden bg-black/[0.02]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedGroup((prev) => (prev === 'whatsapp' ? null : 'whatsapp'))
                        }
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-black/[0.04] transition cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                            <WhatsAppBrandLogo className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-tight">WhatsApp</div>
                            <div className="text-[11px] opacity-70">
                              {whatsapps.length}টি নম্বর উপলব্ধ
                            </div>
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 opacity-60 shrink-0 transition-transform duration-150 ${
                            expandedGroup === 'whatsapp' ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {expandedGroup === 'whatsapp' && (
                        <div className="px-3 pb-2.5 pt-1 space-y-1.5 border-t border-black/10">
                          {whatsapps.map((item) => (
                            <a
                              key={item.id}
                              href={buildSupportWhatsAppHref(
                                item,
                                supportSettings.whatsappDefaultMessage
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white border border-[var(--theme-border)] hover:border-[#16A34A] text-[var(--theme-heading)] transition"
                            >
                              <div className="min-w-0">
                                {item.label && (
                                  <div className="text-[10px] font-semibold text-[var(--theme-text-secondary)] truncate">
                                    {item.label}
                                  </div>
                                )}
                                <div className="text-xs font-mono-num font-bold tabular-nums truncate">
                                  {item.value}
                                </div>
                              </div>
                              <span className="text-[11px] font-bold text-[var(--theme-success)] shrink-0">
                                Chat
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

                {/* Option 3: Messenger (only rendered when valid Messenger Chat URL exists) */}
                {showMessenger && (
                  <a
                    href={safeMessengerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full px-3 py-2.5 rounded-xl border border-black/10 bg-black/[0.02] hover:bg-[#0084FF]/10 hover:border-[#0084FF]/40 flex items-center gap-2.5 transition"
                  >
                    <span className="w-9 h-9 rounded-lg bg-[#0084FF] text-white flex items-center justify-center shrink-0">
                      <MessengerBrandLogo className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold leading-tight">Messenger</div>
                      <div className="text-[11px] opacity-70 truncate">
                        সরাসরি চ্যাট শুরু করুন
                      </div>
                    </div>
                  </a>
                )}

                {/* Option 4: Email */}
                {showEmail &&
                  (emails.length === 1 ? (
                    <a
                      href={buildSupportEmailHref(emails[0].value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-black/10 bg-black/[0.02] hover:bg-black/[0.05] flex items-center gap-2.5 transition"
                    >
                      <span className="w-9 h-9 rounded-lg bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold leading-tight">Email</div>
                        <div className="text-[11px] opacity-70 truncate">{emails[0].value}</div>
                      </div>
                    </a>
                  ) : (
                    <div className="rounded-xl border border-black/10 overflow-hidden bg-black/[0.02]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedGroup((prev) => (prev === 'email' ? null : 'email'))
                        }
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-black/[0.04] transition cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-lg bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shrink-0">
                            <Mail className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-tight">Email</div>
                            <div className="text-[11px] opacity-70">
                              {emails.length}টি ইমেইল উপলব্ধ
                            </div>
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 opacity-60 shrink-0 transition-transform duration-150 ${
                            expandedGroup === 'email' ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {expandedGroup === 'email' && (
                        <div className="px-3 pb-2.5 pt-1 space-y-1.5 border-t border-black/10">
                          {emails.map((item) => (
                            <a
                              key={item.id}
                              href={buildSupportEmailHref(item.value)}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white border border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)] text-[var(--theme-heading)] transition"
                            >
                              <div className="min-w-0">
                                {item.label && (
                                  <div className="text-[10px] font-semibold text-[var(--theme-text-secondary)] truncate">
                                    {item.label}
                                  </div>
                                )}
                                <div className="text-xs font-bold truncate">{item.value}</div>
                              </div>
                              <span className="text-[11px] font-bold text-[var(--theme-heading)] shrink-0">
                                Mail
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Draggable Floating Support Button */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleToggleClick}
        aria-label={supportSettings.buttonTitle || 'Contact Support'}
        aria-expanded={open}
        title={supportSettings.buttonTitle || 'Contact Support'}
        style={{
          position: 'fixed',
          left: `${coords.x}px`,
          top: `${coords.y}px`,
          width: `${SUPPORT_BTN_SIZE_PX}px`,
          height: `${SUPPORT_BTN_SIZE_PX}px`,
          backgroundColor: supportSettings.buttonBgColor,
          color: supportSettings.buttonIconColor,
          zIndex: 38,
        }}
        className="rounded-full shadow-[0_8px_24px_rgba(32,37,34,0.28)] border-2 border-white/25 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing hover:scale-105 active:scale-95 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-btn-primary)]"
      >
        {open ? (
          <X className="w-6 h-6 pointer-events-none" />
        ) : (
          <SupportTriggerIcon icon={supportSettings.buttonIcon} className="w-6 h-6 pointer-events-none" />
        )}
      </button>
    </div>
  );
};
