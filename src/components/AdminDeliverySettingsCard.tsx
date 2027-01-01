import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Globe,
  MapPin,
  Plus,
  Search,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  DeliveryChargeSettings,
  DeliveryDestination,
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
} from '../types/business';
import { AdminQuantityDeliveryRulesCard } from './AdminQuantityDeliveryRulesCard';
import type {
  DeliveryDestinationInput,
  SaveDeliveryChargeSettingsInput,
} from '../firebase/deliveryChargeStore';
import {
  MAX_DELIVERY_CHARGE_AMOUNT,
  MAX_DESTINATION_DESC_LEN,
  MAX_DESTINATION_NAME_LEN,
  MAX_FREE_DELIVERY_MIN_AMOUNT,
  normalizeDestinationText,
} from '../utils/deliveryCharges';
import { formatBDT } from '../utils/money';

interface AdminDeliverySettingsCardProps {
  deliverySettings: DeliveryChargeSettings;
  deliveryDestinations: DeliveryDestination[];
  onSaveDeliverySettings: (next: SaveDeliveryChargeSettingsInput) => Promise<void>;
  onCreateDestination: (input: DeliveryDestinationInput) => Promise<void>;
  onUpdateDestination: (id: string, input: DeliveryDestinationInput) => Promise<void>;
  onDeleteDestination: (id: string) => Promise<void>;
  quantityDeliveryConfig?: QuantityDeliveryConfig;
  quantityDeliveryRules?: QuantityDeliveryRule[];
  onSaveQuantityDeliveryConfig?: (next: { enabled: boolean; defaultCharge: number }) => Promise<void>;
  onCreateQuantityDeliveryRule?: (input: {
    minQuantity: number;
    maxQuantity: number | null;
    charge: number;
    label: string;
    active: boolean;
  }) => Promise<void>;
  onUpdateQuantityDeliveryRule?: (
    rule: QuantityDeliveryRule,
    updates: Partial<Pick<QuantityDeliveryRule, 'minQuantity' | 'maxQuantity' | 'charge' | 'label' | 'active'>>
  ) => Promise<void>;
  onDeleteQuantityDeliveryRule?: (ruleId: string) => Promise<void>;
  onApplyDemoQuantityPreset?: () => Promise<void>;
}

