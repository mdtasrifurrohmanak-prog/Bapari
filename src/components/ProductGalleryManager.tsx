import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Images,
  Star,
  Trash2,
} from 'lucide-react';
import { makeProductImageId } from '../firebase/productImagesStore';
import { compressProductImage } from '../utils/security';

export interface EditableGalleryImage {
  id: string;
  imageDataUrl: string;
  label: string;
  isMain: boolean;
  createdAt?: string;
}

const ANGLE_LABEL_SUGGESTIONS = ['সামনে', 'পেছনে', 'হাতা', 'কলার', 'ডিজাইন', 'সাইড'];

interface ProductGalleryManagerProps {
  images: EditableGalleryImage[];
  maxImages?: number;
  loading?: boolean;
  onChange: (nextImages: EditableGalleryImage[], removedIds?: string[]) => void;
  onMainImageSelected?: (imageDataUrl: string) => void;
}

export const ProductGalleryManager: React.FC<ProductGalleryManagerProps> = ({
  images,
  maxImages = 12,
  loading = false,
  onChange,
  onMainImageSelected,
}) => {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remaining = Math.max(0, maxImages - images.length);
    if (remaining === 0) {
      setUploadError(`সর্বোচ্চ ${maxImages}টি ছবি আপলোড করা যাবে।`);
      return;
    }

    setUploadError('');
    setUploading(true);
    try {
      const slice = fileList.slice(0, remaining);
      const added: EditableGalleryImage[] = [];
      for (const file of slice) {
        const dataUrl = await compressProductImage(file);
        added.push({
          id: makeProductImageId('gal'),
          imageDataUrl: dataUrl,
          label: '',
          isMain: images.length === 0 && added.length === 0,
          createdAt: new Date().toISOString(),
        });
      }
      const next = [...images, ...added];
      if (!next.some((item) => item.isMain) && next.length > 0) {
        next[0] = { ...next[0], isMain: true };
      }
      onChange(next);
      const main = next.find((item) => item.isMain);
      if (images.length === 0 && main && onMainImageSelected) {
        onMainImageSelected(main.imageDataUrl);
      }
      if (fileList.length > remaining) {
        setUploadError(`সর্বোচ্চ সীমা ${maxImages}টি হওয়ায় প্রথম ${remaining}টি ছবি যুক্ত হয়েছে।`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'ছবি আপলোড করতে সমস্যা হয়েছে।');
    } finally {
      setUploading(false);
    }
  };

  const handleSetMain = (targetId: string) => {
    const next = images.map((img) => ({ ...img, isMain: img.id === targetId }));
    onChange(next);
    const chosen = next.find((img) => img.id === targetId);
    if (chosen && onMainImageSelected) {
      onMainImageSelected(chosen.imageDataUrl);
    }
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= images.length) return;
    const copy = [...images];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    onChange(copy);
  };

  const handleRemove = (targetId: string) => {
    const remaining = images.filter((img) => img.id !== targetId);
    const hadMain = images.find((img) => img.id === targetId)?.isMain;
    if (hadMain && remaining.length > 0) {
      remaining[0] = { ...remaining[0], isMain: true };
      if (onMainImageSelected) {
        onMainImageSelected(remaining[0].imageDataUrl);
      }
    } else if (remaining.length === 0 && onMainImageSelected) {
      onMainImageSelected('');
    }
    onChange(remaining, [targetId]);
  };

  const handleLabelChange = (targetId: string, label: string) => {
    const next = images.map((img) =>
      img.id === targetId ? { ...img, label: label.slice(0, 40) } : img
    );
    onChange(next);
  };

  return (
    <div className="space-y-3 border-t border-[#E2E8E4] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F1F17]">
            <Images className="w-3.5 h-3.5 text-[#0D3B26]" />
            <span>একাধিক প্রোডাক্ট ছবি (Gallery: {images.length}/{maxImages})</span>
          </div>
          <p className="text-[11px] text-[#52665C] mt-0.5">
            সামনে, পেছনে, হাতা, কলার বা ডিজাইনের একাধিক ছবি দিন। একটি Main Image নির্বাচন করুন — সব ছবি একই প্রোডাক্টের অধীনে থাকবে।
          </p>
        </div>

        <label
          className={`min-h-[38px] px-3.5 rounded-xl bg-white border border-[#0D3B26] text-[#0D3B26] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#0D3B26]/5 transition shrink-0 whitespace-nowrap ${
            uploading || images.length >= maxImages ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>{uploading ? 'আপলোড হচ্ছে...' : 'একাধিক ছবি যোগ করুন'}</span>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handleUploadFiles}
            className="hidden"
          />
        </label>
      </div>

      {uploadError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-semibold text-rose-800">
          {uploadError}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-36 rounded-xl bg-[#ECEFEA] animate-pulse border border-[#DCE5DF]"
            />
          ))}
        </div>
      ) : images.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white px-4 py-5 text-center text-xs text-[#52665C]">
          এখনো অতিরিক্ত গ্যালারি ছবি যোগ করা হয়নি। উপরের বাটনে ক্লিক করে একসঙ্গে একাধিক ছবি আপলোড করতে পারেন।
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {images.map((img, idx) => (
            <div
              key={img.id}
              className={`rounded-xl bg-white border overflow-hidden flex flex-col transition ${
                img.isMain
                  ? 'border-[#0D3B26] ring-2 ring-[#0D3B26]/15'
                  : 'border-[#DCE5DF]'
              }`}
            >
              <div className="relative aspect-square bg-[#F4F6F5] overflow-hidden">
                <img
                  src={img.imageDataUrl}
                  alt={img.label || `ছবি ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-bold tabular-nums">
                  {img.isMain ? 'Main' : `#${idx + 1}`}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemove(img.id)}
                  aria-label="ছবি মুছুন"
                  title="ছবি মুছুন"
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-white/95 text-rose-600 border border-rose-200 flex items-center justify-center hover:bg-rose-50 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-2 space-y-1.5">
                <input
                  type="text"
                  list={`angle-labels-${img.id}`}
                  placeholder="লেবেল (যেমন: সামনে)"
                  value={img.label}
                  onChange={(e) => handleLabelChange(img.id, e.target.value)}
                  className="w-full h-8 rounded-lg border border-[#DCE5DF] px-2 text-[11px] text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                />
                <datalist id={`angle-labels-${img.id}`}>
                  {ANGLE_LABEL_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>

                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => handleSetMain(img.id)}
                    disabled={img.isMain}
                    className={`flex-1 h-7 px-2 rounded-lg text-[10.5px] font-bold inline-flex items-center justify-center gap-1 transition whitespace-nowrap ${
                      img.isMain
                        ? 'bg-[#0D3B26] text-white'
                        : 'bg-[#F1F5F3] text-[#0D3B26] hover:bg-[#0D3B26]/10'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${img.isMain ? 'fill-[#F2D779] text-[#F2D779]' : ''}`} />
                    <span>{img.isMain ? 'Main ছবি' : 'Main করুন'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    aria-label="বামে নিন"
                    title="ক্রম আগে নিন"
                    className="w-7 h-7 rounded-lg border border-[#DCE5DF] bg-white text-[#0F1F17] flex items-center justify-center hover:bg-[#F7F9F8] disabled:opacity-35 shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === images.length - 1}
                    aria-label="ডানে নিন"
                    title="ক্রম পরে নিন"
                    className="w-7 h-7 rounded-lg border border-[#DCE5DF] bg-white text-[#0F1F17] flex items-center justify-center hover:bg-[#F7F9F8] disabled:opacity-35 shrink-0"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
