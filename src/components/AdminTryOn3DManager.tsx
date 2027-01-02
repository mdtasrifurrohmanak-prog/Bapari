import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Cloud,
  ExternalLink,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Product } from '../types/business';
import {
  DEFAULT_TRYON_3D_TRANSFORM,
  TRYON_3D_CATEGORIES,
  type TryOn3DAsset,
  type TryOn3DCategory,
  type TryOn3DCompatibilityReport,
  type TryOn3DTransform,
} from '../types/tryon3d';
import {
  deleteTryOn3DAsset,
  saveTryOn3DAsset,
  setDefaultTryOnAvatar,
  subscribeTryOn3DAssets,
} from '../firebase/tryon3dStore';
import {
  TRYON_MAX_CLOUD_BYTES,
  cloneTransform,
  formatFileSize,
  getTryOnCategoryLabelBn,
  isValidExternalModelUrl,
  validateModelFile,
} from '../utils/tryon3dAssets';
import { TryOn3DViewer } from './TryOn3DViewer';

interface AdminTryOn3DManagerProps {
  products: Product[];
  actorUid?: string;
}

interface RangeRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (val: number) => void;
}

const RangeRow: React.FC<RangeRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="font-medium text-[var(--theme-text-secondary)]">{label}</span>
      <span className="font-mono-num font-bold text-[var(--theme-heading)]">
        {value.toFixed(step < 0.1 ? 2 : 0)}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 accent-[var(--theme-btn-primary)]"
    />
  </div>
);

