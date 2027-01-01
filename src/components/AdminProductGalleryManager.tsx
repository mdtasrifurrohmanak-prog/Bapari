import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Images,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  MAX_ADDITIONAL_PRODUCT_IMAGES,
  type GalleryDraftItem,
} from '../firebase/productGalleryStore';
import { compressProductImage, generateId } from '../utils/security';

interface AdminProductGalleryManagerProps {
  items: GalleryDraftItem[];
  loading: boolean;
  onChange: (next: GalleryDraftItem[]) => void;
}

/**
 * Manages up to 6 Additional Images SEPARATELY from the product's Main Image.
 * Adding, editing, deleting, or reordering here NEVER replaces or modifies Main Image.
 */
export const AdminProductGalleryManager: React.FC<AdminProductGalleryManagerProps> = ({
  items,
  loading,
  onChange,
}) => {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const remaining = Math.max(0, MAX_ADDITIONAL_PRODUCT_IMAGES - items.length);

  const handleMultiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setError('');
    const allowedCount = Math.max(0, MAX_ADDITIONAL_PRODUCT_IMAGES - items.length);
    if (allowedCount === 0) {
      setError(`সর্বোচ্চ ${MAX_ADDITIONAL_PRODUCT_IMAGES}টি অতিরিক্ত ছবি যুক্ত করা যাবে।`);
      return;
    }

    const toProcess = files.slice(0, allowedCount);
    setUploading(true);
    try {
      const added: GalleryDraftItem[] = [];
      for (const file of toProcess) {
        const compressed = await compressProductImage(file);
        added.push({
          clientKey: generateId(),
          imageDataUrl: compressed,
          sortOrder: items.length + added.length,
        });
      }
      if (files.length > allowedCount) {
        setError(
          `সর্বোচ্চ ${MAX_ADDITIONAL_PRODUCT_IMAGES}টি অতিরিক্ত ছবির সীমা থাকায় প্রথম ${allowedCount}টি যুক্ত হয়েছে।`
        );
      }
      onChange(
        [...items, ...added].map((it, idx) => ({ ...it, sortOrder: idx }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অতিরিক্ত ছবি আপলোড করা যায়নি।');
    } finally {
      setUploading(false);
    }
  };

  const handleReplace = async (
    clientKey: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setUploading(true);
    try {
      const compressed = await compressProductImage(file);
      onChange(
        items.map((it) =>
          it.clientKey === clientKey ? { ...it, imageDataUrl: compressed } : it
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি পরিবর্তন করা যায়নি।');
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = (clientKey: string) => {
    onChange(
      items
        .filter((it) => it.clientKey !== clientKey)
        .map((it, idx) => ({ ...it, sortOrder: idx }))
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy.map((it, idx) => ({ ...it, sortOrder: idx })));
  };

  return (
    <div className="pt-3 border-t border-[var(--theme-border)] space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Images className="w-4 h-4 text-[var(--theme-heading)]" />
          <span className="text-xs font-bold text-[var(--theme-heading)]">
            অতিরিক্ত গ্যালারি ছবি ({items.length}/{MAX_ADDITIONAL_PRODUCT_IMAGES})
          </span>
        </div>

        {remaining > 0 && (
          <label
            className={`min-h-[34px] px-3 rounded-xl border border-[var(--theme-btn-secondary)]/30 bg-white text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--theme-success-bg)] transition ${
              uploading ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>{uploading ? 'আপলোড হচ্ছে...' : 'আরও ছবি যোগ করুন'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              onChange={handleMultiUpload}
              className="hidden"
            />
          </label>
        )}
      </div>

      <p className="text-[11px] text-[var(--theme-text-secondary)] leading-snug">
        এই ছবিগুলো <strong>Main Image থেকে সম্পূর্ণ আলাদা</strong> সংরক্ষিত থাকে। পরিবর্তন, ডিলিট বা ক্রম বদলালেও Main Image কখনো বদলাবে না।
      </p>

      {error && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-[11px] text-[var(--theme-text-secondary)] py-2">অতিরিক্ত ছবি লোড হচ্ছে...</div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--theme-border-strong)] bg-white px-3 py-3 text-center text-[11px] text-[var(--theme-text-secondary)]">
          কোনো অতিরিক্ত ছবি নেই। সর্বোচ্চ {MAX_ADDITIONAL_PRODUCT_IMAGES}টি ছবি যোগ করতে পারেন (ঐচ্ছিক)।
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {items.map((item, idx) => (
            <div
              key={item.clientKey}
              className="group relative rounded-xl bg-white border border-[var(--theme-border)] overflow-hidden flex flex-col"
            >
              <div className="aspect-square bg-[var(--theme-bg)] relative overflow-hidden">
                <img
                  src={item.imageDataUrl}
                  alt={`অতিরিক্ত ছবি ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1 left-1 min-w-[18px] h-[18px] px-1 rounded-md bg-black/65 text-white text-[9.5px] font-bold flex items-center justify-center">
                  #{idx + 1}
                </span>
              </div>

              <div className="p-1 flex items-center justify-between gap-0.5 bg-[var(--theme-bg)] border-t border-[var(--theme-border)]">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  title="বামে নিন"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--theme-heading)] hover:bg-white disabled:opacity-30"
                >
                  <ArrowLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  title="ডানে নিন"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--theme-heading)] hover:bg-white disabled:opacity-30"
                >
                  <ArrowRight className="w-3 h-3" />
                </button>
                <label
                  title="ছবি পরিবর্তন করুন"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--theme-heading)] hover:bg-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleReplace(item.clientKey, e)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleRemove(item.clientKey)}
                  title="মুছে ফেলুন"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
