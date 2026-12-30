import React, { useState } from 'react';
import { Check, Edit3, Minus, Palette, Plus, Trash2, Upload, X } from 'lucide-react';
import { makeProductImageId } from '../firebase/productImagesStore';
import { formatBDT } from '../utils/money';
import { COLOR_SWATCH_PRESETS, normalizeHexColor } from '../utils/productPricing';
import { compressProductImage } from '../utils/security';

export interface EditableColorVariant {
  id: string;
  name: string;
  hex: string;
  extraPrice: number;
  stockQuantity: number;
  imageId?: string;
  imageDataUrl?: string;
  imageCreatedAt?: string;
}

interface ProductColorVariantManagerProps {
  colorVariants: EditableColorVariant[];
  onChange: (next: EditableColorVariant[], removedImageIds?: string[]) => void;
}

export const ProductColorVariantManager: React.FC<ProductColorVariantManagerProps> = ({
  colorVariants,
  onChange,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftHex, setDraftHex] = useState('#111827');
  const [draftExtra, setDraftExtra] = useState('0');
  const [draftStock, setDraftStock] = useState('0');
  const [draftImageUrl, setDraftImageUrl] = useState('');
  const [draftImageId, setDraftImageId] = useState('');
  const [formError, setFormError] = useState('');
  const [uploading, setUploading] = useState(false);

  const resetDraft = () => {
    setEditingId(null);
    setDraftName('');
    setDraftHex('#111827');
    setDraftExtra('0');
    setDraftStock('0');
    setDraftImageUrl('');
    setDraftImageId('');
    setFormError('');
  };

  const handleUploadColorImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    targetVariantId?: string
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');
    setUploading(true);
    try {
      const dataUrl = await compressProductImage(file);
      if (targetVariantId) {
        const target = colorVariants.find((c) => c.id === targetVariantId);
        const removed = target?.imageId ? [target.imageId] : undefined;
        const newImgId = makeProductImageId('clr');
        const next = colorVariants.map((c) =>
          c.id === targetVariantId
            ? {
                ...c,
                imageId: newImgId,
                imageDataUrl: dataUrl,
                imageCreatedAt: new Date().toISOString(),
              }
            : c
        );
        onChange(next, removed);
      } else {
        setDraftImageUrl(dataUrl);
        if (!draftImageId) {
          setDraftImageId(makeProductImageId('clr'));
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'রঙের ছবি আপলোড করা যায়নি।');
    } finally {
      setUploading(false);
    }
  };

  const handleAddOrUpdate = () => {
    const cleanName = draftName.trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!cleanName) {
      setFormError('কালারের নাম লিখুন (যেমন: Black, Maroon)।');
      return;
    }
    const duplicate = colorVariants.find(
      (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase() && c.id !== editingId
    );
    if (duplicate) {
      setFormError(`"${cleanName}" কালারটি ইতিমধ্যেই যুক্ত আছে।`);
      return;
    }
    if (!editingId && colorVariants.length >= 30) {
      setFormError('সর্বোচ্চ ৩০টি কালার ভ্যারিয়েন্ট যুক্ত করা যাবে।');
      return;
    }

    const extraPrice = Math.max(0, Number(draftExtra) || 0);
    const stockQuantity = Math.max(0, Math.floor(Number(draftStock) || 0));
    const hex = normalizeHexColor(draftHex, '#111827');

    if (editingId) {
      const prev = colorVariants.find((c) => c.id === editingId);
      const removed =
        prev?.imageId && prev.imageId !== draftImageId ? [prev.imageId] : undefined;
      const next = colorVariants.map((c) =>
        c.id === editingId
          ? {
              ...c,
              name: cleanName,
              hex,
              extraPrice,
              stockQuantity,
              imageId: draftImageUrl ? draftImageId || makeProductImageId('clr') : undefined,
              imageDataUrl: draftImageUrl || undefined,
              imageCreatedAt: draftImageUrl
                ? c.imageCreatedAt || new Date().toISOString()
                : undefined,
            }
          : c
      );
      onChange(next, removed);
    } else {
      const newId = `clr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const entry: EditableColorVariant = {
        id: newId,
        name: cleanName,
        hex,
        extraPrice,
        stockQuantity,
        imageId: draftImageUrl ? draftImageId || makeProductImageId('clr') : undefined,
        imageDataUrl: draftImageUrl || undefined,
        imageCreatedAt: draftImageUrl ? new Date().toISOString() : undefined,
      };
      onChange([...colorVariants, entry]);
    }
    resetDraft();
  };

  const handleStartEdit = (c: EditableColorVariant) => {
    setEditingId(c.id);
    setDraftName(c.name);
    setDraftHex(c.hex);
    setDraftExtra(String(c.extraPrice ?? 0));
    setDraftStock(String(c.stockQuantity ?? 0));
    setDraftImageUrl(c.imageDataUrl ?? '');
    setDraftImageId(c.imageId ?? '');
    setFormError('');
  };

  const handleDelete = (target: EditableColorVariant) => {
    const next = colorVariants.filter((c) => c.id !== target.id);
    onChange(next, target.imageId ? [target.imageId] : undefined);
    if (editingId === target.id) resetDraft();
  };

  const handleInlineStock = (targetId: string, nextStockRaw: number) => {
    const stockQuantity = Math.max(0, Math.floor(Number.isFinite(nextStockRaw) ? nextStockRaw : 0));
    onChange(colorVariants.map((c) => (c.id === targetId ? { ...c, stockQuantity } : c)));
  };

  const handleInlineExtra = (targetId: string, nextExtraRaw: number) => {
    const extraPrice = Math.max(0, Number.isFinite(nextExtraRaw) ? nextExtraRaw : 0);
    onChange(colorVariants.map((c) => (c.id === targetId ? { ...c, extraPrice } : c)));
  };

  const handleRemoveVariantImage = (target: EditableColorVariant) => {
    const next = colorVariants.map((c) =>
      c.id === target.id
        ? { ...c, imageId: undefined, imageDataUrl: undefined, imageCreatedAt: undefined }
        : c
    );
    onChange(next, target.imageId ? [target.imageId] : undefined);
  };

  const totalColorStock = colorVariants.reduce(
    (sum, c) => sum + Math.max(0, Math.floor(Number(c.stockQuantity) || 0)),
    0
  );

  return (
    <div className="rounded-2xl border border-[#DCE5DF] bg-[#F7F9F8] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-[#0D3B26]" />
            <span>কালার ভ্যারিয়েন্ট ({colorVariants.length})</span>
          </h4>
          <p className="text-[11px] text-[#52665C] mt-0.5">
            প্রতিটি কালারের নাম, Swatch, Extra Price (৳), আলাদা ছবি এবং Stock Quantity যুক্ত করুন।
          </p>
        </div>
        {colorVariants.length > 0 && (
          <span className="text-xs font-bold text-[#0D3B26] tabular-nums">
            মোট কালার স্টক: {totalColorStock}টি
          </span>
        )}
      </div>

      {/* Add / Edit Color Form */}
      <div className="rounded-xl bg-white border border-[#E2E8E4] p-3.5 space-y-3">
        {/* Preset Swatches */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {COLOR_SWATCH_PRESETS.map((preset) => {
            const active =
              draftName.trim().toLowerCase() === preset.name.toLowerCase() ||
              draftHex.toUpperCase() === preset.hex.toUpperCase();
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setDraftName(preset.name);
                  setDraftHex(preset.hex);
                  setFormError('');
                }}
                title={`${preset.name} (${preset.hex})`}
                className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition ${
                  active
                    ? 'border-[#0D3B26] bg-[#ECFDF5] text-[#0D3B26]'
                    : 'border-[#DCE5DF] bg-white text-[#475569] hover:border-[#0D3B26]/40'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                  style={{ backgroundColor: preset.hex }}
                />
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-[#52665C]">কালারের নাম *</label>
            <input
              type="text"
              placeholder="যেমন: Maroon, Navy Blue"
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                if (formError) setFormError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddOrUpdate();
                }
              }}
              className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] px-3 text-xs font-medium"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-[#52665C]">Swatch রঙ</label>
            <label className="flex items-center gap-2 min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-2 cursor-pointer">
              <input
                type="color"
                value={normalizeHexColor(draftHex, '#111827')}
                onChange={(e) => setDraftHex(e.target.value)}
                className="w-6 h-6 rounded border-0 cursor-pointer bg-transparent p-0"
              />
              <span className="font-mono-num text-[10.5px] font-bold text-[#475569] uppercase truncate">
                {normalizeHexColor(draftHex, '#111827')}
              </span>
            </label>
          </div>

          <div className="sm:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-[#52665C]">Extra Price (৳)</label>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="0"
              value={draftExtra}
              onChange={(e) => setDraftExtra(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] px-3 text-xs font-bold tabular-nums"
            />
          </div>

          <div className="sm:col-span-3 space-y-1">
            <label className="block text-[11px] font-semibold text-[#52665C]">স্টক সংখ্যা</label>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="0"
              value={draftStock}
              onChange={(e) => setDraftStock(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] px-3 text-xs font-bold tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-2">
            {draftImageUrl ? (
              <div className="relative w-11 h-11 rounded-lg border border-[#DCE5DF] overflow-hidden shrink-0">
                <img src={draftImageUrl} alt="Color preview" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setDraftImageUrl('');
                    setDraftImageId('');
                  }}
                  aria-label="ছবি সরান"
                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded bg-black/70 text-white flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : null}
            <label className="min-h-[38px] px-3 rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] hover:bg-[#EDF2EE] text-xs font-semibold text-[#0F1F17] inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#0D3B26]" />
              <span>{uploading ? 'আপলোড হচ্ছে...' : draftImageUrl ? 'ছবি বদলান' : 'কালারের ছবি দিন'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleUploadColorImage(e)}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetDraft}
                className="min-h-[38px] px-3 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#475569] hover:bg-[#F7F9F8]"
              >
                বাতিল
              </button>
            )}
            <button
              type="button"
              onClick={handleAddOrUpdate}
              disabled={uploading}
              className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#145335] disabled:opacity-50"
            >
              {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{editingId ? 'আপডেট করুন' : 'কালার যোগ করুন'}</span>
            </button>
          </div>
        </div>

        {formError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-semibold text-rose-800">
            {formError}
          </div>
        )}
      </div>

      {/* Existing Color Variant Cards */}
      {colorVariants.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {colorVariants.map((c) => {
            const isOut = c.stockQuantity <= 0;
            return (
              <div
                key={c.id}
                className={`rounded-xl bg-white border p-3 flex gap-3 items-start ${
                  editingId === c.id ? 'border-[#0D3B26] ring-2 ring-[#0D3B26]/15' : 'border-[#E2E8E4]'
                }`}
              >
                <div className="relative w-14 h-14 rounded-lg border border-[#DCE5DF] bg-[#F4F6F5] overflow-hidden shrink-0 flex items-center justify-center">
                  {c.imageDataUrl ? (
                    <>
                      <img src={c.imageDataUrl} alt={c.name} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => handleRemoveVariantImage(c)}
                        aria-label={`${c.name} ছবি মুছুন`}
                        className="absolute top-0.5 right-0.5 w-5 h-5 rounded bg-black/70 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <label
                      title={`${c.name} এর ছবি যোগ করুন`}
                      className="w-full h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:bg-[#ECF1EE] text-[#64748B]"
                    >
                      <span
                        className="w-5 h-5 rounded-full border border-black/15"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span className="text-[9px] font-bold">ছবি</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadColorImage(e, c.id)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span className="text-xs font-bold text-[#0F1F17] truncate">{c.name}</span>
                      </div>
                      <div className="text-[11px] text-[#52665C] tabular-nums mt-0.5">
                        Extra: <strong className="text-[#0D3B26]">+{formatBDT(c.extraPrice)}</strong>
                        {isOut && <span className="text-rose-700 font-bold"> · স্টক শেষ</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(c)}
                        aria-label={`${c.name} এডিট`}
                        className="w-7 h-7 rounded-lg border border-[#DCE5DF] text-[#0F1F17] flex items-center justify-center hover:bg-[#F7F9F8]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        aria-label={`${c.name} ডিলিট`}
                        className="w-7 h-7 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#52665C]">
                      <span>+৳</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={c.extraPrice}
                        onChange={(e) => handleInlineExtra(c.id, Number(e.target.value))}
                        className="w-16 h-7 rounded-lg border border-[#CBD5E1] px-1.5 text-[11px] font-bold tabular-nums text-[#0F1F17]"
                      />
                    </label>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleInlineStock(c.id, c.stockQuantity - 1)}
                        disabled={c.stockQuantity <= 0}
                        className="w-7 h-7 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center hover:bg-[#F7F9F8] disabled:opacity-40"
                        aria-label="স্টক কমান"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={c.stockQuantity}
                        onChange={(e) =>
                          handleInlineStock(c.id, parseInt(e.target.value, 10) || 0)
                        }
                        className={`w-12 h-7 rounded-lg border text-center text-xs font-bold tabular-nums ${
                          isOut
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-[#CBD5E1] bg-white text-[#0D3B26]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleInlineStock(c.id, c.stockQuantity + 1)}
                        className="w-7 h-7 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center hover:bg-[#F7F9F8]"
                        aria-label="স্টক বাড়ান"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
