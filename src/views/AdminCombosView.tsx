import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  ImagePlus,
  Layers,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createComboOffer,
  deleteComboOffer,
  toggleComboOfferActive,
  updateComboOffer,
} from '../firebase/comboStore';
import type { ComboCategorySlot, ComboOffer, Product, UserRoleProfile } from '../types/business';
import {
  compressComboCoverImage,
  formatComboValidityBn,
  getComboDateStatus,
  sortComboCategories,
} from '../utils/combos';
import { formatBDT } from '../utils/money';
import { generateId } from '../utils/security';

interface AdminCombosViewProps {
  comboOffers: ComboOffer[];
  comboOffersError?: string;
  products: Product[];
  actor: UserRoleProfile;
}

const DATE_STATUS_BADGE: Record<
  'active' | 'inactive' | 'scheduled' | 'expired',
  { label: string; className: string }
> = {
  active: { label: 'সক্রিয় (Active)', className: 'bg-[#278A57]/15 text-[#D6B36A] border-[#278A57]/45' },
  inactive: { label: 'বন্ধ (Inactive)', className: 'bg-[#222222] text-[#D6CFC2] border-[#4A3A24]' },
  scheduled: { label: 'আসন্ন (Scheduled)', className: 'bg-[#D6B36A]/12 text-[#E8CC8A] border-[#D6B36A]/40' },
  expired: { label: 'মেয়াদোত্তীর্ণ (Expired)', className: 'bg-[#D64545]/15 text-[#FCA5A5] border-[#D64545]/45' },
};

function makeEmptySlot(sortOrder: number): ComboCategorySlot {
  return {
    id: `slot_${generateId()}`,
    name: '',
    productIds: [],
    selectCount: 1,
    required: true,
    sortOrder,
  };
}

