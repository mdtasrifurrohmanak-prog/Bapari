import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { validateBackupJson } from '../db/database';
import {
  clearCloudDataSelective,
  exportFullCloudBackup,
  restoreCloudBackup,
} from '../firebase/cloudStore';
import type {
  AuthorizedUserInvite,
  BackupPayload,
  BusinessSettings,
  Customer,
  CustomerWithStats,
  Invoice,
  Product,
  ProductCost,
  SalesProfitLedgerEntry,
  StockMovement,
  UserRoleProfile,
} from '../types/business';
import { formatBanglaTimestamp, getDhakaDateString } from '../utils/dhakaTime';
import {
  downloadBlob,
  exportCustomersCsv,
  exportInvoicesCsv,
  exportProfitLedgerCsv,
} from '../utils/exportPdfCsv';

interface BackupRestoreViewProps {
  settings: BusinessSettings;
  invoices: Invoice[];
  customersRaw: Customer[];
  customers: CustomerWithStats[];
  products: Product[];
  productCosts: ProductCost[];
  stockMovements: StockMovement[];
  salesProfitLedger: SalesProfitLedgerEntry[];
  authorizedUsers: AuthorizedUserInvite[];
  actor: UserRoleProfile;
}

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({
  settings,
  invoices,
  customersRaw,
  customers,
  products,
  productCosts,
  stockMovements,
  salesProfitLedger,
  authorizedUsers,
  actor,
}) => {
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [clearTargets, setClearTargets] = useState({
    products: true,
    stockMovements: true,
    customers: true,
    salesProfitLedger: true,
  });
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleExportJson = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const payload = await exportFullCloudBackup({
        settings,
        customers: customersRaw,
        invoices,
        products,
        productCosts,
        stockMovements,
        salesProfitLedger,
        authorizedUsers,
        actor,
      });
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      downloadBlob(blob, `bapari-shoes-cloud-backup-${getDhakaDateString()}.json`);
      setStatusMsg('পূর্ণাঙ্গ ক্লাউড JSON ব্যাকআপ সফলভাবে ডাউনলোড হয়েছে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ব্যাকআপ তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handlePickRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const text = await file.text();
      const validated = validateBackupJson(text);
      setPendingRestore(validated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ব্যাকআপ ফাইল যাচাই করা যায়নি।');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await restoreCloudBackup(pendingRestore, actor);
      setPendingRestore(null);
      setStatusMsg('ব্যাকআপ থেকে সকল তথ্য সফলভাবে ক্লাউডে রিস্টোর করা হয়েছে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'রিস্টোর ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const anyClearTargetSelected =
    clearTargets.products ||
    clearTargets.stockMovements ||
    clearTargets.customers ||
    clearTargets.salesProfitLedger;

  const handleConfirmClearAll = async () => {
    if (clearConfirmText.trim() !== 'DELETE' || !anyClearTargetSelected) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const deletedCount = await clearCloudDataSelective(clearTargets, actor);
      setShowClearConfirm(false);
      setClearConfirmText('');
      setStatusMsg(
        deletedCount > 0
          ? `সফলভাবে নির্বাচিত ${deletedCount}টি রেকর্ড ক্লাউড থেকে মুছে ফেলা হয়েছে।`
          : 'নির্বাচিত অংশে কোনো রেকর্ড পাওয়া যায়নি (ইতিমধ্যেই খালি ছিল)।'
      );
    } catch (err) {
      setShowClearConfirm(false);
      setClearConfirmText('');
      setErrorMsg(
        err instanceof Error ? err.message : 'নির্বাচিত তথ্য মুছে ফেলতে সমস্যা হয়েছে।'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Cloud Sync Explanation Banner */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-primary)]/10 text-[var(--theme-heading)] flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[var(--theme-heading)]">ব্যাকআপ, এক্সপোর্ট ও রিস্টোর (Owner Only)</h2>
            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed mt-1">
              আপনার সব ইনভয়েস, পণ্যের তালিকা, গোপন ক্রয়মূল্য, লাভ-ক্ষতি খতিয়ান ও কাস্টমারের তথ্য রিয়েল-টাইম Firebase Cloud Firestore-এ সংরক্ষিত আছে। তবুও নিজস্ব আর্কাইভ বা অ্যাকাউন্টিংয়ের জন্য JSON ব্যাকআপ এবং Excel-উপযোগী CSV এক্সপোর্ট করতে পারেন।
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--theme-bg-soft)] text-center">
          <div className="p-2.5 rounded-xl bg-[var(--theme-bg)]">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">মোট ইনভয়েস</div>
            <div className="text-base font-bold text-[var(--theme-heading)] tabular-nums">{invoices.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--theme-bg)]">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">পণ্য (SKU)</div>
            <div className="text-base font-bold text-[var(--theme-heading)] tabular-nums">{products.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--theme-bg)]">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">কাস্টমার</div>
            <div className="text-base font-bold text-[var(--theme-heading)] tabular-nums">{customers.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[var(--theme-bg)]">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">শেষ ব্যাকআপ</div>
            <div className="text-xs font-bold text-[var(--theme-heading)] mt-1">
              {settings.lastBackupAt ? formatBanglaTimestamp(settings.lastBackupAt).split(',')[0] : 'নেই'}
            </div>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-4 py-3 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Export Section */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-3">
        <h3 className="text-sm font-bold text-[var(--theme-heading)]">ডেটা এক্সপোর্ট ও ব্যাকআপ</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={busy}
            className="min-h-[48px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-btn-primary-hover)]"
          >
            <Download className="w-4 h-4" />
            <span>পূর্ণাঙ্গ JSON ব্যাকআপ</span>
          </button>

          <button
            type="button"
            onClick={() => exportInvoicesCsv(invoices)}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-bg)]"
          >
            <FileSpreadsheet className="w-4 h-4 text-[var(--theme-heading)]" />
            <span>সব ইনভয়েস CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportCustomersCsv(customers)}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-bg)]"
          >
            <FileSpreadsheet className="w-4 h-4 text-[var(--theme-heading)]" />
            <span>সব কাস্টমার CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportProfitLedgerCsv(salesProfitLedger)}
            className="min-h-[48px] px-4 rounded-xl border border-[var(--theme-btn-secondary)]/50 bg-[var(--theme-warning-bg)] text-[var(--theme-accent-soft-text)] text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#FEF3C7]"
          >
            <FileSpreadsheet className="w-4 h-4 text-[var(--theme-accent-soft-text)]" />
            <span>লাভ-ক্ষতি CSV</span>
          </button>
        </div>
      </div>

      {/* Restore Section */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-3">
        <h3 className="text-sm font-bold text-[var(--theme-heading)]">ব্যাকআপ থেকে ক্লাউডে রিস্টোর (JSON Import)</h3>
        <p className="text-xs text-[var(--theme-text-secondary)]">
          পূর্বে সংরক্ষিত <code className="font-mono-num">.json</code> (v1 বা v2) ব্যাকআপ ফাইল নির্বাচন করুন। ফাইলটি সম্পূর্ণ যাচাই করার পরই রিস্টোর হবে।
        </p>
        <label className="min-h-[48px] px-5 rounded-xl border-2 border-dashed border-[var(--theme-btn-secondary)]/35 bg-[var(--theme-bg)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-[var(--theme-btn-secondary-hover)]/5 w-full sm:w-auto">
          <RotateCcw className="w-4 h-4" />
          <span>JSON ব্যাকআপ ফাইল নির্বাচন করুন</span>
          <input type="file" accept="application/json,.json" onChange={handlePickRestoreFile} className="hidden" />
        </label>
      </div>

      {/* Danger Zone: Partial or Full Reset */}
      <div className="bg-[var(--theme-input-bg)] rounded-2xl border border-rose-200 p-5 space-y-4">
        <div className="flex items-center gap-2 text-rose-700">
          <AlertTriangle className="w-4 h-4" />
          <h3 className="text-sm font-bold">সতর্কতামূলক অংশ (সকল বা আংশিক ইনভেন্টরি ও কাস্টমার রিসেট)</h3>
        </div>
        <p className="text-xs text-[var(--theme-text-secondary)]">
          মালিক চাইলে নিচের যেকোনো একটি বা সবগুলো অংশ একসাথে মুছে ফেলতে (রিসেট করতে) পারবেন। শুরু করার আগে JSON ব্যাকআপ সংরক্ষণ করে নেওয়া নিরাপদ।
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setClearTargets({
                products: true,
                stockMovements: true,
                customers: true,
                salesProfitLedger: true,
              })
            }
            className="min-h-[34px] px-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold hover:bg-rose-100"
          >
            সব নির্বাচন (সম্পূর্ণ রিসেট)
          </button>
          <button
            type="button"
            onClick={() =>
              setClearTargets({
                products: true,
                stockMovements: true,
                customers: false,
                salesProfitLedger: false,
              })
            }
            className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-bg)] border border-[var(--theme-border-strong)] text-[var(--theme-heading)] text-xs font-semibold hover:bg-[var(--theme-bg-soft)]"
          >
            শুধু ইনভেন্টরি ও স্টক
          </button>
          <button
            type="button"
            onClick={() =>
              setClearTargets({
                products: false,
                stockMovements: false,
                customers: true,
                salesProfitLedger: false,
              })
            }
            className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-bg)] border border-[var(--theme-border-strong)] text-[var(--theme-heading)] text-xs font-semibold hover:bg-[var(--theme-bg-soft)]"
          >
            শুধু কাস্টমার তালিকা
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-[var(--theme-heading)]">
              <input
                type="checkbox"
                checked={clearTargets.products}
                onChange={(e) => setClearTargets((t) => ({ ...t, products: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              <span>পণ্য ও ক্রয়মূল্য</span>
            </span>
            <span className="font-mono-num text-[var(--theme-text-secondary)] font-bold">{products.length}টি</span>
          </label>

          <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-[var(--theme-heading)]">
              <input
                type="checkbox"
                checked={clearTargets.stockMovements}
                onChange={(e) => setClearTargets((t) => ({ ...t, stockMovements: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              <span>স্টক চলাচলের ইতিহাস</span>
            </span>
            <span className="font-mono-num text-[var(--theme-text-secondary)] font-bold">{stockMovements.length}টি</span>
          </label>

          <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-[var(--theme-heading)]">
              <input
                type="checkbox"
                checked={clearTargets.customers}
                onChange={(e) => setClearTargets((t) => ({ ...t, customers: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              <span>কাস্টমার তালিকা</span>
            </span>
            <span className="font-mono-num text-[var(--theme-text-secondary)] font-bold">{customers.length} জন</span>
          </label>

          <label className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-[var(--theme-heading)]">
              <input
                type="checkbox"
                checked={clearTargets.salesProfitLedger}
                onChange={(e) => setClearTargets((t) => ({ ...t, salesProfitLedger: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              <span>লাভ-ক্ষতি খতিয়ান</span>
            </span>
            <span className="font-mono-num text-[var(--theme-text-secondary)] font-bold">{salesProfitLedger.length}টি</span>
          </label>
        </div>

        <button
          type="button"
          disabled={!anyClearTargetSelected || busy}
          onClick={() => setShowClearConfirm(true)}
          className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-700 disabled:opacity-40"
        >
          <Trash2 className="w-4 h-4" />
          <span>নির্বাচিত তথ্য ডিলিট / রিসেট করুন</span>
        </button>
      </div>

      {/* Restore Confirmation Modal */}
      {pendingRestore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] p-5 shadow-2xl border border-[var(--theme-border)] space-y-4">
            <h3 className="text-base font-bold text-[var(--theme-heading)]">ক্লাউড রিস্টোর নিশ্চিত করুন</h3>
            <div className="p-3.5 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] text-xs space-y-1.5">
              <div>দোকান: <strong>{pendingRestore.settings.shopName}</strong></div>
              <div>ইনভয়েস সংখ্যা: <strong>{pendingRestore.invoices.length}টি</strong></div>
              <div>কাস্টমার সংখ্যা: <strong>{pendingRestore.customers.length} জন</strong></div>
              <div>পণ্য সংখ্যা: <strong>{(pendingRestore.products ?? []).length}টি</strong></div>
              <div>ব্যাকআপের সময়: <strong>{formatBanglaTimestamp(pendingRestore.exportedAt)}</strong></div>
            </div>
            <p className="text-xs text-amber-800 font-medium">
              সতর্কতা: এই ব্যাকআপের সমস্ত রেকর্ড আপনার ক্লাউড ডাটাবেজে আপলোড/প্রতিস্থাপন করা হবে।
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] text-sm font-semibold"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold"
              >
                {busy ? 'রিস্টোর হচ্ছে...' : 'রিস্টোর নিশ্চিত করুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] p-5 shadow-2xl border border-[var(--theme-border)] space-y-4">
            <h3 className="text-base font-bold text-rose-700">তথ্য ডিলিটের চূড়ান্ত নিশ্চিতকরণ</h3>
            <p className="text-xs text-[var(--theme-text-secondary)]">
              নিচের নির্বাচিত তথ্যগুলো স্থায়ীভাবে মুছে যাবে:
            </p>
            <ul className="text-xs text-[var(--theme-heading)] bg-rose-50/70 border border-rose-200 rounded-xl p-3 space-y-1 list-disc list-inside font-semibold">
              {clearTargets.products && <li>পণ্য ও ক্রয়মূল্য ({products.length}টি)</li>}
              {clearTargets.stockMovements && <li>স্টক চলাচলের ইতিহাস ({stockMovements.length}টি)</li>}
              {clearTargets.customers && <li>কাস্টমার তালিকা ({customers.length} জন)</li>}
              {clearTargets.salesProfitLedger && <li>লাভ-ক্ষতি খতিয়ান ({salesProfitLedger.length}টি)</li>}
            </ul>
            <p className="text-xs text-[var(--theme-text-secondary)]">
              নিশ্চিত করতে নিচের ঘরে <strong className="font-mono-num">DELETE</strong> লিখুন:
            </p>
            <input
              type="text"
              placeholder="DELETE"
              value={clearConfirmText}
              onChange={(e) => setClearConfirmText(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm font-mono-num"
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowClearConfirm(false);
                  setClearConfirmText('');
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] text-sm font-semibold"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmClearAll}
                disabled={clearConfirmText.trim() !== 'DELETE' || busy}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-bold disabled:opacity-40"
              >
                পরিষ্কার করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