export const AdminDeliverySettingsCard: React.FC<AdminDeliverySettingsCardProps> = ({
  deliverySettings,
  deliveryDestinations,
  onSaveDeliverySettings,
  onCreateDestination,
  onUpdateDestination,
  onDeleteDestination,
  quantityDeliveryConfig,
  quantityDeliveryRules = [],
  onSaveQuantityDeliveryConfig,
  onCreateQuantityDeliveryRule,
  onUpdateQuantityDeliveryRule,
  onDeleteQuantityDeliveryRule,
  onApplyDemoQuantityPreset,
}) => {
  // General settings (Others + Pickup + Free Delivery)
  const [othersEnabled, setOthersEnabled] = useState<boolean>(deliverySettings.othersEnabled);
  const [othersName, setOthersName] = useState<string>(deliverySettings.othersName);
  const [othersCharge, setOthersCharge] = useState<string>(String(deliverySettings.othersCharge));
  const [othersDescription, setOthersDescription] = useState<string>(
    deliverySettings.othersDescription
  );
  const [pickupEnabled, setPickupEnabled] = useState<boolean>(deliverySettings.pickupEnabled);
  const [freeDeliveryEnabled, setFreeDeliveryEnabled] = useState<boolean>(
    deliverySettings.freeDeliveryEnabled
  );
  const [freeDeliveryMinAmount, setFreeDeliveryMinAmount] = useState<string>(
    String(deliverySettings.freeDeliveryMinAmount)
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Add new destination form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCharge, setNewCharge] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creatingDest, setCreatingDest] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCharge, setEditCharge] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Search filter for unlimited list
  const [searchTerm, setSearchTerm] = useState('');

  // Inline feedback
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setOthersEnabled(deliverySettings.othersEnabled);
    setOthersName(deliverySettings.othersName);
    setOthersCharge(String(deliverySettings.othersCharge));
    setOthersDescription(deliverySettings.othersDescription);
    setPickupEnabled(deliverySettings.pickupEnabled);
    setFreeDeliveryEnabled(deliverySettings.freeDeliveryEnabled);
    setFreeDeliveryMinAmount(String(deliverySettings.freeDeliveryMinAmount));
  }, [deliverySettings]);

  const showSuccess = (msg: string) => {
    setError('');
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 4000);
  };

  const clearFeedback = () => {
    setError('');
    setSuccess('');
  };

  const filteredDestinations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return deliveryDestinations;
    return deliveryDestinations.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
    );
  }, [deliveryDestinations, searchTerm]);

  const handleCreate = async () => {
    clearFeedback();
    const cleanedName = normalizeDestinationText(newName, MAX_DESTINATION_NAME_LEN);
    if (!cleanedName) {
      setError('নতুন ডেলিভারি এলাকার নাম (Destination Name) লিখুন।');
      return;
    }
    const parsedCharge = Number(newCharge);
    if (
      newCharge.trim() === '' ||
      !Number.isFinite(parsedCharge) ||
      parsedCharge < 0 ||
      parsedCharge > MAX_DELIVERY_CHARGE_AMOUNT
    ) {
      setError(`ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
      return;
    }
    const dup = deliveryDestinations.some(
      (d) => normalizeDestinationText(d.name, MAX_DESTINATION_NAME_LEN) === cleanedName
    );
    if (dup) {
      setError(`"${cleanedName}" ইতিমধ্যে তালিকায় আছে। Edit বাটন দিয়ে চার্জ পরিবর্তন করুন।`);
      return;
    }

    setCreatingDest(true);
    try {
      await onCreateDestination({
        name: cleanedName,
        charge: parsedCharge,
        description: normalizeDestinationText(newDescription, MAX_DESTINATION_DESC_LEN),
        active: true,
        sortOrder: deliveryDestinations.length,
      });
      setNewName('');
      setNewCharge('');
      setNewDescription('');
      setShowAddForm(false);
      showSuccess(`"${cleanedName}" সফলভাবে ডেলিভারি তালিকায় যোগ হয়েছে।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'নতুন এলাকা যোগ করা যায়নি।');
    } finally {
      setCreatingDest(false);
    }
  };

  const startEdit = (dest: DeliveryDestination) => {
    clearFeedback();
    setConfirmDeleteId(null);
    setEditingId(dest.id);
    setEditName(dest.name);
    setEditCharge(String(dest.charge));
    setEditDescription(dest.description || '');
    setEditActive(dest.active);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const handleSaveEdit = async (dest: DeliveryDestination) => {
    clearFeedback();
    const cleanedName = normalizeDestinationText(editName, MAX_DESTINATION_NAME_LEN);
    if (!cleanedName) {
      setError('এলাকার নাম খালি রাখা যাবে না।');
      return;
    }
    const parsedCharge = Number(editCharge);
    if (
      editCharge.trim() === '' ||
      !Number.isFinite(parsedCharge) ||
      parsedCharge < 0 ||
      parsedCharge > MAX_DELIVERY_CHARGE_AMOUNT
    ) {
      setError(`ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
      return;
    }
    const dup = deliveryDestinations.some(
      (d) =>
        d.id !== dest.id &&
        normalizeDestinationText(d.name, MAX_DESTINATION_NAME_LEN) === cleanedName
    );
    if (dup) {
      setError(`"${cleanedName}" নামে আরেকটি এলাকা ইতিমধ্যে রয়েছে।`);
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateDestination(dest.id, {
        name: cleanedName,
        charge: parsedCharge,
        description: normalizeDestinationText(editDescription, MAX_DESTINATION_DESC_LEN),
        active: editActive,
        sortOrder: dest.sortOrder,
      });
      setEditingId(null);
      showSuccess(`"${cleanedName}" এলাকার তথ্য সফলভাবে আপডেট হয়েছে।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'এলাকার তথ্য আপডেট করা যায়নি।');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (dest: DeliveryDestination) => {
    clearFeedback();
    setTogglingId(dest.id);
    try {
      await onUpdateDestination(dest.id, {
        name: dest.name,
        charge: dest.charge,
        description: dest.description,
        active: !dest.active,
        sortOrder: dest.sortOrder,
      });
      showSuccess(
        `"${dest.name}" এখন ${!dest.active ? 'চালু' : 'বন্ধ'} করা হয়েছে।`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (dest: DeliveryDestination) => {
    clearFeedback();
    setDeletingId(dest.id);
    try {
      await onDeleteDestination(dest.id);
      setConfirmDeleteId(null);
      if (editingId === dest.id) setEditingId(null);
      showSuccess(`"${dest.name}" তালিকা থেকে মুছে ফেলা হয়েছে।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'এলাকাটি মুছে ফেলা যায়নি।');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveGeneralSettings = async () => {
    clearFeedback();
    const cleanedOthersName = normalizeDestinationText(othersName, MAX_DESTINATION_NAME_LEN);
    if (othersEnabled && !cleanedOthersName) {
      setError('Others অপশনের নাম লিখুন।');
      return;
    }
    const parsedOthersCharge = Number(othersCharge === '' ? 0 : othersCharge);
    if (
      !Number.isFinite(parsedOthersCharge) ||
      parsedOthersCharge < 0 ||
      parsedOthersCharge > MAX_DELIVERY_CHARGE_AMOUNT
    ) {
      setError(`Others ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
      return;
    }
    const parsedFreeMin = Number(freeDeliveryMinAmount === '' ? 0 : freeDeliveryMinAmount);
    if (
      freeDeliveryEnabled &&
      (!Number.isFinite(parsedFreeMin) ||
        parsedFreeMin < 0 ||
        parsedFreeMin > MAX_FREE_DELIVERY_MIN_AMOUNT)
    ) {
      setError('ফ্রি ডেলিভারির ন্যূনতম টাকার পরিমাণ সঠিকভাবে লিখুন।');
      return;
    }

    setSavingSettings(true);
    try {
      await onSaveDeliverySettings({
        othersEnabled,
        othersName: cleanedOthersName || 'অন্যান্য এলাকা',
        othersCharge: parsedOthersCharge,
        othersDescription: normalizeDestinationText(othersDescription, MAX_DESTINATION_DESC_LEN),
        pickupEnabled,
        freeDeliveryEnabled,
        freeDeliveryMinAmount: Math.max(0, parsedFreeMin || 0),
      });
      showSuccess('Others, Pickup ও ফ্রি ডেলিভারি সেটিংস সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ডেলিভারি সেটিংস সংরক্ষণ করা যায়নি।'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const freeMinPreview = Math.max(0, Number(freeDeliveryMinAmount) || 0);
  const othersChargePreview = Math.max(0, Number(othersCharge) || 0);

  return (
    <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
      {/* Premium Header */}
      <div className="bg-[var(--theme-footer-bg)] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-primary)] border border-[var(--theme-btn-secondary)]/30 text-[var(--theme-badge)] flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              Dynamic Delivery Charge Management
            </h2>
            <p className="text-xs text-[var(--theme-sidebar-text-muted)] mt-0.5 leading-relaxed">
              যেকোনো শহর বা এলাকা নিজের মতো যোগ করুন, এডিট করুন বা মুছে ফেলুন। কোনো এলাকার নাম আগে থেকে ফিক্সড করা নেই।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            clearFeedback();
            setShowAddForm((v) => !v);
          }}
          className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-secondary)] text-[#FFFFFF] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--theme-btn-secondary)] transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন এলাকা যোগ করুন</span>
        </button>
      </div>

      <div className="p-5 space-y-6">
        {/* Inline Feedback */}
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Add New Destination Drawer */}
        {showAddForm && (
          <div className="rounded-2xl bg-[var(--theme-bg-soft)] border-2 border-[var(--theme-btn-secondary)]/25 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-[var(--theme-heading)]">
                নতুন ডেলিভারি এলাকা যোগ করুন
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label="বন্ধ করুন"
                className="w-8 h-8 rounded-lg bg-white border border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)] flex items-center justify-center hover:bg-[var(--theme-bg-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[var(--theme-heading)]">
                  Destination Name (এলাকার নাম) *
                </span>
                <input
                  type="text"
                  maxLength={MAX_DESTINATION_NAME_LEN}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="এলাকা বা জেলার নাম লিখুন"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-medium text-[var(--theme-heading)]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[var(--theme-heading)]">
                  Delivery Charge (টাকা) *
                </span>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--theme-text-secondary)]">
                    ৳
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={MAX_DELIVERY_CHARGE_AMOUNT}
                    step="1"
                    value={newCharge}
                    onChange={(e) => setNewCharge(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-8 pr-3 text-sm font-mono-num font-bold text-[var(--theme-heading)]"
                  />
                </div>
              </label>
            </div>
            <label className="space-y-1 text-xs block">
              <span className="font-semibold text-[var(--theme-text-secondary)]">
                Description / বিস্তারিত (ঐচ্ছিক)
              </span>
              <input
                type="text"
                maxLength={MAX_DESTINATION_DESC_LEN}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="যেমন: ডেলিভারির সম্ভাব্য সময় বা কুরিয়ার নির্দেশনা"
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm text-[var(--theme-heading)]"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[38px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-white text-xs font-semibold text-[var(--theme-text-secondary)]"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleCreate}
                disabled={creatingDest}
                className="min-h-[38px] px-5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60"
              >
                {creatingDest ? 'সেভ হচ্ছে...' : 'Save Area'}
              </button>
            </div>
          </div>
        )}

        {/* Section 1: Unlimited Delivery Destinations List */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[var(--theme-heading)]" />
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">
                সংরক্ষিত ডেলিভারি এলাকা ({deliveryDestinations.length})
              </h3>
            </div>
            {deliveryDestinations.length > 4 && (
              <div className="relative sm:w-64">
                <Search className="w-3.5 h-3.5 text-[var(--theme-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="এলাকা খুঁজুন..."
                  className="w-full min-h-[36px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] pl-8 pr-3 text-xs"
                />
              </div>
            )}
          </div>

          {deliveryDestinations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-4 py-6 text-center space-y-2">
              <MapPin className="w-6 h-6 text-[var(--theme-text-muted)] mx-auto" />
              <div className="text-xs font-bold text-[var(--theme-text-primary)]">
                এখনো কোনো নির্দিষ্ট ডেলিভারি এলাকা যোগ করা হয়নি
              </div>
              <p className="text-[11px] text-[var(--theme-text-secondary)] max-w-md mx-auto leading-relaxed">
                উপরের <strong>&ldquo;নতুন এলাকা যোগ করুন&rdquo;</strong> বাটনে চাপ দিয়ে আপনার ব্যবসার প্রধান শহর এবং অন্যান্য এলাকার নাম ও চার্জ যোগ করুন।
              </p>
            </div>
          ) : filteredDestinations.length === 0 ? (
            <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] px-4 py-4 text-center text-xs text-[var(--theme-text-secondary)]">
              &ldquo;{searchTerm}&rdquo; নামে কোনো এলাকা পাওয়া যায়নি।
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredDestinations.map((dest) => {
                const isEditing = editingId === dest.id;
                const isConfirmDelete = confirmDeleteId === dest.id;
                return (
                  <div
                    key={dest.id}
                    className={`rounded-2xl border p-3.5 sm:p-4 transition ${
                      dest.active
                        ? 'bg-white border-[var(--theme-border)]'
                        : 'bg-[var(--theme-bg)] border-[var(--theme-border)] opacity-80'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <label className="space-y-1 text-xs">
                            <span className="font-bold text-[var(--theme-heading)]">Destination Name *</span>
                            <input
                              type="text"
                              maxLength={MAX_DESTINATION_NAME_LEN}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-semibold"
                            />
                          </label>
                          <label className="space-y-1 text-xs">
                            <span className="font-bold text-[var(--theme-heading)]">Delivery Charge (৳) *</span>
                            <input
                              type="number"
                              min={0}
                              max={MAX_DELIVERY_CHARGE_AMOUNT}
                              step="1"
                              value={editCharge}
                              onChange={(e) => setEditCharge(e.target.value)}
                              className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num font-bold"
                            />
                          </label>
                        </div>
                        <label className="space-y-1 text-xs block">
                          <span className="font-semibold text-[var(--theme-text-secondary)]">Description</span>
                          <input
                            type="text"
                            maxLength={MAX_DESTINATION_DESC_LEN}
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            placeholder="বিস্তারিত / নোট (ঐচ্ছিক)"
                            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
                          />
                        </label>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={editActive}
                            onClick={() => setEditActive((v) => !v)}
                            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border ${
                              editActive
                                ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                                : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
                            }`}
                          >
                            {editActive ? 'অবস্থা: চালু' : 'অবস্থা: বন্ধ'}
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={cancelEdit}
                              className="min-h-[36px] px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-white text-xs font-semibold text-[var(--theme-text-secondary)]"
                            >
                              বাতিল
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => handleSaveEdit(dest)}
                              className="min-h-[36px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60"
                            >
                              {savingEdit ? 'সেভ হচ্ছে...' : 'Save'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-[var(--theme-heading)] break-words">
                                {dest.name}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-lg bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] text-xs font-mono-num font-bold border border-[var(--theme-border-strong)]">
                                {dest.charge === 0 ? 'ফ্রি (৳0)' : formatBDT(dest.charge)}
                              </span>
                              {!dest.active && (
                                <span className="px-2 py-0.5 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold">
                                  বন্ধ
                                </span>
                              )}
                            </div>
                            {dest.description && (
                              <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                                {dest.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={dest.active}
                              disabled={togglingId === dest.id}
                              onClick={() => handleToggleActive(dest)}
                              className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition ${
                                dest.active
                                  ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                                  : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
                              }`}
                            >
                              {dest.active ? 'চালু' : 'বন্ধ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(dest)}
                              className="min-h-[34px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1 hover:bg-[var(--theme-accent-soft)]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                clearFeedback();
                                setConfirmDeleteId(isConfirmDelete ? null : dest.id);
                              }}
                              aria-label={`${dest.name} মুছুন`}
                              className="min-h-[34px] min-w-[34px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {isConfirmDelete && (
                          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-rose-900">
                              &ldquo;{dest.name}&rdquo; এলাকাটি ডিলিট করতে চান? (পুরোনো অর্ডার অপরিবর্তিত থাকবে)
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[30px] px-3 rounded-lg bg-white border border-[var(--theme-border-strong)] font-semibold text-[var(--theme-text-secondary)]"
                              >
                                বাতিল
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === dest.id}
                                onClick={() => handleConfirmDelete(dest)}
                                className="min-h-[30px] px-3 rounded-lg bg-rose-700 text-white font-bold hover:bg-rose-800 disabled:opacity-60"
                              >
                                {deletingId === dest.id ? 'মুছছে...' : 'Delete'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Section 2: Customizable Others Option */}
        <div className="rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-soft)] p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white border border-[var(--theme-border-strong)] text-[var(--theme-heading)] flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--theme-heading)]">
                  Others অপশন (তালিকার বাইরের এলাকা)
                </div>
                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5 leading-relaxed">
                  কাস্টমারের এলাকা উপরের তালিকায় না থাকলে এই অপশনটি নির্বাচন করবেন। আপনি নিজেই এর নাম, চার্জ ও বিবরণ পরিবর্তন করতে পারবেন।
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={othersEnabled}
              onClick={() => {
                clearFeedback();
                setOthersEnabled((v) => !v);
              }}
              className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition shrink-0 ${
                othersEnabled
                  ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                  : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
              }`}
            >
              {othersEnabled ? 'চালু' : 'বন্ধ'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="space-y-1 text-xs">
              <span className="font-bold text-[var(--theme-heading)]">
                Others Option Name (কাস্টমার যে নাম দেখবে)
              </span>
              <input
                type="text"
                maxLength={MAX_DESTINATION_NAME_LEN}
                value={othersName}
                onChange={(e) => {
                  clearFeedback();
                  setOthersName(e.target.value);
                }}
                placeholder="যেমন: শহরের বাইরে / অন্যান্য এলাকা"
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-semibold text-[var(--theme-heading)]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--theme-heading)]">Others Delivery Charge (৳)</span>
                <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                  {formatBDT(othersChargePreview)}
                </span>
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--theme-text-secondary)]">
                  ৳
                </span>
                <input
                  type="number"
                  min={0}
                  max={MAX_DELIVERY_CHARGE_AMOUNT}
                  step="1"
                  value={othersCharge}
                  onChange={(e) => {
                    clearFeedback();
                    setOthersCharge(e.target.value);
                  }}
                  placeholder="0"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-8 pr-3 text-sm font-mono-num font-bold text-[var(--theme-heading)]"
                />
              </div>
            </label>
          </div>
          <label className="space-y-1 text-xs block">
            <span className="font-semibold text-[var(--theme-text-secondary)]">
              Others Description / বিবরণ (ঐচ্ছিক)
            </span>
            <input
              type="text"
              maxLength={MAX_DESTINATION_DESC_LEN}
              value={othersDescription}
              onChange={(e) => {
                clearFeedback();
                setOthersDescription(e.target.value);
              }}
              placeholder="যেমন: কুরিয়ারের মাধ্যমে সারা দেশে ডেলিভারি"
              className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm text-[var(--theme-heading)]"
            />
          </label>
        </div>

        {/* Section 3: Store Pickup & Free Delivery */}
        <div className="space-y-3">
          <div className="rounded-2xl border border-[var(--theme-border)] bg-white p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] text-[var(--theme-heading)] flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                  দোকান থেকে সংগ্রহ (Pickup) — ৳0
                </div>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">
                  চালু থাকলে কাস্টমার সরাসরি দোকান থেকে পণ্য নেওয়ার ফ্রি অপশন দেখতে পাবেন।
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={pickupEnabled}
              onClick={() => {
                clearFeedback();
                setPickupEnabled((v) => !v);
              }}
              className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition shrink-0 ${
                pickupEnabled
                  ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                  : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
              }`}
            >
              {pickupEnabled ? 'চালু' : 'বন্ধ'}
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                  ফ্রি ডেলিভারি অফার (Free Delivery)
                </div>
                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
                  নির্দিষ্ট পরিমাণ টাকার অর্ডার করলে ডেলিভারি চার্জ স্বয়ংক্রিয়ভাবে ৳0 হবে।
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={freeDeliveryEnabled}
                onClick={() => {
                  clearFeedback();
                  setFreeDeliveryEnabled((v) => !v);
                }}
                className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition shrink-0 ${
                  freeDeliveryEnabled
                    ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                    : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
                }`}
              >
                {freeDeliveryEnabled ? 'চালু' : 'বন্ধ'}
              </button>
            </div>
            {freeDeliveryEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--theme-border)]">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[var(--theme-heading)]">
                    ন্যূনতম অর্ডার মূল্য (৳)
                  </span>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--theme-text-secondary)]">
                      ৳
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={MAX_FREE_DELIVERY_MIN_AMOUNT}
                      step="1"
                      value={freeDeliveryMinAmount}
                      onChange={(e) => {
                        clearFeedback();
                        setFreeDeliveryMinAmount(e.target.value);
                      }}
                      placeholder="0"
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-8 pr-3 text-sm font-mono-num font-bold text-[var(--theme-heading)]"
                    />
                  </div>
                </label>
                <div className="flex items-end">
                  <p className="text-[11px] text-[var(--theme-heading)] bg-white border border-[var(--theme-border-strong)] rounded-xl px-3 py-2.5 w-full leading-relaxed">
                    {freeMinPreview > 0
                      ? `${formatBDT(freeMinPreview)} বা তার বেশি মূল্যের অর্ডারে ডেলিভারি ফ্রি হবে।`
                      : '০ দেওয়া থাকায় সব অর্ডারেই ডেলিভারি চার্জ ফ্রি থাকবে।'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Save Button Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-[var(--theme-bg-soft)]">
          <p className="text-[11px] text-[var(--theme-text-secondary)] leading-relaxed">
            শুধুমাত্র অ্যাডমিন (Owner) পরিবর্তন করতে পারবেন। পুরোনো অর্ডারের চার্জ কখনো পরিবর্তন হবে না এবং Firestore Security Rules-এ নতুন অর্ডারের চার্জ স্বয়ংক্রিয়ভাবে যাচাই হবে।
          </p>
          <button
            type="button"
            onClick={handleSaveGeneralSettings}
            disabled={savingSettings}
            className="min-h-[44px] px-6 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-sm font-bold hover:bg-[var(--theme-btn-secondary-hover)] hover:text-white transition disabled:opacity-60 shrink-0"
          >
            {savingSettings ? 'সংরক্ষণ হচ্ছে...' : 'Save Settings'}
          </button>
        </div>
      </div>

      {/* Quantity-Based Dynamic Delivery Rules for Shopping Cart */}
      {quantityDeliveryConfig &&
        onSaveQuantityDeliveryConfig &&
        onCreateQuantityDeliveryRule &&
        onUpdateQuantityDeliveryRule &&
        onDeleteQuantityDeliveryRule &&
        onApplyDemoQuantityPreset && (
          <AdminQuantityDeliveryRulesCard
            config={quantityDeliveryConfig}
            rules={quantityDeliveryRules}
            onSaveConfig={onSaveQuantityDeliveryConfig}
            onCreateRule={onCreateQuantityDeliveryRule}
            onUpdateRule={onUpdateQuantityDeliveryRule}
            onDeleteRule={onDeleteQuantityDeliveryRule}
            onApplyDemoPreset={onApplyDemoQuantityPreset}
          />
        )}
    </div>
  );
};
