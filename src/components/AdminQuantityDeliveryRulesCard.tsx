import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Package,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
} from '../types/business';
import {
  calculateQuantityDeliveryCharge,
  findOverlappingRule,
  formatRuleRangeBn,
  validateQuantityRuleInput,
} from '../utils/deliveryQuantityRules';
import { formatBDT } from '../utils/money';

interface AdminQuantityDeliveryRulesCardProps {
  config: QuantityDeliveryConfig;
  rules: QuantityDeliveryRule[];
  onSaveConfig: (next: { enabled: boolean; defaultCharge: number }) => Promise<void>;
  onCreateRule: (input: {
    minQuantity: number;
    maxQuantity: number | null;
    charge: number;
    label: string;
    active: boolean;
  }) => Promise<void>;
  onUpdateRule: (
    rule: QuantityDeliveryRule,
    updates: Partial<Pick<QuantityDeliveryRule, 'minQuantity' | 'maxQuantity' | 'charge' | 'label' | 'active'>>
  ) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  onApplyDemoPreset: () => Promise<void>;
}

export const AdminQuantityDeliveryRulesCard: React.FC<AdminQuantityDeliveryRulesCardProps> = ({
  config,
  rules,
  onSaveConfig,
  onCreateRule,
  onUpdateRule,
  onDeleteRule,
  onApplyDemoPreset,
}) => {
  const [enabled, setEnabled] = useState(config.enabled);
  const [defaultCharge, setDefaultCharge] = useState(String(config.defaultCharge));
  const [savingConfig, setSavingConfig] = useState(false);

  // Add new rule form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newMinQty, setNewMinQty] = useState('1');
  const [newIsOpenEnded, setNewIsOpenEnded] = useState(false);
  const [newMaxQty, setNewMaxQty] = useState('1');
  const [newCharge, setNewCharge] = useState('60');
  const [newLabel, setNewLabel] = useState('');
  const [newActive, setNewActive] = useState(true);
  const [creatingRule, setCreatingRule] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMinQty, setEditMinQty] = useState('1');
  const [editIsOpenEnded, setEditIsOpenEnded] = useState(false);
  const [editMaxQty, setEditMaxQty] = useState('1');
  const [editCharge, setEditCharge] = useState('0');
  const [editLabel, setEditLabel] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [applyingPreset, setApplyingPreset] = useState(false);

  // Preview calculator
  const [previewQty, setPreviewQty] = useState(3);

  // Feedback
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setEnabled(config.enabled);
    setDefaultCharge(String(config.defaultCharge));
  }, [config]);

  const showOk = (msg: string) => {
    setError('');
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 4000);
  };

  const previewResult = useMemo(
    () =>
      calculateQuantityDeliveryCharge({
        selectedQuantity: previewQty,
        rules,
        config: {
          ...config,
          enabled,
          defaultCharge: Math.max(0, Number(defaultCharge) || 0),
        },
      }),
    [previewQty, rules, config, enabled, defaultCharge]
  );

  const overlapWarning = useMemo(() => {
    if (!showAddForm) return null;
    const min = Math.floor(Number(newMinQty) || 0);
    const max = newIsOpenEnded ? null : Math.floor(Number(newMaxQty) || 0);
    if (min < 1 || (max !== null && max < min)) return null;
    return findOverlappingRule({ minQuantity: min, maxQuantity: max, active: newActive }, rules);
  }, [showAddForm, newMinQty, newIsOpenEnded, newMaxQty, newActive, rules]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const charge = Number(defaultCharge);
    if (!Number.isFinite(charge) || charge < 0 || charge > 100000) {
      setError('ডিফল্ট ডেলিভারি চার্জ ০ থেকে ১,০০,০০০ টাকার মধ্যে হতে হবে।');
      return;
    }
    setSavingConfig(true);
    try {
      await onSaveConfig({ enabled, defaultCharge: charge });
      showOk('ডিফল্ট ডেলিভারি চার্জ ও সেটিংস সংরক্ষিত হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const minQuantity = Math.floor(Number(newMinQty));
    const maxQuantity = newIsOpenEnded ? null : Math.floor(Number(newMaxQty));
    const charge = Number(newCharge);
    const validationErr = validateQuantityRuleInput({
      minQuantity,
      maxQuantity,
      charge,
      label: newLabel,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setCreatingRule(true);
    try {
      await onCreateRule({
        minQuantity,
        maxQuantity,
        charge,
        label: newLabel.trim(),
        active: newActive,
      });
      setShowAddForm(false);
      setNewMinQty(String((maxQuantity ?? minQuantity) + 1));
      setNewMaxQty(String((maxQuantity ?? minQuantity) + 1));
      setNewIsOpenEnded(false);
      setNewCharge('');
      setNewLabel('');
      setNewActive(true);
      showOk('নতুন পরিমাণ-ভিত্তিক ডেলিভারি রুল যোগ করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'রুল তৈরি করা যায়নি।');
    } finally {
      setCreatingRule(false);
    }
  };

  const startEdit = (rule: QuantityDeliveryRule) => {
    setConfirmDeleteId(null);
    setEditingId(rule.id);
    setEditMinQty(String(rule.minQuantity));
    setEditIsOpenEnded(rule.maxQuantity === null);
    setEditMaxQty(rule.maxQuantity === null ? String(rule.minQuantity) : String(rule.maxQuantity));
    setEditCharge(String(rule.charge));
    setEditLabel(rule.label);
    setEditActive(rule.active);
    setError('');
  };

  const handleSaveEdit = async (rule: QuantityDeliveryRule) => {
    setError('');
    const minQuantity = Math.floor(Number(editMinQty));
    const maxQuantity = editIsOpenEnded ? null : Math.floor(Number(editMaxQty));
    const charge = Number(editCharge);
    const validationErr = validateQuantityRuleInput({
      minQuantity,
      maxQuantity,
      charge,
      label: editLabel,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setSavingEdit(true);
    try {
      await onUpdateRule(rule, {
        minQuantity,
        maxQuantity,
        charge,
        label: editLabel.trim(),
        active: editActive,
      });
      setEditingId(null);
      showOk('ডেলিভারি রুল সফলভাবে আপডেট হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'রুল আপডেট করা যায়নি।');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (rule: QuantityDeliveryRule) => {
    setError('');
    setTogglingId(rule.id);
    try {
      await onUpdateRule(rule, { active: !rule.active });
      showOk(rule.active ? 'রুলটি নিষ্ক্রিয় করা হয়েছে।' : 'রুলটি সক্রিয় করা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (ruleId: string) => {
    setError('');
    setDeletingId(ruleId);
    try {
      await onDeleteRule(ruleId);
      setConfirmDeleteId(null);
      showOk('ডেলিভারি রুল মুছে ফেলা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'রুল মুছে ফেলা যায়নি।');
    } finally {
      setDeletingId(null);
    }
  };

  const handleLoadDemoPreset = async () => {
    setError('');
    setApplyingPreset(true);
    try {
      await onApplyDemoPreset();
      showOk('উদাহরণ রুলগুলো (১=৳৬০, ২=৳৭০, ৩=৳৮০, ৪=৳৯০, ৫+=৳১০০) যোগ করা হয়েছে। প্রয়োজনমতো পরিবর্তন করুন।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'উদাহরণ রুল যোগ করা যায়নি।');
    } finally {
      setApplyingPreset(false);
    }
  };

  return (
    <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#D6B36A]">
            <Package className="w-5 h-5" />
            <h3 className="text-base font-bold">
              কার্ট পণ্যের পরিমাণ-ভিত্তিক ডেলিভারি চার্জ (Quantity Rules)
            </h3>
          </div>
          <p className="text-xs text-[#B9B3A7]">
            কাস্টমার শপিং কার্ট থেকে যতগুলো পণ্য নির্বাচন করবে, মোট পরিমাণ অনুযায়ী স্বয়ংক্রিয়ভাবে ডেলিভারি চার্জ হিসাব হবে।
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowAddForm((prev) => !prev);
            setEditingId(null);
            setError('');
          }}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#1C1812] hover:bg-[#111111] text-white text-xs font-bold transition"
        >
          {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showAddForm ? 'ফর্ম বন্ধ করুন' : 'নতুন রুল যোগ করুন'}</span>
        </button>
      </div>

      {/* Inline Feedback */}
      {error && (
        <div className="rounded-xl border border-[#D64545]/45 bg-[#D64545]/15 px-3.5 py-2.5 text-xs font-semibold text-[#F87171] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-[#278A57]/45 bg-[#278A57]/15 px-3.5 py-2.5 text-xs font-semibold text-[#68D391] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Master Enable Toggle & Default Fallback Charge */}
      <form
        onSubmit={handleSaveConfig}
        className="rounded-xl border border-[#332A1D] bg-[#111111] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-5 flex items-center justify-between gap-3 bg-[#1C1C1C] border border-[#332A1D] rounded-xl px-3.5 min-h-[44px]">
          <div>
            <p className="text-xs font-bold text-[#F5F0E6]">পরিমাণ-ভিত্তিক চার্জ সিস্টেম</p>
            <p className="text-[11px] text-[#B9B3A7]">
              বন্ধ থাকলে ডিফল্ট চার্জ ব্যবহৃত হবে
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEnabled((v) => !v)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
              enabled ? 'bg-[#1C1812]' : 'bg-[#CBD5E1]'
            }`}
            aria-label="পরিমাণ-ভিত্তিক চার্জ চালু/বন্ধ"
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <label className="md:col-span-4 space-y-1 text-xs">
          <span className="font-bold text-[#F5F0E6] block">
            ডিফল্ট ডেলিভারি চার্জ (৳) *
          </span>
          <input
            type="number"
            min="0"
            max="100000"
            step="1"
            value={defaultCharge}
            onChange={(e) => setDefaultCharge(e.target.value)}
            placeholder="যেমন: 100"
            className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-bold tabular-nums focus:outline-none focus:border-[#D6B36A]"
          />
          <span className="text-[10.5px] text-[#B9B3A7] block">
            কোনো রুল ম্যাচ না করলে এটি স্বয়ংক্রিয়ভাবে প্রযোজ্য হবে
          </span>
        </label>

        <div className="md:col-span-3">
          <button
            type="submit"
            disabled={savingConfig}
            className="w-full min-h-[44px] rounded-xl bg-[#D6B36A] hover:bg-[#b58f1f] text-[#111111] text-xs font-extrabold transition disabled:opacity-60"
          >
            {savingConfig ? 'সংরক্ষণ হচ্ছে...' : 'ডিফল্ট সেভ করুন'}
          </button>
        </div>
      </form>

      {/* Add New Rule Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateRule}
          className="rounded-xl border border-[#D6B36A]/25 bg-[#F2F7F4] p-4 space-y-3"
        >
          <p className="text-xs font-bold text-[#D6B36A]">নতুন ডেলিভারি রুল তৈরি করুন</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[#F5F0E6]">ন্যূনতম পরিমাণ *</span>
              <input
                type="number"
                min="1"
                max="10000"
                step="1"
                required
                value={newMinQty}
                onChange={(e) => {
                  setNewMinQty(e.target.value);
                  if (!newIsOpenEnded && Number(newMaxQty) < Number(e.target.value)) {
                    setNewMaxQty(e.target.value);
                  }
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-bold tabular-nums"
              />
            </label>

            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F5F0E6]">সর্বোচ্চ পরিমাণ</span>
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D6B36A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newIsOpenEnded}
                    onChange={(e) => setNewIsOpenEnded(e.target.checked)}
                    className="rounded accent-[#D6B36A]"
                  />
                  <span>সীমাহীন (+)</span>
                </label>
              </div>
              <input
                type="number"
                min={Math.max(1, Number(newMinQty) || 1)}
                max="10000"
                step="1"
                disabled={newIsOpenEnded}
                value={newIsOpenEnded ? '' : newMaxQty}
                placeholder={newIsOpenEnded ? `${newMinQty || 5}+ পণ্য` : 'যেমন: 1'}
                onChange={(e) => setNewMaxQty(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-bold tabular-nums disabled:bg-[#E8EEEA] disabled:text-[#B9B3A7]"
              />
            </div>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[#F5F0E6]">ডেলিভারি চার্জ (৳) *</span>
              <input
                type="number"
                min="0"
                max="100000"
                step="1"
                required
                value={newCharge}
                onChange={(e) => setNewCharge(e.target.value)}
                placeholder="যেমন: 60"
                className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-bold tabular-nums"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[#F5F0E6]">রুলের নাম (ঐচ্ছিক)</span>
              <input
                type="text"
                maxLength={80}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="যেমন: ৫টি বা বেশি পণ্য"
                className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm"
              />
            </label>
          </div>

          {overlapWarning && (
            <div className="rounded-lg border border-[#D6B36A]/55 bg-[#D6B36A]/12 px-3 py-2 text-[11px] font-semibold text-[#E8CC8A] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                সতর্কতা: এই পরিমাণের সাথে বিদ্যমান রুল "{formatRuleRangeBn(overlapWarning)}" (৳{overlapWarning.charge}) মিলে যাচ্ছে। সংরক্ষণের আগে সীমা যাচাই করে নিন।
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5F0E6] cursor-pointer">
              <input
                type="checkbox"
                checked={newActive}
                onChange={(e) => setNewActive(e.target.checked)}
                className="w-4 h-4 accent-[#D6B36A]"
              />
              <span>সাথে সাথে সক্রিয় (Active) রাখুন</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[40px] px-4 rounded-xl border border-[#4A3A24] bg-[#1C1C1C] text-xs font-semibold text-[#B9B3A7]"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={creatingRule}
                className="min-h-[40px] px-5 rounded-xl bg-[#1C1812] hover:bg-[#111111] text-white text-xs font-bold disabled:opacity-60"
              >
                {creatingRule ? 'যোগ হচ্ছে...' : 'রুল সংরক্ষণ করুন'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Rules List */}
      {rules.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#4A3A24] bg-[#111111] p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[#F5F0E6]">
            এখনো কোনো পরিমাণ-ভিত্তিক ডেলিভারি রুল তৈরি করা হয়নি
          </p>
          <p className="text-xs text-[#B9B3A7] max-w-md mx-auto">
            উপরে "নতুন রুল যোগ করুন" বাটনে ক্লিক করে নিজের মতো চার্জ সেট করুন, অথবা এক ক্লিকে উদাহরণ রুল লোড করে পরে এডিট করুন।
          </p>
          <button
            type="button"
            disabled={applyingPreset}
            onClick={handleLoadDemoPreset}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[#D6B36A] bg-[#1C1C1C] hover:bg-[#1C1812] hover:text-white text-[#D6B36A] text-xs font-bold transition disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {applyingPreset
                ? 'যোগ হচ্ছে...'
                : 'উদাহরণ রুল লোড করুন (1=৳60, 2=৳70, 3=৳80, 4=৳90, 5+=৳100)'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {rules.map((rule) => {
            const isEditing = editingId === rule.id;
            const isConfirmingDelete = confirmDeleteId === rule.id;

            if (isEditing) {
              return (
                <div
                  key={rule.id}
                  className="rounded-xl border-2 border-[#D6B36A]/30 bg-[#F2F7F4] p-3.5 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <label className="space-y-1 text-[11px]">
                      <span className="font-bold text-[#F5F0E6]">ন্যূনতম পরিমাণ</span>
                      <input
                        type="number"
                        min="1"
                        max="10000"
                        value={editMinQty}
                        onChange={(e) => setEditMinQty(e.target.value)}
                        className="w-full min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2.5 text-sm font-bold tabular-nums"
                      />
                    </label>
                    <div className="space-y-1 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#F5F0E6]">সর্বোচ্চ পরিমাণ</span>
                        <label className="inline-flex items-center gap-1 cursor-pointer text-[#D6B36A]">
                          <input
                            type="checkbox"
                            checked={editIsOpenEnded}
                            onChange={(e) => setEditIsOpenEnded(e.target.checked)}
                            className="accent-[#D6B36A]"
                          />
                          <span>সীমাহীন (+)</span>
                        </label>
                      </div>
                      <input
                        type="number"
                        min={Math.max(1, Number(editMinQty) || 1)}
                        max="10000"
                        disabled={editIsOpenEnded}
                        value={editIsOpenEnded ? '' : editMaxQty}
                        placeholder={editIsOpenEnded ? `${editMinQty}+` : ''}
                        onChange={(e) => setEditMaxQty(e.target.value)}
                        className="w-full min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2.5 text-sm font-bold tabular-nums disabled:bg-[#E8EEEA]"
                      />
                    </div>
                    <label className="space-y-1 text-[11px]">
                      <span className="font-bold text-[#F5F0E6]">চার্জ (৳)</span>
                      <input
                        type="number"
                        min="0"
                        max="100000"
                        value={editCharge}
                        onChange={(e) => setEditCharge(e.target.value)}
                        className="w-full min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2.5 text-sm font-bold tabular-nums"
                      />
                    </label>
                    <label className="space-y-1 text-[11px]">
                      <span className="font-bold text-[#F5F0E6]">রুলের নাম</span>
                      <input
                        type="text"
                        maxLength={80}
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="w-full min-h-[38px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2.5 text-sm"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5F0E6] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editActive}
                        onChange={(e) => setEditActive(e.target.checked)}
                        className="accent-[#D6B36A]"
                      />
                      <span>সক্রিয় (Active)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[36px] px-3 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] text-xs font-semibold text-[#B9B3A7]"
                      >
                        বাতিল
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(rule)}
                        className="min-h-[36px] px-4 rounded-lg bg-[#1C1812] text-white text-xs font-bold disabled:opacity-60"
                      >
                        {savingEdit ? 'সেভ হচ্ছে...' : 'আপডেট করুন'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={rule.id}
                className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition ${
                  rule.active
                    ? 'border-[#332A1D] bg-[#1C1C1C]'
                    : 'border-dashed border-[#4A3A24] bg-[#111111] opacity-75'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="min-w-[84px] rounded-lg bg-[#D6B36A]/10 text-[#D6B36A] px-2.5 py-1.5 text-center">
                    <p className="text-xs font-extrabold tabular-nums">
                      {formatRuleRangeBn(rule)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#F5F0E6] tabular-nums">
                      {formatBDT(rule.charge)}
                    </p>
                    <p className="text-[11px] text-[#B9B3A7] truncate">
                      {rule.label || (rule.active ? 'সক্রিয় রুল' : 'নিষ্ক্রিয় রুল')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={togglingId === rule.id}
                    onClick={() => handleToggleActive(rule)}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold transition ${
                      rule.active
                        ? 'border-[#278A57]/45 bg-[#278A57]/15 text-[#68D391] hover:bg-[#278A57]/20'
                        : 'border-[#4A3A24] bg-[#1C1C1C] text-[#B9B3A7] hover:bg-[#262626]'
                    }`}
                  >
                    {rule.active ? 'Active' : 'Inactive'}
                  </button>

                  <button
                    type="button"
                    onClick={() => startEdit(rule)}
                    className="w-9 h-9 rounded-lg border border-[#332A1D] bg-[#1C1C1C] hover:border-[#D6B36A] text-[#D6B36A] flex items-center justify-center transition"
                    aria-label="সম্পাদনা"
                    title="সম্পাদনা"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  {isConfirmingDelete ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingId === rule.id}
                        onClick={() => handleConfirmDelete(rule.id)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#D64545] text-white text-[11px] font-bold"
                      >
                        {deletingId === rule.id ? '...' : 'মুছুন'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] px-2 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] text-[11px] font-semibold text-[#B9B3A7]"
                      >
                        না
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(rule.id)}
                      className="w-9 h-9 rounded-lg border border-[#D64545]/45 bg-[#D64545]/15 hover:bg-[#D64545]/25 text-[#F87171] flex items-center justify-center transition"
                      aria-label="মুছে ফেলুন"
                      title="মুছে ফেলুন"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Preview Simulator */}
      <div className="rounded-xl border border-[#332A1D] bg-[#111111] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold text-[#F5F0E6]">লাইভ হিসাব পরীক্ষা:</span>
          <input
            type="number"
            min="1"
            max="500"
            value={previewQty}
            onChange={(e) => setPreviewQty(Math.max(1, Math.min(500, Math.floor(Number(e.target.value) || 1))))}
            className="w-16 h-8 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2 text-center font-bold tabular-nums"
          />
          <span className="text-[#B9B3A7]">টি পণ্য নির্বাচিত হলে →</span>
        </div>
        <div className="text-right">
          <span className="text-sm font-extrabold text-[#D6B36A] tabular-nums">
            ডেলিভারি চার্জ: {formatBDT(previewResult.charge)}
          </span>
          <p className="text-[10.5px] text-[#B9B3A7]">
            {previewResult.usedDefault
              ? 'ডিফল্ট চার্জ প্রযোজ্য (কোনো সক্রিয় রুল ম্যাচ করেনি)'
              : `ম্যাচকৃত রুল: ${previewResult.labelBn}`}
          </p>
        </div>
      </div>
    </div>
  );
};
