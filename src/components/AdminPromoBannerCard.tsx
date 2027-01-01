import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { PromoBannerInput } from '../firebase/promoBannerStore';
import type { Product, PromoBanner } from '../types/business';
import {
  encodeBannerFeaturedSkus,
  isBannerSkuLink,
  normalizeSkuCode,
  parseBannerFeaturedSkus,
  parseSkuInputList,
} from '../utils/promoBanners';
import { compressBannerImage } from '../utils/security';

interface AdminPromoBannerCardProps {
  banners: PromoBanner[];
  products?: Product[];
  onCreateBanner: (input: PromoBannerInput) => Promise<void>;
  onUpdateBanner: (
    id: string,
    patch: Partial<Pick<PromoBannerInput, 'imageDataUrl' | 'linkUrl' | 'sortOrder' | 'active'>>
  ) => Promise<void>;
  onDeleteBanner: (id: string) => Promise<void>;
}

interface SkuChipEditorProps {
  label?: string;
  skus: string[];
  onChange: (next: string[]) => void;
  productBySku: Map<string, Product>;
  compact?: boolean;
}

const SkuChipEditor: React.FC<SkuChipEditorProps> = ({
  label = 'Featured Product SKU Codes',
  skus,
  onChange,
  productBySku,
  compact = false,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [dupNotice, setDupNotice] = useState('');

  const handleAdd = () => {
    const parsed = parseSkuInputList(inputValue);
    if (parsed.length === 0) return;

    const existing = new Set(skus.map((s) => normalizeSkuCode(s)));
    const added: string[] = [];
    const duplicates: string[] = [];

    for (const sku of parsed) {
      if (existing.has(sku)) {
        duplicates.push(sku);
      } else {
        existing.add(sku);
        added.push(sku);
      }
    }

    if (added.length > 0) {
      onChange([...skus, ...added]);
    }
    setInputValue('');

    if (duplicates.length > 0) {
      setDupNotice(
        duplicates.length === 1
          ? `${duplicates[0]} ইতিমধ্যেই যোগ করা আছে।`
          : `একই SKU বাদ দেওয়া হয়েছে: ${duplicates.join(', ')}`
      );
      window.setTimeout(() => setDupNotice(''), 3000);
    } else {
      setDupNotice('');
    }
  };

  const handleRemove = (skuToRemove: string) => {
    onChange(skus.filter((s) => s !== skuToRemove));
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= skus.length) return;
    const copy = [...skus];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    onChange(copy);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
          <span>{label}</span>
        </label>
        <span className="text-[11px] font-mono-num text-[var(--theme-text-secondary)]">
          মোট: {skus.length}টি SKU
        </span>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="যেমন: PAN-0001, PAN-0004, PAN-0007"
          className={`flex-1 min-w-0 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-xs sm:text-sm font-mono-num uppercase placeholder:normal-case placeholder:font-sans focus:outline-none focus:border-[var(--theme-btn-secondary)] ${
            compact ? 'min-h-[38px]' : 'min-h-[42px]'
          }`}
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={!inputValue.trim()}
          className={`px-3.5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-40 transition ${
            compact ? 'min-h-[38px]' : 'min-h-[42px]'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </div>

      <p className="text-[10.5px] text-[var(--theme-text-secondary)] leading-snug">
        একটি বা কমা দিয়ে একাধিক SKU একসঙ্গে লিখে <strong>Add</strong> চাপুন। কাস্টমারের কাছে ঠিক নিচের ক্রম অনুযায়ী পণ্য দেখাবে।
      </p>

      {dupNotice && (
        <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{dupNotice}</span>
        </div>
      )}

      {skus.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {skus.map((sku, idx) => {
            const matched = productBySku.get(normalizeSkuCode(sku));
            const status: 'active' | 'inactive' | 'missing' = !matched
              ? 'missing'
              : matched.active === false
                ? 'inactive'
                : 'active';

            const chipStyle =
              status === 'active'
                ? 'bg-[var(--theme-success-bg)] border-[var(--theme-success-border)] text-[var(--theme-success)]'
                : status === 'inactive'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800';

            const statusTitle =
              status === 'active'
                ? matched?.name || 'Active Product'
                : status === 'inactive'
                  ? 'নিষ্ক্রিয় পণ্য (কাস্টমার দেখবে না)'
                  : 'এই SKU-তে কোনো পণ্য পাওয়া যায়নি (কাস্টমার দেখবে না)';

            return (
              <div
                key={sku}
                title={statusTitle}
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-semibold max-w-full ${chipStyle}`}
              >
                <span className="font-mono-num text-[10px] opacity-70">{idx + 1}.</span>
                <span className="font-mono-num font-bold tracking-tight">{sku}</span>
                {status === 'active' && matched?.name && (
                  <span className="hidden sm:inline text-[10px] font-medium opacity-80 max-w-[110px] truncate">
                    · {matched.name}
                  </span>
                )}
                {status === 'inactive' && (
                  <span className="text-[9.5px] font-bold">(বন্ধ)</span>
                )}
                {status === 'missing' && (
                  <span className="text-[9.5px] font-bold">(নেই)</span>
                )}

                <div className="inline-flex items-center gap-0.5 ml-1 pl-1 border-l border-current/20">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label={`${sku} আগে নিন`}
                    className="p-0.5 rounded hover:bg-black/10 disabled:opacity-30"
                  >
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === skus.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label={`${sku} পরে নিন`}
                    className="p-0.5 rounded hover:bg-black/10 disabled:opacity-30"
                  >
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(sku)}
                    aria-label={`${sku} সরান`}
                    className="p-0.5 rounded hover:bg-rose-600 hover:text-white transition"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminPromoBannerCard: React.FC<AdminPromoBannerCardProps> = ({
  banners,
  products = [],
  onCreateBanner,
  onUpdateBanner,
  onDeleteBanner,
}) => {
  const [draftImage, setDraftImage] = useState('');
  const [draftSkus, setDraftSkus] = useState<string[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingSkus, setEditingSkus] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const productBySku = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      const code = normalizeSkuCode(p.code || '');
      if (code && !map.has(code)) {
        map.set(code, p);
      }
    }
    return map;
  }, [products]);

  const showNotice = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3200);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setMessage('');
    setCompressing(true);
    try {
      const compressed = await compressBannerImage(file);
      setDraftImage(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ব্যানার ছবি প্রসেস করা যায়নি।');
    } finally {
      setCompressing(false);
    }
  };

  const handleAddBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!draftImage) {
      setError('প্রথমে একটি ব্যানার ছবি আপলোড করুন।');
      return;
    }

    let encodedSkus = '';
    try {
      encodedSkus = encodeBannerFeaturedSkus(draftSkus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SKU তালিকা সংরক্ষণ করা যায়নি।');
      return;
    }

    const nextSortOrder =
      banners.length > 0 ? Math.max(...banners.map((b) => b.sortOrder ?? 0)) + 1 : 0;

    setSubmitting(true);
    try {
      await onCreateBanner({
        imageDataUrl: draftImage,
        linkUrl: encodedSkus,
        sortOrder: nextSortOrder,
        active: true,
      });
      setDraftImage('');
      setDraftSkus([]);
      showNotice('নতুন প্রোমোশনাল ব্যানার ও Featured SKU সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ব্যানার যোগ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (banner: PromoBanner) => {
    setError('');
    setBusyId(banner.id);
    try {
      await onUpdateBanner(banner.id, { active: !banner.active });
      showNotice(!banner.active ? 'ব্যানারটি চালু করা হয়েছে।' : 'ব্যানারটি বন্ধ করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEditSkus = async (banner: PromoBanner) => {
    setError('');
    let encodedSkus = '';
    try {
      encodedSkus = encodeBannerFeaturedSkus(editingSkus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SKU তালিকা আপডেট করা যায়নি।');
      return;
    }
    setBusyId(banner.id);
    try {
      await onUpdateBanner(banner.id, { linkUrl: encodedSkus });
      setEditingId(null);
      setEditingSkus([]);
      showNotice('ব্যানারের Featured SKU তালিকা আপডেট হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SKU আপডেট করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= banners.length) return;
    const current = banners[index];
    const swapWith = banners[targetIdx];
    setError('');
    setBusyId(current.id);
    try {
      await Promise.all([
        onUpdateBanner(current.id, { sortOrder: targetIdx }),
        onUpdateBanner(swapWith.id, { sortOrder: index }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ক্রম পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    setBusyId(id);
    try {
      await onDeleteBanner(id);
      setConfirmDeleteId(null);
      showNotice('ব্যানারটি মুছে ফেলা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ব্যানার মুছে ফেলা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 bg-[var(--theme-footer-bg)] text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-primary)] border border-[var(--theme-btn-secondary)]/40 text-[var(--theme-badge)] flex items-center justify-center shrink-0">
            <ImagePlus className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold leading-tight">
              হোমপেজ প্রোমোশনাল স্লাইডার (Banner Manager)
            </h3>
            <p className="text-[11px] text-[var(--theme-border-strong)]/85 mt-0.5 leading-snug">
              ব্যানার ছবি আপলোড করুন এবং প্রতিটি ব্যানারের সঙ্গে আলাদা Featured Product SKU যুক্ত করুন।
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[var(--theme-btn-primary)] border border-[var(--theme-btn-secondary)]/40 text-[var(--theme-badge)] text-[11px] font-bold font-mono-num shrink-0">
          {banners.filter((b) => b.active).length}/{banners.length}
        </span>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* Upload Form */}
        <form
          onSubmit={handleAddBanner}
          className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 space-y-4"
        >
          <div className="text-xs font-bold text-[var(--theme-heading)]">নতুন ব্যানার যোগ করুন</div>

          {draftImage ? (
            <div className="space-y-2">
              <div className="relative rounded-xl overflow-hidden border border-[var(--theme-border-strong)] bg-white">
                <img
                  src={draftImage}
                  alt="নতুন ব্যানার প্রিভিউ"
                  className="w-full aspect-[16/6] object-cover block"
                />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="min-h-[36px] px-3 rounded-lg bg-white border border-[var(--theme-border-strong)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--theme-bg-soft)]">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>অন্য ছবি নিন</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setDraftImage('')}
                  className="min-h-[36px] px-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>বাতিল</span>
                </button>
              </div>
            </div>
          ) : (
            <label className="w-full min-h-[110px] rounded-xl border-2 border-dashed border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)] bg-white flex flex-col items-center justify-center gap-1.5 p-4 text-center cursor-pointer transition">
              <ImagePlus className="w-6 h-6 text-[var(--theme-heading)]" />
              <span className="text-xs font-bold text-[var(--theme-heading)]">
                {compressing
                  ? 'ছবি প্রস্তুত হচ্ছে...'
                  : 'ব্যানার ছবি আপলোড করুন (প্রস্তাবিত: ১৬:৬ / চওড়া ছবি)'}
              </span>
              <span className="text-[11px] text-[var(--theme-text-secondary)]">
                JPG, PNG বা WebP · স্বয়ংক্রিয়ভাবে ফ্রি Spark প্ল্যানের উপযোগী সাইজে কম্প্রেস হবে
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={compressing}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}

          {/* Featured Product SKU Codes (replaces old URL link input) */}
          <div className="pt-1 border-t border-[var(--theme-border)]">
            <SkuChipEditor
              skus={draftSkus}
              onChange={setDraftSkus}
              productBySku={productBySku}
            />
          </div>

          <button
            type="submit"
            disabled={submitting || compressing || !draftImage}
            className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
          >
            <ImagePlus className="w-4 h-4" />
            <span>{submitting ? 'সংরক্ষণ হচ্ছে...' : 'ব্যানার সংরক্ষণ করুন'}</span>
          </button>
        </form>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {/* Existing Banners List */}
        {banners.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--theme-border-strong)] p-6 text-center text-xs text-[var(--theme-text-secondary)]">
            এখনও কোনো প্রোমোশনাল ব্যানার আপলোড করা হয়নি।
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-xs font-bold text-[var(--theme-heading)]">
              আপলোডকৃত ব্যানারসমূহ ({banners.length})
            </div>

            {banners.map((banner, idx) => {
              const isBusy = busyId === banner.id;
              const isEditing = editingId === banner.id;
              const isConfirmDelete = confirmDeleteId === banner.id;
              const bannerSkus = parseBannerFeaturedSkus(banner.linkUrl);
              const hasLegacyUrl = Boolean(banner.linkUrl) && !isBannerSkuLink(banner.linkUrl);

              return (
                <div
                  key={banner.id}
                  className={`rounded-2xl border p-3 sm:p-3.5 space-y-3 transition ${
                    banner.active
                      ? 'bg-white border-[var(--theme-border)]'
                      : 'bg-[var(--theme-bg)] border-[var(--theme-border)] opacity-75'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                    <div className="w-full sm:w-44 aspect-[16/6] rounded-xl overflow-hidden border border-[var(--theme-border)] bg-[var(--theme-bg-soft)] shrink-0">
                      <img
                        src={banner.imageDataUrl}
                        alt={`ব্যানার ${idx + 1}`}
                        className="w-full h-full object-cover block"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[var(--theme-heading)]">
                          স্লাইড #{idx + 1}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            banner.active
                              ? 'bg-[var(--theme-success-bg)] text-[var(--theme-success)] border border-[var(--theme-success-border)]'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {banner.active ? 'চালু' : 'বন্ধ'}
                        </span>
                      </div>

                      {!isEditing && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[var(--theme-text-secondary)] flex items-center gap-1.5 flex-wrap">
                            <Tag className="w-3.5 h-3.5 shrink-0 text-[var(--theme-heading)]" />
                            <span>
                              {bannerSkus.length > 0
                                ? `Featured SKU (${bannerSkus.length}টি)`
                                : hasLegacyUrl
                                  ? 'পুরনো লিঙ্ক সংরক্ষিত (SKU এডিট করুন)'
                                  : 'কোনো SKU যুক্ত করা নেই'}
                            </span>
                          </div>

                          {bannerSkus.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {bannerSkus.map((sku, sIdx) => {
                                const matched = productBySku.get(normalizeSkuCode(sku));
                                const statusClass = !matched
                                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                                  : matched.active === false
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : 'bg-[var(--theme-bg-soft)] border-[var(--theme-border-strong)] text-[var(--theme-heading)]';
                                return (
                                  <span
                                    key={sku}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-mono-num font-bold ${statusClass}`}
                                  >
                                    <span className="opacity-65">{sIdx + 1}.</span>
                                    <span>{sku}</span>
                                    {!matched && <span className="font-sans text-[9.5px]">(নেই)</span>}
                                    {matched && matched.active === false && (
                                      <span className="font-sans text-[9.5px]">(বন্ধ)</span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <button
                          type="button"
                          disabled={isBusy || idx === 0}
                          onClick={() => void handleMove(idx, -1)}
                          className="min-h-[32px] px-2 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          title="ব্যানার উপরে নিন"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || idx === banners.length - 1}
                          onClick={() => void handleMove(idx, 1)}
                          className="min-h-[32px] px-2 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          title="ব্যানার নিচে নিন"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingId(banner.id);
                            setEditingSkus(parseBannerFeaturedSkus(banner.linkUrl));
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-success-bg)] text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>SKU এডিট</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(banner)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          {banner.active ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>বন্ধ</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3 text-[var(--theme-success)]" />
                              <span>চালু</span>
                            </>
                          )}
                        </button>

                        {isConfirmDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(banner.id)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                            >
                              মুছুন নিশ্চিত
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[32px] px-2 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(banner.id)}
                            className="min-h-[32px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>মুছুন</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Per-Banner Isolated SKU Edit Drawer */}
                  {isEditing && (
                    <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3.5 space-y-3">
                      {hasLegacyUrl && (
                        <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                          আগের একটি লিঙ্ক সংরক্ষিত ছিল। নতুন SKU যোগ করে সংরক্ষণ করলে সেটি Featured SKU তালিকা দিয়ে আপডেট হবে।
                        </div>
                      )}
                      <SkuChipEditor
                        label={`স্লাইড #${idx + 1} — Featured Product SKU Codes`}
                        skus={editingSkus}
                        onChange={setEditingSkus}
                        productBySku={productBySku}
                        compact
                      />
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveEditSkus(banner)}
                          className="min-h-[36px] px-4 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'সংরক্ষণ হচ্ছে...' : 'SKU সংরক্ষণ করুন'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditingSkus([]);
                          }}
                          className="min-h-[36px] px-3.5 rounded-xl bg-white border border-[var(--theme-border-strong)] text-[var(--theme-heading)] text-xs font-bold"
                        >
                          বাতিল
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
