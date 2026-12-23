import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import type { BusinessSettings } from '../types/business';
import { parseAuthorizedGmail, parseCustomerMobileNumber } from '../utils/security';

interface LoginViewProps {
  settings: BusinessSettings;
  unauthorizedEmail?: string | null;
  authError?: string;
  emailLinkSentTo?: string | null;
  needsEmailConfirmationForLink?: boolean;
  verifyingEmailLink?: boolean;
  onCustomerPhoneLogin: (normalizedPhone: string) => void;
  onRequestEmailLoginLink: (normalizedGmail: string) => Promise<void>;
  onConfirmEmailLink: (normalizedGmail: string) => Promise<void>;
  onResetEmailLoginState: () => void;
  onSignOut: () => Promise<void>;
}

interface TapRipple {
  id: number;
  x: number;
  y: number;
  onLightSurface: boolean;
}

const OFFICIAL_LOGIN_LOGO = '/assets/aistudio/AK.BD_48c37c9e.png';

export const LoginView: React.FC<LoginViewProps> = ({
  settings,
  unauthorizedEmail,
  authError,
  emailLinkSentTo,
  needsEmailConfirmationForLink,
  verifyingEmailLink,
  onCustomerPhoneLogin,
  onRequestEmailLoginLink,
  onConfirmEmailLink,
  onResetEmailLoginState,
  onSignOut,
}) => {
  const [loginMode, setLoginMode] = useState<'customer' | 'staff'>(() =>
    unauthorizedEmail || emailLinkSentTo || needsEmailConfirmationForLink || verifyingEmailLink
      ? 'staff'
      : 'customer'
  );
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [gmailInput, setGmailInput] = useState(emailLinkSentTo || '');
  const [gmailError, setGmailError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [ripples, setRipples] = useState<TapRipple[]>([]);
  const [pointerGlow, setPointerGlow] = useState<{ x: number; y: number; visible: boolean }>({
    x: 50,
    y: 50,
    visible: false,
  });
  const rippleIdRef = useRef(0);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (
      unauthorizedEmail ||
      authError ||
      emailLinkSentTo ||
      needsEmailConfirmationForLink ||
      verifyingEmailLink
    ) {
      setLoginMode('staff');
    }
  }, [unauthorizedEmail, authError, emailLinkSentTo, needsEmailConfirmationForLink, verifyingEmailLink]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const spawnRipple = (clientX: number, clientY: number, target: EventTarget | null) => {
    const id = ++rippleIdRef.current;
    const onLightSurface =
      cardRef.current !== null && target instanceof Node && cardRef.current.contains(target);

    setRipples((prev) => [...prev.slice(-7), { id, x: clientX, y: clientY, onLightSurface }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 650);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    spawnRipple(e.clientX, e.clientY, e.target);
    setPointerGlow({ x: e.clientX, y: e.clientY, visible: true });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      setPointerGlow({ x: e.clientX, y: e.clientY, visible: true });
    }
  };

  const handleCustomerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    const parsed = parseCustomerMobileNumber(phoneInput);
    if (!parsed.valid) {
      setPhoneError(parsed.error || 'সঠিক মোবাইল নম্বর দিন।');
      return;
    }
    onCustomerPhoneLogin(parsed.normalized);
  };

  const handleGmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGmailError('');
    const parsed = parseAuthorizedGmail(gmailInput);
    if (!parsed.valid) {
      setGmailError(parsed.error || 'সঠিক Gmail ঠিকানা লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      if (needsEmailConfirmationForLink) {
        await onConfirmEmailLink(parsed.normalized);
      } else {
        await onRequestEmailLoginLink(parsed.normalized);
        setResendCooldown(30);
      }
    } catch {
      // Auth error banner is managed by parent App state
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendLink = async () => {
    if (!emailLinkSentTo || resendCooldown > 0 || submitting) return;
    setSubmitting(true);
    setGmailError('');
    try {
      await onRequestEmailLoginLink(emailLinkSentTo);
      setResendCooldown(30);
    } catch {
      // Handled via authError prop
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setPointerGlow((p) => ({ ...p, visible: false }))}
      className="relative min-h-dvh overflow-hidden bg-[#061E13] flex items-center justify-center p-4 select-none"
    >
      {/* Layered Luxury Emerald & Champagne Ambient Canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(20,83,53,0.75),transparent_50%),radial-gradient(circle_at_82%_82%,rgba(201,162,39,0.18),transparent_48%),linear-gradient(160deg,#04160D_0%,#0B3321_55%,#051B11_100%)]"
      />

      {/* Pointer-Tracking Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-opacity duration-300"
        style={{
          opacity: pointerGlow.visible ? 1 : 0,
          background: `radial-gradient(300px circle at ${pointerGlow.x}px ${pointerGlow.y}px, rgba(201, 162, 39, 0.14), transparent 72%)`,
        }}
      />

      {/* Tap-Anywhere Ripple Overlay */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {ripples.map((r) => (
          <React.Fragment key={r.id}>
            <span
              className="animate-tap-glow absolute w-24 h-24 rounded-full"
              style={{
                left: r.x,
                top: r.y,
                background: r.onLightSurface
                  ? 'radial-gradient(circle, rgba(201,162,39,0.34) 0%, rgba(13,59,38,0.12) 55%, transparent 75%)'
                  : 'radial-gradient(circle, rgba(242,215,121,0.45) 0%, rgba(201,162,39,0.15) 55%, transparent 75%)',
              }}
            />
            <span
              className={`animate-tap-ring absolute w-20 h-20 rounded-full border-2 ${
                r.onLightSurface ? 'border-[#C9A227]/70' : 'border-[#F2D779]/80'
              }`}
              style={{ left: r.x, top: r.y }}
            />
          </React.Fragment>
        ))}
      </div>

      {/* Compact Centered Premium Login Card */}
      <div
        ref={cardRef}
        className="relative z-10 w-full max-w-[360px] rounded-[24px] bg-white/98 backdrop-blur-md text-[#0F1F17] p-5 sm:p-6 shadow-[0_24px_70px_-15px_rgba(0,0,0,0.65)] border border-[#C9A227]/45 space-y-4 transition-transform duration-150"
      >
        {/* Official BAPARI Brand Logo */}
        <div className="text-center space-y-2">
          <div className="mx-auto w-[236px] sm:w-[260px] h-[112px] sm:h-[124px] overflow-hidden flex items-center justify-center rounded-2xl bg-white border border-[#C9A227]/40 shadow-xs transition-transform duration-150 active:scale-95 hover:scale-[1.02]">
            <img
              src={OFFICIAL_LOGIN_LOGO}
              alt={settings.shopName}
              referrerPolicy="no-referrer"
              className="w-[320px] h-[320px] sm:w-[356px] sm:h-[356px] max-w-none shrink-0 object-contain translate-y-[4px] pointer-events-none"
            />
          </div>
          <h1 className="font-display text-lg font-bold tracking-wider text-[#0D3B26]">
            {settings.shopName}
          </h1>
          <p className="text-[11px] font-medium text-[#52665C]">
            ব্যাপারী শপ · জুতা · পাঞ্জাবি · থ্রি পিস
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#EEF3EF] border border-[#DCE5DF]">
          <button
            type="button"
            onClick={() => {
              setLoginMode('customer');
              setPhoneError('');
              setGmailError('');
            }}
            className={`min-h-[38px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.97] ${
              loginMode === 'customer'
                ? 'bg-[#0D3B26] text-white shadow-sm'
                : 'text-[#52665C] hover:text-[#0F1F17]'
            }`}
          >
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>কাস্টমার</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginMode('staff');
              setPhoneError('');
            }}
            className={`min-h-[38px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.97] ${
              loginMode === 'staff'
                ? 'bg-[#0D3B26] text-white shadow-sm'
                : 'text-[#52665C] hover:text-[#0F1F17]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>মালিক / স্টাফ</span>
          </button>
        </div>

        {loginMode === 'customer' ? (
          <form onSubmit={handleCustomerSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="customer-phone-input"
                className="block text-[11px] font-semibold text-[#52665C] mb-1"
              >
                মোবাইল নম্বর
              </label>
              <input
                id="customer-phone-input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="017XXXXXXXX"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (phoneError) setPhoneError('');
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3.5 text-sm font-mono-num font-semibold text-[#0F1F17] transition duration-150 focus:bg-white focus:outline-none focus:border-[#0D3B26] focus:ring-4 focus:ring-[#C9A227]/20"
              />
            </div>

            {phoneError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {phoneError}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#0D3B26] via-[#124B31] to-[#0D3B26] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.97] transition-all duration-150 shadow-[0_8px_20px_-6px_rgba(13,59,38,0.65)]"
            >
              <Phone className="w-4 h-4 text-[#E5C158]" />
              <span>লগইন করুন</span>
            </button>
          </form>
        ) : verifyingEmailLink ? (
          <div className="rounded-xl bg-[#F0F7F3] border border-[#BFD8C8] p-4 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-[#0D3B26] mx-auto animate-spin" />
            <p className="text-xs font-bold text-[#0D3B26]">আপনার Gmail যাচাই করা হচ্ছে...</p>
            <p className="text-[11px] text-[#52665C]">অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন</p>
          </div>
        ) : unauthorizedEmail ? (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5 text-center">
            <ShieldAlert className="w-6 h-6 text-rose-600 mx-auto" />
            <p className="text-xs font-semibold text-rose-900 leading-relaxed">
              এই Gmail-এর অ্যাপ ব্যবহারের অনুমতি নেই। Admin-এর সঙ্গে যোগাযোগ করুন।
            </p>
            <p className="text-[11px] font-mono-num text-rose-700 break-all">{unauthorizedEmail}</p>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[42px] rounded-xl bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-rose-800 active:scale-[0.97] transition-all duration-150"
            >
              <LogOut className="w-4 h-4" />
              <span>অন্য Gmail দিয়ে চেষ্টা করুন</span>
            </button>
          </div>
        ) : emailLinkSentTo && !needsEmailConfirmationForLink ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 space-y-1.5 text-center">
              <CheckCircle2 className="w-6 h-6 text-[#059669] mx-auto" />
              <p className="text-xs font-bold text-[#065F46]">যাচাই লিংক পাঠানো হয়েছে</p>
              <p className="text-[11px] font-mono-num font-semibold text-[#0D3B26] break-all">
                {emailLinkSentTo}
              </p>
              <p className="text-[11px] text-[#065F46] leading-relaxed">
                আপনার Gmail ইনবক্স (বা Spam ফোল্ডার) খুলে লগইন লিংকে ক্লিক করুন।
              </p>
            </div>

            {authError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleResendLink}
              disabled={resendCooldown > 0 || submitting}
              className="w-full min-h-[42px] rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#145335] disabled:opacity-55 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${submitting ? 'animate-spin' : ''}`} />
              <span>
                {resendCooldown > 0
                  ? `আবার পাঠান (${resendCooldown}সে.)`
                  : 'লিংক আবার পাঠান'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setGmailError('');
                onResetEmailLoginState();
              }}
              className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white text-[#52665C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F7F9F8]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>অন্য Gmail লিখুন</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleGmailSubmit} className="space-y-3" noValidate>
            <div>
              <label
                htmlFor="authorized-gmail-input"
                className="block text-[11px] font-semibold text-[#52665C] mb-1"
              >
                {needsEmailConfirmationForLink
                  ? 'লিংক নিশ্চিত করতে আপনার Gmail আবার লিখুন'
                  : 'অনুমোদিত Gmail Address'}
              </label>
              <input
                id="authorized-gmail-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                placeholder="example@gmail.com"
                value={gmailInput}
                onChange={(e) => {
                  setGmailInput(e.target.value);
                  if (gmailError) setGmailError('');
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3.5 text-sm font-mono-num font-semibold text-[#0F1F17] transition duration-150 focus:bg-white focus:outline-none focus:border-[#0D3B26] focus:ring-4 focus:ring-[#C9A227]/20"
              />
            </div>

            {(gmailError || authError) && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800 leading-relaxed">
                {gmailError || authError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#0D3B26] via-[#124B31] to-[#0D3B26] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.97] disabled:opacity-60 transition-all duration-150 shadow-[0_8px_20px_-6px_rgba(13,59,38,0.65)]"
            >
              <Mail className="w-4 h-4 text-[#E5C158]" />
              <span>
                {submitting
                  ? 'যাচাই হচ্ছে...'
                  : needsEmailConfirmationForLink
                    ? 'Gmail নিশ্চিত করুন'
                    : 'Login'}
              </span>
            </button>

            {needsEmailConfirmationForLink && (
              <button
                type="button"
                onClick={onResetEmailLoginState}
                className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white text-[#52665C] text-xs font-semibold hover:bg-[#F7F9F8]"
              >
                বাতিল করুন
              </button>
            )}
          </form>
        )}

        <PWAInstallButton variant="card" />
      </div>
    </div>
  );
};
