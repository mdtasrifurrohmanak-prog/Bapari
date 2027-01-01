import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import type {
  FooterContactItem,
  FooterPageTarget,
  FooterSocialPlatform,
  WebsiteFooterSettings,
} from '../types/footer';
import {
  formatFooterCopyright,
  getContactHref,
  getSocialHref,
  sanitizeSafeHttpUrl,
  sortByOrder,
} from '../utils/footerSettings';

interface WebsiteFooterProps {
  footerSettings: WebsiteFooterSettings;
  fallbackLogoSrc: string;
  fallbackShopName: string;
  onNavigateTab?: (tab: 'catalog' | 'all-products' | 'orders' | 'vouchers' | 'wishlist' | 'about') => void;
  onOpenPolicyPage?: (target: FooterPageTarget) => void;
  /** Preview mode omits bottom mobile-nav padding and disables external tab traps nicely. */
  isPreview?: boolean;
}

const VALID_TABS = new Set(['catalog', 'all-products', 'orders', 'vouchers', 'wishlist', 'about']);

const SocialBrandIcon: React.FC<{ platform: FooterSocialPlatform; className?: string }> = ({
  platform,
  className = 'w-4 h-4',
}) => {
  switch (platform) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.6V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1V11H7.6v3h2.7v8h3.2Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M12.04 2a9.9 9.9 0 0 0-8.49 15l-1.32 4.82 4.94-1.3A9.9 9.9 0 1 0 12.04 2Zm5.8 14.07c-.24.68-1.4 1.3-1.93 1.36-.5.05-1.12.07-1.81-.15-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.02-2.41.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.93-1.14.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28 28 0 0 0 2 12a28 28 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-4.8ZM10 15.1V8.9l5.2 3.1L10 15.1Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M19.6 7.4a4.8 4.8 0 0 1-3.1-1.2 4.8 4.8 0 0 1-1.6-3.2h-3.1v12.5a2.9 2.9 0 1 1-2-2.7V9.6a6 6 0 1 0 5.1 5.9V9.1a7.9 7.9 0 0 0 4.7 1.5V7.4Z" />
        </svg>
      );
    default:
      return <Globe className={className} />;
  }
};

const ContactIcon: React.FC<{ type: FooterContactItem['type']; color: string }> = ({
  type,
  color,
}) => {
  const style = { color };
  if (type === 'phone') return <Phone className="w-4 h-4 shrink-0 mt-0.5" style={style} />;
  if (type === 'whatsapp')
    return <MessageCircle className="w-4 h-4 shrink-0 mt-0.5" style={style} />;
  if (type === 'email') return <Mail className="w-4 h-4 shrink-0 mt-0.5" style={style} />;
  if (type === 'address') return <MapPin className="w-4 h-4 shrink-0 mt-0.5" style={style} />;
  return <Globe className="w-4 h-4 shrink-0 mt-0.5" style={style} />;
};