export const AdminTryOn3DManager: React.FC<AdminTryOn3DManagerProps> = ({
  products,
  actorUid = 'owner',
}) => {
  const [assets, setAssets] = useState<TryOn3DAsset[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<'all' | TryOn3DCategory>('all');
  const [editingAsset, setEditingAsset] = useState<TryOn3DAsset | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [category, setCategory] = useState<TryOn3DCategory>('panjabi');
  const [sourceMode, setSourceMode] = useState<'file' | 'url'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [colorTint, setColorTint] = useState('#1e3a8a');
  const [isDefaultAvatar, setIsDefaultAvatar] = useState(false);
  const [active, setActive] = useState(true);
  const [transform, setTransform] = useState<TryOn3DTransform>(() => cloneTransform());
  const [compatReport, setCompatReport] = useState<TryOn3DCompatibilityReport | null>(null);
  const [dragging, setDragging] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribeTryOn3DAssets(
      (list) => {
        setAssets(list);
        setLoadingList(false);
      },
      (err) => {
        setError(err);
        setLoadingList(false);
      }
    );
    return () => unsub();
  }, []);

  const filteredAssets = useMemo(() => {
    if (activeCategoryFilter === 'all') return assets;
    return assets.filter((a) => a.category === activeCategoryFilter);
  }, [assets, activeCategoryFilter]);

  const avatarCount = useMemo(
    () => assets.filter((a) => a.category === 'avatar').length,
    [assets]
  );

  const resetForm = (defaultCat: TryOn3DCategory = 'panjabi') => {
    setEditingAsset(null);
    setName('');
    setCategory(defaultCat);
    setSourceMode('file');
    setSelectedFile(null);
    setFileBuffer(null);
    setExternalUrl('');
    setLinkedProductId('');
    setColorTint('#1e3a8a');
    setIsDefaultAvatar(defaultCat === 'avatar' && avatarCount === 0);
    setActive(true);
    setTransform(cloneTransform(DEFAULT_TRYON_3D_TRANSFORM));
    setCompatReport(null);
    setError('');
  };

  const openAddForm = (cat?: TryOn3DCategory) => {
    const nextCat = cat ?? (activeCategoryFilter === 'all' ? 'panjabi' : activeCategoryFilter);
    resetForm(nextCat);
    setSuccessMsg('');
    setFormOpen(true);
  };

  const openEditForm = (asset: TryOn3DAsset) => {
    setEditingAsset(asset);
    setName(asset.name);
    setCategory(asset.category);
    setSourceMode(asset.storageMode === 'url' ? 'url' : 'file');
    setSelectedFile(null);
    setFileBuffer(null);
    setExternalUrl(asset.externalUrl ?? '');
    setLinkedProductId(asset.linkedProductId ?? '');
    setColorTint(asset.colorTint ?? '#1e3a8a');
    setIsDefaultAvatar(Boolean(asset.isDefaultAvatar));
    setActive(asset.active);
    setTransform(cloneTransform(asset.transform));
    setCompatReport(asset.compatibility ?? null);
    setError('');
    setSuccessMsg('');
    setFormOpen(true);
  };

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    const check = validateModelFile(file);
    if (!check.valid) {
      setError(check.error || 'অবৈধ 3D ফাইল।');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      setSelectedFile(file);
      setFileBuffer(buf);
      setSourceMode('file');
      setCompatReport(null);
      if (!name.trim()) {
        setName(file.name.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').slice(0, 80));
      }
    } catch {
      setError('ফাইলটি পড়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanName = name.trim();
    if (!cleanName) {
      setError('3D মডেলের একটি নাম দিন।');
      return;
    }

    if (!editingAsset) {
      if (sourceMode === 'file' && !selectedFile) {
        setError('একটি .GLB অথবা .GLTF ফাইল আপলোড করুন অথবা External URL নির্বাচন করুন।');
        return;
      }
      if (sourceMode === 'url' && !isValidExternalModelUrl(externalUrl)) {
        setError('একটি সঠিক HTTPS/HTTP GLB বা GLTF URL দিন।');
        return;
      }
    } else if (sourceMode === 'url' && externalUrl.trim() && !isValidExternalModelUrl(externalUrl)) {
      setError('External URL সঠিক নয় (https:// দিয়ে শুরু হতে হবে)।');
      return;
    }

    setSaving(true);
    try {
      const result = await saveTryOn3DAsset(
        {
          id: editingAsset?.id,
          name: cleanName,
          category,
          file: sourceMode === 'file' && selectedFile ? selectedFile : undefined,
          fileBuffer: sourceMode === 'file' && fileBuffer ? fileBuffer : undefined,
          externalUrl: sourceMode === 'url' ? externalUrl.trim() : undefined,
          linkedProductId: linkedProductId.trim() || undefined,
          colorTint: colorTint.trim() || undefined,
          isDefaultAvatar: category === 'avatar' ? isDefaultAvatar : false,
          transform,
          compatibility: compatReport ?? editingAsset?.compatibility,
          active,
          updatedByUid: actorUid || 'owner',
        },
        editingAsset ?? undefined,
        assets
      );
      setSuccessMsg(result.note);
      setFormOpen(false);
      resetForm(category);
    } catch {
      setError('3D অ্যাসেট সংরক্ষণ করা যায়নি। ইন্টারনেট ও Firebase পারমিশন চেক করুন।');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefaultAvatar = async (assetId: string) => {
    setBusyId(assetId);
    setError('');
    try {
      await setDefaultTryOnAvatar(assetId, assets, actorUid || 'owner');
      setSuccessMsg('ডিফল্ট 3D অ্যাভাটার সফলভাবে আপডেট হয়েছে!');
    } catch {
      setError('ডিফল্ট অ্যাভাটার পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (assetId: string) => {
    setBusyId(assetId);
    setError('');
    try {
      await deleteTryOn3DAsset(assetId);
      setDeleteConfirmId(null);
      setSuccessMsg('3D মডেল সফলভাবে মুছে ফেলা হয়েছে।');
      if (editingAsset?.id === assetId) {
        setFormOpen(false);
        resetForm();
      }
    } catch {
      setError('3D মডেল মুছে ফেলা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const updateVec = (
    group: 'position' | 'rotation' | 'scale',
    axis: 'x' | 'y' | 'z',
    val: number
  ) => {
    setTransform((prev) => ({
      ...prev,
      [group]: { ...prev[group], [axis]: val },
    }));
  };

  const renderStorageBadge = (asset: TryOn3DAsset) => {
    if (asset.storageMode === 'firestore_chunked') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
          <Cloud className="w-3 h-3" />
          ক্লাউড সিঙ্ক (Free)
        </span>
      );
    }
    if (asset.storageMode === 'url') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold">
          <ExternalLink className="w-3 h-3" />
          External URL
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
        <HardDrive className="w-3 h-3" />
        লোকাল ব্রাউজার ({formatFileSize(asset.fileSizeBytes)})
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Intro & Free Plan Note */}
      <div className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Box className="w-5 h-5 text-[var(--theme-heading)]" />
            <h3 className="text-base font-bold text-[var(--theme-heading)]">
              3D Virtual Try-On Asset Management
            </h3>
          </div>
          <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed max-w-2xl">
            এখান থেকে Avatar, Panjabi, Pajama, Shoes, Watch ও Glasses-এর জন্য <strong>.GLB / .GLTF</strong> 3D মডেল আপলোড, External URL যুক্ত, লাইভ প্রিভিউ এবং Position / Scale / Rotation / Fit অ্যালাইনমেন্ট করতে পারবেন। সব পরিবর্তন সরাসরি কাস্টমারের <strong>Combo → 3D ট্রাই-অন বিল্ডারে</strong> সিঙ্ক হবে (সম্পূর্ণ Firebase Spark Free Plan-এ)।
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAddForm()}
          className="self-start sm:self-center min-h-[42px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold hover:bg-[var(--theme-btn-primary-hover)] inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন 3D মডেল</span>
        </button>
      </div>

      {/* Feedback Messages */}
      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add / Edit + Live 3D Preview Editor */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border-strong)] p-4 sm:p-5 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-[var(--theme-border)] pb-3">
            <div>
              <h4 className="text-sm sm:text-base font-bold text-[var(--theme-heading)]">
                {editingAsset ? `এডিট করুন: ${editingAsset.name}` : 'নতুন 3D মডেল আপলোড করুন'}
              </h4>
              <p className="text-[11px] text-[var(--theme-text-secondary)]">
                বাম পাশে লাইভ 3D প্রিভিউ দেখে নিখুঁতভাবে Fit & Alignment সেট করুন
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="w-8 h-8 rounded-lg border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* LEFT: Live 3D Preview + Compatibility Alert */}
            <div className="lg:col-span-5 space-y-3">
              <TryOn3DViewer
                className="h-[340px] sm:h-[380px]"
                adminPreview={{
                  category,
                  asset: editingAsset && !fileBuffer && !externalUrl.trim() ? editingAsset : null,
                  fileBuffer,
                  externalUrl: sourceMode === 'url' ? externalUrl.trim() : undefined,
                  colorTint,
                  transform,
                  onCompatibilityReport: (report) => setCompatReport(report),
                }}
              >
                <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 shadow-xs">
                  লাইভ প্রিভিউ • ড্র্যাগ করে ৩৬০° ঘোরান
                </div>
              </TryOn3DViewer>

              {compatReport && (
                <div
                  className={`rounded-xl border p-3 text-[11px] leading-relaxed flex items-start gap-2 ${
                    compatReport.level === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : compatReport.level === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {compatReport.level === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-bold">
                      Rigging & Compatibility Check (
                      {compatReport.hasSkeleton
                        ? `${compatReport.boneCount} Bones`
                        : 'Static Mesh'}
                      , উচ্চতা {compatReport.modelHeight}u)
                    </div>
                    <p>{compatReport.message}</p>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: Model Source, Metadata & Transform Sliders */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    মডেলের নাম *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="যেমন: Royal Ivory Panjabi"
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-xs text-slate-900 focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    ক্যাটাগরি *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TryOn3DCategory)}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-xs text-slate-900"
                  >
                    {TRYON_3D_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.labelBn} ({c.labelEn})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* File Upload vs External URL */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSourceMode('file')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      sourceMode === 'file'
                        ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)]'
                        : 'bg-white text-[var(--theme-heading)] border-[var(--theme-border)]'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 inline mr-1" />
                    GLB / GLTF আপলোড
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode('url')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      sourceMode === 'url'
                        ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)]'
                        : 'bg-white text-[var(--theme-heading)] border-[var(--theme-border)]'
                    }`}
                  >
                    <ExternalLink className="w-3.5 h-3.5 inline mr-1" />
                    External HTTPS URL
                  </button>
                </div>

                {sourceMode === 'file' ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      void handleFilePicked(e.dataTransfer.files?.[0]);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition ${
                      dragging
                        ? 'border-[var(--theme-btn-secondary)] bg-amber-50/50'
                        : 'border-[var(--theme-border-strong)] bg-slate-50/60 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".glb,.gltf"
                      className="hidden"
                      onChange={(e) => {
                        void handleFilePicked(e.target.files?.[0]);
                        e.currentTarget.value = '';
                      }}
                    />
                    <Upload className="w-5 h-5 mx-auto text-[var(--theme-heading)]/70 mb-1" />
                    {selectedFile ? (
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-[var(--theme-heading)]">
                          {selectedFile.name} ({formatFileSize(selectedFile.size)})
                        </p>
                        <p className="text-[10.5px] text-[var(--theme-text-secondary)]">
                          {selectedFile.size <= TRYON_MAX_CLOUD_BYTES
                            ? '✓ ২.৪ MB-এর নিচে — সব ডিভাইসে ফ্রিতে Cloud Sync হবে!'
                            : '⚠ ২.৪ MB-এর বড় — শুধু এই ব্রাউজারে সেভ হবে। সব ডিভাইসের জন্য Compress বা External URL ব্যবহার করুন।'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-[var(--theme-heading)]">
                          {editingAsset
                            ? 'মডেল পরিবর্তন (Replace) করতে ক্লিক বা ড্র্যাগ করুন'
                            : '.GLB বা .GLTF ফাইল এখানে ড্র্যাগ করুন বা ক্লিক করুন'}
                        </p>
                        <p className="text-[10.5px] text-[var(--theme-text-secondary)]">
                          সর্বোচ্চ ২.৪ MB ফাইল সব ডিভাইসে ফ্রিতে Cloud Sync হয় (Spark Free Plan)
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <input
                      type="url"
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      placeholder="https://cdn.example.com/models/panjabi.glb"
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-xs text-slate-900"
                    />
                    <p className="text-[10.5px] text-[var(--theme-text-secondary)]">
                      বড় হাই-পলি মডেলের জন্য পাবলিক CORS-সক্ষম HTTPS GLB/GLTF লিংক দিন (সম্পূর্ণ ফ্রি ও সব ডিভাইসে লোড হবে)।
                    </p>
                  </div>
                )}
              </div>

              {/* Linked Store Product + Color Tint */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {category !== 'avatar' && (
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                      দোকানের পণ্যের সাথে লিংক (ঐচ্ছিক)
                    </label>
                    <select
                      value={linkedProductId}
                      onChange={(e) => setLinkedProductId(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-xs text-slate-900"
                    >
                      <option value="">-- কোনো পণ্য লিংক নয় --</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                      ডিফল্ট কালার টিন্ট
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={colorTint}
                        onChange={(e) => setColorTint(e.target.value)}
                        className="w-10 h-10 rounded-lg border border-[var(--theme-border)] cursor-pointer p-0.5 bg-white"
                      />
                      <input
                        type="text"
                        value={colorTint}
                        onChange={(e) => setColorTint(e.target.value)}
                        className="flex-1 min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-xs font-mono-num text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--theme-heading)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="w-4 h-4 accent-[var(--theme-btn-primary)]"
                  />
                  <span>Combo Builder-এ সক্রিয় রাখুন</span>
                </label>
                {category === 'avatar' && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--theme-heading)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isDefaultAvatar}
                      onChange={(e) => setIsDefaultAvatar(e.target.checked)}
                      className="w-4 h-4 accent-amber-600"
                    />
                    <span>Default Avatar হিসেবে সেট করুন</span>
                  </label>
                )}
              </div>

              {/* Transform / Fit & Alignment Controls */}
              <div className="rounded-xl border border-[var(--theme-border)] bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--theme-heading)]">
                    Position, Scale, Rotation & Fit Alignment
                  </span>
                  <button
                    type="button"
                    onClick={() => setTransform(cloneTransform(DEFAULT_TRYON_3D_TRANSFORM))}
                    className="text-[11px] font-bold text-[var(--theme-heading)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    রিসেট
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
                  <RangeRow
                    label="Uniform Scale"
                    value={transform.uniformScale}
                    min={0.1}
                    max={3.0}
                    step={0.02}
                    suffix="×"
                    onChange={(v) => setTransform((p) => ({ ...p, uniformScale: v }))}
                  />
                  <RangeRow
                    label="Fit Vertical Offset"
                    value={transform.fitOffset}
                    min={-0.6}
                    max={0.6}
                    step={0.01}
                    suffix="m"
                    onChange={(v) => setTransform((p) => ({ ...p, fitOffset: v }))}
                  />
                  <RangeRow
                    label="Position X"
                    value={transform.position.x}
                    min={-0.8}
                    max={0.8}
                    step={0.01}
                    suffix="m"
                    onChange={(v) => updateVec('position', 'x', v)}
                  />
                  <RangeRow
                    label="Position Y"
                    value={transform.position.y}
                    min={-0.8}
                    max={0.8}
                    step={0.01}
                    suffix="m"
                    onChange={(v) => updateVec('position', 'y', v)}
                  />
                  <RangeRow
                    label="Position Z"
                    value={transform.position.z}
                    min={-0.8}
                    max={0.8}
                    step={0.01}
                    suffix="m"
                    onChange={(v) => updateVec('position', 'z', v)}
                  />
                  <RangeRow
                    label="Rotation Y"
                    value={transform.rotation.y}
                    min={-180}
                    max={180}
                    step={1}
                    suffix="°"
                    onChange={(v) => updateVec('rotation', 'y', v)}
                  />
                  <RangeRow
                    label="Rotation X"
                    value={transform.rotation.x}
                    min={-180}
                    max={180}
                    step={1}
                    suffix="°"
                    onChange={(v) => updateVec('rotation', 'x', v)}
                  />
                  <RangeRow
                    label="Rotation Z"
                    value={transform.rotation.z}
                    min={-180}
                    max={180}
                    step={1}
                    suffix="°"
                    onChange={(v) => updateVec('rotation', 'z', v)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                  className="min-h-[40px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-white text-xs font-bold text-[var(--theme-heading)] cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingAsset ? 'আপডেট সংরক্ষণ করুন' : '3D মডেল সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Category Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveCategoryFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
            activeCategoryFilter === 'all'
              ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)]'
              : 'bg-[var(--theme-card)] text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]'
          }`}
        >
          সবগুলো ({assets.length})
        </button>
        {TRYON_3D_CATEGORIES.map((c) => {
          const count = assets.filter((a) => a.category === c.id).length;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveCategoryFilter(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                activeCategoryFilter === c.id
                  ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)]'
                  : 'bg-[var(--theme-card)] text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]'
              }`}
            >
              {c.labelBn} ({count})
            </button>
          );
        })}
      </div>

      {/* Assets List */}
      {loadingList ? (
        <div className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-8 text-center text-xs text-[var(--theme-text-secondary)]">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
          3D অ্যাসেট লোড হচ্ছে...
        </div>
      ) : filteredAssets.length === 0 ? (
        <div className="rounded-2xl bg-[var(--theme-card)] border border-dashed border-[var(--theme-border-strong)] p-8 text-center space-y-2">
          <Box className="w-9 h-9 mx-auto text-[var(--theme-heading)]/35" />
          <p className="text-sm font-bold text-[var(--theme-heading)]">
            কোনো কাস্টম 3D মডেল এখনো আপলোড করা হয়নি
          </p>
          <p className="text-xs text-[var(--theme-text-secondary)] max-w-md mx-auto">
            চিন্তার কিছু নেই! কাস্টমারের Combo পেজে আমাদের বিল্ট-ইন Stylized Male 3D Avatar ও ৫টি প্রিমিয়াম আইটেম (Panjabi, Pajama, Shoes, Watch, Glasses) এখন থেকেই চালু আছে। চাইলে যেকোনো সময় আপনার নিজস্ব .GLB/.GLTF মডেল যোগ করতে পারেন।
          </p>
          <button
            type="button"
            onClick={() => openAddForm()}
            className="mt-1 min-h-[38px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>প্রথম 3D মডেল যুক্ত করুন</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredAssets.map((asset) => {
            const linked = asset.linkedProductId
              ? products.find((p) => p.id === asset.linkedProductId)
              : undefined;
            return (
              <div
                key={asset.id}
                className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {getTryOnCategoryLabelBn(asset.category)}
                        </span>
                        {asset.isDefaultAvatar && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                            <Star className="w-3 h-3 fill-amber-600 text-amber-600" />
                            Default Avatar
                          </span>
                        )}
                        {!asset.active && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[10px] font-bold">
                            লুকানো
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-[var(--theme-heading)] mt-1 truncate">
                        {asset.name}
                      </h4>
                    </div>
                    {renderStorageBadge(asset)}
                  </div>

                  <div className="text-[11px] text-[var(--theme-text-secondary)] space-y-0.5">
                    <p className="truncate">ফাইল: {asset.fileName}</p>
                    {linked && (
                      <p className="truncate font-semibold text-[var(--theme-heading)]">
                        লিংকড পণ্য: {linked.name} ({linked.code})
                      </p>
                    )}
                    {asset.compatibility && (
                      <p
                        className={`text-[10.5px] font-medium ${
                          asset.compatibility.level === 'ok'
                            ? 'text-emerald-700'
                            : asset.compatibility.level === 'warning'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {asset.compatibility.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--theme-border)]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditForm(asset)}
                      className="min-h-[34px] px-3 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[11px] font-bold text-[var(--theme-heading)] hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>এডিট / Replace</span>
                    </button>
                    {asset.category === 'avatar' && !asset.isDefaultAvatar && (
                      <button
                        type="button"
                        disabled={busyId === asset.id}
                        onClick={() => void handleSetDefaultAvatar(asset.id)}
                        className="min-h-[34px] px-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Star className="w-3 h-3" />
                        <span>Default করুন</span>
                      </button>
                    )}
                  </div>

                  {deleteConfirmId === asset.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === asset.id}
                        onClick={() => void handleDelete(asset.id)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        নিশ্চিত মুছুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[var(--theme-border)] bg-white text-[11px] font-semibold cursor-pointer"
                      >
                        না
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(asset.id)}
                      className="min-h-[34px] px-2.5 rounded-lg text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>মুছুন</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
