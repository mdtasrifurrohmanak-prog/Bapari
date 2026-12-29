import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Link2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { PromoBannerInput } from '../firebase/promoBannerStore';
import type { PromoBanner } from '../types/business';
import { sanitizeBannerLinkUrl } from '../utils/promoBanners';
import { compressBannerImage } from '../utils/security';

interface AdminPromoBannerCardProps {
  banners: PromoBanner[];
  onCreateBanner: (input: PromoBannerInput) => Promise<void>;
  onUpdateBanner: (
    id: string,
    patch: Partial<Pick<PromoBannerInput, 'imageDataUrl' | 'linkUrl' | 'sortOrder' | 'active'>>
  ) => Promise<void>;
  onDeleteBanner: (id: string) => Promise<void>;
}

export const AdminPromoBannerCard: React.FC<AdminPromoBannerCardProps> = ({
  banners,
  onCreateBanner,
  onUpdateBanner,
  onDeleteBanner,
}) => {
  const [draftImage, setDraftImage] = useState('');
  const [draftLinkUrl, setDraftLinkUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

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

    let safeLink = '';
    try {
      safeLink = sanitizeBannerLinkUrl(draftLinkUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সঠিক লিঙ্ক URL লিখুন।');
      return;
    }

    const nextSortOrder =
      banners.length > 0 ? Math.max(...banners.map((b) => b.sortOrder ?? 0)) + 1 : 0;

    setSubmitting(true);
    try {
      await onCreateBanner({
        imageDataUrl: draftImage,
        linkUrl: safeLink,
        sortOrder: nextSortOrder,
        active: true,
      });
      setDraftImage('');
      setDraftLinkUrl('');
      showNotice('নতুন প্রোমোশনাল ব্যানার সফলভাবে যোগ করা হয়েছে।');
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

  const handleSaveEditLink = async (banner: PromoBanner) => {
    setError('');
    let safeLink = '';
    try {
      safeLink = sanitizeBannerLinkUrl(editingLink);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সঠিক লিঙ্ক URL লিখুন।');
      return;
    }
    setBusyId(banner.id);
    try {
      await onUpdateBanner(banner.id, { linkUrl: safeLink });
      setEditingId(null);
      setEditingLink('');
      showNotice('ব্যানারের লিঙ্ক আপডেট হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লিঙ্ক আপডেট করা যায়নি।');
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
    <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 bg-[#071A12] text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0D3B26] border border-[#42C995]/40 text-[#42C995] flex items-center justify-center shrink-0">
            <ImagePlus className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold leading-tight">
              হোমপেজ প্রোমোশনাল স্লাইডার (Banner Manager)
            </h3>
            <p className="text-[11px] text-[#C8F0DF]/85 mt-0.5 leading-snug">
              একাধিক ব্যানার ছবি আপলোড করুন — ছবির ওপর কোনো লেখা দেখানো হবে না।
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#0D3B26] border border-[#42C995]/40 text-[#42C995] text-[11px] font-bold font-mono-num shrink-0">
          {banners.filter((b) => b.active).length}/{banners.length}
        </span>
      </div>

      <div className="p-4 sm:p-5 space-y-5">
        {/* Upload Form */}
        <form
          onSubmit={handleAddBanner}
          className="rounded-2xl bg-[#F7F9F8] border border-[#DCE5DF] p-4 space-y-3.5"
        >
          <div className="text-xs font-bold text-[#0F1F17]">নতুন ব্যানার যোগ করুন</div>

          {draftImage ? (
            <div className="space-y-2">
              <div className="relative rounded-xl overflow-hidden border border-[#CBD5E1] bg-white">
                <img
                  src={draftImage}
                  alt="নতুন ব্যানার প্রিভিউ"
                  className="w-full aspect-[16/6] object-cover block"
                />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="min-h-[36px] px-3 rounded-lg bg-white border border-[#CBD5E1] text-[#0F1F17] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#F1F5F9]">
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
            <label className="w-full min-h-[110px] rounded-xl border-2 border-dashed border-[#CBD5E1] hover:border-[#0D3B26] bg-white flex flex-col items-center justify-center gap-1.5 p-4 text-center cursor-pointer transition">
              <ImagePlus className="w-6 h-6 text-[#0D3B26]" />
              <span className="text-xs font-bold text-[#0F1F17]">
                {compressing ? 'ছবি প্রস্তুত হচ্ছে...' : 'ব্যানার ছবি আপলোড করুন (প্রস্তাবিত: ১৬:৬ / চওড়া ছবি)'}
              </span>
              <span className="text-[11px] text-[#52665C]">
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

          <div>
            <label className="block text-xs font-semibold text-[#52665C] mb-1">
              ব্যানার লিঙ্ক (ঐচ্ছিক — ক্লিক করলে যে লিঙ্ক খুলবে)
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="https://... বা /... (খালি রাখলেও চলবে)"
                value={draftLinkUrl}
                onChange={(e) => setDraftLinkUrl(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white pl-9 pr-3 text-xs sm:text-sm focus:outline-none focus:border-[#0D3B26]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || compressing || !draftImage}
            className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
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
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-semibold text-[#065F46] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {/* Existing Banners List */}
        {banners.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#52665C]">
            এখনও কোনো প্রোমোশনাল ব্যানার আপলোড করা হয়নি।
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-xs font-bold text-[#0F1F17]">
              আপলোডকৃত ব্যানারসমূহ ({banners.length})
            </div>

            {banners.map((banner, idx) => {
              const isBusy = busyId === banner.id;
              const isEditing = editingId === banner.id;
              const isConfirmDelete = confirmDeleteId === banner.id;

              return (
                <div
                  key={banner.id}
                  className={`rounded-2xl border p-3 space-y-2.5 transition ${
                    banner.active
                      ? 'bg-white border-[#DCE5DF]'
                      : 'bg-[#F8FAF9] border-[#E2E8E4] opacity-75'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="w-full sm:w-44 aspect-[16/6] rounded-xl overflow-hidden border border-[#E2E8E4] bg-[#EEF2EF] shrink-0">
                      <img
                        src={banner.imageDataUrl}
                        alt={`ব্যানার ${idx + 1}`}
                        className="w-full h-full object-cover block"
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#0F1F17]">
                          স্লাইড #{idx + 1}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            banner.active
                              ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {banner.active ? 'চালু' : 'বন্ধ'}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="https://... বা খালি রাখুন"
                            value={editingLink}
                            onChange={(e) => setEditingLink(e.target.value)}
                            className="flex-1 min-h-[36px] rounded-lg border border-[#CBD5E1] px-2.5 text-xs focus:outline-none focus:border-[#0D3B26]"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveEditLink(banner)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1"
                            aria-label="লিঙ্ক সেভ করুন"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingLink('');
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold inline-flex items-center"
                            aria-label="বাতিল করুন"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#52665C] flex items-center gap-1.5 min-w-0">
                          <Link2 className="w-3.5 h-3.5 shrink-0 text-[#0D3B26]" />
                          <span className="truncate">
                            {banner.linkUrl ? banner.linkUrl : 'কোনো লিঙ্ক দেওয়া নেই'}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={isBusy || idx === 0}
                          onClick={() => void handleMove(idx, -1)}
                          className="min-h-[32px] px-2 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          title="উপরে নিন"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || idx === banners.length - 1}
                          onClick={() => void handleMove(idx, 1)}
                          className="min-h-[32px] px-2 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          title="নিচে নিন"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingId(banner.id);
                            setEditingLink(banner.linkUrl || '');
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>লিঙ্ক</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(banner)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          {banner.active ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>বন্ধ</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3 text-[#15803D]" />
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
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