export const WebsiteFooter: React.FC<WebsiteFooterProps> = ({
  footerSettings,
  fallbackLogoSrc,
  fallbackShopName,
  onNavigateTab,
  onOpenPolicyPage,
  isPreview = false,
}) => {
  const [openSections, setOpenSections] = useState<{
    contact: boolean;
    links: boolean;
    policies: boolean;
  }>({
    contact: false,
    links: false,
    policies: false,
  });

  const toggleSection = (key: 'contact' | 'links' | 'policies') => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const {
    shopInfo,
    contactSection,
    quickLinksSection,
    policySection,
    socialSection,
    copyright,
    design,
  } = footerSettings;

  const visibleContacts = contactSection.visible
    ? sortByOrder(contactSection.items).filter((c) => c.visible && c.value.trim())
    : [];

  const activeQuickLinks = quickLinksSection.visible
    ? sortByOrder(quickLinksSection.items).filter((l) => l.active && l.title.trim())
    : [];

  const activePolicies = policySection.visible
    ? sortByOrder(policySection.items).filter((p) => p.active && p.title.trim())
    : [];

  // Strict rule: hide any social icon whose URL is empty or visible === false
  const visibleSocials = socialSection.visible
    ? sortByOrder(socialSection.items).filter(
        (s) => s.visible && Boolean(getSocialHref(s))
      )
    : [];

  const hasAnyUpperSection =
    shopInfo.visible ||
    visibleContacts.length > 0 ||
    activeQuickLinks.length > 0 ||
    activePolicies.length > 0 ||
    visibleSocials.length > 0;

  if (!hasAnyUpperSection && !copyright.visible) {
    return isPreview ? (
      <div className="rounded-2xl border border-dashed border-[var(--theme-border-strong)] p-6 text-center text-xs text-[var(--theme-text-secondary)]">
        Footer-এর সব সেকশন বর্তমানে বন্ধ (Hidden) রয়েছে।
      </div>
    ) : null;
  }

  const paddingClass =
    design.layoutDensity === 'compact'
      ? isPreview
        ? 'py-6 px-4'
        : 'pt-8 pb-24 md:pb-8 px-4 sm:px-6'
      : design.layoutDensity === 'spacious'
      ? isPreview
        ? 'py-12 px-5'
        : 'pt-14 pb-28 md:pb-12 px-4 sm:px-6'
      : isPreview
      ? 'py-8 px-5'
      : 'pt-10 pb-24 md:pb-8 px-4 sm:px-6';

  const logoSrc = shopInfo.logoDataUrl || fallbackLogoSrc;
  const businessName = shopInfo.businessName || fallbackShopName;
  const copyrightLine = formatFooterCopyright(copyright, businessName);

  // Dynamic desktop column count so hidden columns never leave awkward empty gaps
  const columnCount =
    (shopInfo.visible ? 1 : 0) +
    (visibleContacts.length > 0 ? 1 : 0) +
    (activeQuickLinks.length > 0 ? 1 : 0) +
    (activePolicies.length > 0 ? 1 : 0);

  const gridColsClass =
    columnCount <= 1
      ? 'grid-cols-1'
      : columnCount === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : columnCount === 3
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const handleQuickLinkClick = (
    item: (typeof activeQuickLinks)[number]
  ) => {
    if (isPreview) return;
    if (item.linkType === 'page') {
      onOpenPolicyPage?.({
        kind: 'link',
        id: item.id,
        title: item.title,
        content: item.content,
      });
      return;
    }
    if (item.linkType === 'tab' && VALID_TABS.has(item.url)) {
      onNavigateTab?.(
        item.url as 'catalog' | 'all-products' | 'orders' | 'vouchers' | 'wishlist' | 'about'
      );
    }
  };

  return (
    <footer
      aria-label="ওয়েবসাইট ফুটার"
      style={
        isPreview
          ? { backgroundColor: design.bgColor, color: design.textColor }
          : {
              backgroundColor: 'var(--theme-footer-bg, ' + design.bgColor + ')',
              color: 'var(--theme-footer-text, ' + design.textColor + ')',
            }
      }
      className={`w-full border-t border-white/10 ${paddingClass} ${isPreview ? 'rounded-2xl overflow-hidden' : ''}`}
    >
      <div className="max-w-7xl mx-auto">
        {hasAnyUpperSection && (
          <div className={`grid ${gridColsClass} gap-8 lg:gap-10`}>
            {/* Column 1: Shop Information + Social Icons */}
            {(shopInfo.visible || visibleSocials.length > 0) && (
              <div className="space-y-4">
                {shopInfo.visible && (
                  <div className="space-y-3">
                    {(shopInfo.showLogo || shopInfo.showName) && (
                      <div className="flex items-center gap-3">
                        {shopInfo.showLogo && logoSrc && (
                          <div className="w-11 h-11 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <img
                              src={logoSrc}
                              alt={businessName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        )}
                        {shopInfo.showName && (
                          <span className="font-display text-lg sm:text-xl font-bold tracking-wide leading-tight">
                            {businessName}
                          </span>
                        )}
                      </div>
                    )}
                    {shopInfo.showTagline && shopInfo.tagline && (
                      <p
                        style={{ color: design.mutedTextColor }}
                        className="text-xs sm:text-[13px] leading-relaxed max-w-xs"
                      >
                        {shopInfo.tagline}
                      </p>
                    )}
                  </div>
                )}

                {visibleSocials.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    {socialSection.heading && (
                      <h3
                        style={{ color: design.textColor }}
                        className="text-xs font-bold tracking-wide"
                      >
                        {socialSection.heading}
                      </h3>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {visibleSocials.map((social) => {
                        const href = getSocialHref(social);
                        if (!href) return null;
                        return (
                          <a
                            key={social.id}
                            href={isPreview ? undefined : href}
                            target={isPreview ? undefined : '_blank'}
                            rel={isPreview ? undefined : 'noopener noreferrer'}
                            aria-label={social.label || social.platform}
                            title={social.label || social.platform}
                            onClick={isPreview ? (e) => e.preventDefault() : undefined}
                            style={{ borderColor: 'rgba(255,255,255,0.16)', color: design.textColor }}
                            className="w-9 h-9 rounded-xl border bg-white/5 hover:bg-white/15 flex items-center justify-center transition duration-150"
                          >
                            <SocialBrandIcon platform={social.platform} className="w-4 h-4" />
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Column 2: Contact Information (Collapsible, collapsed by default) */}
            {visibleContacts.length > 0 && (
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => toggleSection('contact')}
                  aria-expanded={openSections.contact}
                  aria-controls="footer-section-contact"
                  style={{
                    color: design.textColor,
                    borderColor: 'rgba(255,255,255,0.12)',
                  }}
                  className="w-full min-h-[42px] pb-2.5 border-b flex items-center justify-between gap-3 text-left transition-opacity hover:opacity-85 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 rounded-sm"
                >
                  <span className="text-sm font-bold tracking-wide">
                    {contactSection.heading || 'যোগাযোগ'}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    style={{ color: design.accentColor }}
                    className={`w-4 h-4 shrink-0 transition-transform duration-300 ease-out ${
                      openSections.contact ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>
                <div
                  id="footer-section-contact"
                  aria-hidden={!openSections.contact}
                  className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out ${
                    openSections.contact
                      ? 'grid-rows-[1fr] opacity-100 mt-3'
                      : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <ul className="space-y-2.5 pb-1">
                      {visibleContacts.map((item) => {
                        const href = getContactHref(item);
                        const isExternal = href.startsWith('http');
                        const content = (
                          <>
                            <ContactIcon type={item.type} color={design.accentColor} />
                            <span className="min-w-0 flex-1 space-y-0.5">
                              {item.label && (
                                <span
                                  style={{ color: design.mutedTextColor }}
                                  className="block text-[11px] leading-tight"
                                >
                                  {item.label}
                                </span>
                              )}
                              <span
                                className={`block text-xs sm:text-[13px] font-medium leading-snug break-words ${
                                  item.type === 'phone' || item.type === 'whatsapp'
                                    ? 'font-mono-num tabular-nums'
                                    : ''
                                }`}
                              >
                                {item.value}
                              </span>
                            </span>
                          </>
                        );

                        return (
                          <li key={item.id}>
                            {href ? (
                              <a
                                href={isPreview ? undefined : href}
                                target={!isPreview && isExternal ? '_blank' : undefined}
                                rel={!isPreview && isExternal ? 'noopener noreferrer' : undefined}
                                onClick={isPreview ? (e) => e.preventDefault() : undefined}
                                tabIndex={openSections.contact ? undefined : -1}
                                className="flex items-start gap-2.5 hover:opacity-85 transition"
                              >
                                {content}
                              </a>
                            ) : (
                              <div className="flex items-start gap-2.5">{content}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Column 3: Useful Links (Collapsible, collapsed by default) */}
            {activeQuickLinks.length > 0 && (
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => toggleSection('links')}
                  aria-expanded={openSections.links}
                  aria-controls="footer-section-links"
                  style={{
                    color: design.textColor,
                    borderColor: 'rgba(255,255,255,0.12)',
                  }}
                  className="w-full min-h-[42px] pb-2.5 border-b flex items-center justify-between gap-3 text-left transition-opacity hover:opacity-85 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 rounded-sm"
                >
                  <span className="text-sm font-bold tracking-wide">
                    {quickLinksSection.heading || 'প্রয়োজনীয় লিংক'}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    style={{ color: design.accentColor }}
                    className={`w-4 h-4 shrink-0 transition-transform duration-300 ease-out ${
                      openSections.links ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>
                <div
                  id="footer-section-links"
                  aria-hidden={!openSections.links}
                  className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out ${
                    openSections.links
                      ? 'grid-rows-[1fr] opacity-100 mt-3'
                      : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <ul className="space-y-2 pb-1">
                      {activeQuickLinks.map((item) => {
                        const safeUrl =
                          item.linkType === 'url' ? sanitizeSafeHttpUrl(item.url) : '';
                        const isExternal = safeUrl.startsWith('http');

                        if (item.linkType === 'url' && safeUrl) {
                          return (
                            <li key={item.id}>
                              <a
                                href={isPreview ? undefined : safeUrl}
                                target={!isPreview && isExternal ? '_blank' : undefined}
                                rel={!isPreview && isExternal ? 'noopener noreferrer' : undefined}
                                onClick={isPreview ? (e) => e.preventDefault() : undefined}
                                tabIndex={openSections.links ? undefined : -1}
                                style={{ color: design.mutedTextColor }}
                                className="group inline-flex items-center gap-1.5 text-xs sm:text-[13px] hover:text-white transition"
                              >
                                <ChevronRight
                                  className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                                  style={{ color: design.accentColor }}
                                />
                                <span>{item.title}</span>
                              </a>
                            </li>
                          );
                        }

                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => handleQuickLinkClick(item)}
                              tabIndex={openSections.links ? undefined : -1}
                              style={{ color: design.mutedTextColor }}
                              className="group inline-flex items-center gap-1.5 text-xs sm:text-[13px] hover:text-white transition text-left cursor-pointer"
                            >
                              <ChevronRight
                                className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                                style={{ color: design.accentColor }}
                              />
                              <span>{item.title}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Column 4: Policies (Collapsible, collapsed by default) */}
            {activePolicies.length > 0 && (
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => toggleSection('policies')}
                  aria-expanded={openSections.policies}
                  aria-controls="footer-section-policies"
                  style={{
                    color: design.textColor,
                    borderColor: 'rgba(255,255,255,0.12)',
                  }}
                  className="w-full min-h-[42px] pb-2.5 border-b flex items-center justify-between gap-3 text-left transition-opacity hover:opacity-85 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60 rounded-sm"
                >
                  <span className="text-sm font-bold tracking-wide">
                    {policySection.heading || 'নীতিমালা'}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    style={{ color: design.accentColor }}
                    className={`w-4 h-4 shrink-0 transition-transform duration-300 ease-out ${
                      openSections.policies ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>
                <div
                  id="footer-section-policies"
                  aria-hidden={!openSections.policies}
                  className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out ${
                    openSections.policies
                      ? 'grid-rows-[1fr] opacity-100 mt-3'
                      : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <ul className="space-y-2 pb-1">
                      {activePolicies.map((policy) => (
                        <li key={policy.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (isPreview) return;
                              onOpenPolicyPage?.({
                                kind: 'policy',
                                id: policy.id,
                                title: policy.title,
                                content: policy.content,
                              });
                            }}
                            tabIndex={openSections.policies ? undefined : -1}
                            style={{ color: design.mutedTextColor }}
                            className="group inline-flex items-center gap-1.5 text-xs sm:text-[13px] hover:text-white transition text-left cursor-pointer"
                          >
                            <ChevronRight
                              className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                              style={{ color: design.accentColor }}
                            />
                            <span>{policy.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Copyright Row */}
        {copyright.visible && copyrightLine && (
          <div
            className={`${
              hasAnyUpperSection ? 'mt-8 pt-5 border-t border-white/10' : ''
            } text-center`}
          >
            <p
              style={{ color: design.mutedTextColor }}
              className="text-[11px] sm:text-xs leading-relaxed"
            >
              {copyrightLine}
            </p>
          </div>
        )}
      </div>
    </footer>
  );
};
