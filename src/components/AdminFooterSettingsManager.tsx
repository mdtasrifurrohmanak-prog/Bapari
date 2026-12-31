import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Heading2,
  Heading3,
  Link2,
  List,
  Palette,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Store,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type { BusinessSettings } from '../types/business';
import type {
  FooterContactItem,
  FooterContactType,
  FooterLayoutDensity,
  FooterPolicyItem,
  FooterQuickLinkItem,
  FooterQuickLinkType,
  FooterSocialItem,
  FooterSocialPlatform,
  WebsiteFooterSettings,
} from '../types/footer';
import {
  MAX_FOOTER_CONTACTS,
  MAX_FOOTER_LOGO_LEN,
  MAX_FOOTER_POLICIES,
  MAX_FOOTER_QUICK_LINKS,
  MAX_FOOTER_SOCIALS,
  reorderListItems,
  slugifyFooterTitle,
} from '../utils/footerSettings';
import { compressLogoImage, generateId } from '../utils/security';
import { PolicyContentRenderer } from './PolicyContentRenderer';
import { WebsiteFooter } from './WebsiteFooter';

interface AdminFooterSettingsManagerProps {
  footerSettings: WebsiteFooterSettings;
  shopSettings: BusinessSettings;
  onSaveFooterSettings: (
    next: Omit<WebsiteFooterSettings, 'updatedAt' | 'updatedByUid'>
  ) => Promise<void>;
}

type FooterSectionId =
  | 'shop'
  | 'contacts'
  | 'links'
  | 'policies'
  | 'social'
  | 'copyright'
  | 'design';

const FOOTER_SECTION_CARDS: Array<{
  id: FooterSectionId;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'shop', title: 'Shop Information', description: 'লোগো, নাম ও ট্যাগলাইন', icon: Store },
  { id: 'contacts', title: 'Contact Information', description: 'ফোন, WhatsApp, ইমেইল ও ঠিকানা', icon: Phone },
  { id: 'links', title: 'Quick Links', description: 'নতুন লিংক ও কাস্টম পেজ', icon: Link2 },
  { id: 'policies', title: 'Policy Management', description: 'ডেলিভারি, রিটার্ন ও প্রাইভেসি', icon: FileText },
  { id: 'social', title: 'Social Media Links', description: 'Facebook, Instagram ও অন্যান্য', icon: Share2 },
  { id: 'copyright', title: 'Copyright Settings', description: 'কপিরাইট লেখা ও অটো সাল', icon: Type },
  { id: 'design', title: 'Footer Design', description: 'রঙ, ডেনসিটি ও লেআউট', icon: Palette },
];

const CONTACT_TYPE_LABELS: Record<FooterContactType, string> = {
  phone: 'Phone Number',
  whatsapp: 'WhatsApp Number',
  email: 'Email Address',
  address: 'Shop Address',
  other: 'অন্যান্য তথ্য',
};

const SOCIAL_PLATFORM_LABELS: Record<FooterSocialPlatform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  custom: 'Custom Link',
};

const APP_TAB_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'catalog', label: 'হোম (Home)' },
  { value: 'all-products', label: 'সব পণ্য (All Products)' },
  { value: 'orders', label: 'অর্ডার ট্র্যাকিং (Orders)' },
  { value: 'vouchers', label: 'অফার ও ভাউচার (Offers)' },
  { value: 'wishlist', label: 'উইশলিস্ট (Wishlist)' },
  { value: 'about', label: 'আমাদের সম্পর্কে (About Us)' },
];

const COLOR_PRESETS: Array<{
  name: string;
  bgColor: string;
  textColor: string;
  mutedTextColor: string;
  accentColor: string;
}> = [
  {
    name: 'Classic Dark Green',
    bgColor: '#071A12',
    textColor: '#FFFFFF',
    mutedTextColor: '#B8CEC3',
    accentColor: '#42C995',
  },
  {
    name: 'Deep Forest',
    bgColor: '#0D3B26',
    textColor: '#FFFFFF',
    mutedTextColor: '#D1E4DA',
    accentColor: '#F2D779',
  },
  {
    name: 'Midnight Black',
    bgColor: '#0E1311',
    textColor: '#FFFFFF',
    mutedTextColor: '#BCC7C2',
    accentColor: '#42C995',
  },
];

interface SimplePolicyEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}

