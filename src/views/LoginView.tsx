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
            Bapari Shop · জুতা · পাঞ্জাবি · থ্রি পিস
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
          <div className="space-y-3">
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

            <div className="flex items-center gap-2.5">
              <div className="h-px flex-1 bg-[#DCE5DF]" />
              <span className="text-[11px] font-semibold text-[#52665C]">অথবা</span>
              <div className="h-px flex-1 bg-[#DCE5DF]" />
            </div>

            <button
              type="button"
              onClick={onCustomerGuestLogin}
              className="w-full min-h-[44px] rounded-xl border border-[#0D3B26]/30 bg-[#F3F8F5] hover:bg-[#E6F1EB] text-[#0D3B26] text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.97] transition-all duration-150"
            >
              <UserRound className="w-4 h-4" />
              <span>গেস্ট হিসেবে প্রবেশ করুন (নম্বর ছাড়া)</span>
            </button>
          </div>
        ) : verifyingEmailLink ? (
          <div className="rounded-xl bg-[#F0F7F3] border border-[#BFD8C8] p-4 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-[#0D3B26] mx-auto animate-spin" />
            <p className="text-xs font-bold text-[#0D3B26]">আপনার Gmail যাচাই করা হচ্ছে...</p>
            <p className="text-[11px] text-[#52665C]">অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন</p>
          </div>
        ) : sessionConflictEmail && onTakeOverSession ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5 text-center">
            <ShieldAlert className="w-6 h-6 text-amber-700 mx-auto" />
            <p className="text-xs font-semibold text-amber-950 leading-relaxed">
              {authError ||
                'এই Gmail অ্যাকাউন্টটি অন্য একটি ডিভাইসে বা ট্যাবে চালু আছে।'}
            </p>
            <p className="text-[11px] font-mono-num text-amber-800 break-all">
              {sessionConflictEmail}
            </p>
            <button
              type="button"
              onClick={handleTakeOverClick}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#145335] active:scale-[0.97] disabled:opacity-60 transition-all duration-150"
            >
              {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-[#E5C158]" />}
              <span>{submitting ? 'আগের ডিভাইস লগআউট হচ্ছে...' : 'অন্য ডিভাইস লগআউট করে এখানে লগইন করুন'}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              disabled={submitting}
              className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white text-[#52665C] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#F7F9F8] active:scale-[0.97] transition-all duration-150"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>অন্য Gmail ব্যবহার করুন</span>
            </button>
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
        ) : needsEmailConfirmationForLink ? (
          <form onSubmit={handleGmailConfirmSubmit} className="space-y-3" noValidate>
            <div>
              <label
                htmlFor="authorized-gmail-input"
                className="block text-[11px] font-semibold text-[#52665C] mb-1"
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
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#0D3B26] via-[#124B31] to-[#0D3B26] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.97] disabled:opacity-60 transition-all duration-150"
            >
              <span>{submitting ? 'যাচাই হচ্ছে...' : 'Gmail নিশ্চিত করুন'}</span>
            </button>

            <button
              type="button"
              onClick={onResetEmailLoginState}
              className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white text-[#52665C] text-xs font-semibold hover:bg-[#F7F9F8]"
            >
              বাতিল করুন
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-[11px] text-[#52665C] text-center leading-relaxed bg-[#F3F8F5] border border-[#DCE5DF] rounded-xl px-3 py-2">
              শুধুমাত্র অনুমোদিত Gmail দিয়ে সরাসরি প্রবেশ করুন — ইমেইলে কোনো মেসেজ বা লিংক পাঠানো হবে না। এক সময়ে একটি ডিভাইসেই লগইন থাকবে।
            </p>

            {(gmailError || authError) && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800 leading-relaxed">
                {gmailError || authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLoginClick}
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-white border-2 border-[#0D3B26]/25 hover:border-[#0D3B26] hover:bg-[#FAFBFB] text-[#0F1F17] text-sm font-bold inline-flex items-center justify-center gap-2.5 active:scale-[0.97] disabled:opacity-60 transition-all duration-150 shadow-xs"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin text-[#0D3B26]" />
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
