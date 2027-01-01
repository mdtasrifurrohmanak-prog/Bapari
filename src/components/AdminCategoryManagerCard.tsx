import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { StoreCategoryInput } from '../firebase/storeCategoryStore';
import type { StoreCategory } from '../types/business';
import {
  BUILTIN_CATEGORY_IMAGES,
  compressCategoryImage,
  getCategoryDisplayName,
  resolveActiveStoreCategories,
  resolveCategoryImageSrc,
} from '../utils/storeCategories';

interface AdminCategoryManagerCardProps {
  categories: StoreCategory[];
  syncError?: string;
  hasCloudData?: boolean;
  onCreateCategory: (input: StoreCategoryInput) => Promise<void>;
  onUpdateCategory: (
    id: string,
    patch: Partial<Pick<StoreCategoryInput, 'nameBn' | 'nameEn' | 'imageDataUrl' | 'sortOrder' | 'active'>>
  ) => Promise<void>;
  onReorderCategories: (orderedIds: string[]) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
}

export const AdminCategoryManagerCard: React.FC<AdminCategoryManagerCardProps> = ({
  categories,
  syncError = '',
  hasCloudData = true,
  onCreateCategory,
  onUpdateCategory,
  onReorderCategories,
  onDeleteCategory,
}) => {
  const displayList = resolveActiveStoreCategories(categories, { includeInactive: true });

  // Add new category form state
  const [newNameBn, setNewNameBn] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newImageDataUrl, setNewImageDataUrl] = useState('');
  const [newActive, setNewActive] = useState(true);
  const [previewLang, setPreviewLang] = useState<'bn' | 'en'>('bn');
  const [uploadingNew, setUploadingNew] = useState(false);
  const [savingNew, setSavingNew] = useState(false);

  // Edit existing category state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameBn, setEditNameBn] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editImageDataUrl, setEditImageDataUrl] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [uploadingEdit, setUploadingEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline delete confirm & busy state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const flashSuccess = (msg: string) => {
    setErrorMsg('');
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg(''), 3500);
  };

  const handlePickNewImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setUploadingNew(true);
    try {
      const compressed = await compressCategoryImage(file);
      setNewImageDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।');
    } finally {
      setUploadingNew(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const bn = newNameBn.trim();
    const en = newNameEn.trim();
    if (!bn && !en) {
      setErrorMsg('অনুগ্রহ করে অন্তত বাংলা অথবা ইংরেজি নাম লিখুন।');
      return;
    }
    if (!newImageDataUrl) {
      setErrorMsg('অনুগ্রহ করে একটি ক্যাটাগরি ছবি আপলোড করুন।');
      return;
    }
    setSavingNew(true);
    try {
      await onCreateCategory({
        nameBn: bn,
        nameEn: en,
        imageDataUrl: newImageDataUrl,
        active: newActive,
      });
      setNewNameBn('');
      setNewNameEn('');
      setNewImageDataUrl('');
      setNewActive(true);
      flashSuccess('নতুন ক্যাটাগরি সফলভাবে যুক্ত হয়েছে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ক্যাটাগরি যুক্ত করা যায়নি।');
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (cat: StoreCategory) => {
    setErrorMsg('');
    setConfirmDeleteId(null);
    setEditingId(cat.id);
    setEditNameBn(cat.nameBn);
    setEditNameEn(cat.nameEn);
    setEditImageDataUrl(cat.imageDataUrl);
    setEditActive(cat.active !== false);
  };

  const handlePickEditImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setUploadingEdit(true);
    try {
      const compressed = await compressCategoryImage(file);
      setEditImageDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ছবি পরিবর্তন করা যায়নি।');
    } finally {
      setUploadingEdit(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    setErrorMsg('');
    const bn = editNameBn.trim();
    const en = editNameEn.trim();
    if (!bn && !en) {
      setErrorMsg('বাংলা বা ইংরেজি — অন্তত একটি নাম থাকতে হবে।');
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdateCategory(id, {
        nameBn: bn,
        nameEn: en,
        imageDataUrl: editImageDataUrl,
        active: editActive,
      });
      setEditingId(null);
      flashSuccess('ক্যাটাগরি সফলভাবে আপডেট হয়েছে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'আপডেট সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (cat: StoreCategory) => {
    setErrorMsg('');
    setBusyId(cat.id);
    try {
      await onUpdateCategory(cat.id, { active: cat.active === false });
      flashSuccess(
        cat.active === false ? 'ক্যাটাগরি এখন কাস্টমারদের দেখানো হবে।' : 'ক্যাটাগরিটি লুকানো হয়েছে।'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= displayList.length) return;
    const orderedIds = displayList.map((c) => c.id);
    const [moved] = orderedIds.splice(index, 1);
    orderedIds.splice(targetIdx, 0, moved);
    setBusyId(moved);
    setErrorMsg('');
    try {
      await onReorderCategories(orderedIds);
      flashSuccess('ক্যাটাগরির অবস্থান পরিবর্তন হয়েছে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'অবস্থান পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    setBusyId(id);
    setErrorMsg('');
    try {
      await onDeleteCategory(id);
      setConfirmDeleteId(null);
      if (editingId === id) setEditingId(null);
      flashSuccess('ক্যাটাগরি মুছে ফেলা হয়েছে। (কোনো প্রোডাক্ট ডিলিট হয়নি।)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ক্যাটাগরি মুছে ফেলা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--theme-heading)]">
              হোমপেজ ক্যাটাগরি ম্যানেজমেন্ট
            </h3>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
              নতুন ক্যাটাগরি যোগ করুন, বাংলা ও ইংরেজি নাম দিন, পূর্ণ-কার্ড ছবি আপলোড করুন এবং অবস্থান পরিবর্তন করুন।
            </p>
          </div>
        </div>
        <span className="text-xs font-mono-num font-bold text-[var(--theme-heading)] bg-[var(--theme-accent-soft)] px-3 py-1.5 rounded-xl shrink-0 self-start sm:self-center">
          মোট: {displayList.length}টি ক্যাটাগরি
        </span>
      </div>

      {/* Cloud Sync Diagnostics */}
      {syncError && (
        <div className="rounded-xl bg-rose-50 border border-rose-300 px-4 py-3 text-xs font-semibold text-rose-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>ক্যাটাগরি সিঙ্ক সমস্যা: {syncError}</span>
        </div>
      )}
      {!syncError && !hasCloudData && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Firestore-এ এখনো কোনো ক্যাটাগরি সেভ করা নেই — বর্তমানে ডিফল্ট ৩টি ক্যাটাগরি দেখানো হচ্ছে। নতুন ক্যাটাগরি যোগ, সম্পাদনা বা অবস্থান পরিবর্তন করলে এগুলো স্থায়ীভাবে Firestore-এ সেভ হয়ে যাবে।
          </span>
        </div>
      )}

      {/* Feedback Alerts */}
      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-4 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Add New Category Form */}
      <form
        onSubmit={handleCreate}
        className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-[var(--theme-heading)]" />
            <span>নতুন ক্যাটাগরি যুক্ত করুন</span>
          </h4>
          <div className="inline-flex rounded-lg border border-[var(--theme-border-strong)] overflow-hidden text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setPreviewLang('bn')}
              className={`px-2.5 py-1 cursor-pointer ${
                previewLang === 'bn' ? 'bg-[var(--theme-btn-primary)] text-white' : 'bg-white text-[var(--theme-text-secondary)]'
              }`}
            >
              বাংলা প্রিভিউ
            </button>
            <button
              type="button"
              onClick={() => setPreviewLang('en')}
              className={`px-2.5 py-1 cursor-pointer ${
                previewLang === 'en' ? 'bg-[var(--theme-btn-primary)] text-white' : 'bg-white text-[var(--theme-text-secondary)]'
              }`}
            >
              EN Preview
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-4 items-start">
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--theme-text-primary)] mb-1">
                  বাংলা নাম (যেমন: বেল্ট, ঘড়ি)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={newNameBn}
                  onChange={(e) => setNewNameBn(e.target.value)}
                  placeholder="যেমন: জুতা / বেল্ট"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--theme-text-primary)] mb-1">
                  ইংরেজি নাম (যেমন: Belt, Watch)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={newNameEn}
                  onChange={(e) => setNewNameEn(e.target.value)}
                  placeholder="e.g. Shoes / Belt"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="min-h-[42px] px-4 rounded-xl border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-2 hover:bg-[var(--theme-bg-soft)] cursor-pointer transition">
                <ImagePlus className="w-4 h-4" />
                <span>{uploadingNew ? 'প্রসেস হচ্ছে...' : newImageDataUrl ? 'ছবি পরিবর্তন করুন' : 'ক্যাটাগরির ছবি আপলোড করুন'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePickNewImage}
                  className="sr-only"
                  disabled={uploadingNew}
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--theme-text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newActive}
                  onChange={(e) => setNewActive(e.target.checked)}
                  className="w-4 h-4 accent-[var(--theme-btn-primary)]"
                />
                <span>কাস্টমার সাইটে দেখান</span>
              </label>
            </div>

            <p className="text-[11px] text-[var(--theme-text-secondary)]">
              যেকোনো একটি ভাষার নাম না দেওয়া থাকলে অন্য ভাষার নাম দেখানো হবে। ছবি স্বয়ংক্রিয়ভাবে কম্প্রেস হয়ে Firebase Spark Free Plan-এর সীমার ভেতর সংরক্ষিত হয়।
            </p>
          </div>

          {/* Live Exact-Proportion Card Preview */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-[var(--theme-text-secondary)] text-center">
              কার্ড প্রিভিউ
            </span>
            <div className="relative overflow-hidden rounded-2xl w-full h-[112px] bg-[var(--theme-btn-primary)] border border-[var(--theme-border)] shadow-xs mx-auto max-w-[160px]">
              {newImageDataUrl ? (
                <img
                  src={newImageDataUrl}
                  alt="Preview"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-[var(--theme-sidebar-text-muted)] text-[11px] gap-1 px-2 text-center">
                  <ImagePlus className="w-5 h-5" />
                  <span>ছবি আপলোড করুন</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 px-2 pb-2 flex items-end justify-center text-center">
                <span
                  data-no-translate="true"
                  className="text-xs font-bold text-white leading-tight truncate drop-shadow"
                >
                  {getCategoryDisplayName(
                    {
                      nameBn: newNameBn || (newNameEn ? '' : 'নতুন ক্যাটাগরি'),
                      nameEn: newNameEn || (newNameBn ? '' : 'New Category'),
                    },
                    previewLang
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={savingNew || uploadingNew}
            className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{savingNew ? 'সংরক্ষণ হচ্ছে...' : 'ক্যাটাগরি যোগ করুন'}</span>
          </button>
        </div>
      </form>

      {/* Existing Categories List */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[var(--theme-heading)]">বিদ্যমান ক্যাটাগরি তালিকা ও ক্রম</h4>
          <span className="text-[11px] text-[var(--theme-text-secondary)]">উপর/নিচ তীর দিয়ে Slider-এর অবস্থান বদলান</span>
        </div>

        <div className="space-y-2.5">
          {displayList.map((cat, idx) => {
            const isEditing = editingId === cat.id;
            const isBusy = busyId === cat.id;
            const isConfirmingDelete = confirmDeleteId === cat.id;

            return (
              <div
                key={cat.id}
                className={`rounded-2xl border p-3 transition ${
                  cat.active === false
                    ? 'bg-[var(--theme-bg)] border-[var(--theme-border-strong)] opacity-80'
                    : 'bg-[var(--theme-bg)] border-[var(--theme-border)]'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-3 items-center">
                      <div className="relative overflow-hidden rounded-xl h-[86px] w-full sm:w-[120px] bg-[var(--theme-btn-primary)] border border-[var(--theme-border)]">
                        <img
                          src={resolveCategoryImageSrc(editImageDataUrl)}
                          alt="Edit preview"
                          onError={(e) => {
                            if (!e.currentTarget.dataset.fallbackApplied) {
                              e.currentTarget.dataset.fallbackApplied = '1';
                              e.currentTarget.src = BUILTIN_CATEGORY_IMAGES['builtin:shoes'];
                            }
                          }}
                          className="absolute inset-0 w-full h-full object-cover object-center"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />
                        <span
                          data-no-translate="true"
                          className="absolute inset-x-1 bottom-1.5 text-center text-[11px] font-bold text-white truncate"
                        >
                          {getCategoryDisplayName({ nameBn: editNameBn, nameEn: editNameEn }, previewLang)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                            বাংলা নাম
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={editNameBn}
                            onChange={(e) => setEditNameBn(e.target.value)}
                            className="w-full min-h-[38px] rounded-lg border border-[var(--theme-border-strong)] px-2.5 text-xs bg-[var(--theme-input-bg)]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                            ইংরেজি নাম
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={editNameEn}
                            onChange={(e) => setEditNameEn(e.target.value)}
                            className="w-full min-h-[38px] rounded-lg border border-[var(--theme-border-strong)] px-2.5 text-xs bg-[var(--theme-input-bg)]"
                          />
                        </div>
                        <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                          <label className="min-h-[34px] px-3 rounded-lg border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--theme-bg-soft)]">
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>{uploadingEdit ? 'প্রসেস হচ্ছে...' : 'ছবি পরিবর্তন করুন'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handlePickEditImage}
                              className="sr-only"
                              disabled={uploadingEdit}
                            />
                          </label>
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--theme-text-primary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editActive}
                              onChange={(e) => setEditActive(e.target.checked)}
                              className="w-3.5 h-3.5 accent-[var(--theme-btn-primary)]"
                            />
                            <span>সক্রিয়</span>
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border-strong)] bg-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>বাতিল</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(cat.id)}
                        disabled={savingEdit || uploadingEdit}
                        className="min-h-[36px] px-4 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{savingEdit ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                    {/* Thumbnail Preview */}
                    <div className="relative overflow-hidden rounded-xl w-[84px] h-[64px] shrink-0 bg-[var(--theme-btn-primary)] border border-[var(--theme-border)]">
                      <img
                        src={resolveCategoryImageSrc(cat.imageDataUrl)}
                        alt={cat.nameEn || cat.nameBn}
                        onError={(e) => {
                          if (!e.currentTarget.dataset.fallbackApplied) {
                            e.currentTarget.dataset.fallbackApplied = '1';
                            e.currentTarget.src = BUILTIN_CATEGORY_IMAGES['builtin:shoes'];
                          }
                        }}
                        className="w-full h-full object-cover object-center"
                      />
                    </div>

                    {/* Names & Status */}
                    <div className="flex-1 min-w-[140px]">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span data-no-translate="true" className="text-sm font-bold text-[var(--theme-heading)]">
                          {cat.nameBn || '—'}
                        </span>
                        <span className="text-xs text-[var(--theme-text-secondary)]">/</span>
                        <span data-no-translate="true" className="text-xs font-semibold text-[var(--theme-heading)]">
                          {cat.nameEn || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 flex-wrap text-[10px] font-bold">
                        <span className="text-[var(--theme-text-secondary)] font-mono-num">#{idx + 1}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            cat.active === false
                              ? 'bg-slate-200 text-slate-700'
                              : 'bg-[var(--theme-accent-soft)] text-[var(--theme-heading)]'
                          }`}
                        >
                          {cat.active === false ? 'লুকানো' : 'সক্রিয়'}
                        </span>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        disabled={idx === 0 || isBusy}
                        onClick={() => handleMove(idx, -1)}
                        aria-label="উপরে নিন"
                        title="উপরে নিন"
                        className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-text-primary)] flex items-center justify-center hover:bg-[var(--theme-bg-soft)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === displayList.length - 1 || isBusy}
                        onClick={() => handleMove(idx, 1)}
                        aria-label="নিচে নিন"
                        title="নিচে নিন"
                        className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-text-primary)] flex items-center justify-center hover:bg-[var(--theme-bg-soft)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(cat)}
                        aria-label={cat.active === false ? 'দেখান' : 'লুকান'}
                        title={cat.active === false ? 'দেখান' : 'লুকান'}
                        className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-text-primary)] flex items-center justify-center hover:bg-[var(--theme-bg-soft)] disabled:opacity-40 cursor-pointer"
                      >
                        {cat.active === false ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEdit(cat)}
                        aria-label="সম্পাদনা করুন"
                        title="সম্পাদনা করুন"
                        className="w-8 h-8 rounded-lg border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] flex items-center justify-center hover:bg-[var(--theme-bg-soft)] disabled:opacity-40 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConfirmDelete(cat.id)}
                            className="h-8 px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 cursor-pointer"
                          >
                            মুছুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[11px] font-semibold cursor-pointer"
                          >
                            না
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(cat.id)}
                          aria-label="মুছে ফেলুন"
                          title="মুছে ফেলুন"
                          className="w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
