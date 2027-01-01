import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { PaymentBrandMark } from './PaymentBrandMark';
import type {
  ManualPaymentMethodConfig,
  ManualPaymentSettings,
} from '../types/business';
import { getBrandPalette, getDefaultManualPaymentSettings } from '../utils/paymentSettings';

interface AdminPaymentSettingsCardProps {
  paymentSettings: ManualPaymentSettings;
  onSavePaymentSettings: (
    next: Pick<ManualPaymentSettings, 'codEnabled' | 'methods'>
  ) => Promise<void>;
}

const CUSTOM_COLOR_OPTIONS = [
  '#202020',
  '#1D4ED8',
  '#92400E',
  '#BE123C',
  '#0F766E',
  '#4338CA',
];

export const AdminPaymentSettingsCard: React.FC<AdminPaymentSettingsCardProps> = ({
  paymentSettings,
  onSavePaymentSettings,
}) => {
  const [codEnabled, setCodEnabled] = useState<boolean>(paymentSettings.codEnabled);
  const [methods, setMethods] = useState<ManualPaymentMethodConfig[]>(
    paymentSettings.methods.length > 0
      ? paymentSettings.methods.map((m) => ({ ...m }))
      : getDefaultManualPaymentSettings().methods
  );
  const [addingCustom, setAddingCustom] = useState(false);
  const [newName, setNewName] = useState('');
  const [newNumber, setNewNumber] = useState('');
  const [newType, setNewType] = useState('Send Money');
  const [newColor, setNewColor] = useState('#202020');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setCodEnabled(paymentSettings.codEnabled);
    setMethods(
      paymentSettings.methods.length > 0
        ? paymentSettings.methods.map((m) => ({ ...m }))
        : getDefaultManualPaymentSettings().methods
    );
  }, [paymentSettings]);

  const updateMethod = (
    id: string,
    patch: Partial<ManualPaymentMethodConfig>
  ) => {
    setMethods((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    setSuccess('');
    setError('');
  };

  const handleAddCustom = () => {
    setError('');
    const cleanName = newName.trim();
    if (!cleanName) {
      setError('নতুন পেমেন্ট মেথডের নাম লিখুন (যেমন: Upay / সেলফিন / ব্যাংক)।');
      return;
    }
    if (methods.length >= 12) {
      setError('সর্বোচ্চ ১২টি পেমেন্ট মেথড যুক্ত করা যাবে।');
      return;
    }
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24);
    const id = `custom_${slug || 'pm'}_${Date.now().toString(36).slice(-4)}`;
    setMethods((prev) => [
      ...prev,
      {
        id,
        label: cleanName.slice(0, 40),
        labelBn: cleanName.slice(0, 40),
        accountNumber: newNumber.trim().slice(0, 30),
        paymentType: newType.trim().slice(0, 40) || 'Send Money',
        brandKey: 'custom',
        accentColor: newColor,
        enabled: true,
        isCustom: true,
      },
    ]);
    setNewName('');
    setNewNumber('');
    setNewType('Send Money');
    setNewColor('#202020');
    setAddingCustom(false);
    setSuccess('');
  };

  const handleDeleteCustom = (id: string) => {
    setMethods((prev) => prev.filter((m) => m.id !== id));
    setSuccess('');
    setError('');
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await onSavePaymentSettings({
        codEnabled,
        methods,
      });
      setSuccess('পেমেন্ট সেটিংস সফলভাবে সংরক্ষিত হয়েছে।');
      setTimeout(() => setSuccess(''), 3500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'পেমেন্ট সেটিংস সংরক্ষণ করা যায়নি।'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[var(--theme-heading)]">
              পেমেন্ট সেটিংস (ফ্রি ম্যানুয়াল পেমেন্ট)
            </h2>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5 leading-relaxed">
              bKash, Nagad, Rocket, Upay, Tap ও নতুন পেমেন্ট নম্বর যুক্ত করুন, চালু/বন্ধ করুন। কোনো গেটওয়ে চার্জ নেই।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAddingCustom((v) => !v)}
          className="min-h-[38px] px-3.5 rounded-xl border border-[var(--theme-btn-secondary)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--theme-btn-secondary-hover)]/5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন মেথড যুক্ত করুন</span>
        </button>
      </div>

      {/* Add Custom Method Drawer */}
      {addingCustom && (
        <div className="rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-4 space-y-3">
          <div className="text-xs font-bold text-[var(--theme-heading)]">
            নতুন ম্যানুয়াল পেমেন্ট মেথড
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--theme-text-secondary)]">মেথডের নাম *</span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="যেমন: Upay / CellFin"
                className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--theme-text-secondary)]">অ্যাকাউন্ট নম্বর</span>
              <input
                type="tel"
                value={newNumber}
                onChange={(e) => setNewNumber(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--theme-text-secondary)]">পেমেন্ট টাইপ</span>
              <input
                type="text"
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                placeholder="Send Money"
                className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">রং:</span>
              {CUSTOM_COLOR_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewColor(hex)}
                  aria-label={`Color ${hex}`}
                  className={`w-6 h-6 rounded-full border-2 transition ${
                    newColor === hex ? 'border-[var(--theme-header-border)] scale-110' : 'border-white shadow-xs'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAddingCustom(false)}
                className="min-h-[36px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-white text-xs font-semibold text-[var(--theme-text-secondary)]"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleAddCustom}
                className="min-h-[36px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold hover:bg-[var(--theme-btn-primary-hover)]"
              >
                তালিকায় যোগ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Methods List */}
      <div className="space-y-3">
        {methods.map((method) => {
          const palette = getBrandPalette(method.brandKey, method.accentColor);
          return (
            <div
              key={method.id}
              className="rounded-2xl border p-3.5 sm:p-4 transition space-y-3"
              style={{
                borderColor: method.enabled ? palette.softBorder : '#E5E1DA',
                backgroundColor: method.enabled ? palette.softBg : '#F8F7F4',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PaymentBrandMark
                    brandKey={method.brandKey}
                    accentColor={method.accentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div
                      className="text-sm font-bold truncate"
                      style={{ color: method.enabled ? palette.text : '#68645F' }}
                    >
                      {method.label}
                      {method.labelBn && method.labelBn !== method.label && (
                        <span className="font-normal text-xs opacity-80 ml-1.5">
                          ({method.labelBn})
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--theme-text-secondary)]">
                      টাইপ: <span className="font-semibold">{method.paymentType || 'Send Money'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={method.enabled}
                    onClick={() => updateMethod(method.id, { enabled: !method.enabled })}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition ${
                      method.enabled
                        ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                        : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
                    }`}
                  >
                    {method.enabled ? 'চালু' : 'বন্ধ'}
                  </button>
                  {method.isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustom(method.id)}
                      className="min-h-[34px] min-w-[34px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                      aria-label={`${method.label} মুছুন`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[var(--theme-text-secondary)]">
                    {method.label} নম্বর (Personal / Send Money)
                  </span>
                  <input
                    type="tel"
                    value={method.accountNumber}
                    onChange={(e) =>
                      updateMethod(method.id, { accountNumber: e.target.value })
                    }
                    placeholder="আপনার পেমেন্ট নম্বর লিখুন"
                    className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num font-bold text-[var(--theme-heading)]"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[var(--theme-text-secondary)]">পেমেন্ট টাইপ</span>
                  <input
                    type="text"
                    value={method.paymentType}
                    onChange={(e) =>
                      updateMethod(method.id, { paymentType: e.target.value })
                    }
                    placeholder="Send Money"
                    className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm text-[var(--theme-heading)]"
                  />
                </label>
              </div>
              {method.enabled && !method.accountNumber.trim() && (
                <p className="text-[11px] font-medium text-amber-800">
                  নম্বর ফাঁকা থাকলে কাস্টমার চেকআউটে {method.label} দিয়ে টাকা পাঠাতে পারবেন না।
                </p>
              )}
            </div>
          );
        })}

        {/* Cash on Delivery Toggle */}
        <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[var(--theme-heading)]">
                Cash on Delivery (ক্যাশ অন ডেলিভারি)
              </div>
              <div className="text-[11px] text-[var(--theme-text-secondary)]">
                পণ্য হাতে পেয়ে টাকা পরিশোধের সুবিধা
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={codEnabled}
            onClick={() => {
              setCodEnabled((v) => !v);
              setSuccess('');
            }}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition shrink-0 ${
              codEnabled
                ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
            }`}
          >
            {codEnabled ? 'চালু' : 'বন্ধ'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="w-full min-h-[46px] rounded-xl bg-[var(--theme-footer-bg)] hover:bg-[var(--theme-btn-secondary-hover)] text-white text-sm font-bold disabled:opacity-60 transition"
      >
        {saving ? 'পেমেন্ট সেটিংস সংরক্ষণ হচ্ছে...' : 'পেমেন্ট সেটিংস সংরক্ষণ করুন'}
      </button>
    </div>
  );
};