const SimplePolicyEditor: React.FC<SimplePolicyEditorProps> = ({
  value,
  onChange,
  placeholder = 'এখানে বাংলা বা ইংরেজিতে বিস্তারিত লিখুন...',
}) => {
  const [previewMode, setPreviewMode] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const applyFormat = (kind: 'h2' | 'h3' | 'bold' | 'list' | 'para') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    let insert = '';
    if (kind === 'h2') insert = `\n## ${selected || 'শিরোনাম'}\n`;
    else if (kind === 'h3') insert = `\n### ${selected || 'উপ-শিরোনাম'}\n`;
    else if (kind === 'bold') insert = `**${selected || 'গুরুত্বপূর্ণ লেখা'}**`;
    else if (kind === 'list') insert = `\n- ${selected || 'তালিকা আইটেম'}`;
    else insert = `\n\n${selected}`;

    const next = value.slice(0, start) + insert + value.slice(end);
    onChange(next);
    window.setTimeout(() => {
      el.focus();
      const pos = start + insert.length;
      el.setSelectionRange(pos, pos);
    }, 20);
  };

  return (
    <div className="rounded-xl border border-[#4A3A24] overflow-hidden bg-[#1C1C1C]">
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#111111] border-b border-[#332A1D] flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => applyFormat('h2')}
            disabled={previewMode}
            title="Heading"
            className="min-h-[32px] px-2 rounded-lg text-xs font-bold text-[#F5F0E6] hover:bg-[#1C1C1C] border border-transparent hover:border-[#332A1D] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Heading2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Heading</span>
          </button>
          <button
            type="button"
            onClick={() => applyFormat('h3')}
            disabled={previewMode}
            title="Sub-heading"
            className="min-h-[32px] px-2 rounded-lg text-xs font-bold text-[#F5F0E6] hover:bg-[#1C1C1C] border border-transparent hover:border-[#332A1D] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Heading3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('bold')}
            disabled={previewMode}
            title="Bold"
            className="min-h-[32px] px-2 rounded-lg text-xs font-bold text-[#F5F0E6] hover:bg-[#1C1C1C] border border-transparent hover:border-[#332A1D] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('list')}
            disabled={previewMode}
            title="Bullet List"
            className="min-h-[32px] px-2 rounded-lg text-xs font-bold text-[#F5F0E6] hover:bg-[#1C1C1C] border border-transparent hover:border-[#332A1D] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">List</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPreviewMode((p) => !p)}
          className={`min-h-[30px] px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
            previewMode
              ? 'bg-[#1C1812] text-white'
              : 'bg-[#1C1C1C] border border-[#332A1D] text-[#D6B36A] hover:bg-[#EEF4F0]'
          }`}
        >
          {previewMode ? 'Edit' : 'Preview'}
        </button>
      </div>

      {previewMode ? (
        <div className="p-4 min-h-[160px] max-h-[360px] overflow-y-auto bg-[#1C1C1C]">
          <PolicyContentRenderer content={value} />
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          rows={7}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full p-3.5 text-sm leading-relaxed focus:outline-none resize-y min-h-[160px]"
        />
      )}
    </div>
  );
};

