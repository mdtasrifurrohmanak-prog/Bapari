import React, { useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Clock,
  X,
} from 'lucide-react';
import type { AppNotification } from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import {
  isWebNotificationSupported,
  requestWebNotificationPermission,
} from '../utils/orders';

interface NotificationDrawerProps {
  open: boolean;
  title: string;
  notifications: AppNotification[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onSelectNotification?: (ntf: AppNotification) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  title,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onSelectNotification,
}) => {
  const [pushStatus, setPushStatus] = useState<string>(() => {
    if (!isWebNotificationSupported()) return 'unsupported';
    return Notification.permission;
  });

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleEnableBrowserAlerts = async () => {
    const res = await requestWebNotificationPermission();
    setPushStatus(res);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[var(--theme-popup-bg)] shadow-2xl border-l border-[var(--theme-border)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-3 pt-safe">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-5 h-5 text-[var(--theme-on-dark-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">{title}</h2>
              <p className="text-[11px] text-[var(--theme-border-strong)]">
                {unreadCount > 0 ? `${unreadCount}টি অপঠিত নোটিফিকেশন` : 'সব পড়া হয়েছে'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>সব পড়ুন</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/15 flex items-center justify-center"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Optional Browser Push Permission Strip */}
        <div className="px-4 py-2.5 bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)] flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-[var(--theme-text-primary)] min-w-0">
            <BellRing className="w-3.5 h-3.5 text-[var(--theme-heading)] shrink-0" />
            <span className="truncate">
              {pushStatus === 'granted'
                ? 'ব্রাউজার অ্যালার্ট চালু আছে'
                : pushStatus === 'denied'
                  ? 'ব্রাউজার নোটিফিকেশন ব্লক করা আছে'
                  : pushStatus === 'unsupported'
                    ? 'ইন-অ্যাপ রিয়েল-টাইম নোটিফিকেশন চালু'
                    : 'অ্যাপে রিয়েল-টাইম অ্যালার্ট পেতে অনুমতি দিন'}
            </span>
          </div>
          {pushStatus === 'default' && (
            <button
              type="button"
              onClick={handleEnableBrowserAlerts}
              className="px-2.5 py-1 rounded-lg bg-[var(--theme-btn-primary)] text-white font-bold whitespace-nowrap shrink-0 hover:bg-[var(--theme-btn-primary-hover)]"
            >
              চালু করুন
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--theme-bg-soft)]">
          {notifications.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-[var(--theme-text-secondary)]">
              <Bell className="w-8 h-8 mx-auto text-[var(--theme-border-strong)]" />
              <p className="text-sm font-semibold text-[var(--theme-heading)]">কোনো নোটিফিকেশন নেই</p>
              <p className="text-xs">নতুন অর্ডার বা আপডেট এলে এখানে সাথে সাথে দেখতে পাবেন।</p>
            </div>
          ) : (
            notifications.map((ntf) => {
              const isAlert =
                ntf.eventType === 'STOCK_SHORTAGE' ||
                ntf.eventType === 'CUSTOMER_CANCELLED' ||
                ntf.eventType === 'ORDER_CANCELLED';
              const isHighlight =
                ntf.eventType === 'NEW_ORDER_REQUEST' ||
                ntf.eventType === 'READY_FOR_CONFIRMATION' ||
                ntf.eventType === 'ORDER_CONFIRMED';

              return (
                <button
                  key={ntf.id}
                  type="button"
                  onClick={() => {
                    if (!ntf.read) onMarkRead(ntf.id);
                    onSelectNotification?.(ntf);
                  }}
                  className={`w-full text-left px-4 py-3.5 transition space-y-1 ${
                    ntf.read ? 'bg-white hover:bg-[var(--theme-bg)]' : 'bg-[var(--theme-bg-soft)] hover:bg-[var(--theme-accent-soft)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {!ntf.read && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isAlert
                              ? 'bg-rose-500'
                              : isHighlight
                                ? 'bg-[var(--theme-btn-secondary)]'
                                : 'bg-[var(--theme-btn-primary)]'
                          }`}
                        />
                      )}
                      <span
                        className={`text-xs font-bold leading-snug ${
                          isAlert ? 'text-rose-800' : 'text-[var(--theme-heading)]'
                        }`}
                      >
                        {ntf.title}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--theme-text-primary)] leading-relaxed pl-0.5">{ntf.message}</p>
                  <div className="flex items-center gap-2 text-[10.5px] text-[var(--theme-text-secondary)] pt-0.5">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{formatBanglaTimestamp(ntf.createdAt)}</span>
                    {ntf.requestId && (
                      <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
                        · {ntf.requestId}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
