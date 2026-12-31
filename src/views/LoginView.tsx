import React, { useEffect, useRef, useState } from 'react';
import {
  LogOut,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import type { BusinessSettings } from '../types/business';
import { parseAuthorizedGmail, parseCustomerMobileNumber } from '../utils/security';

interface LoginViewProps {
  settings: BusinessSettings;
  unauthorizedEmail?: string | null;
  authError?: string;
  sessionConflictEmail?: string | null;
  emailLinkSentTo?: string | null;
  needsEmailConfirmationForLink?: boolean;
  verifyingEmailLink?: boolean;
  onCustomerPhoneLogin: (normalizedPhone: string) => void;
  onCustomerGuestLogin: () => void;
  onGoogleSignIn: () => Promise<void>;
  onTakeOverSession?: () => Promise<void>;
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
  sessionConflictEmail,
  emailLinkSentTo,
  needsEmailConfirmationForLink,
  verifyingEmailLink,
  onCustomerPhoneLogin,
  onCustomerGuestLogin,
  onGoogleSignIn,
  onTakeOverSession,
  onConfirmEmailLink,
  onResetEmailLoginState,
  onSignOut,
}) => {
  const [loginMode, setLoginMode] = useState<'customer' | 'staff'>(() =>
    unauthorizedEmail || sessionConflictEmail || emailLinkSentTo || needsEmailConfirmationForLink || verifyingEmailLink
      ? 'staff'
      : 'customer'
  );
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [gmailInput, setGmailInput] = useState(emailLinkSentTo || '');
  const [gmailError, setGmailError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
      sessionConflictEmail ||
      authError ||
      emailLinkSentTo ||
      needsEmailConfirmationForLink ||
      verifyingEmailLink
    ) {
      setLoginMode('staff');
    }
  }, [unauthorizedEmail, sessionConflictEmail, authError, emailLinkSentTo, needsEmailConfirmationForLink, verifyingEmailLink]);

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

  const handleGmailConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGmailError('');
    const parsed = parseAuthorizedGmail(gmailInput);
    if (!parsed.valid) {
      setGmailError(parsed.error || 'সঠিক Gmail ঠিকানা লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirmEmailLink(parsed.normalized);
    } catch {
      // Auth error banner is managed by parent App state
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLoginClick = async () => {
    if (submitting) return;
    setGmailError('');
    setSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch {
      // Auth error banner is managed by parent App state
    } finally {
      setSubmitting(false);
    }
  };

  const handleTakeOverClick = async () => {
    if (submitting || !onTakeOverSession) return;
    setGmailError('');
    setSubmitting(true);
    try {
      await onTakeOverSession();
    } catch {
      // Auth error banner is managed by parent App state
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setPointerGlow((p) => ({ ...p, visible: false }))}
      className="relative min-h-dvh overflow-hidden bg-[#111111] flex items-center justify-center p-4 select-none"
    >
      {/* Layered Luxury Matte Black & Champagne Gold Ambient Canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(214,179,106,0.14),transparent_48%),radial-gradient(circle_at_82%_82%,rgba(184,149,79,0.12),transparent_48%),linear-gradient(160deg,#0A0A0A_0%,#141414_55%,#0C0A07_100%)]"
      />

      {/* Pointer-Tracking Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-opacity duration-300"
        style={{
          opacity: pointerGlow.visible ? 1 : 0,
          background: `radial-gradient(300px circle at ${pointerGlow.x}px ${pointerGlow.y}px, rgba(214, 179, 106, 0.16), transparent 72%)`,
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
                background:
                  'radial-gradient(circle, rgba(232,204,138,0.42) 0%, rgba(214,179,106,0.15) 55%, transparent 75%)',
              }}
            />
            <span
              className="animate-tap-ring absolute w-20 h-20 rounded-full border-2 border-[#D6B36A]/75"
              style={{ left: r.x, top: r.y }}
            />
          </React.Fragment>
        ))}
      </div>

      {/* Compact Centered Premium Login Card */}
      <div
        ref={cardRef}
        className="relative z-10 w-full max-w-[368px] rounded-[24px] bg-[#1C1C1C]/95 backdrop-blur-md text-[#F5F0E6] p-5 sm:p-6 shadow-[0_24px_70px_-15px_rgba(0,0,0,0.85)] border border-[#4A3A24] space-y-4 transition-transform duration-150"
      >
        {/* Official BAPARI Brand Logo */}
        <div className="text-center space-y-2">
          <div className="mx-auto w-[236px] sm:w-[260px] h-[112px] sm:h-[124px] overflow-hidden flex items-center justify-center rounded-2xl bg-white border border-[#D6B36A]/60 shadow-[0_6px_24px_rgba(0,0,0,0.45)] transition-transform duration-150 active:scale-95 hover:scale-[1.02]">
            <img
              src={OFFICIAL_LOGIN_LOGO}
              alt={settings.shopName}
              referrerPolicy="no-referrer"
              className="w-[320px] h-[320px] sm:w-[356px] sm:h-[356px] max-w-none shrink-0 object-contain translate-y-[4px] pointer-events-none"
            />
          </div>
          <h1 className="font-display text-lg font-bold tracking-wider text-[#E8CC8A]">
            {settings.shopName}
          </h1>
          <p className="text-[11px] font-medium text-[#B9B3A7]">
            Bapari Shop · জুতা · পাঞ্জাবি · থ্রি পিস
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#111111] border border-[#4A3A24]/70">
          <button
            type="button"
            onClick={() => {
              setLoginMode('customer');
              setPhoneError('');
              setGmailError('');
            }}
            className={`min-h-[38px] px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.97] ${
              loginMode === 'customer'
                ? 'bg-[#D6B36A] text-[#111111] shadow-sm'
                : 'text-[#B9B3A7] hover:text-[#F5F0E6]'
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
                ? 'bg-[#D6B36A] text-[#111111] shadow-sm'
                : 'text-[#B9B3A7] hover:text-[#F5F0E6]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>মালিক / স্টাফ</span>
          </button>
        </div>

        {loginMode === 'customer' ? (
          <div className="space-y-3">
            <form onSubmit={handleCustomerSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="customer-phone-input"
                  className="block text-[11px] font-semibold text-[#B9B3A7] mb-1"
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
                  className="checkout-input w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono-num font-semibold transition duration-150"
                />
              </div>

              {phoneError && (
                <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3 py-2 text-xs font-semibold text-[#FCA5A5]">
                  {phoneError}
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#B8954F] via-[#D6B36A] to-[#E8CC8A] text-[#111111] text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.97] transition-all duration-150 shadow-[0_8px_22px_-6px_rgba(214,179,106,0.45)]"
              >
                <Phone className="w-4 h-4 text-[#111111]" />
                <span>লগইন করুন</span>
              </button>
            </form>

            <div className="flex items-center gap-2.5">
              <div className="h-px flex-1 bg-[#4A3A24]/60" />
              <span className="text-[11px] font-semibold text-[#B9B3A7]">অথবা</span>
              <div className="h-px flex-1 bg-[#4A3A24]/60" />
            </div>

            <button
              type="button"
              onClick={onCustomerGuestLogin}
              className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] bg-[#181818] hover:border-[#D6B36A] hover:bg-[#242018] text-[#E8CC8A] text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.97] transition-all duration-150"
            >
              <UserRound className="w-4 h-4" />
              <span>গেস্ট হিসেবে প্রবেশ করুন (নম্বর ছাড়া)</span>
            </button>
          </div>
        ) : verifyingEmailLink ? (
          <div className="rounded-xl bg-[#181818] border border-[#4A3A24] p-4 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-[#D6B36A] mx-auto animate-spin" />
            <p className="text-xs font-bold text-[#F5F0E6]">আপনার Gmail যাচাই করা হচ্ছে...</p>
            <p className="text-[11px] text-[#B9B3A7]">অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন</p>
          </div>
        ) : sessionConflictEmail && onTakeOverSession ? (
          <div className="rounded-xl bg-[#D6B36A]/12 border border-[#D6B36A]/45 p-3.5 space-y-2.5 text-center">
            <ShieldAlert className="w-6 h-6 text-[#E8CC8A] mx-auto" />
            <p className="text-xs font-semibold text-[#F5F0E6] leading-relaxed">
              {authError ||
                'এই Gmail অ্যাকাউন্টটি অন্য একটি ডিভাইসে বা ট্যাবে চালু আছে।'}
            </p>
            <p className="text-[11px] font-mono-num text-[#E8CC8A] break-all">
              {sessionConflictEmail}
            </p>
            <button
              type="button"
              onClick={handleTakeOverClick}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl bg-[#D6B36A] text-[#111111] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#E8CC8A] active:scale-[0.97] disabled:opacity-60 transition-all duration-150"
            >
              {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-[#111111]" />}
              <span>{submitting ? 'আগের ডিভাইস লগআউট হচ্ছে...' : 'অন্য ডিভাইস লগআউট করে এখানে লগইন করুন'}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              disabled={submitting}
              className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] bg-[#181818] text-[#B9B3A7] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:text-[#F5F0E6] hover:border-[#D6B36A]/60 active:scale-[0.97] transition-all duration-150"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>অন্য Gmail ব্যবহার করুন</span>
            </button>
          </div>
        ) : unauthorizedEmail ? (
          <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 p-3.5 space-y-2.5 text-center">
            <ShieldAlert className="w-6 h-6 text-[#F87171] mx-auto" />
            <p className="text-xs font-semibold text-[#F5F0E6] leading-relaxed">
              এই Gmail-এর অ্যাপ ব্যবহারের অনুমতি নেই। Admin-এর সঙ্গে যোগাযোগ করুন।
            </p>
            <p className="text-[11px] font-mono-num text-[#FCA5A5] break-all">{unauthorizedEmail}</p>
            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[42px] rounded-xl bg-[#D64545] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#B83232] active:scale-[0.97] transition-all duration-150"
            >
              <LogOut className="w-4 h-4" />
              <span>অন্য Gmail দিয়ে চেষ্টা করুন</span>
            </button>
          </div>
        ) : needsEmailConfirmationForLink ? (
          <form onSubmit={handleGmailConfirmSubmit} className="space-y-3" noValidate>
            <div>
              <label
                htmlFor="authorized-gmail-input"
                className="block text-[11px] font-semibold text-[#B9B3A7] mb-1"
              >
                লিংক নিশ্চিত করতে আপনার Gmail লিখুন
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
                className="checkout-input w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono-num font-semibold transition duration-150"
              />
            </div>

            {(gmailError || authError) && (
              <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3 py-2 text-xs font-semibold text-[#FCA5A5] leading-relaxed">
                {gmailError || authError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#B8954F] via-[#D6B36A] to-[#E8CC8A] text-[#111111] text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.97] disabled:opacity-60 transition-all duration-150"
            >
              <span>{submitting ? 'যাচাই হচ্ছে...' : 'Gmail নিশ্চিত করুন'}</span>
            </button>

            <button
              type="button"
              onClick={onResetEmailLoginState}
              className="w-full min-h-[38px] rounded-xl border border-[#4A3A24] bg-[#181818] text-[#B9B3A7] text-xs font-semibold hover:text-[#F5F0E6]"
            >
              বাতিল করুন
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-[11px] text-[#B9B3A7] text-center leading-relaxed bg-[#181818] border border-[#4A3A24]/70 rounded-xl px-3 py-2">
              শুধুমাত্র অনুমোদিত Gmail দিয়ে সরাসরি প্রবেশ করুন — ইমেইলে কোনো মেসেজ বা লিংক পাঠানো হবে না। এক সময়ে একটি ডিভাইসেই লগইন থাকবে।
            </p>

            {(gmailError || authError) && (
              <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3 py-2 text-xs font-semibold text-[#FCA5A5] leading-relaxed">
                {gmailError || authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLoginClick}
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#F7F3EA] border-2 border-[#D6B36A]/65 hover:border-[#E8CC8A] hover:bg-white text-[#111111] text-sm font-bold inline-flex items-center justify-center gap-2.5 active:scale-[0.97] disabled:opacity-60 transition-all duration-150 shadow-sm"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin text-[#B8954F]" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              )}
              <span>{submitting ? 'যাচাই হচ্ছে...' : 'Google দিয়ে লগইন করুন'}</span>
            </button>
          </div>
        )}

        <PWAInstallButton variant="card" />
      </div>
    </div>
  );
};
