import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Eye,
  FileText,
  Image as ImageIcon,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  deletePurchaseDocument,
  fetchPurchaseDocumentBlob,
  subscribePurchaseDocumentsForPurchase,
  updatePurchaseDocumentMeta,
  uploadPurchaseDocument,
} from '../firebase/purchaseStore';
import type {
  PurchaseDocumentMeta,
  PurchaseDocumentType,
  PurchaseEntry,
  UserRoleProfile,
} from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import {
  formatFileSize,
  PURCHASE_DOC_TYPE_LIST,
  PURCHASE_DOC_TYPE_META,
} from '../utils/purchases';

interface PurchaseDocumentsModalProps {
  purchase: PurchaseEntry | null; // null when viewing Orphaned / Saved Documents mode
  orphanedDocs?: PurchaseDocumentMeta[];
  actor: UserRoleProfile;
  onClose: () => void;
  onNotify?: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const PurchaseDocumentsModal: React.FC<PurchaseDocumentsModalProps> = ({
  purchase,
  orphanedDocs = [],
  actor,
  onClose,
  onNotify,
}) => {
  const isOrphanMode = !purchase;
  const [docs, setDocs] = useState<PurchaseDocumentMeta[]>(isOrphanMode ? orphanedDocs : []);
  const [loadingList, setLoadingList] = useState(!isOrphanMode);

  // Upload state
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [uploadType, setUploadType] = useState<PurchaseDocumentType>('cash_memo');
  const [uploadNumber, setUploadNumber] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<PurchaseDocumentType>('cash_memo');
  const [editNumber, setEditNumber] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirm state
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<PurchaseDocumentMeta | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Private In-App Viewer state (temporary Blob URL, NEVER public!)
  const [viewerDoc, setViewerDoc] = useState<PurchaseDocumentMeta | null>(null);
  const [viewerBlobUrl, setViewerBlobUrl] = useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState('');
  const [zoom, setZoom] = useState(1);

  // Sync list
  useEffect(() => {
    if (isOrphanMode) {
      setDocs(orphanedDocs);
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    const unsub = subscribePurchaseDocumentsForPurchase(
      purchase.id,
      (list) => {
        setDocs(list);
        setLoadingList(false);
      },
      () => {
        setLoadingList(false);
      }
    );
    return () => unsub();
  }, [isOrphanMode, purchase, orphanedDocs]);

  // Revoke any temporary in-memory Blob URL when viewer closes or unmounts
  useEffect(() => {
    return () => {
      if (viewerBlobUrl) {
        URL.revokeObjectURL(viewerBlobUrl);
      }
    };
  }, [viewerBlobUrl]);

  const closeViewer = () => {
    if (viewerBlobUrl) {
      URL.revokeObjectURL(viewerBlobUrl);
    }
    setViewerBlobUrl(null);
    setViewerDoc(null);
    setViewerError('');
    setZoom(1);
  };

  const openViewer = async (docMeta: PurchaseDocumentMeta) => {
    if (viewerBlobUrl) {
      URL.revokeObjectURL(viewerBlobUrl);
      setViewerBlobUrl(null);
    }
    setViewerDoc(docMeta);
    setViewerLoading(true);
    setViewerError('');
    setZoom(1);
    try {
      const blob = await fetchPurchaseDocumentBlob(docMeta);
      const tempUrl = URL.createObjectURL(blob);
      setViewerBlobUrl(tempUrl);
    } catch (err) {
      setViewerError(err instanceof Error ? err.message : 'ডকুমেন্ট লোড করা যায়নি।');
    } finally {
      setViewerLoading(false);
    }
  };

  const handleDownload = async (docMeta: PurchaseDocumentMeta) => {
    try {
      let tempUrl = viewerDoc?.id === docMeta.id ? viewerBlobUrl : null;
      let shouldRevoke = false;
      if (!tempUrl) {
        const blob = await fetchPurchaseDocumentBlob(docMeta);
        tempUrl = URL.createObjectURL(blob);
        shouldRevoke = true;
      }
      const ext = docMeta.mimeType === 'application/pdf' ? '.pdf' : '.jpg';
      const safeName = (docMeta.name || 'document').replace(/[\\/:*?"<>|]/g, '_');
      const finalFileName = safeName.toLowerCase().endsWith(ext) ? safeName : `${safeName}${ext}`;
      const a = document.createElement('a');
      a.href = tempUrl;
      a.download = finalFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (shouldRevoke) {
        window.setTimeout(() => URL.revokeObjectURL(tempUrl!), 1500);
      }
      onNotify?.('ডকুমেন্ট ডাউনলোড শুরু হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ডাউনলোড করা যায়নি।', 'error');
    }
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFile(file);
    setUploadError('');
    if (!uploadName.trim()) {
      const stripped = file.name.replace(/\.[^/.]+$/, '');
      setUploadName(stripped.slice(0, 120));
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchase) return;
    if (!uploadFile) {
      setUploadError('দয়া করে একটি ছবি বা PDF ফাইল নির্বাচন করুন।');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      await uploadPurchaseDocument({
        purchaseId: purchase.id,
        file: uploadFile,
        name: uploadName.trim() || uploadFile.name,
        docType: uploadType,
        docNumber: uploadNumber.trim(),
        actor,
      });
      setUploadFile(null);
      setUploadName('');
      setUploadNumber('');
      setUploadType('cash_memo');
      setShowUploadForm(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify?.('ডকুমেন্ট নিরাপদভাবে সংরক্ষিত হয়েছে।', 'success');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'ডকুমেন্ট আপলোড করা যায়নি।');
    } finally {
      setUploading(false);
    }
  };

  const startEdit = (meta: PurchaseDocumentMeta) => {
    setEditingId(meta.id);
    setEditName(meta.name);
    setEditType(meta.docType);
    setEditNumber(meta.docNumber || '');
  };

  const handleSaveEdit = async (meta: PurchaseDocumentMeta) => {
    if (!editName.trim()) return;
    setSavingEdit(true);
    try {
      await updatePurchaseDocumentMeta({
        documentMeta: meta,
        name: editName,
        docType: editType,
        docNumber: editNumber,
        actor,
      });
      setEditingId(null);
      onNotify?.('ডকুমেন্টের তথ্য আপডেট হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'আপডেট করা যায়নি।', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteDoc) return;
    setDeleting(true);
    try {
      if (viewerDoc?.id === confirmDeleteDoc.id) closeViewer();
      await deletePurchaseDocument({ documentMeta: confirmDeleteDoc, actor });
      setConfirmDeleteDoc(null);
      onNotify?.('ডকুমেন্টটি মুছে ফেলা হয়েছে। মূল ক্রয়ের হিসাব অক্ষুণ্ণ রয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ডকুমেন্ট মুছে ফেলা যায়নি।', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl bg-white border border-[#E2E8E4] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-[#0D3B26] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#E5C158] font-bold">
              <Lock className="w-3.5 h-3.5" />
              <span>ব্যক্তিগত ডকুমেন্ট ভল্ট (শুধুমাত্র অ্যাডমিন)</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold truncate mt-0.5">
              {isOrphanMode ? 'সংরক্ষিত পুরোনো ডকুমেন্টসমূহ' : `${purchase.productName} — ডকুমেন্ট`}
            </h2>
            <p className="text-[11px] text-[#B8D4C5] truncate">
              {isOrphanMode
                ? 'মূল ক্রয় এন্ট্রি মুছে ফেলার পর নিরাপদে সংরক্ষিত রাখা ডকুমেন্ট'
                : `${purchase.purchaseDate} · ${purchase.categoryName} · ${purchase.supplierName}${purchase.memoNumber ? ` · মেমো: ${purchase.memoNumber}` : ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              closeViewer();
              onClose();
            }}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Privacy / Spark Info Banner */}
          <div className="rounded-xl bg-[#F7F9F8] border border-[#E2E8E4] px-3.5 py-2.5 text-[11px] text-[#52665C] flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#0D3B26] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              এই ডকুমেন্টগুলোর কোনো পাবলিক URL নেই। শুধুমাত্র অনুমোদিত মালিক (Owner) অ্যাকাউন্ট থেকে এনক্রিপ্টেড Firestore সংযোগের মাধ্যমে দেখা ও ডাউনলোড করা যাবে। ছবি স্বয়ংক্রিয়ভাবে কম্প্রেস হয় এবং PDF সর্বোচ্চ ২ MB পর্যন্ত সংরক্ষণ করা যায় (Firebase Spark Free Plan নিরাপদ)।
            </p>
          </div>

          {/* Upload Toggle */}
          {!isOrphanMode && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#0F1F17]">
                সংযুক্ত ডকুমেন্ট তালিকা ({docs.length}টি)
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowUploadForm((prev) => !prev);
                  setUploadError('');
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0A2F1E] transition"
              >
                {showUploadForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{showUploadForm ? 'ফর্ম বন্ধ করুন' : 'নতুন ডকুমেন্ট যুক্ত করুন'}</span>
              </button>
            </div>
          )}

          {/* Upload Form */}
          {!isOrphanMode && showUploadForm && (
            <form
              onSubmit={handleUploadSubmit}
              className="rounded-2xl border border-[#0D3B26]/20 bg-[#F4F8F6] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">
                    ডকুমেন্টের ধরন
                  </label>
                  <select
                    value={uploadType}
                    onChange={(e) => setUploadType(e.target.value as PurchaseDocumentType)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F1F17]"
                  >
                    {PURCHASE_DOC_TYPE_LIST.map((t) => (
                      <option key={t} value={t}>
                        {PURCHASE_DOC_TYPE_META[t].labelBn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">
                    ডকুমেন্ট / রেফারেন্স নম্বর (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={uploadNumber}
                    onChange={(e) => setUploadNumber(e.target.value)}
                    placeholder="যেমন: MEMO-2045 / CN-9876"
                    maxLength={100}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs text-[#0F1F17]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">
                  ডকুমেন্টের নাম
                </label>
                <input
                  type="text"
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  placeholder="যেমন: আজকের জুতার ক্যাশ মেমো"
                  maxLength={160}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs text-[#0F1F17]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">
                  ফাইল নির্বাচন করুন (ছবি JPG/PNG/WebP বা PDF সর্বোচ্চ ২ MB)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handlePickFile}
                  className="block w-full text-xs text-[#52665C] file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-[#0D3B26] file:text-white file:text-xs file:font-bold hover:file:bg-[#0A2F1E]"
                />
                {uploadFile && (
                  <p className="text-[11px] text-[#0D3B26] font-medium mt-1">
                    নির্বাচিত: {uploadFile.name} ({formatFileSize(uploadFile.size)})
                  </p>
                )}
              </div>

              {uploadError && (
                <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {uploadError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUploadForm(false)}
                  className="min-h-[38px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-xs font-bold text-[#52665C]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={uploading || !uploadFile}
                  className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'সংরক্ষণ হচ্ছে...' : 'নিরাপদে আপলোড করুন'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Document Metadata List (NEVER renders raw image thumbnails inline) */}
          {loadingList ? (
            <div className="py-10 text-center text-xs text-[#52665C]">ডকুমেন্ট তালিকা লোড হচ্ছে...</div>
          ) : docs.length === 0 ? (
            <div className="py-10 text-center rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F7F9F8] space-y-2">
              <FileText className="w-8 h-8 text-[#94A3B8] mx-auto" />
              <p className="text-xs font-bold text-[#52665C]">এখনও কোনো ডকুমেন্ট সংযুক্ত করা হয়নি</p>
              {!isOrphanMode && (
                <p className="text-[11px] text-[#7B8F85]">
                  ক্যাশ মেমো, চালান বা কুরিয়ার বুকিং স্লিপ সংরক্ষণ করতে উপরের “নতুন ডকুমেন্ট যুক্ত করুন” বাটনে ক্লিক করুন।
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {docs.map((meta) => {
                const typeMeta = PURCHASE_DOC_TYPE_META[meta.docType] ?? PURCHASE_DOC_TYPE_META.other;
                const isPdf = meta.mimeType === 'application/pdf';
                const isEditing = editingId === meta.id;

                return (
                  <div
                    key={meta.id}
                    className="rounded-2xl border border-[#E2E8E4] bg-white p-3.5 space-y-2.5 hover:border-[#0D3B26]/30 transition"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="ডকুমেন্টের নাম"
                            maxLength={160}
                            className="min-h-[38px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
                          />
                          <input
                            type="text"
                            value={editNumber}
                            onChange={(e) => setEditNumber(e.target.value)}
                            placeholder="ডকুমেন্ট / রেফারেন্স নম্বর"
                            maxLength={100}
                            className="min-h-[38px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            value={editType}
                            onChange={(e) => setEditType(e.target.value as PurchaseDocumentType)}
                            className="min-h-[36px] px-2.5 rounded-xl border border-[#CBD5E1] text-xs bg-white"
                          >
                            {PURCHASE_DOC_TYPE_LIST.map((t) => (
                              <option key={t} value={t}>
                                {PURCHASE_DOC_TYPE_META[t].labelBn}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] text-[11px] font-bold text-[#52665C]"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit || !editName.trim()}
                              onClick={() => handleSaveEdit(meta)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#0D3B26] text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>সংরক্ষণ</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isPdf ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-[#0D3B26]'
                            }`}
                          >
                            {isPdf ? <FileText className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#0F1F17] truncate">
                              {meta.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${typeMeta.badgeClass}`}
                              >
                                {typeMeta.labelBn}
                              </span>
                              {meta.docNumber && (
                                <span className="text-[11px] font-mono-num text-[#0F1F17] bg-[#F1F5F9] px-2 py-0.5 rounded-md">
                                  নং: {meta.docNumber}
                                </span>
                              )}
                              <span className="text-[10px] text-[#52665C]">
                                {isPdf ? 'PDF' : 'ছবি'} · {formatFileSize(meta.fileSizeBytes)}
                              </span>
                            </div>
                            <p className="text-[10px] text-[#7B8F85] mt-1">
                              আপলোড: {formatBanglaTimestamp(meta.uploadedAt)}
                              {meta.parentPurchaseSummary ? ` · পূর্বের ক্রয়: ${meta.parentPurchaseSummary}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openViewer(meta)}
                            className="min-h-[34px] px-2.5 rounded-lg bg-[#0D3B26] text-white text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#0A2F1E]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>দেখুন</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(meta)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#F7F9F8]"
                            title="ডাউনলোড করুন"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(meta)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#F7F9F8]"
                            title="নাম বা নম্বর পরিবর্তন করুন"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDoc(meta)}
                            className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-rose-100"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Private Document Viewer Overlay (In-memory Blob URL only!) */}
      {viewerDoc && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black/90 text-white">
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#082819] border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold truncate">{viewerDoc.name}</p>
              <p className="text-[10px] text-[#B8D4C5] truncate">
                {PURCHASE_DOC_TYPE_META[viewerDoc.docType]?.labelBn}
                {viewerDoc.docNumber ? ` · নং: ${viewerDoc.docNumber}` : ''}
                {` · ${formatFileSize(viewerDoc.fileSizeBytes)}`}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {viewerDoc.mimeType !== 'application/pdf' && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                    title="ছোট করুন"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-mono-num min-w-[40px] text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))))}
                    className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                    title="বড় করুন"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="min-h-[36px] min-w-[36px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                    title="রিসেট"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => handleDownload(viewerDoc)}
                className="min-h-[36px] px-3 rounded-lg bg-[#C9A227] text-[#082819] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ডাউনলোড</span>
              </button>
              <button
                type="button"
                onClick={closeViewer}
                className="min-h-[36px] min-w-[36px] rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                aria-label="ভিউয়ার বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto flex items-center justify-center p-4">
            {viewerLoading ? (
              <p className="text-xs text-[#B8D4C5]">নিরাপদভাবে ডকুমেন্ট লোড হচ্ছে...</p>
            ) : viewerError ? (
              <div className="rounded-xl bg-rose-950 border border-rose-700 px-5 py-4 text-xs text-rose-100 text-center max-w-sm space-y-2">
                <p className="font-bold">{viewerError}</p>
                <button
                  type="button"
                  onClick={() => handleDownload(viewerDoc)}
                  className="px-3 py-1.5 rounded-lg bg-white text-rose-900 font-bold"
                >
                  ডাউনলোড চেষ্টা করুন
                </button>
              </div>
            ) : viewerBlobUrl ? (
              viewerDoc.mimeType === 'application/pdf' ? (
                <div className="w-full h-full flex flex-col items-center gap-2">
                  <object
                    data={viewerBlobUrl}
                    type="application/pdf"
                    className="w-full flex-1 rounded-xl bg-white min-h-[70dvh]"
                  >
                    <iframe
                      src={viewerBlobUrl}
                      title={viewerDoc.name}
                      className="w-full h-full min-h-[70dvh] rounded-xl bg-white"
                    />
                  </object>
                  <p className="text-[11px] text-[#B8D4C5] text-center">
                    মোবাইল ব্রাউজারে PDF প্রিভিউ দেখা না গেলে উপরের <strong>ডাউনলোড</strong> বাটনটি ব্যবহার করুন।
                  </p>
                </div>
              ) : (
                <div className="overflow-auto max-w-full max-h-full flex items-center justify-center">
                  <img
                    src={viewerBlobUrl}
                    alt={viewerDoc.name}
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                    className="max-w-full max-h-[82dvh] object-contain rounded-lg transition-transform duration-150 shadow-2xl"
                  />
                </div>
              )
            ) : null}
          </div>
        </div>
      )}

      {/* Delete Document Confirmation (Preserves Purchase Record!) */}
      {confirmDeleteDoc && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-3 shadow-2xl border border-[#E2E8E4]">
            <h3 className="text-sm font-bold text-[#0F1F17]">ডকুমেন্টটি মুছে ফেলবেন?</h3>
            <p className="text-xs text-[#52665C] leading-relaxed">
              <strong>“{confirmDeleteDoc.name}”</strong> স্থায়ীভাবে মুছে যাবে। তবে মূল মাল ক্রয়ের আর্থিক হিসাব কোনোভাবেই মুছে যাবে না বা পরিবর্তিত হবে না।
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[#CBD5E1] text-xs font-bold text-[#52665C]"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
              >
                {deleting ? 'মুছছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
