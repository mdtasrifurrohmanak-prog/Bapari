import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe,
  LogOut,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { LoginPageBackdrop } from '../components/LoginPageBackdrop';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import { useThemeSettings } from '../context/themeContext';
import { useLanguage } from '../i18n/languageContext';
import type { BusinessSettings } from '../types/business';
import type { LoginPageSettings } from '../types/loginPage';
import {
  DEFAULT_LOGIN_DESKTOP_BG_URL,
  DEFAULT_LOGIN_MOBILE_BG_URL,
  getDefaultLoginPageSettings,
} from '../utils/loginPageSettings';
import { parseAuthorizedGmail, parseCustomerMobileNumber } from '../utils/security';
import { getContrastRatio, hexToRgba, isDarkColor, mixHex } from '../utils/themeSettings';

interface LoginViewProps {
  settings: BusinessSettings;
  loginPageSettings?: LoginPageSettings;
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
}

const OFFICIAL_LOGIN_LOGO = '/assets/aistudio/AK.BD_48c37c9e.png';

export const LoginView: React.FC<LoginViewProps> = ({
  settings,
  loginPageSettings,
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
  const { customerColorMode } = useThemeSettings();
  const { lang, setLangForScope } = useLanguage();
  const isDarkAppearance = customerColorMode === 'dark';

  const effectiveLogin = useMemo(
    () => loginPageSettings ?? getDefaultLoginPageSettings(),
    [loginPageSettings]
  );

  const [loginMode, setLoginMode] = useState<'customer' | 'staff'>(() =>
    unauthorizedEmail ||
    sessionConflictEmail ||
    emailLinkSentTo ||
    needsEmailConfirmationForLink ||
    verifyingEmailLink
      ? 'staff'
      : 'customer'
  );
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [gmailInput, setGmailInput] = useState(emailLinkSentTo || '');
  const [gmailError, setGmailError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [ripples, setRipples] = useState<TapRipple[]>([]);
  const rippleIdRef = useRef(0);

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
  }, [
    unauthorizedEmail,
    sessionConflictEmail,
    authError,
    emailLinkSentTo,
    needsEmailConfirmationForLink,
    verifyingEmailLink,
  ]);

  const resolvedPageBg = isDarkAppearance ? '#0F1312' : effectiveLogin.pageBgColor;
  const resolvedCardBg = isDarkAppearance ? '#171C1A' : effectiveLogin.cardBgColor;
  const resolvedCardBorder = isDarkAppearance ? '#293330' : effectiveLogin.cardBorderColor;
  const resolvedInputBg = isDarkAppearance ? '#111615' : effectiveLogin.inputBgColor;
  const resolvedLogoBg = isDarkAppearance ? '#1E2522' : effectiveLogin.logoBgColor;
  const resolvedButtonColor =
    isDarkAppearance && getContrastRatio(effectiveLogin.buttonColor, resolvedCardBg) < 2.2
      ? mixHex(effectiveLogin.buttonColor, '#3E7A70', 0.36)
      : effectiveLogin.buttonColor;

  const cardIsDark = isDarkAppearance || isDarkColor(resolvedCardBg);
  const cardAlpha = Math.max(0.5, Math.min(1, effectiveLogin.cardOpacity / 100));
  const cardSurfaceBg = hexToRgba(resolvedCardBg, cardAlpha);
  const cardHeadingColor = cardIsDark ? '#F7F6F2' : '#15332F';
  const cardMutedColor = cardIsDark ? '#B9C3BE' : '#656A66';
  const cardDividerColor = cardIsDark
    ? 'rgba(255,255,255,0.14)'
    : resolvedCardBorder;
  const buttonHover = mixHex(resolvedButtonColor, isDarkAppearance ? '#FFFFFF' : '#000000', 0.14);

  const ambientDesktopBg = effectiveLogin.bgImageDataUrl || DEFAULT_LOGIN_DESKTOP_BG_URL;
  const ambientMobileBg =
    effectiveLogin.bgMobileImageDataUrl ||
    effectiveLogin.bgImageDataUrl ||
    DEFAULT_LOGIN_MOBILE_BG_URL;

  const spawnRipple = (clientX: number, clientY: number) => {
    const id = ++rippleIdRef.current;
    setRipples((prev) => [...prev.slice(-6), { id, x: clientX, y: clientY }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 620);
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
      // Auth error banner managed by parent App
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
      // Auth error banner managed by parent App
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
      // Auth error banner managed by parent App
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onPointerDown={(e) => spawnRipple(e.clientX, e.clientY)}
      className="relative min-h-dvh w-full overflow-x-hidden flex items-center justify-center sm:px-4 sm:py-8 select-none transition-colors duration-300"
      style={{ backgroundColor: resolvedPageBg }}
    >
      {/* Subtle Ambient Blurred Fashion Backdrop behind the unified sheet on desktop/tablet */}
      {!effectiveLogin.bgImageRemoved && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <img
            src={ambientDesktopBg}
            alt=""
            referrerPolicy="no-referrer"
            className="hidden md:block w-full h-full object-cover scale-110 blur-2xl opacity-[0.18]"
          />
          <img
            src={ambientMobileBg}
            alt=""
            referrerPolicy="no-referrer"
            className="block md:hidden w-full h-full object-cover scale-110 blur-2xl opacity-[0.14]"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 35%, ${hexToRgba(
                resolvedPageBg,
                0.55
              )} 0%, ${hexToRgba(resolvedPageBg, 0.88)} 100%)`,
            }}
          />
        </div>
      )}

      {/* Subtle Tap Ripple */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        {ripples.map((r) => (
          <span
            key={r.id}
            className="animate-tap-ring absolute w-16 h-16 rounded-full border border-[#E6531B]/55"
            style={{ left: r.x, top: r.y }}
          />
        ))}
      </div>

      {/* Unified Reference-Inspired Luxury Single-Sheet Login Card */}
      <main
        className="relative z-10 w-full min-h-dvh sm:min-h-0 sm:max-w-[420px] sm:rounded-[34px] overflow-hidden backdrop-blur-xl sm:border flex flex-col transition-all duration-200 sm:shadow-[0_36px_90px_-24px_rgba(21,51,47,0.34)]"
        style={{
          backgroundColor: cardSurfaceBg,
          borderColor: resolvedCardBorder,
          color: cardHeadingColor,
        }}
      >
        {/* TOP HERO SHEET: Blurred Fashion Image + Soft Gradient Fade + Brand Logo + Underline Tabs */}
        <section
          className="relative pt-14 sm:pt-12 flex flex-col justify-end rounded-b-[30px] overflow-hidden border-b"
          style={{
            borderColor: hexToRgba(resolvedCardBorder, 0.72),
            boxShadow: cardIsDark
              ? '0 10px 30px -18px rgba(0,0,0,0.5)'
              : '0 14px 30px -22px rgba(21,51,47,0.22)',
          }}
        >
          {/* Top-right Login Page Language Selector (বাংলা | English) */}
          <div
            data-no-translate="true"
            className="absolute top-3.5 right-4 z-20 inline-flex items-center gap-1 rounded-full border px-1 py-1 backdrop-blur-md shadow-sm"
            style={{
              backgroundColor: cardIsDark
                ? 'rgba(15, 19, 18, 0.72)'
                : 'rgba(255, 255, 255, 0.82)',
              borderColor: cardIsDark
                ? 'rgba(255, 255, 255, 0.16)'
                : 'rgba(21, 51, 47, 0.14)',
            }}
          >
            <Globe
              aria-hidden="true"
              className="w-3.5 h-3.5 ml-1.5 mr-0.5 text-[#E6531B] shrink-0"
            />
            <button
              type="button"
              onClick={() => setLangForScope('login', 'bn')}
              aria-pressed={lang === 'bn'}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold leading-none transition cursor-pointer ${
                lang === 'bn'
                  ? 'bg-[#15332F] text-white shadow-2xs'
                  : cardIsDark
                    ? 'text-[#D6DDD9] hover:text-white'
                    : 'text-[#4B5550] hover:text-[#15332F]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLangForScope('login', 'en')}
              aria-pressed={lang === 'en'}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold leading-none transition cursor-pointer ${
                lang === 'en'
                  ? 'bg-[#15332F] text-white shadow-2xs'
                  : cardIsDark
                    ? 'text-[#D6DDD9] hover:text-white'
                    : 'text-[#4B5550] hover:text-[#15332F]'
              }`}
            >
              English
            </button>
          </div>

          {/* Full-bleed customizable blurred photo with silky fade into cardBgColor */}
          <LoginPageBackdrop
            settings={effectiveLogin}
            viewportMode="auto"
            fadeIntoColor={resolvedCardBg}
          />

          {/* Centered Brand Medallion & Identity floating inside the soft fade */}
          <div className="relative z-10 px-6 pt-16 pb-6 text-center space-y-2.5">
            <div
              className="mx-auto w-[96px] h-[96px] sm:w-[104px] sm:h-[104px] rounded-full border-2 overflow-hidden flex items-center justify-center shadow-[0_12px_30px_-10px_rgba(21,51,47,0.32)] transition-transform duration-200 hover:scale-[1.03]"
              style={{
                backgroundColor: resolvedLogoBg,
                borderColor: hexToRgba(resolvedButtonColor, 0.28),
              }}
            >
              <img
                src={OFFICIAL_LOGIN_LOGO}
                alt={settings.shopName}
                referrerPolicy="no-referrer"
                className="w-[150px] h-[150px] sm:w-[164px] sm:h-[164px] max-w-none shrink-0 object-contain translate-y-[2px] pointer-events-none"
              />
            </div>

            <div className="space-y-0.5">
              <h1
                className="font-display text-[22px] sm:text-[24px] font-bold tracking-[0.03em] leading-tight"
                style={{ color: cardHeadingColor }}
              >
                {settings.shopName}
              </h1>
              <p className="text-[12.5px] font-medium" style={{ color: cardMutedColor }}>
                ব্যাপারী শপ <span aria-hidden="true" className="mx-1 text-[#E6531B]">·</span> পাঞ্জাবি{' '}
                <span aria-hidden="true" className="mx-1 text-[#E6531B]">·</span> থ্রি-পিস{' '}
                <span aria-hidden="true" className="mx-1 text-[#E6531B]">·</span> জুতা
              </p>
            </div>
          </div>

          {/* Editorial Underline Tab Switcher (Reference: Login | Signup) */}
          <div
            role="tablist"
            aria-label="লগইন ধরন নির্বাচন করুন"
            className="relative z-10 grid grid-cols-2 px-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'customer'}
              onClick={() => {
                setLoginMode('customer');
                setPhoneError('');
                setGmailError('');
              }}
              className="relative pb-3.5 pt-2 text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer"
              style={{
                color: loginMode === 'customer' ? cardHeadingColor : cardMutedColor,
              }}
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>কাস্টমার</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full transition-all duration-200"
                style={{
                  backgroundColor:
                    loginMode === 'customer' ? resolvedButtonColor : 'transparent',
                }}
              />
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'staff'}
              onClick={() => {
                setLoginMode('staff');
                setPhoneError('');
              }}
              className="relative pb-3.5 pt-2 text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer"
              style={{
                color: loginMode === 'staff' ? cardHeadingColor : cardMutedColor,
              }}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>মালিক / স্টাফ</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full transition-all duration-200"
                style={{
                  backgroundColor:
                    loginMode === 'staff' ? resolvedButtonColor : 'transparent',
                }}
              />
            </button>
          </div>
        </section>

        {/* BOTTOM FORM SHEET: Clean Translucent Off-White Body */}
        <section className="flex-1 flex flex-col justify-between px-7 pt-7 pb-6 gap-5">
          {loginMode === 'customer' ? (
            <div className="space-y-5">
              <form onSubmit={handleCustomerSubmit} className="space-y-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="customer-phone-input"
                    className="block text-[12px] font-semibold tracking-wide"
                    style={{ color: cardMutedColor }}
                  >
                    মোবাইল নম্বর
                  </label>
                  <div className="relative">
                    <Phone
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: cardMutedColor }}
                    />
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
                      className="w-full min-h-[48px] rounded-xl border pl-10 pr-4 text-[14.5px] font-mono-num font-semibold transition duration-150 focus:outline-none focus:ring-4 focus:ring-[#E6531B]/18 focus:border-[#E6531B]"
                      style={{
                        backgroundColor: resolvedInputBg,
                        borderColor: cardDividerColor,
                        color: isDarkColor(resolvedInputBg) ? '#F7F6F2' : '#15332F',
                      }}
                    />
                  </div>
                  <p className="text-[11px]" style={{ color: cardMutedColor }}>
                    আপনার অর্ডার ও প্রোফাইল দেখতে মোবাইল নম্বর দিন
                  </p>
                </div>

                {phoneError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                    {phoneError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[52px] px-6 rounded-full text-[14.5px] font-bold tracking-wide inline-flex items-center justify-center gap-2 transition-all duration-150 hover:brightness-110 active:scale-[0.98] cursor-pointer shadow-[0_14px_28px_-12px_rgba(21,51,47,0.62)]"
                  style={{
                    background: `linear-gradient(135deg, ${resolvedButtonColor} 0%, ${buttonHover} 100%)`,
                    color: effectiveLogin.buttonTextColor,
                  }}
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>লগইন করুন</span>
                </button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1" style={{ backgroundColor: cardDividerColor }} />
                <span className="text-[11px] font-medium" style={{ color: cardMutedColor }}>
                  অথবা
                </span>
                <div className="h-px flex-1" style={{ backgroundColor: cardDividerColor }} />
              </div>

              <button
                type="button"
                onClick={onCustomerGuestLogin}
                className="w-full min-h-[46px] px-4 rounded-full border text-xs font-bold inline-flex items-center justify-center gap-2 transition-all duration-150 hover:border-[#E6531B]/60 active:scale-[0.98] cursor-pointer"
                style={{
                  backgroundColor: hexToRgba(resolvedInputBg, 0.78),
                  borderColor: cardDividerColor,
                  color: cardHeadingColor,
                }}
              >
                <UserRound className="w-4 h-4 text-[#E6531B] shrink-0" />
                <span>গেস্ট হিসেবে প্রবেশ করুন (নম্বর ছাড়া)</span>
              </button>
            </div>
          ) : verifyingEmailLink ? (
            <div
              className="rounded-2xl border p-5 text-center space-y-2"
              style={{
                backgroundColor: resolvedInputBg,
                borderColor: cardDividerColor,
              }}
            >
              <RefreshCw className="w-6 h-6 mx-auto animate-spin text-[#E6531B]" />
              <p className="text-xs font-bold" style={{ color: cardHeadingColor }}>
                আপনার Gmail যাচাই করা হচ্ছে...
              </p>
              <p className="text-[11px]" style={{ color: cardMutedColor }}>
                অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন
              </p>
            </div>
          ) : sessionConflictEmail && onTakeOverSession ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-3 text-center">
              <ShieldAlert className="w-6 h-6 text-amber-700 mx-auto" />
              <p className="text-xs font-semibold text-amber-950 leading-relaxed">
                {authError || 'এই Gmail অ্যাকাউন্টটি অন্য একটি ডিভাইসে বা ট্যাবে চালু আছে।'}
              </p>
              <p className="text-[11px] font-mono-num text-amber-800 break-all">
                {sessionConflictEmail}
              </p>
              <button
                type="button"
                onClick={handleTakeOverClick}
                disabled={submitting}
                className="w-full min-h-[48px] rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 transition-all duration-150 cursor-pointer"
                style={{
                  backgroundColor: resolvedButtonColor,
                  color: effectiveLogin.buttonTextColor,
                }}
              >
                {submitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {submitting
                    ? 'আগের ডিভাইস লগআউট হচ্ছে...'
                    : 'অন্য ডিভাইস লগআউট করে এখানে লগইন করুন'}
                </span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                disabled={submitting}
                className="w-full min-h-[42px] rounded-full border border-[#E8E7E2] bg-white text-[#202522] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#F7F6F2] active:scale-[0.98] transition-all duration-150 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>অন্য Gmail ব্যবহার করুন</span>
              </button>
            </div>
          ) : unauthorizedEmail ? (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-3 text-center">
              <ShieldAlert className="w-6 h-6 text-rose-600 mx-auto" />
              <p className="text-xs font-semibold text-rose-900 leading-relaxed">
                এই Gmail-এর অ্যাপ ব্যবহারের অনুমতি নেই। Admin-এর সঙ্গে যোগাযোগ করুন।
              </p>
              <p className="text-[11px] font-mono-num text-rose-700 break-all">
                {unauthorizedEmail}
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[46px] rounded-full bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-rose-800 active:scale-[0.98] transition-all duration-150 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>অন্য Gmail দিয়ে চেষ্টা করুন</span>
              </button>
            </div>
          ) : needsEmailConfirmationForLink ? (
            <form onSubmit={handleGmailConfirmSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor="authorized-gmail-input"
                  className="block text-[12px] font-semibold"
                  style={{ color: cardMutedColor }}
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
                  className="w-full min-h-[48px] rounded-xl border px-4 text-sm font-mono-num font-semibold transition duration-150 focus:outline-none focus:ring-4 focus:ring-[#E6531B]/18 focus:border-[#E6531B]"
                  style={{
                    backgroundColor: resolvedInputBg,
                    borderColor: cardDividerColor,
                    color: isDarkColor(resolvedInputBg) ? '#F7F6F2' : '#15332F',
                  }}
                />
              </div>

              {(gmailError || authError) && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 leading-relaxed">
                  {gmailError || authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] rounded-full text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 transition-all duration-150 cursor-pointer"
                style={{
                  background: `linear-gradient(135deg, ${resolvedButtonColor} 0%, ${buttonHover} 100%)`,
                  color: effectiveLogin.buttonTextColor,
                }}
              >
                <span>{submitting ? 'যাচাই হচ্ছে...' : 'Gmail নিশ্চিত করুন'}</span>
              </button>

              <button
                type="button"
                onClick={onResetEmailLoginState}
                className="w-full min-h-[42px] rounded-full border text-xs font-semibold hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: resolvedInputBg,
                  borderColor: cardDividerColor,
                  color: cardMutedColor,
                }}
              >
                বাতিল করুন
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <p
                className="text-[12px] text-center leading-relaxed rounded-2xl border px-4 py-3"
                style={{
                  backgroundColor: hexToRgba(resolvedInputBg, 0.72),
                  borderColor: cardDividerColor,
                  color: cardMutedColor,
                }}
              >
                শুধুমাত্র অনুমোদিত Gmail দিয়ে সরাসরি প্রবেশ করুন — ইমেইলে কোনো মেসেজ বা লিংক পাঠানো
                হবে না। এক সময়ে একটি ডিভাইসেই লগইন থাকবে।
              </p>

              {(gmailError || authError) && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 leading-relaxed">
                  {gmailError || authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleLoginClick}
                disabled={submitting}
                className="w-full min-h-[52px] px-5 rounded-full border-2 hover:border-[#E6531B]/60 text-sm font-bold inline-flex items-center justify-center gap-2.5 active:scale-[0.98] disabled:opacity-60 transition-all duration-150 shadow-xs cursor-pointer"
                style={{
                  backgroundColor: resolvedInputBg,
                  borderColor: cardDividerColor,
                  color: isDarkColor(resolvedInputBg) ? '#FFFFFF' : '#202522',
                }}
              >
                {submitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-[#E6531B]" />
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

          {/* Home Screen Save (PWA Install) seamlessly integrated */}
          <div className="pt-3 border-t" style={{ borderColor: cardDividerColor }}>
            <PWAInstallButton variant="card" />
          </div>
        </section>
      </main>
    </div>
  );
};
