import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deletePurchaseDocument,
  downloadPurchaseDocumentBlob,
  subscribePurchaseDocuments,
  uploadPurchaseDocument,
} from '../firebase/purchaseStore';
import type {
  PurchaseDocType,
  PurchaseDocumentMeta,
  PurchaseRecord,
  UserRoleProfile,
} from '../types/business';
import { formatBanglaDate, formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';
import {
  formatFileSize,
  PURCHASE_DOC_TYPE_META,
  PURCHASE_DOC_TYPES_LIST,
} from '../utils/purchases';

interface PurchaseDocumentsModalProps {
  purchase: PurchaseRecord | null;
  actor: UserRoleProfile;
  onClose: () => void;
}

export const PurchaseDocumentsModal: React.FC<PurchaseDocumentsModalProps> = ({
  purchase,
  actor,
  onClose,
}) => {
  const [docs, setDocs] = useState<PurchaseDocumentMeta[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docType, setDocType] = useState<PurchaseDocType>('cash_memo');
  const [uploading, setUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<PurchaseDocumentMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!purchase) {
      setDocs([]);
      return;
    }
    setLoadingDocs(true);
    setErrorMsg('');
    setSuccessMsg('');
    setConfirmDeleteId(null);
    const unsub = subscribePurchaseDocuments(
      purchase.id,
      (list) => {
        setDocs(list);
        setLoadingDocs(false);
      },
      (msg) => {
        setErrorMsg(msg || 'ডকুমেন্ট তালিকা লোড করা যায়নি।');
        setLoadingDocs(false);
      }
    );
    return () => unsub();
  }, [purchase]);

  // Revoke object URL whenever preview changes or modal unmounts
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!purchase) return null;

  const closePreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPreviewDoc(null);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    setErrorMsg('');
    setSuccessMsg('');
    setUploading(true);
    setUploadProgress(0);

    let uploadedCount = 0;
    const failedMessages: string[] = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setUploadStatusText(`আপলোড হচ্ছে (${i + 1}/${files.length}): ${file.name}`);
      try {
        await uploadPurchaseDocument({
          purchaseId: purchase.id,
          file,
          docType,
          actor,
          onProgress: (pct) => {
            const overall = Math.round(((i + pct / 100) / files.length) * 100);
            setUploadProgress(overall);
          },
        });
        uploadedCount += 1;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : `${file.name} আপলোড করা যায়নি।`;
        failedMessages.push(`${file.name}: ${msg.startsWith('{') ? 'আপলোড ব্যর্থ হয়েছে (অনুমতি বা ফাইল সাইজ পরীক্ষা করুন)।' : msg}`);
      }
    }

    setUploading(false);
    setUploadStatusText('');
    setUploadProgress(0);

    if (uploadedCount > 0) {
      setSuccessMsg(`${uploadedCount}টি ডকুমেন্ট সফলভাবে সংরক্ষণ করা হয়েছে।`);
    }
    if (failedMessages.length > 0) {
      setErrorMsg(failedMessages.join(' | '));
    }
  };

  const handlePreview = async (meta: PurchaseDocumentMeta) => {
    setErrorMsg('');
    setLoadingPreview(true);
    setBusyDocId(meta.id);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setPreviewDoc(meta);

    try {
      const blob = await downloadPurchaseDocumentBlob(purchase.id, meta);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    } catch (err) {
      setPreviewDoc(null);
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'ডকুমেন্ট প্রিভিউ লোড করা যায়নি।'
      );
    } finally {
      setLoadingPreview(false);
      setBusyDocId(null);
    }
  };

  const handleDownload = async (meta: PurchaseDocumentMeta) => {
    setErrorMsg('');
    setBusyDocId(meta.id);
    try {
      const blob = await downloadPurchaseDocumentBlob(purchase.id, meta);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = meta.fileName || 'document';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'ডকুমেন্ট ডাউনলোড করা যায়নি।'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDelete = async (meta: PurchaseDocumentMeta) => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyDocId(meta.id);
    try {
      await deletePurchaseDocument(purchase.id, meta.id);
      if (previewDoc?.id === meta.id) {
        closePreview();
      }
      setConfirmDeleteId(null);
      setSuccessMsg('ডকুমেন্টটি মুছে ফেলা হয়েছে।');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'ডকুমেন্ট মুছে ফেলা যায়নি।'
      );
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--theme-footer-bg)]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-[var(--theme-popup-bg)] rounded-3xl border border-[var(--theme-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[var(--theme-btn-primary)] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0 border-b border-[var(--theme-btn-secondary)]/30">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[var(--theme-on-dark-accent)] text-[11px] font-semibold tracking-wide">
              <Paperclip className="w-3.5 h-3.5" />
              <span>ক্যাশ মেমো ও পার্সেল ডকুমেন্ট</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold truncate mt-0.5">
              {purchase.supplierName}
            </h3>
            <p className="text-xs text-[var(--theme-border-strong)] mt-0.5">
              {formatBanglaDate(purchase.purchaseDate)} • {purchase.category} • মোট খরচ:{' '}
              <span className="font-mono-num font-bold text-[var(--theme-on-dark-accent)]">
                {formatBDT(purchase.totalCost)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[var(--theme-bg)]">
          {/* Upload Panel */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[var(--theme-heading)]">নতুন ডকুমেন্ট আপলোড</h4>
                <p className="text-xs text-[var(--theme-text-secondary)]">
                  একাধিক ছবি (JPEG, PNG, WebP) অথবা PDF (সর্বোচ্চ ৩ MB) আপলোড করা যাবে।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as PurchaseDocType)}
                  disabled={uploading}
                  className="min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-semibold text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
                >
                  {PURCHASE_DOC_TYPES_LIST.map((t) => (
                    <option key={t} value={t}>
                      {PURCHASE_DOC_TYPE_META[t].labelBn}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary)] disabled:opacity-60 text-[var(--theme-on-dark-accent)] text-xs font-bold inline-flex items-center gap-2 transition"
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>ফাইল নির্বাচন করুন</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleFilesSelected}
                  className="hidden"
                />
              </div>
            </div>

            {uploading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--theme-heading)] font-semibold">
                  <span className="truncate pr-2">{uploadStatusText}</span>
                  <span className="font-mono-num shrink-0">{uploadProgress}%</span>
                </div>
                <progress
                  value={uploadProgress}
                  max={100}
                  className="w-full h-2 rounded-full overflow-hidden accent-[var(--theme-btn-secondary)] bg-[var(--theme-border)]"
                />
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-medium">
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 font-medium">
                {successMsg}
              </div>
            )}
          </div>

          {/* Inline Preview Area (shown only after clicking Preview) */}
          {previewDoc && (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-btn-secondary)]/50 overflow-hidden shadow-sm">
              <div className="px-4 py-2.5 bg-[var(--theme-warning-bg)] border-b border-[var(--theme-btn-secondary)]/60 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--theme-heading)] truncate">
                    প্রিভিউ: {previewDoc.fileName}
                  </div>
                  <div className="text-[11px] text-[var(--theme-text-secondary)]">
                    {PURCHASE_DOC_TYPE_META[previewDoc.docType]?.labelBn} •{' '}
                    {formatFileSize(previewDoc.fileSize)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(previewDoc)}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ডাউনলোড</span>
                  </button>
                  <button
                    type="button"
                    onClick={closePreview}
                    className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--theme-border)] bg-white text-[var(--theme-text-secondary)] flex items-center justify-center hover:bg-slate-50"
                    aria-label="প্রিভিউ বন্ধ করুন"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-3 flex items-center justify-center bg-slate-50 min-h-[220px]">
                {loadingPreview ? (
                  <div className="flex flex-col items-center gap-2 text-[var(--theme-heading)] py-8">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span className="text-xs font-semibold">ডকুমেন্ট লোড হচ্ছে...</span>
                  </div>
                ) : previewUrl && previewDoc.mimeType.startsWith('image/') ? (
                  <img
                    src={previewUrl}
                    alt={previewDoc.fileName}
                    className="max-h-[420px] w-auto rounded-lg border border-[var(--theme-border)] object-contain bg-white"
                  />
                ) : previewUrl && previewDoc.mimeType === 'application/pdf' ? (
                  <div className="w-full space-y-2">
                    <iframe
                      src={previewUrl}
                      title={previewDoc.fileName}
                      className="w-full h-[420px] rounded-lg border border-[var(--theme-border)] bg-white"
                    />
                    <p className="text-[11px] text-[var(--theme-text-secondary)] text-center">
                      মোবাইল ব্রাউজারে PDF দেখা না গেলে উপরের <strong>ডাউনলোড</strong> বাটনে ক্লিক করে খুলুন।
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {/* Attached Documents List */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[var(--theme-heading)]">
                সংযুক্ত ডকুমেন্ট তালিকা ({docs.length})
              </h4>
            </div>

            {loadingDocs ? (
              <div className="p-8 flex items-center justify-center gap-2 text-[var(--theme-text-secondary)] text-xs font-medium">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-heading)]" />
                <span>ডকুমেন্ট তালিকা লোড হচ্ছে...</span>
              </div>
            ) : docs.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <Paperclip className="w-7 h-7 text-[var(--theme-text-muted)] mx-auto" />
                <p className="text-sm font-semibold text-[var(--theme-text-primary)]">
                  এখনও কোনো ডকুমেন্ট আপলোড করা হয়নি
                </p>
                <p className="text-xs text-[var(--theme-text-secondary)]">
                  উপরের বাটন থেকে ক্যাশ মেমো, পার্সেল বা কুরিয়ার রসিদ আপলোড করুন।
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--theme-border)]">
                {docs.map((meta) => {
                  const typeMeta = PURCHASE_DOC_TYPE_META[meta.docType] ?? PURCHASE_DOC_TYPE_META.other;
                  const isPdf = meta.mimeType === 'application/pdf';
                  const isBusy = busyDocId === meta.id;
                  const confirmingDelete = confirmDeleteId === meta.id;

                  return (
                    <li
                      key={meta.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--theme-bg)]/60 transition"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                            isPdf
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-[var(--theme-heading)] border-emerald-200'
                          }`}
                        >
                          {isPdf ? (
                            <FileText className="w-5 h-5" />
                          ) : (
                            <ImageIcon className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--theme-heading)] truncate">
                            {meta.fileName}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.labelBn}
                            </span>
                            <span className="text-[11px] font-mono-num text-[var(--theme-text-secondary)]">
                              {formatFileSize(meta.fileSize)}
                            </span>
                            <span className="text-[11px] text-[var(--theme-text-secondary)]">
                              • {formatBanglaTimestamp(meta.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handlePreview(meta)}
                          className="min-h-[36px] px-3 rounded-lg bg-[var(--theme-btn-primary)]/10 hover:bg-[var(--theme-btn-secondary-hover)]/15 text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 transition"
                        >
                          {isBusy && previewDoc?.id === meta.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>দেখুন</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDownload(meta)}
                          className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border-strong)] bg-white hover:bg-slate-50 text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>ডাউনলোড</span>
                        </button>

                        {confirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(meta)}
                              className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                            >
                              {isBusy ? 'মুছছে...' : 'নিশ্চিত মুছুন'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-text-secondary)] text-[11px] font-bold"
                            >
                              বাতিল
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(meta.id)}
                            className="min-h-[36px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1 transition"
                            aria-label="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