export const AdminFooterSettingsManager: React.FC<AdminFooterSettingsManagerProps> = ({
  footerSettings,
  shopSettings,
  onSaveFooterSettings,
}) => {
  const [draft, setDraft] = useState<WebsiteFooterSettings>(footerSettings);
  const [dirty, setDirty] = useState(false);
  const [activeSection, setActiveSection] = useState<FooterSectionId | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Expandable editor IDs & inline delete confirmations
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // Drag & drop tracking
  const dragStateRef = useRef<{ list: string; index: number } | null>(null);

  useEffect(() => {
    if (!dirty) {
      setDraft(footerSettings);
    }
  }, [footerSettings, dirty]);

  const mutateDraft = (updater: (prev: WebsiteFooterSettings) => WebsiteFooterSettings) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
    setMessage('');
  };

  const handleSave = async () => {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const { updatedAt: _u, updatedByUid: _b, ...payload } = draft;
      await onSaveFooterSettings(payload);
      setDirty(false);
      setMessage('Footer Settings সফলভাবে সংরক্ষিত হয়েছে ও ওয়েবসাইটে আপডেট হয়েছে।');
      window.setTimeout(() => setMessage(''), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Footer Settings সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft(footerSettings);
    setDirty(false);
    setError('');
    setMessage('');
    setConfirmDeleteKey(null);
  };

  const handleFooterLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressLogoImage(file);
      if (dataUrl.length > MAX_FOOTER_LOGO_LEN) {
        setError('লোগো ছবির সাইজ কিছুটা বড়। অনুগ্রহ করে ছোট লোগো আপলোড করুন।');
        return;
      }
      mutateDraft((prev) => ({
        ...prev,
        shopInfo: { ...prev.shopInfo, logoDataUrl: dataUrl },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লোগো আপলোড করা যায়নি।');
    } finally {
      e.target.value = '';
    }
  };

  const handleDragStart = (list: string, index: number) => {
    dragStateRef.current = { list, index };
  };

  const handleDrop = <T extends { sortOrder: number }>(
    list: string,
    targetIndex: number,
    items: T[],
    apply: (reordered: T[]) => void
  ) => {
    const source = dragStateRef.current;
    dragStateRef.current = null;
    if (!source || source.list !== list || source.index === targetIndex) return;
    apply(reorderListItems(items, source.index, targetIndex));
  };

  // Add item helpers
  const addContactItem = (type: FooterContactType = 'phone') => {
    if (draft.contactSection.items.length >= MAX_FOOTER_CONTACTS) {
      setError(`সর্বোচ্চ ${MAX_FOOTER_CONTACTS}টি যোগাযোগ তথ্য যোগ করা যাবে।`);
      return;
    }
    const newItem: FooterContactItem = {
      id: `cnt_${generateId()}`,
      type,
      label: CONTACT_TYPE_LABELS[type],
      value: '',
      url: '',
      visible: true,
      sortOrder: draft.contactSection.items.length,
    };
    mutateDraft((prev) => ({
      ...prev,
      contactSection: {
        ...prev.contactSection,
        items: [...prev.contactSection.items, newItem],
      },
    }));
  };

  const addQuickLink = () => {
    if (draft.quickLinksSection.items.length >= MAX_FOOTER_QUICK_LINKS) {
      setError(`সর্বোচ্চ ${MAX_FOOTER_QUICK_LINKS}টি Quick Link যোগ করা যাবে।`);
      return;
    }
    const id = `lnk_${generateId()}`;
    const newLink: FooterQuickLinkItem = {
      id,
      title: 'New Link',
      linkType: 'page',
      url: '',
      content: '## শিরোনাম\n\nএখানে পেজের বিস্তারিত তথ্য লিখুন।',
      active: true,
      sortOrder: draft.quickLinksSection.items.length,
    };
    mutateDraft((prev) => ({
      ...prev,
      quickLinksSection: {
        ...prev.quickLinksSection,
        items: [...prev.quickLinksSection.items, newLink],
      },
    }));
    setEditingLinkId(id);
  };

  const addPolicy = () => {
    if (draft.policySection.items.length >= MAX_FOOTER_POLICIES) {
      setError(`সর্বোচ্চ ${MAX_FOOTER_POLICIES}টি Policy পেজ যোগ করা যাবে।`);
      return;
    }
    const id = `pol_${generateId()}`;
    const newPolicy: FooterPolicyItem = {
      id,
      title: 'New Policy',
      slug: `policy-${draft.policySection.items.length + 1}`,
      content: '## নীতিমালা\n\nএখানে বিস্তারিত নিয়মাবলি লিখুন।',
      active: true,
      sortOrder: draft.policySection.items.length,
    };
    mutateDraft((prev) => ({
      ...prev,
      policySection: {
        ...prev.policySection,
        items: [...prev.policySection.items, newPolicy],
      },
    }));
    setEditingPolicyId(id);
  };

  const addSocialItem = (platform: FooterSocialPlatform = 'custom') => {
    if (draft.socialSection.items.length >= MAX_FOOTER_SOCIALS) {
      setError(`সর্বোচ্চ ${MAX_FOOTER_SOCIALS}টি Social Media লিংক যোগ করা যাবে।`);
      return;
    }
    const newItem: FooterSocialItem = {
      id: `soc_${generateId()}`,
      platform,
      label: SOCIAL_PLATFORM_LABELS[platform],
      url: '',
      visible: true,
      sortOrder: draft.socialSection.items.length,
    };
    mutateDraft((prev) => ({
      ...prev,
      socialSection: {
        ...prev.socialSection,
        items: [...prev.socialSection.items, newItem],
      },
    }));
  };

  const fallbackLogo = shopSettings.logoDataUrl || '/assets/aistudio/AK.BD_b07fe4ff.png';
  const activeCardMeta = activeSection
    ? FOOTER_SECTION_CARDS.find((c) => c.id === activeSection) ?? null
    : null;

  return (
    <div className="space-y-5">
      {/* Top Action Strip: Preview + Save Changes */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-xs text-[#B9B3A7] font-medium">
          {dirty ? (
            <span className="font-bold text-[#E8CC8A]">অসংরক্ষিত পরিবর্তন রয়েছে — Save করুন</span>
          ) : (
            <span>সব পরিবর্তন ক্লাউডে সংরক্ষিত আছে</span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition cursor-pointer whitespace-nowrap ${
              showPreview
                ? 'bg-[#1C1C1C] text-white border-[#0F1F17]'
                : 'bg-[#1C1C1C] text-[#F5F0E6] border-[#332A1D] hover:border-[#D6B36A]'
            }`}
          >
            {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPreview ? 'Preview বন্ধ' : 'Preview Footer'}</span>
          </button>
          {dirty && (
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="min-h-[38px] px-3 rounded-xl border border-[#332A1D] bg-[#1C1C1C] text-xs font-bold text-[#B9B3A7] hover:text-[#F5F0E6] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>রিসেট</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="min-h-[38px] px-4 rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 transition cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'সেভ হচ্ছে...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3.5 py-2.5 text-xs font-semibold text-[#FCA5A5]">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-xl bg-[#278A57]/15 border border-[#278A57]/45 px-3.5 py-2.5 text-xs font-semibold text-[#68D391] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Live Preview Drawer */}
      {showPreview && (
        <div className="space-y-2 animate-settings-in">
          <div className="text-xs font-bold text-[#B9B3A7]">
            লাইভ Footer প্রিভিউ (সেভ করার আগেও পরিবর্তন এখানে দেখাবে)
          </div>
          <WebsiteFooter
            footerSettings={draft}
            fallbackLogoSrc={fallbackLogo}
            fallbackShopName={shopSettings.shopName}
            isPreview
          />
        </div>
      )}

      {/* Section Menu (7 Management Cards) */}
      {!activeSection ? (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 items-stretch animate-settings-in">
          {FOOTER_SECTION_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setActiveSection(card.id)}
                className="group h-full w-full text-left bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4 flex flex-col justify-between gap-3.5 hover:border-[#D6B36A] hover:shadow-sm transition duration-200 cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[#EEF4F0] text-[#D6B36A] flex items-center justify-center transition-colors group-hover:bg-[#1C1812] group-hover:text-white">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-[13px] sm:text-sm font-bold text-[#F5F0E6] leading-snug">
                    {card.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#B9B3A7] leading-snug">
                    {card.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div key={activeSection} className="space-y-4 animate-settings-in">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#332A1D]">
            <button
              type="button"
              onClick={() => {
                setActiveSection(null);
                setConfirmDeleteKey(null);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-[#1C1C1C] border border-[#332A1D] text-xs font-bold text-[#F5F0E6] hover:border-[#D6B36A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Footer Menu-তে ফিরুন</span>
            </button>
            <div className="text-sm font-bold text-[#F5F0E6] truncate">
              {activeCardMeta?.title}
            </div>
          </div>

          {/* 1. Shop Information */}
          {activeSection === 'shop' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#F5F0E6]">Shop Information সেকশন</h3>
                  <p className="text-xs text-[#B9B3A7]">Footer-এর শুরুতে লোগো, নাম ও বিবরণ</p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={draft.shopInfo.visible}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        shopInfo: { ...prev.shopInfo, visible: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>{draft.shopInfo.visible ? 'দৃশ্যমান' : 'লুকানো'}</span>
                </label>
              </div>

              <div className="p-4 rounded-xl bg-[#111111] flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-16 h-16 rounded-xl bg-white border border-[#332A1D] p-1.5 flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src={draft.shopInfo.logoDataUrl || fallbackLogo}
                    alt="Footer logo preview"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#F5F0E6]">Footer লোগো</div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="min-h-[38px] px-3.5 rounded-xl bg-[#1C1812] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#241E14] whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>নতুন লোগো</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFooterLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {draft.shopInfo.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          mutateDraft((prev) => ({
                            ...prev,
                            shopInfo: { ...prev.shopInfo, logoDataUrl: '' },
                          }))
                        }
                        className="min-h-[38px] px-3 rounded-xl border border-[#332A1D] bg-[#1C1C1C] text-xs font-bold text-[#B9B3A7] hover:text-[#F87171] cursor-pointer whitespace-nowrap"
                      >
                        দোকানের লোগো ব্যবহার করুন
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.shopInfo.showLogo}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        shopInfo: { ...prev.shopInfo, showLogo: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>Logo দেখান</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.shopInfo.showName}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        shopInfo: { ...prev.shopInfo, showName: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>Business Name দেখান</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.shopInfo.showTagline}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        shopInfo: { ...prev.shopInfo, showTagline: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>Tagline দেখান</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                  Business Name
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.shopInfo.businessName}
                  onChange={(e) =>
                    mutateDraft((prev) => ({
                      ...prev,
                      shopInfo: { ...prev.shopInfo, businessName: e.target.value },
                    }))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3.5 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                  Description / Tagline (বাংলা বা ইংরেজি)
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={draft.shopInfo.tagline}
                  onChange={(e) =>
                    mutateDraft((prev) => ({
                      ...prev,
                      shopInfo: { ...prev.shopInfo, tagline: e.target.value },
                    }))
                  }
                  className="w-full rounded-xl border border-[#4A3A24] p-3 text-sm"
                />
              </div>
            </div>
          )}

          {/* 2. Contact Information */}
          {activeSection === 'contacts' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                    সেকশন শিরোনাম
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draft.contactSection.heading}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        contactSection: { ...prev.contactSection, heading: e.target.value },
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-sm font-bold"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer pt-5 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={draft.contactSection.visible}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        contactSection: { ...prev.contactSection, visible: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>{draft.contactSection.visible ? 'দৃশ্যমান' : 'লুকানো'}</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['phone', 'whatsapp', 'email', 'address', 'other'] as FooterContactType[]).map(
                  (type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => addContactItem(type)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#EEF4F0] hover:bg-[#1C1812] text-[#D6B36A] hover:text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{CONTACT_TYPE_LABELS[type]}</span>
                    </button>
                  )
                )}
              </div>

              {draft.contactSection.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#4A3A24] p-6 text-center text-xs text-[#B9B3A7]">
                  কোনো যোগাযোগ তথ্য যোগ করা হয়নি। উপরের বাটনে ক্লিক করে যোগ করুন।
                </div>
              ) : (
                <div className="space-y-3">
                  {draft.contactSection.items.map((item, idx) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => handleDragStart('contacts', idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() =>
                        handleDrop(
                          'contacts',
                          idx,
                          draft.contactSection.items,
                          (reordered) =>
                            mutateDraft((prev) => ({
                              ...prev,
                              contactSection: { ...prev.contactSection, items: reordered },
                            }))
                        )
                      }
                      className="rounded-xl bg-[#111111] p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <GripVertical className="w-4 h-4 text-[#8CA096] cursor-grab shrink-0" />
                          <select
                            value={item.type}
                            onChange={(e) => {
                              const nextType = e.target.value as FooterContactType;
                              mutateDraft((prev) => ({
                                ...prev,
                                contactSection: {
                                  ...prev.contactSection,
                                  items: prev.contactSection.items.map((c) =>
                                    c.id === item.id ? { ...c, type: nextType } : c
                                  ),
                                },
                              }));
                            }}
                            className="min-h-[34px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2 text-xs font-bold"
                          >
                            {(Object.keys(CONTACT_TYPE_LABELS) as FooterContactType[]).map((t) => (
                              <option key={t} value={t}>
                                {CONTACT_TYPE_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                contactSection: {
                                  ...prev.contactSection,
                                  items: reorderListItems(prev.contactSection.items, idx, idx - 1),
                                },
                              }))
                            }
                            aria-label="উপরে নিন"
                            className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.contactSection.items.length - 1}
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                contactSection: {
                                  ...prev.contactSection,
                                  items: reorderListItems(prev.contactSection.items, idx, idx + 1),
                                },
                              }))
                            }
                            aria-label="নিচে নিন"
                            className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                contactSection: {
                                  ...prev.contactSection,
                                  items: prev.contactSection.items.map((c) =>
                                    c.id === item.id ? { ...c, visible: !c.visible } : c
                                  ),
                                },
                              }))
                            }
                            aria-label={item.visible ? 'লুকান' : 'দেখান'}
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                              item.visible
                                ? 'bg-[#1C1C1C] border-[#332A1D] text-[#D6B36A]'
                                : 'bg-[#D6B36A]/12 border-[#D6B36A]/40 text-[#E8CC8A]'
                            }`}
                          >
                            {item.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          </button>
                          {confirmDeleteKey === `cnt_${item.id}` ? (
                            <button
                              type="button"
                              onClick={() => {
                                mutateDraft((prev) => ({
                                  ...prev,
                                  contactSection: {
                                    ...prev.contactSection,
                                    items: prev.contactSection.items
                                      .filter((c) => c.id !== item.id)
                                      .map((c, i) => ({ ...c, sortOrder: i })),
                                  },
                                }));
                                setConfirmDeleteKey(null);
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#D64545] text-white text-[11px] font-bold cursor-pointer"
                            >
                              মুছুন
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(`cnt_${item.id}`)}
                              aria-label="মুছুন"
                              className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#D64545]/45 text-[#F87171] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="লেবেল (যেমন: হটলাইন)"
                          value={item.label}
                          onChange={(e) =>
                            mutateDraft((prev) => ({
                              ...prev,
                              contactSection: {
                                ...prev.contactSection,
                                items: prev.contactSection.items.map((c) =>
                                  c.id === item.id ? { ...c, label: e.target.value } : c
                                ),
                              },
                            }))
                          }
                          className="min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-semibold"
                        />
                        <input
                          type="text"
                          maxLength={300}
                          placeholder={
                            item.type === 'phone' || item.type === 'whatsapp'
                              ? '01XXXXXXXXX'
                              : item.type === 'email'
                              ? 'info@example.com'
                              : 'তথ্য লিখুন'
                          }
                          value={item.value}
                          onChange={(e) =>
                            mutateDraft((prev) => ({
                              ...prev,
                              contactSection: {
                                ...prev.contactSection,
                                items: prev.contactSection.items.map((c) =>
                                  c.id === item.id ? { ...c, value: e.target.value } : c
                                ),
                              },
                            }))
                          }
                          className="min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs"
                        />
                      </div>

                      {(item.type === 'address' || item.type === 'other' || item.type === 'whatsapp') && (
                        <input
                          type="url"
                          maxLength={500}
                          placeholder={
                            item.type === 'address'
                              ? 'Google Maps লিংক (ঐচ্ছিক — না দিলে অটো সার্চ খুলবে)'
                              : 'কাস্টম লিংক URL (ঐচ্ছিক)'
                          }
                          value={item.url}
                          onChange={(e) =>
                            mutateDraft((prev) => ({
                              ...prev,
                              contactSection: {
                                ...prev.contactSection,
                                items: prev.contactSection.items.map((c) =>
                                  c.id === item.id ? { ...c, url: e.target.value } : c
                                ),
                              },
                            }))
                          }
                          className="w-full min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. Quick Links */}
          {activeSection === 'links' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                    সেকশন শিরোনাম
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draft.quickLinksSection.heading}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        quickLinksSection: { ...prev.quickLinksSection, heading: e.target.value },
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-sm font-bold"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer pt-5 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={draft.quickLinksSection.visible}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        quickLinksSection: {
                          ...prev.quickLinksSection,
                          visible: e.target.checked,
                        },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>{draft.quickLinksSection.visible ? 'দৃশ্যমান' : 'লুকানো'}</span>
                </label>
              </div>

              <button
                type="button"
                onClick={addQuickLink}
                className="min-h-[40px] px-4 rounded-xl bg-[#1C1812] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#241E14] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন Quick Link যোগ করুন</span>
              </button>

              <div className="space-y-3">
                {draft.quickLinksSection.items.map((link, idx) => {
                  const isEditing = editingLinkId === link.id;
                  return (
                    <div
                      key={link.id}
                      draggable
                      onDragStart={() => handleDragStart('links', idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() =>
                        handleDrop(
                          'links',
                          idx,
                          draft.quickLinksSection.items,
                          (reordered) =>
                            mutateDraft((prev) => ({
                              ...prev,
                              quickLinksSection: { ...prev.quickLinksSection, items: reordered },
                            }))
                        )
                      }
                      className="rounded-xl bg-[#111111] p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical className="w-4 h-4 text-[#8CA096] cursor-grab shrink-0" />
                          <span className="text-sm font-bold text-[#F5F0E6] truncate">
                            {link.title || 'Untitled Link'}
                          </span>
                          <span className="text-[11px] text-[#B9B3A7] shrink-0">
                            · {link.linkType === 'page' ? 'Page' : link.linkType === 'tab' ? 'App Tab' : 'URL'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                quickLinksSection: {
                                  ...prev.quickLinksSection,
                                  items: reorderListItems(
                                    prev.quickLinksSection.items,
                                    idx,
                                    idx - 1
                                  ),
                                },
                              }))
                            }
                            className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.quickLinksSection.items.length - 1}
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                quickLinksSection: {
                                  ...prev.quickLinksSection,
                                  items: reorderListItems(
                                    prev.quickLinksSection.items,
                                    idx,
                                    idx + 1
                                  ),
                                },
                              }))
                            }
                            className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLinkId(isEditing ? null : link.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#1C1C1C] border border-[#332A1D] text-xs font-bold text-[#D6B36A] cursor-pointer"
                          >
                            {isEditing ? 'বন্ধ' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                quickLinksSection: {
                                  ...prev.quickLinksSection,
                                  items: prev.quickLinksSection.items.map((l) =>
                                    l.id === link.id ? { ...l, active: !l.active } : l
                                  ),
                                },
                              }))
                            }
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                              link.active
                                ? 'bg-[#1C1C1C] border-[#332A1D] text-[#D6B36A]'
                                : 'bg-[#D6B36A]/12 border-[#D6B36A]/40 text-[#E8CC8A]'
                            }`}
                          >
                            {link.active ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          </button>
                          {confirmDeleteKey === `lnk_${link.id}` ? (
                            <button
                              type="button"
                              onClick={() => {
                                mutateDraft((prev) => ({
                                  ...prev,
                                  quickLinksSection: {
                                    ...prev.quickLinksSection,
                                    items: prev.quickLinksSection.items
                                      .filter((l) => l.id !== link.id)
                                      .map((l, i) => ({ ...l, sortOrder: i })),
                                  },
                                }));
                                setConfirmDeleteKey(null);
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#D64545] text-white text-[11px] font-bold cursor-pointer"
                            >
                              মুছুন
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(`lnk_${link.id}`)}
                              className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#D64545]/45 text-[#F87171] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="space-y-3 pt-2 border-t border-[#332A1D]">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-[#B9B3A7] mb-1">
                                Link Title
                              </label>
                              <input
                                type="text"
                                maxLength={80}
                                value={link.title}
                                onChange={(e) =>
                                  mutateDraft((prev) => ({
                                    ...prev,
                                    quickLinksSection: {
                                      ...prev.quickLinksSection,
                                      items: prev.quickLinksSection.items.map((l) =>
                                        l.id === link.id ? { ...l, title: e.target.value } : l
                                      ),
                                    },
                                  }))
                                }
                                className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#B9B3A7] mb-1">
                                Link Type
                              </label>
                              <select
                                value={link.linkType}
                                onChange={(e) => {
                                  const nextType = e.target.value as FooterQuickLinkType;
                                  mutateDraft((prev) => ({
                                    ...prev,
                                    quickLinksSection: {
                                      ...prev.quickLinksSection,
                                      items: prev.quickLinksSection.items.map((l) =>
                                        l.id === link.id
                                          ? {
                                              ...l,
                                              linkType: nextType,
                                              url:
                                                nextType === 'tab' && !l.url ? 'catalog' : l.url,
                                            }
                                          : l
                                      ),
                                    },
                                  }));
                                }}
                                className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
                              >
                                <option value="page">নিজস্ব Page Content</option>
                                <option value="url">External / Custom URL</option>
                                <option value="tab">Website Section (Tab)</option>
                              </select>
                            </div>
                          </div>

                          {link.linkType === 'tab' && (
                            <select
                              value={link.url}
                              onChange={(e) =>
                                mutateDraft((prev) => ({
                                  ...prev,
                                  quickLinksSection: {
                                    ...prev.quickLinksSection,
                                    items: prev.quickLinksSection.items.map((l) =>
                                      l.id === link.id ? { ...l, url: e.target.value } : l
                                    ),
                                  },
                                }))
                              }
                              className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-semibold"
                            >
                              {APP_TAB_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}

                          {link.linkType === 'url' && (
                            <input
                              type="url"
                              maxLength={500}
                              placeholder="https://example.com বা /..."
                              value={link.url}
                              onChange={(e) =>
                                mutateDraft((prev) => ({
                                  ...prev,
                                  quickLinksSection: {
                                    ...prev.quickLinksSection,
                                    items: prev.quickLinksSection.items.map((l) =>
                                      l.id === link.id ? { ...l, url: e.target.value } : l
                                    ),
                                  },
                                }))
                              }
                              className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs"
                            />
                          )}

                          {link.linkType === 'page' && (
                            <SimplePolicyEditor
                              value={link.content}
                              onChange={(content) =>
                                mutateDraft((prev) => ({
                                  ...prev,
                                  quickLinksSection: {
                                    ...prev.quickLinksSection,
                                    items: prev.quickLinksSection.items.map((l) =>
                                      l.id === link.id ? { ...l, content } : l
                                    ),
                                  },
                                }))
                              }
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Policy Management */}
          {activeSection === 'policies' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                    সেকশন শিরোনাম
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draft.policySection.heading}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        policySection: { ...prev.policySection, heading: e.target.value },
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-sm font-bold"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer pt-5 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={draft.policySection.visible}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        policySection: { ...prev.policySection, visible: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>{draft.policySection.visible ? 'দৃশ্যমান' : 'লুকানো'}</span>
                </label>
              </div>

              <button
                type="button"
                onClick={addPolicy}
                className="min-h-[40px] px-4 rounded-xl bg-[#1C1812] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#241E14] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন Policy পেজ যোগ করুন</span>
              </button>

              <div className="space-y-3">
                {draft.policySection.items.map((policy, idx) => {
                  const isEditing = editingPolicyId === policy.id;
                  return (
                    <div
                      key={policy.id}
                      draggable
                      onDragStart={() => handleDragStart('policies', idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() =>
                        handleDrop(
                          'policies',
                          idx,
                          draft.policySection.items,
                          (reordered) =>
                            mutateDraft((prev) => ({
                              ...prev,
                              policySection: { ...prev.policySection, items: reordered },
                            }))
                        )
                      }
                      className="rounded-xl bg-[#111111] p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical className="w-4 h-4 text-[#8CA096] cursor-grab shrink-0" />
                          <span className="text-sm font-bold text-[#F5F0E6] truncate">
                            {policy.title || 'Untitled Policy'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                policySection: {
                                  ...prev.policySection,
                                  items: reorderListItems(prev.policySection.items, idx, idx - 1),
                                },
                              }))
                            }
                            className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.policySection.items.length - 1}
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                policySection: {
                                  ...prev.policySection,
                                  items: reorderListItems(prev.policySection.items, idx, idx + 1),
                                },
                              }))
                            }
                            className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPolicyId(isEditing ? null : policy.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#1C1C1C] border border-[#332A1D] text-xs font-bold text-[#D6B36A] cursor-pointer"
                          >
                            {isEditing ? 'বন্ধ' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              mutateDraft((prev) => ({
                                ...prev,
                                policySection: {
                                  ...prev.policySection,
                                  items: prev.policySection.items.map((p) =>
                                    p.id === policy.id ? { ...p, active: !p.active } : p
                                  ),
                                },
                              }))
                            }
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                              policy.active
                                ? 'bg-[#1C1C1C] border-[#332A1D] text-[#D6B36A]'
                                : 'bg-[#D6B36A]/12 border-[#D6B36A]/40 text-[#E8CC8A]'
                            }`}
                          >
                            {policy.active ? (
                              <Eye className="w-4 h-4" />
                            ) : (
                              <EyeOff className="w-4 h-4" />
                            )}
                          </button>
                          {confirmDeleteKey === `pol_${policy.id}` ? (
                            <button
                              type="button"
                              onClick={() => {
                                mutateDraft((prev) => ({
                                  ...prev,
                                  policySection: {
                                    ...prev.policySection,
                                    items: prev.policySection.items
                                      .filter((p) => p.id !== policy.id)
                                      .map((p, i) => ({ ...p, sortOrder: i })),
                                  },
                                }));
                                setConfirmDeleteKey(null);
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#D64545] text-white text-[11px] font-bold cursor-pointer"
                            >
                              মুছুন
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(`pol_${policy.id}`)}
                              className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#D64545]/45 text-[#F87171] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="space-y-3 pt-2 border-t border-[#332A1D]">
                          <div>
                            <label className="block text-[11px] font-semibold text-[#B9B3A7] mb-1">
                              Policy Title
                            </label>
                            <input
                              type="text"
                              maxLength={80}
                              value={policy.title}
                              onChange={(e) => {
                                const title = e.target.value;
                                mutateDraft((prev) => ({
                                  ...prev,
                                  policySection: {
                                    ...prev.policySection,
                                    items: prev.policySection.items.map((p) =>
                                      p.id === policy.id
                                        ? { ...p, title, slug: slugifyFooterTitle(title) }
                                        : p
                                    ),
                                  },
                                }));
                              }}
                              className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#B9B3A7] mb-1">
                              Policy Content (বাংলা ও ইংরেজি — Heading, Bold, List সহ)
                            </label>
                            <SimplePolicyEditor
                              value={policy.content}
                              onChange={(content) =>
                                mutateDraft((prev) => ({
                                  ...prev,
                                  policySection: {
                                    ...prev.policySection,
                                    items: prev.policySection.items.map((p) =>
                                      p.id === policy.id ? { ...p, content } : p
                                    ),
                                  },
                                }))
                              }
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Social Media Links */}
          {activeSection === 'social' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                    সেকশন শিরোনাম
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={draft.socialSection.heading}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        socialSection: { ...prev.socialSection, heading: e.target.value },
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-sm font-bold"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer pt-5 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={draft.socialSection.visible}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        socialSection: { ...prev.socialSection, visible: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>{draft.socialSection.visible ? 'দৃশ্যমান' : 'লুকানো'}</span>
                </label>
              </div>

              <p className="text-xs text-[#B9B3A7]">
                যে Social Media-র লিংক খালি থাকবে বা Hide করা থাকবে, সেটি Footer-এ দেখাবে না।
              </p>

              <div className="space-y-2.5">
                {draft.socialSection.items.map((social, idx) => (
                  <div
                    key={social.id}
                    draggable
                    onDragStart={() => handleDragStart('social', idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() =>
                      handleDrop(
                        'social',
                        idx,
                        draft.socialSection.items,
                        (reordered) =>
                          mutateDraft((prev) => ({
                            ...prev,
                            socialSection: { ...prev.socialSection, items: reordered },
                          }))
                      )
                    }
                    className="rounded-xl bg-[#111111] p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
                  >
                    <div className="flex items-center gap-2 shrink-0">
                      <GripVertical className="w-4 h-4 text-[#8CA096] cursor-grab" />
                      <select
                        value={social.platform}
                        onChange={(e) => {
                          const platform = e.target.value as FooterSocialPlatform;
                          mutateDraft((prev) => ({
                            ...prev,
                            socialSection: {
                              ...prev.socialSection,
                              items: prev.socialSection.items.map((s) =>
                                s.id === social.id
                                  ? { ...s, platform, label: SOCIAL_PLATFORM_LABELS[platform] }
                                  : s
                              ),
                            },
                          }));
                        }}
                        className="min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2 text-xs font-bold"
                      >
                        {(Object.keys(SOCIAL_PLATFORM_LABELS) as FooterSocialPlatform[]).map(
                          (pl) => (
                            <option key={pl} value={pl}>
                              {SOCIAL_PLATFORM_LABELS[pl]}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <input
                      type="text"
                      maxLength={500}
                      placeholder={
                        social.platform === 'whatsapp'
                          ? 'WhatsApp লিংক বা 01XXXXXXXXX'
                          : `${social.label || 'Social'} URL (https://...)`
                      }
                      value={social.url}
                      onChange={(e) =>
                        mutateDraft((prev) => ({
                          ...prev,
                          socialSection: {
                            ...prev.socialSection,
                            items: prev.socialSection.items.map((s) =>
                              s.id === social.id ? { ...s, url: e.target.value } : s
                            ),
                          },
                        }))
                      }
                      className="flex-1 min-w-0 min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs"
                    />

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          mutateDraft((prev) => ({
                            ...prev,
                            socialSection: {
                              ...prev.socialSection,
                              items: reorderListItems(prev.socialSection.items, idx, idx - 1),
                            },
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draft.socialSection.items.length - 1}
                        onClick={() =>
                          mutateDraft((prev) => ({
                            ...prev,
                            socialSection: {
                              ...prev.socialSection,
                              items: reorderListItems(prev.socialSection.items, idx, idx + 1),
                            },
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#332A1D] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mutateDraft((prev) => ({
                            ...prev,
                            socialSection: {
                              ...prev.socialSection,
                              items: prev.socialSection.items.map((s) =>
                                s.id === social.id ? { ...s, visible: !s.visible } : s
                              ),
                            },
                          }))
                        }
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                          social.visible
                            ? 'bg-[#1C1C1C] border-[#332A1D] text-[#D6B36A]'
                            : 'bg-[#D6B36A]/12 border-[#D6B36A]/40 text-[#E8CC8A]'
                        }`}
                      >
                        {social.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mutateDraft((prev) => ({
                            ...prev,
                            socialSection: {
                              ...prev.socialSection,
                              items: prev.socialSection.items
                                .filter((s) => s.id !== social.id)
                                .map((s, i) => ({ ...s, sortOrder: i })),
                            },
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-[#1C1C1C] border border-[#D64545]/45 text-[#F87171] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => addSocialItem('custom')}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#EEF4F0] hover:bg-[#1C1812] text-[#D6B36A] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>আরও Social Link যোগ করুন</span>
              </button>
            </div>
          )}

          {/* 6. Copyright Settings */}
          {activeSection === 'copyright' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#F5F0E6]">Copyright Section</h3>
                  <p className="text-xs text-[#B9B3A7]">
                    Footer-এর একদম নিচের কপিরাইট বার্তা ও সাল
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={draft.copyright.visible}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        copyright: { ...prev.copyright, visible: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>{draft.copyright.visible ? 'দৃশ্যমান' : 'লুকানো'}</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
                  Copyright Text ({'{year}'} লিখলে সাল অটো বসবে)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={draft.copyright.text}
                  onChange={(e) =>
                    mutateDraft((prev) => ({
                      ...prev,
                      copyright: { ...prev.copyright, text: e.target.value },
                    }))
                  }
                  placeholder="© {year} BAPARI SHOP. All Rights Reserved."
                  className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3.5 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.copyright.autoYear}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        copyright: { ...prev.copyright, autoYear: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#D6B36A]"
                  />
                  <span>Copyright Year অটোমেটিক আপডেট করুন</span>
                </label>

                {!draft.copyright.autoYear && (
                  <input
                    type="text"
                    maxLength={12}
                    value={draft.copyright.manualYear}
                    onChange={(e) =>
                      mutateDraft((prev) => ({
                        ...prev,
                        copyright: { ...prev.copyright, manualYear: e.target.value },
                      }))
                    }
                    placeholder="2026"
                    className="w-28 min-h-[38px] rounded-xl border border-[#4A3A24] px-3 text-xs font-mono-num"
                  />
                )}
              </div>
            </div>
          )}

          {/* 7. Footer Design Settings */}
          {activeSection === 'design' && (
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#F5F0E6]">থিম প্রিসেট</div>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() =>
                        mutateDraft((prev) => ({
                          ...prev,
                          design: {
                            ...prev.design,
                            bgColor: preset.bgColor,
                            textColor: preset.textColor,
                            mutedTextColor: preset.mutedTextColor,
                            accentColor: preset.accentColor,
                          },
                        }))
                      }
                      className="min-h-[38px] px-3 rounded-xl border border-[#332A1D] bg-[#1C1C1C] hover:border-[#D6B36A] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.bgColor }}
                      />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    { key: 'bgColor', label: 'Background' },
                    { key: 'textColor', label: 'Text Color' },
                    { key: 'mutedTextColor', label: 'Muted Text' },
                    { key: 'accentColor', label: 'Accent / Icon' },
                  ] as const
                ).map((field) => (
                  <div key={field.key} className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[#B9B3A7]">
                      {field.label}
                    </label>
                    <div className="flex items-center gap-2 p-1.5 rounded-xl border border-[#4A3A24] bg-[#1C1C1C]">
                      <input
                        type="color"
                        value={draft.design[field.key]}
                        onChange={(e) =>
                          mutateDraft((prev) => ({
                            ...prev,
                            design: { ...prev.design, [field.key]: e.target.value },
                          }))
                        }
                        className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                      />
                      <span className="text-xs font-mono-num text-[#F5F0E6]">
                        {draft.design[field.key]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[#F5F0E6]">Layout Spacing</div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { value: 'compact', label: 'Compact' },
                      { value: 'comfortable', label: 'Comfortable' },
                      { value: 'spacious', label: 'Spacious' },
                    ] as Array<{ value: FooterLayoutDensity; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        mutateDraft((prev) => ({
                          ...prev,
                          design: { ...prev.design, layoutDensity: opt.value },
                        }))
                      }
                      className={`min-h-[38px] px-4 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        draft.design.layoutDensity === opt.value
                          ? 'bg-[#1C1812] text-white border-[#D6B36A]'
                          : 'bg-[#1C1C1C] text-[#F5F0E6] border-[#332A1D] hover:border-[#D6B36A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
