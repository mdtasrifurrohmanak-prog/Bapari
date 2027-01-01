import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  changeAuthorizedUserEmail,
  inviteOrUpdateAuthorizedUser,
  removeAuthorizedInvite,
} from '../firebase/cloudStore';
import { BOOTSTRAPPED_OWNER_EMAIL } from '../firebase/config';
import type { AuthorizedUserInvite, UserRoleProfile, UserRoleType } from '../types/business';
import { parseAuthorizedGmail } from '../utils/security';

interface StaffManagementViewProps {
  invites: AuthorizedUserInvite[];
  userRoles: UserRoleProfile[];
  actor: UserRoleProfile;
}

type AccessFilter = 'all' | 'owner' | 'staff-active' | 'disabled';

export const StaffManagementView: React.FC<StaffManagementViewProps> = ({
  invites,
  userRoles,
  actor,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRoleType>('staff');
  const [allowPurchasePrice, setAllowPurchasePrice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [filter, setFilter] = useState<AccessFilter>('all');
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editGmail, setEditGmail] = useState('');
  const [editRole, setEditRole] = useState<UserRoleType>('staff');
  const [editAllowPurchase, setEditAllowPurchase] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  const rootEmailLower = BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();
  const actorIsRoot = actor.email.trim().toLowerCase() === rootEmailLower;

  const stats = useMemo(() => {
    const total = invites.length;
    const owners = invites.filter((i) => i.role === 'owner' && i.active).length;
    const activeStaff = invites.filter((i) => i.role === 'staff' && i.active).length;
    const disabled = invites.filter((i) => !i.active).length;
    return { total, owners, activeStaff, disabled };
  }, [invites]);

  const filteredInvites = useMemo(() => {
    const sorted = [...invites].sort((a, b) => {
      const aRoot = a.email.toLowerCase() === rootEmailLower ? 0 : 1;
      const bRoot = b.email.toLowerCase() === rootEmailLower ? 0 : 1;
      if (aRoot !== bRoot) return aRoot - bRoot;
      if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, 'bn');
    });
    if (filter === 'owner') return sorted.filter((i) => i.role === 'owner');
    if (filter === 'staff-active') return sorted.filter((i) => i.role === 'staff' && i.active);
    if (filter === 'disabled') return sorted.filter((i) => !i.active);
    return sorted;
  }, [invites, filter, rootEmailLower]);

  const canManageEntry = (inv: AuthorizedUserInvite): boolean => {
    const invLower = inv.email.toLowerCase();
    if (invLower === rootEmailLower) return false;
    if (inv.role === 'owner' && !actorIsRoot) return false;
    return true;
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    const parsed = parseAuthorizedGmail(email);
    if (!parsed.valid) {
      setError(parsed.error || 'সঠিক Gmail ঠিকানা লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      await inviteOrUpdateAuthorizedUser({
        email: parsed.normalized,
        displayName,
        role,
        active: true,
        permissions:
          role === 'staff' ? { viewPurchasePrice: allowPurchasePrice } : { viewPurchasePrice: true },
        existingRoles: userRoles,
        actor,
      });
      setMessage(`${parsed.normalized} সফলভাবে অনুমোদিত তালিকায় যুক্ত হয়েছে।`);
      setEmail('');
      setDisplayName('');
      setRole('staff');
      setAllowPurchasePrice(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইউজার যোগ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (inv: AuthorizedUserInvite) => {
    setError('');
    setMessage('');
    setConfirmDeleteEmail(null);
    setEditingEmail(inv.email);
    setEditName(inv.displayName);
    setEditGmail(inv.email);
    setEditRole(inv.role);
    setEditAllowPurchase(inv.role === 'owner' || inv.permissions?.viewPurchasePrice === true);
  };

  const cancelEdit = () => {
    setEditingEmail(null);
    setEditName('');
    setEditGmail('');
  };

  const handleSaveEdit = async (inv: AuthorizedUserInvite) => {
    setError('');
    setMessage('');
    const parsed = parseAuthorizedGmail(editGmail);
    if (!parsed.valid) {
      setError(parsed.error || 'সঠিক Gmail ঠিকানা লিখুন।');
      return;
    }

    setSavingEdit(true);
    try {
      await changeAuthorizedUserEmail({
        oldEmail: inv.email,
        newEmail: parsed.normalized,
        displayName: editName.trim() || inv.displayName,
        role: editRole,
        active: inv.active,
        permissions:
          editRole === 'staff'
            ? { viewPurchasePrice: editAllowPurchase }
            : { viewPurchasePrice: true },
        existingRoles: userRoles,
        actor,
      });
      setMessage(
        parsed.normalized !== inv.email.toLowerCase()
          ? `Gmail পরিবর্তন করে ${parsed.normalized} করা হয়েছে। পুরোনো Gmail-এর অ্যাক্সেস সাথে সাথে বন্ধ হয়েছে।`
          : `${editName.trim() || inv.displayName}-এর তথ্য সফলভাবে আপডেট হয়েছে।`
      );
      setEditingEmail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'তথ্য আপডেট করা যায়নি।');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (inv: AuthorizedUserInvite) => {
    setError('');
    setMessage('');
    setBusyEmail(inv.email);
    try {
      await inviteOrUpdateAuthorizedUser({
        email: inv.email,
        displayName: inv.displayName,
        role: inv.role,
        active: !inv.active,
        permissions: inv.permissions,
        existingRoles: userRoles,
        actor,
      });
      setMessage(
        inv.active
          ? `${inv.email}-এর Access বন্ধ করা হয়েছে।`
          : `${inv.email}-এর Access আবার চালু করা হয়েছে।`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পরিবর্তন করা যায়নি।');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleTogglePurchasePrice = async (inv: AuthorizedUserInvite) => {
    setError('');
    setMessage('');
    setBusyEmail(inv.email);
    const nextValue = !(inv.permissions?.viewPurchasePrice === true);
    try {
      await inviteOrUpdateAuthorizedUser({
        email: inv.email,
        displayName: inv.displayName,
        role: inv.role,
        active: inv.active,
        permissions: { viewPurchasePrice: nextValue },
        existingRoles: userRoles,
        actor,
      });
      setMessage(
        nextValue
          ? `${inv.displayName}-কে ক্রয়মূল্য দেখার অনুমতি দেওয়া হয়েছে।`
          : `${inv.displayName}-এর ক্রয়মূল্য দেখার অনুমতি বন্ধ করা হয়েছে।`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অনুমতি পরিবর্তন করা যায়নি।');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleRemove = async (inv: AuthorizedUserInvite) => {
    setError('');
    setMessage('');
    setBusyEmail(inv.email);
    try {
      await removeAuthorizedInvite(inv.email, userRoles, actor);
      setConfirmDeleteEmail(null);
      setMessage(`${inv.email} অনুমোদিত তালিকা থেকে মুছে ফেলা হয়েছে এবং Access বন্ধ করা হয়েছে।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।');
    } finally {
      setBusyEmail(null);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header & Explanation Card */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5 text-[var(--theme-heading)]">
            <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-primary)]/10 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--theme-heading)]">
                Staff &amp; Access Management
              </h2>
              <p className="text-xs text-[var(--theme-text-secondary)]">স্টাফ ও অনুমোদিত Gmail অ্যাক্সেস ব্যবস্থাপনা</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--theme-success)] bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-2.5 py-1 rounded-lg self-start sm:self-auto">
            <Lock className="w-3.5 h-3.5" />
            <span>সার্ভার-সাইড সুরক্ষা সক্রিয়</span>
          </span>
        </div>

        <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
          শুধু মূল মালিক (Owner/Admin) এখানে নতুন Gmail যুক্ত, পরিবর্তন, Role নির্ধারণ, বন্ধ বা মুছে ফেলতে পারবেন। অনুমোদিত ব্যবহারকারী লগইন পেজে শুধু তার Gmail লিখবেন — সিস্টেম ইনবক্সে একটি নিরাপদ যাচাই লিংক (Magic Link) পাঠাবে এবং মালিকানা নিশ্চিত হওয়ার পরই ড্যাশবোর্ডে প্রবেশ করা যাবে।
        </p>

        {/* Access Summary Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
            <div className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">মোট অনুমোদিত</div>
            <div className="text-xl font-mono-num font-bold text-[var(--theme-heading)] mt-0.5">
              {stats.total}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)]">
            <div className="text-[11px] text-[var(--theme-success)] font-semibold">মালিক (Owner)</div>
            <div className="text-xl font-mono-num font-bold text-[var(--theme-success)] mt-0.5">
              {stats.owners}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white border border-[var(--theme-border)]">
            <div className="text-[11px] text-[var(--theme-heading)] font-semibold">সক্রিয় Staff</div>
            <div className="text-xl font-mono-num font-bold text-[var(--theme-heading)] mt-0.5">
              {stats.activeStaff}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
            <div className="text-[11px] text-rose-800 font-semibold">বন্ধ Access</div>
            <div className="text-xl font-mono-num font-bold text-rose-700 mt-0.5">
              {stats.disabled}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[var(--theme-success-bg)]/70 border border-[var(--theme-success-border)]">
            <div className="font-bold text-[var(--theme-success)] mb-1">মালিক / মেইন অ্যাডমিন (Owner)</div>
            <ul className="space-y-1 text-[var(--theme-success)]">
              <li>• পণ্যের ক্রয়মূল্য ও লাভ-ক্ষতির হিসাব দেখা</li>
              <li>• জুতা, পাঞ্জাবি ও থ্রি পিস পণ্য যোগ, এডিট ও ডিলিট</li>
              <li>• স্টাফদের Gmail অনুমোদন, পরিবর্তন ও বন্ধ করা</li>
              <li>• ইনভয়েস বাতিল, রিপোর্ট ও ব্যাকআপ নিয়ন্ত্রণ</li>
            </ul>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
            <div className="font-bold text-[var(--theme-heading)] mb-1">স্টাফ / ক্যাশিয়ার (Staff)</div>
            <ul className="space-y-1 text-[var(--theme-text-secondary)]">
              <li>• নতুন ইনভয়েস তৈরি ও কাস্টমার পেমেন্ট গ্রহণ</li>
              <li>• নিজে নিজের অ্যাক্সেস তৈরি করতে পারবে না</li>
              <li>• মালিকের Permission পরিবর্তন বা বন্ধ করতে পারবে না</li>
              <li>• ক্রয়মূল্য গোপন থাকে (মালিক অনুমতি দিলে দৃশ্যমান)</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Add New Gmail Form */}
      <form
        onSubmit={handleInvite}
        className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-4"
        noValidate
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--theme-heading)]">
          <UserPlus className="w-4 h-4 text-[var(--theme-heading)]" />
          <span>নতুন Gmail অনুমোদন করুন</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">ইউজারের নাম *</label>
            <input
              type="text"
              required
              placeholder="যেমন: সোহেল (ক্যাশিয়ার)"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)] focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/25"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
              Gmail Address *
            </label>
            <input
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              placeholder="staff@gmail.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)] focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/25"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">ভূমিকা (Role)</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRoleType)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-semibold focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            >
              <option value="staff">স্টাফ (Staff / POS)</option>
              <option value="owner">সহ-মালিক (Owner)</option>
            </select>
          </div>
        </div>

        {role === 'staff' && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              checked={allowPurchasePrice}
              onChange={(e) => setAllowPurchasePrice(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--theme-btn-primary)]"
            />
            <span>
              <strong>ক্রয়মূল্য দেখার বিশেষ অনুমতি দিন:</strong> এই স্টাফ পণ্যের ক্রয়মূল্য দেখতে পারবে, তবে ক্রয়মূল্য পরিবর্তন বা লাভ-ক্ষতির হিসাব দেখতে পারবে না।
            </span>
          </label>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[46px] px-5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 inline-flex items-center gap-2"
        >
          <UserPlus className="w-4 h-4" />
          <span>{submitting ? 'যুক্ত হচ্ছে...' : 'Gmail অনুমোদন দিন'}</span>
        </button>
      </form>

      {/* Authorized Gmail List */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[var(--theme-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <h3 className="text-sm font-bold text-[var(--theme-heading)]">
            অনুমোদিত Gmail তালিকা ({filteredInvites.length})
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: `সব (${stats.total})` },
                { id: 'owner', label: `Owner (${stats.owners})` },
                { id: 'staff-active', label: `সক্রিয় Staff (${stats.activeStaff})` },
                { id: 'disabled', label: `বন্ধ (${stats.disabled})` },
              ] as Array<{ id: AccessFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold transition ${
                  filter === tab.id
                    ? 'bg-[var(--theme-btn-primary)] text-white'
                    : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredInvites.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--theme-text-secondary)]">
            এই ফিল্টারে কোনো অনুমোদিত Gmail পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-[var(--theme-bg-soft)]">
            {filteredInvites.map((inv) => {
              const isRoot = inv.email.toLowerCase() === rootEmailLower;
              const manageable = canManageEntry(inv);
              const claimed = userRoles.find(
                (r) => r.email.toLowerCase() === inv.email.toLowerCase()
              );
              const canViewCost = inv.role === 'owner' || inv.permissions?.viewPurchasePrice === true;
              const isEditing = editingEmail === inv.email;
              const isConfirmingDelete = confirmDeleteEmail === inv.email;
              const isBusy = busyEmail === inv.email;

              return (
                <div key={inv.email} className="px-4 py-3.5 space-y-3">
                  {isEditing ? (
                    <div className="p-3.5 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border-strong)] space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-bold text-[var(--theme-heading)]">
                          তথ্য / Gmail / Role পরিবর্তন করুন
                        </div>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="p-1 rounded-lg text-[var(--theme-text-secondary)] hover:bg-white"
                          aria-label="বন্ধ করুন"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                            নাম
                          </label>
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                            Gmail Address
                          </label>
                          <input
                            type="email"
                            value={editGmail}
                            onChange={(e) => setEditGmail(e.target.value)}
                            className="w-full min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-xs font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                            Role
                          </label>
                          <select
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value as UserRoleType)}
                            className="w-full min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-xs font-semibold"
                          >
                            <option value="staff">স্টাফ (Staff)</option>
                            <option value="owner">সহ-মালিক (Owner)</option>
                          </select>
                        </div>
                      </div>

                      {editRole === 'staff' && (
                        <label className="flex items-center gap-2 text-xs text-[var(--theme-heading)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editAllowPurchase}
                            onChange={(e) => setEditAllowPurchase(e.target.checked)}
                            className="h-4 w-4 accent-[var(--theme-btn-primary)]"
                          />
                          <span>ক্রয়মূল্য দেখার অনুমতি চালু রাখুন</span>
                        </label>
                      )}

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(inv)}
                          disabled={savingEdit}
                          className="min-h-[38px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{savingEdit ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="min-h-[38px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-white text-xs font-semibold text-[var(--theme-text-secondary)]"
                        >
                          বাতিল
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[var(--theme-heading)]">{inv.displayName}</span>
                          <span className="text-xs font-bold text-[var(--theme-heading)]">
                            {isRoot
                              ? '· প্রধান OWNER'
                              : inv.role === 'owner'
                                ? '· OWNER'
                                : '· STAFF'}
                          </span>
                          <span
                            className={`text-xs font-bold ${
                              inv.active ? 'text-[var(--theme-success)]' : 'text-rose-700'
                            }`}
                          >
                            {inv.active ? '· সক্রিয়' : '· Access বন্ধ'}
                          </span>
                          {inv.role === 'staff' && (
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                                canViewCost
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)]'
                              }`}
                            >
                              {canViewCost ? 'ক্রয়মূল্য: দৃশ্যমান' : 'ক্রয়মূল্য: গোপন'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--theme-text-secondary)] mt-0.5 font-mono-num break-all">
                          {inv.email}{' '}
                          {claimed ? '· ভেরিফায়েড ও লগইন সম্পন্ন' : '· প্রথম লগইন যাচাইয়ের অপেক্ষায়'}
                        </div>
                      </div>

                      {isRoot ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--theme-success)] bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-2.5 py-1.5 rounded-lg shrink-0 self-start sm:self-auto">
                          <Lock className="w-3.5 h-3.5" />
                          <span>সুরক্ষিত মূল মালিক</span>
                        </span>
                      ) : !manageable ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--theme-text-secondary)] bg-[var(--theme-bg-soft)] px-2.5 py-1.5 rounded-lg shrink-0 self-start sm:self-auto">
                          <Lock className="w-3.5 h-3.5" />
                          <span>মূল মালিক নিয়ন্ত্রিত</span>
                        </span>
                      ) : isConfirmingDelete ? (
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <span className="text-xs font-bold text-rose-800">মুছে ফেলবেন?</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemove(inv)}
                            className="min-h-[36px] px-3 rounded-lg bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 disabled:opacity-60"
                          >
                            {isBusy ? 'মুছছে...' : 'হ্যাঁ, মুছুন'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEmail(null)}
                            className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border-strong)] bg-white text-xs font-semibold text-[var(--theme-text-secondary)]"
                          >
                            না
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startEdit(inv)}
                            className="min-h-[36px] px-2.5 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[var(--theme-bg)]"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                            <span>এডিট</span>
                          </button>
                          {inv.role === 'staff' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleTogglePurchasePrice(inv)}
                              className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${
                                canViewCost
                                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                  : 'border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] hover:bg-[var(--theme-bg)]'
                              }`}
                            >
                              {canViewCost ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                              )}
                              <span>{canViewCost ? 'ক্রয়মূল্য বন্ধ' : 'ক্রয়মূল্য দিন'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(inv)}
                            className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${
                              inv.active
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                                : 'border-[var(--theme-success-border)] bg-[var(--theme-success-bg)] text-[var(--theme-success)] hover:bg-[#D1FAE5]'
                            }`}
                          >
                            {inv.active ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" />
                            )}
                            <span>{inv.active ? 'Access বন্ধ' : 'সক্রিয় করুন'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteEmail(inv.email)}
                            className="min-h-[36px] min-w-[36px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                            aria-label="মুছুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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
    </div>
  );
};