export const AdminCombosView: React.FC<AdminCombosViewProps> = ({
  comboOffers,
  comboOffersError = '',
  products,
  actor,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [editingComboId, setEditingComboId] = useState<string | null>(null);

  // Combo form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverImageDataUrl, setCoverImageDataUrl] = useState('');
  const [fixedPrice, setFixedPrice] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [active, setActive] = useState(true);
  const [categories, setCategories] = useState<ComboCategorySlot[]>([makeEmptySlot(0)]);

  // Product picker state per category slot
  const [openPickerSlotId, setOpenPickerSlotId] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');

  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  const filteredPickerProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [activeProducts, pickerSearch]);

  const stats = useMemo(() => {
    let activeLive = 0;
    let inactiveOrOther = 0;
    for (const c of comboOffers) {
      if (getComboDateStatus(c) === 'active') activeLive += 1;
      else inactiveOrOther += 1;
    }
    return { total: comboOffers.length, activeLive, inactiveOrOther };
  }, [comboOffers]);

  const flashSuccess = (msg: string) => {
    setErrorMsg('');
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg(''), 4000);
  };

  const resetForm = () => {
    setEditingComboId(null);
    setName('');
    setDescription('');
    setCoverImageDataUrl('');
    setFixedPrice('');
    setStartDate('');
    setEndDate('');
    setActive(true);
    setCategories([makeEmptySlot(0)]);
    setOpenPickerSlotId(null);
    setPickerSearch('');
    setErrorMsg('');
  };

  const openCreateForm = () => {
    resetForm();
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (combo: ComboOffer) => {
    setEditingComboId(combo.id);
    setName(combo.name);
    setDescription(combo.description || '');
    setCoverImageDataUrl(combo.coverImageDataUrl || '');
    setFixedPrice(String(combo.fixedPrice));
    setStartDate(combo.startDate || '');
    setEndDate(combo.endDate || '');
    setActive(combo.active !== false);
    setCategories(
      combo.categories.length > 0
        ? sortComboCategories(combo.categories).map((s, idx) => ({
            ...s,
            productIds: [...s.productIds],
            sortOrder: idx,
          }))
        : [makeEmptySlot(0)]
    );
    setOpenPickerSlotId(null);
    setPickerSearch('');
    setErrorMsg('');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setUploadingCover(true);
    try {
      const compressed = await compressComboCoverImage(file);
      setCoverImageDataUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'কভার ছবি আপলোড করা যায়নি।');
    } finally {
      setUploadingCover(false);
    }
  };

  const addCategorySlot = () => {
    setCategories((prev) => [...prev, makeEmptySlot(prev.length)]);
  };

  const removeCategorySlot = (slotId: string) => {
    setCategories((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((c) => c.id !== slotId).map((c, idx) => ({ ...c, sortOrder: idx }));
    });
    if (openPickerSlotId === slotId) setOpenPickerSlotId(null);
  };

  const moveCategorySlot = (index: number, delta: -1 | 1) => {
    setCategories((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((c, idx) => ({ ...c, sortOrder: idx }));
    });
  };

  const updateSlotField = <K extends keyof ComboCategorySlot>(
    slotId: string,
    key: K,
    value: ComboCategorySlot[K]
  ) => {
    setCategories((prev) =>
      prev.map((c) => (c.id === slotId ? { ...c, [key]: value } : c))
    );
  };

  const toggleProductInSlot = (slotId: string, productId: string) => {
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id !== slotId) return c;
        const exists = c.productIds.includes(productId);
        const nextIds = exists
          ? c.productIds.filter((id) => id !== productId)
          : c.productIds.length < 50
            ? [...c.productIds, productId]
            : c.productIds;
        return { ...c, productIds: nextIds };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const parsedPrice = Number(fixedPrice);
    if (!name.trim()) {
      setErrorMsg('অনুগ্রহ করে কম্বোর নাম লিখুন।');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setErrorMsg('অনুগ্রহ করে সঠিক Fixed Combo Price লিখুন।');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setErrorMsg('শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না।');
      return;
    }

    for (let i = 0; i < categories.length; i += 1) {
      const slot = categories[i];
      if (!slot.name.trim()) {
        setErrorMsg(`${i + 1} নং ক্যাটাগরির নাম লিখুন।`);
        return;
      }
      if (slot.productIds.length === 0) {
        setErrorMsg(`"${slot.name}" ক্যাটাগরিতে অন্তত একটি প্রোডাক্ট যুক্ত করুন।`);
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        coverImageDataUrl,
        fixedPrice: parsedPrice,
        startDate,
        endDate,
        active,
        categories: categories.map((c, idx) => ({ ...c, sortOrder: idx })),
      };
      if (editingComboId) {
        await updateComboOffer(editingComboId, payload, actor);
        flashSuccess('কম্বো অফার সফলভাবে আপডেট হয়েছে।');
      } else {
        await createComboOffer(payload, actor, comboOffers.length);
        flashSuccess('নতুন কম্বো অফার সফলভাবে তৈরি হয়েছে।');
      }
      resetForm();
      setFormOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'কম্বো সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (combo: ComboOffer) => {
    setBusyId(combo.id);
    setErrorMsg('');
    try {
      await toggleComboOfferActive(combo.id, !combo.active, actor);
      flashSuccess(
        !combo.active
          ? 'কম্বো অফারটি চালু করা হয়েছে — কাস্টমারদের দেখানো হবে।'
          : 'কম্বো অফারটি বন্ধ করা হয়েছে।'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setErrorMsg('');
    try {
      await deleteComboOffer(id, actor);
      setConfirmDeleteId(null);
      if (editingComboId === id) {
        resetForm();
        setFormOpen(false);
      }
      flashSuccess('কম্বো অফারটি মুছে ফেলা হয়েছে। (কোনো প্রোডাক্ট বা অর্ডার ডিলিট হয়নি।)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'কম্বো অফারটি মুছে ফেলা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#1C1812] text-[#E8CC8A] flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#F5F0E6]">
              Combo Offer Management
            </h2>
            <p className="text-xs sm:text-sm text-[#B9B3A7] mt-0.5">
              একাধিক ক্যাটাগরি ও কাস্টম প্রোডাক্ট সিলেকশনসহ Fixed Price কম্বো অফার তৈরি ও পরিচালনা করুন।
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => (formOpen ? (resetForm(), setFormOpen(false)) : openCreateForm())}
          className="min-h-[42px] px-4 rounded-xl bg-[#1C1812] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#241E14] transition cursor-pointer shrink-0"
        >
          {formOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4 text-[#E8CC8A]" />}
          <span>{formOpen ? 'ফর্ম বন্ধ করুন' : 'নতুন কম্বো তৈরি করুন'}</span>
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3.5">
          <p className="text-[11px] font-semibold text-[#B9B3A7]">মোট কম্বো</p>
          <p className="text-xl sm:text-2xl font-extrabold text-[#F5F0E6] font-mono-num mt-0.5">
            {stats.total}
          </p>
        </div>
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#4A3A24] p-3.5">
          <p className="text-[11px] font-semibold text-[#D6B36A]">চলমান (Active)</p>
          <p className="text-xl sm:text-2xl font-extrabold text-[#D6B36A] font-mono-num mt-0.5">
            {stats.activeLive}
          </p>
        </div>
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3.5">
          <p className="text-[11px] font-semibold text-[#B9B3A7]">বন্ধ / আসন্ন / মেয়াদোত্তীর্ণ</p>
          <p className="text-xl sm:text-2xl font-extrabold text-[#D6CFC2] font-mono-num mt-0.5">
            {stats.inactiveOrOther}
          </p>
        </div>
      </div>

      {/* Sync / Action Alerts */}
      {comboOffersError && (
        <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/55 px-4 py-3 text-xs font-semibold text-[#FCA5A5] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>কম্বো সিঙ্ক সমস্যা: {comboOffersError}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-4 py-2.5 text-xs font-semibold text-[#FCA5A5] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-[#278A57]/15 border border-[#278A57]/45 px-4 py-2.5 text-xs font-semibold text-[#68D391] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Create / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#1C1C1C] rounded-2xl border border-[#D6B36A]/30 shadow-sm p-4 sm:p-6 space-y-6"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#332A1D]">
            <h3 className="text-base font-bold text-[#F5F0E6] flex items-center gap-2">
              <Gift className="w-4 h-4 text-[#D6B36A]" />
              <span>{editingComboId ? 'কম্বো অফার সম্পাদনা করুন' : 'নতুন কম্বো অফার তৈরি করুন'}</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              className="text-xs font-semibold text-[#B9B3A7] hover:text-[#F5F0E6] cursor-pointer"
            >
              বাতিল
            </button>
          </div>

          {/* 1. Core Combo Info */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5 items-start">
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#D6CFC2] mb-1">
                    Combo Name (কম্বোর নাম) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="যেমন: ঈদ স্পেশাল ফুল কম্বো প্যাকেজ"
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#D6CFC2] mb-1">
                    Fixed Combo Price (নির্ধারিত মূল্য ৳) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={10000000}
                    step="1"
                    value={fixedPrice}
                    onChange={(e) => setFixedPrice(e.target.value)}
                    placeholder="যেমন: 1499"
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm font-mono-num font-bold text-[#D6B36A] focus:outline-none focus:border-[#D6B36A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#D6CFC2] mb-1">
                  Combo Description (বিবরণ)
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="কম্বোতে কী কী থাকছে, কেন এই অফারটি বিশেষ — বিস্তারিত লিখুন..."
                  className="w-full rounded-xl border border-[#4A3A24] p-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-[#D6CFC2] mb-1">
                    Start Date (শুরুর তারিখ)
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-xs font-mono-num focus:outline-none focus:border-[#D6B36A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#D6CFC2] mb-1">
                    End Date (শেষের তারিখ)
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-xs font-mono-num focus:outline-none focus:border-[#D6B36A]"
                  />
                </div>
                <label className="min-h-[42px] px-3 rounded-xl border border-[#332A1D] bg-[#111111] inline-flex items-center gap-2 text-xs font-bold text-[#F5F0E6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="w-4 h-4 accent-[#D6B36A]"
                  />
                  <span>{active ? 'Active (চালু)' : 'Inactive (বন্ধ)'}</span>
                </label>
              </div>
            </div>

            {/* Cover Image Upload */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-[#D6CFC2]">
                Combo Cover Image
              </span>
              <div className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-[#332A1D] bg-[#F4F9F6] flex items-center justify-center">
                {coverImageDataUrl ? (
                  <img
                    src={coverImageDataUrl}
                    alt="Combo cover preview"
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="text-center text-[#B9B3A7] p-3">
                    <ImagePlus className="w-7 h-7 mx-auto mb-1 text-[#D6B36A]/60" />
                    <span className="text-[11px] font-semibold">কভার ছবি আপলোড করুন</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <label className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#278A57]/15 border border-[#D6B36A]/25 text-[#D6B36A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#D8EDE1]">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{uploadingCover ? 'প্রসেস হচ্ছে...' : coverImageDataUrl ? 'পরিবর্তন' : 'ছবি বাছাই'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverUpload}
                    className="sr-only"
                    disabled={uploadingCover}
                  />
                </label>
                {coverImageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverImageDataUrl('')}
                    className="min-h-[38px] px-2.5 rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 text-[#F87171] text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2. Dynamic Product Category Selection Builder */}
          <div className="space-y-3 pt-4 border-t border-[#332A1D]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#F5F0E6] flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#D6B36A]" />
                  <span>Combo Product Categories (পণ্য সিলেকশন ক্যাটাগরি)</span>
                </h4>
                <p className="text-[11px] text-[#B9B3A7] mt-0.5">
                  উদাহরণ: Panjabi (১টি বাধ্যতামূলক), Pajama (১টি বাধ্যতামূলক), Shoes (১টি বাধ্যতামূলক), Watch (১টি ঐচ্ছিক)।
                </p>
              </div>
              <button
                type="button"
                onClick={addCategorySlot}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#1C1812] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#241E14] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#E8CC8A]" />
                <span>নতুন ক্যাটাগরি যুক্ত করুন</span>
              </button>
            </div>

            <div className="space-y-3">
              {categories.map((slot, idx) => {
                const isPickerOpen = openPickerSlotId === slot.id;
                return (
                  <div
                    key={slot.id}
                    className="rounded-2xl border border-[#332A1D] bg-[#181818] p-3.5 sm:p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-[#1C1812] text-white text-xs font-bold font-mono-num flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>

                      <input
                        type="text"
                        maxLength={80}
                        value={slot.name}
                        onChange={(e) => updateSlotField(slot.id, 'name', e.target.value)}
                        placeholder="ক্যাটাগরির নাম (যেমন: Panjabi, Shoes)"
                        className="flex-1 min-w-[160px] min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#D6B36A]"
                      />

                      <div className="flex items-center gap-1.5 bg-[#1C1C1C] border border-[#4A3A24] rounded-lg px-2.5 min-h-[38px]">
                        <span className="text-[11px] font-semibold text-[#B9B3A7] whitespace-nowrap">
                          নির্বাচন সংখ্যা:
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={slot.selectCount}
                          onChange={(e) =>
                            updateSlotField(
                              slot.id,
                              'selectCount',
                              Math.max(1, Math.min(10, Math.floor(Number(e.target.value) || 1)))
                            )
                          }
                          className="w-12 text-center text-xs font-bold font-mono-num focus:outline-none"
                        />
                      </div>

                      <label className="min-h-[38px] px-2.5 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] inline-flex items-center gap-1.5 text-[11px] font-bold text-[#F5F0E6] cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={slot.required}
                          onChange={(e) => updateSlotField(slot.id, 'required', e.target.checked)}
                          className="w-3.5 h-3.5 accent-[#D6B36A]"
                        />
                        <span>{slot.required ? 'বাধ্যতামূলক' : 'ঐচ্ছিক'}</span>
                      </label>

                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveCategorySlot(idx, -1)}
                          title="উপরে নিন"
                          className="w-8 h-8 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === categories.length - 1}
                          onClick={() => moveCategorySlot(idx, 1)}
                          title="নিচে নিন"
                          className="w-8 h-8 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        {categories.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCategorySlot(slot.id)}
                            title="ক্যাটাগরি মুছুন"
                            className="w-8 h-8 rounded-lg border border-[#D64545]/45 bg-[#D64545]/15 text-[#F87171] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Selected Product Chips */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#D6B36A]">
                          যুক্ত প্রোডাক্ট: {slot.productIds.length}টি
                          {slot.productIds.length < slot.selectCount && slot.productIds.length > 0 && (
                            <span className="text-[#E8CC8A] ml-2">
                              (সেভ করার সময় সর্বোচ্চ {slot.productIds.length}টি নির্বাচন সংখ্যা হিসেবে ধরা হবে)
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPickerSearch('');
                            setOpenPickerSlotId(isPickerOpen ? null : slot.id);
                          }}
                          className="min-h-[34px] px-3 rounded-lg border border-[#D6B36A]/30 bg-[#278A57]/15 text-[#D6B36A] text-[11px] font-bold inline-flex items-center gap-1.5 hover:bg-[#D8EDE1] cursor-pointer"
                        >
                          <Package className="w-3.5 h-3.5" />
                          <span>{isPickerOpen ? 'প্রোডাক্ট পিকার বন্ধ করুন' : 'প্রোডাক্ট যোগ/পরিবর্তন করুন'}</span>
                        </button>
                      </div>

                      {slot.productIds.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {slot.productIds.map((pid) => {
                            const prod = productsById.get(pid);
                            return (
                              <div
                                key={pid}
                                className="inline-flex items-center gap-2 rounded-lg bg-[#1C1C1C] border border-[#332A1D] px-2 py-1 text-[11px]"
                              >
                                {prod?.imageDataUrl && (
                                  <img
                                    src={prod.imageDataUrl}
                                    alt={prod.name}
                                    className="w-6 h-6 rounded object-cover shrink-0"
                                  />
                                )}
                                <span className="font-bold text-[#F5F0E6] max-w-[140px] truncate">
                                  {prod ? prod.name : 'অজানা পণ্য'}
                                </span>
                                {prod && (
                                  <span className="text-[10px] font-mono-num text-[#B9B3A7]">
                                    (স্টক: {prod.stockQuantity})
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleProductInSlot(slot.id, pid)}
                                  className="text-[#F87171] hover:text-[#FCA5A5] cursor-pointer"
                                  aria-label="বাদ দিন"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#E8CC8A] bg-[#D6B36A]/12 border border-[#D6B36A]/40 rounded-lg px-3 py-1.5">
                          এখনো কোনো প্রোডাক্ট যুক্ত করা হয়নি। উপরের বাটনে ক্লিক করে প্রোডাক্ট বাছাই করুন।
                        </p>
                      )}
                    </div>

                    {/* Inline Searchable Multi-Product Picker */}
                    {isPickerOpen && (
                      <div className="rounded-xl border border-[#D6B36A]/25 bg-[#1C1C1C] p-3 space-y-2.5">
                        <div className="relative">
                          <Search className="w-4 h-4 text-[#B9B3A7] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={pickerSearch}
                            onChange={(e) => setPickerSearch(e.target.value)}
                            placeholder="নাম, কোড (SKU) বা ক্যাটাগরি দিয়ে খুঁজুন..."
                            className="w-full min-h-[38px] rounded-lg border border-[#4A3A24] pl-9 pr-3 text-xs focus:outline-none focus:border-[#D6B36A]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[260px] overflow-y-auto pr-1">
                          {filteredPickerProducts.map((prod) => {
                            const checked = slot.productIds.includes(prod.id);
                            return (
                              <button
                                key={prod.id}
                                type="button"
                                onClick={() => toggleProductInSlot(slot.id, prod.id)}
                                className={`text-left rounded-xl border p-2 flex items-center gap-2.5 transition cursor-pointer ${
                                  checked
                                    ? 'border-[#D6B36A] bg-[#278A57]/15'
                                    : 'border-[#332A1D] bg-[#1C1C1C] hover:border-[#D6B36A]/50'
                                }`}
                              >
                                <div className="w-10 h-10 rounded-lg bg-[#181818] overflow-hidden shrink-0 border border-[#332A1D]">
                                  {prod.imageDataUrl && (
                                    <img
                                      src={prod.imageDataUrl}
                                      alt={prod.name}
                                      className="w-full h-full object-cover"
                                    />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[11px] font-bold text-[#F5F0E6] truncate">
                                    {prod.name}
                                  </p>
                                  <p className="text-[10px] text-[#B9B3A7] font-mono-num truncate">
                                    {prod.code} · স্টক: {prod.stockQuantity}
                                  </p>
                                </div>
                                <div
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-[#1C1812] border-[#D6B36A] text-white'
                                      : 'border-[#4A3A24] bg-[#1C1C1C]'
                                  }`}
                                >
                                  {checked && <Check className="w-3.5 h-3.5" />}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        {filteredPickerProducts.length === 0 && (
                          <p className="text-xs text-center text-[#B9B3A7] py-3">
                            কোনো সক্রিয় প্রোডাক্ট পাওয়া যায়নি।
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#332A1D]">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              className="min-h-[42px] px-4 rounded-xl border border-[#4A3A24] bg-[#1C1C1C] text-xs sm:text-sm font-semibold cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving || uploadingCover}
              className="min-h-[42px] px-6 rounded-xl bg-[#1C1812] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:bg-[#241E14] disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-4 h-4 text-[#E8CC8A]" />
              <span>
                {saving
                  ? 'সংরক্ষণ হচ্ছে...'
                  : editingComboId
                    ? 'পরিবর্তন সংরক্ষণ করুন'
                    : 'কম্বো অফার প্রকাশ করুন'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Existing Combo Offers List */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-[#F5F0E6]">
          তৈরি করা কম্বো অফার তালিকা ({comboOffers.length}টি)
        </h3>

        {comboOffers.length === 0 ? (
          <div className="bg-[#1C1C1C] rounded-2xl border border-dashed border-[#4A3A24] p-10 text-center space-y-2">
            <Gift className="w-10 h-10 text-[#D6B36A]/70 mx-auto" />
            <p className="text-sm font-bold text-[#F5F0E6]">এখনো কোনো কম্বো অফার তৈরি করা হয়নি</p>
            <p className="text-xs text-[#B9B3A7]">
              "নতুন কম্বো তৈরি করুন" বাটনে ক্লিক করে আপনার প্রথম কাস্টমাইজড কম্বো অফার তৈরি করুন।
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {comboOffers.map((combo) => {
              const statusKey = getComboDateStatus(combo);
              const badge = DATE_STATUS_BADGE[statusKey];
              const isBusy = busyId === combo.id;
              return (
                <div
                  key={combo.id}
                  className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] overflow-hidden flex flex-col shadow-xs"
                >
                  <div className="relative h-40 bg-[#1C1812] overflow-hidden">
                    {combo.coverImageDataUrl ? (
                      <img
                        src={combo.coverImageDataUrl}
                        alt={combo.name}
                        className="w-full h-full object-cover object-center"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#E8CC8A]/60">
                        <Gift className="w-12 h-12" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                    <span
                      className={`absolute top-2.5 left-2.5 text-[10px] font-bold px-2.5 py-1 rounded-full border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2 text-white">
                      <h4 className="text-sm sm:text-base font-bold truncate drop-shadow">
                        {combo.name}
                      </h4>
                      <span className="shrink-0 bg-[#D6B36A] text-[#111111] text-xs font-extrabold font-mono-num px-2.5 py-1 rounded-lg shadow">
                        {formatBDT(combo.fixedPrice)}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col gap-3">
                    {combo.description && (
                      <p className="text-xs text-[#B9B3A7] line-clamp-2">{combo.description}</p>
                    )}

                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#D6CFC2]">
                      <Calendar className="w-3.5 h-3.5 text-[#D6B36A] shrink-0" />
                      <span>{formatComboValidityBn(combo)}</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {combo.categories.map((cat) => (
                        <span
                          key={cat.id}
                          className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-[#F4F9F6] border border-[#4A3A24] text-[#D6B36A]"
                        >
                          {cat.name}: {cat.productIds.length}টি → {cat.selectCount}টি {cat.required ? '*' : '(ঐচ্ছিক)'}
                        </span>
                      ))}
                    </div>

                    <div className="mt-auto pt-3 border-t border-[#EEF2EF] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(combo)}
                        className="min-h-[36px] px-3 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#242424] disabled:opacity-50 cursor-pointer"
                      >
                        {combo.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{combo.active ? 'বন্ধ করুন' : 'চালু করুন'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditForm(combo)}
                          className="min-h-[36px] px-3 rounded-lg border border-[#D6B36A]/30 bg-[#278A57]/15 text-[#D6B36A] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#D8EDE1] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>সম্পাদনা</span>
                        </button>

                        {confirmDeleteId === combo.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(combo.id)}
                              className="min-h-[36px] px-2.5 rounded-lg bg-[#D64545] text-white text-xs font-bold cursor-pointer"
                            >
                              মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] text-xs font-semibold cursor-pointer"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(combo.id)}
                            className="w-9 h-9 rounded-lg border border-[#D64545]/45 bg-[#D64545]/15 text-[#F87171] flex items-center justify-center hover:bg-[#D64545]/25 cursor-pointer"
                            aria-label="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
