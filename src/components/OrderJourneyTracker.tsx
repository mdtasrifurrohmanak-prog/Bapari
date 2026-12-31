import React from 'react';
import {
  Check,
  ClipboardCheck,
  Home,
  Motorbike,
  PackageCheck,
  Warehouse,
} from 'lucide-react';
import type { OrderRequestStatus, OrderStatus } from '../types/business';

export interface OrderJourneyTrackerProps {
  orderId: string;
  status: OrderRequestStatus;
  updatedAtLabel?: string;
  onSelectStage?: (nextStatus: OrderStatus) => void;
  disabled?: boolean;
}

interface JourneyStageDef {
  id: 'confirmed' | 'packaging' | 'courier' | 'on_the_way' | 'delivered';
  status: OrderStatus;
  title: string;
  description: string;
  Icon: React.FC<{ className?: string }>;
}

const JOURNEY_STAGES: readonly JourneyStageDef[] = [
  {
    id: 'confirmed',
    status: 'CONFIRMED',
    title: 'Confirmed',
    description: 'Your order is confirmed and scheduled for packing.',
    Icon: ClipboardCheck,
  },
  {
    id: 'packaging',
    status: 'PROCESSING',
    title: 'Packaging',
    description: 'Your items are being quality-checked and carefully packed.',
    Icon: PackageCheck,
  },
  {
    id: 'courier',
    status: 'READY_FOR_DELIVERY',
    title: 'Courier',
    description: 'Your parcel is at the courier office for dispatch.',
    Icon: Warehouse,
  },
  {
    id: 'on_the_way',
    status: 'SHIPPED',
    title: 'On the Way',
    description: 'A delivery rider is on the way to your address.',
    Icon: Motorbike,
  },
  {
    id: 'delivered',
    status: 'DELIVERED',
    title: 'Delivered',
    description: 'Your order has been delivered. Thank you for shopping with us.',
    Icon: Home,
  },
] as const;

function resolveJourneyState(status: OrderRequestStatus): {
  activeIndex: number;
  statusLabel: string;
  description: string;
} {
  switch (status) {
    case 'CONFIRMED':
      return {
        activeIndex: 0,
        statusLabel: JOURNEY_STAGES[0].title,
        description: JOURNEY_STAGES[0].description,
      };
    case 'PROCESSING':
      return {
        activeIndex: 1,
        statusLabel: JOURNEY_STAGES[1].title,
        description: JOURNEY_STAGES[1].description,
      };
    case 'READY_FOR_DELIVERY':
      return {
        activeIndex: 2,
        statusLabel: JOURNEY_STAGES[2].title,
        description: JOURNEY_STAGES[2].description,
      };
    case 'SHIPPED':
      return {
        activeIndex: 3,
        statusLabel: JOURNEY_STAGES[3].title,
        description: JOURNEY_STAGES[3].description,
      };
    case 'DELIVERED':
      return {
        activeIndex: 4,
        statusLabel: JOURNEY_STAGES[4].title,
        description: JOURNEY_STAGES[4].description,
      };
    case 'AWAITING_CUSTOMER_CONFIRMATION':
      return {
        activeIndex: -1,
        statusLabel: 'Awaiting Confirmation',
        description: 'Final pricing is ready. Please confirm your order to begin packing.',
      };
    case 'PENDING_ADMIN_REVIEW':
    default:
      return {
        activeIndex: -1,
        statusLabel: 'Pending Review',
        description: 'Your order request is received and waiting for shop review.',
      };
  }
}

export const OrderJourneyTracker: React.FC<OrderJourneyTrackerProps> = ({
  orderId,
  status,
  updatedAtLabel,
  onSelectStage,
  disabled = false,
}) => {
  const { activeIndex, statusLabel, description } = resolveJourneyState(status);
  const lastStageIndex = JOURNEY_STAGES.length - 1;
  const progressRatio = activeIndex <= 0 ? 0 : Math.min(1, activeIndex / lastStageIndex);
  const activeStage = activeIndex >= 0 ? JOURNEY_STAGES[activeIndex] : null;
  const ActiveStageIcon = activeStage?.Icon ?? ClipboardCheck;
  const isInteractive = typeof onSelectStage === 'function';

  return (
    <section
      aria-label={`Order Journey — ${orderId}`}
      className="relative overflow-hidden rounded-2xl bg-[#111111] border border-[#1B4232] p-4 sm:p-5 text-white shadow-[0_10px_28px_rgba(7,26,18,0.22)]"
    >
      {/* Subtle ambient top-right emerald light (non-intrusive depth) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-[#D6B36A]/10 blur-3xl"
      />

      {/* Header */}
      <div className="relative flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-[#183528]">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h4 className="font-sans text-sm sm:text-base font-bold tracking-[0.01em] text-white">
              Order Journey
            </h4>
            <span aria-hidden="true" className="text-[#E8CC8A]/60 font-semibold">
              —
            </span>
            <span className="font-mono-num text-xs sm:text-sm font-semibold text-[#A8E6CB]">
              {orderId}
            </span>
          </div>
          {updatedAtLabel && (
            <p className="text-[11px] text-[#84BDA3] tabular-nums">
              Updated {updatedAtLabel}
            </p>
          )}
          {isInteractive && (
            <p className="text-[11px] text-[#7EDCB4] pt-0.5">
              অর্ডার স্ট্যাটাস পরিবর্তন করতে যেকোনো ধাপে ক্লিক করুন
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C8F0DF] whitespace-nowrap shrink-0 pt-0.5">
          <span className="text-[#84BDA3] font-normal">Status:</span>
          <span className="text-white tracking-[0.01em]">{statusLabel}</span>
          {activeIndex >= 0 && (
            <>
              <span aria-hidden="true" className="text-[#E8CC8A]/50">
                ·
              </span>
              <span className="font-mono-num text-[#7EDCB4]">
                {activeIndex + 1}/{JOURNEY_STAGES.length}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Desktop / Tablet Horizontal 5-Stage Journey */}
      <div className="relative hidden sm:block pt-5 pb-1">
        <div className="relative">
          {/* Connector track spanning center of node 1 to center of node 5 */}
          <div
            aria-hidden="true"
            className="absolute top-[22px] left-[10%] right-[10%] h-[3px] rounded-full bg-[#221D15]"
          />
          <div
            aria-hidden="true"
            className="absolute top-[22px] left-[10%] right-[10%] h-[3px] rounded-full origin-left bg-gradient-to-r from-[#B8954F] via-[#D6B36A] to-[#E8CC8A] transition-transform duration-700 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${progressRatio})` }}
          />

          <ol className="relative grid grid-cols-5 gap-2">
            {JOURNEY_STAGES.map((stage, idx) => {
              const Icon = stage.Icon;
              const isCompleted = activeIndex > idx;
              const isActive = activeIndex === idx;

              const canClick = isInteractive && !disabled && !isActive;

              const nodeContent = (
                <>
                  <div className="relative">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center border transition-all duration-500 ease-out motion-reduce:transition-none ${
                        isActive
                          ? 'bg-[#241E14] border-[#D6B36A] text-white shadow-[0_0_22px_rgba(214,179,106,0.38)] ring-2 ring-[#D6B36A]/20 scale-105'
                          : isCompleted
                            ? 'bg-[#221D15] border-[#D6B36A]/65 text-[#E8CC8A]'
                            : 'bg-[#0E241A] border-[#1D3C2E] text-[#5B8170]'
                      } ${canClick ? 'group-hover:border-[#D6B36A] group-hover:text-white group-hover:bg-[#D6B36A]/18 group-hover:scale-105' : ''}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>

                    {isCompleted && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#D6B36A] text-[#111111] flex items-center justify-center shadow-xs"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  <span
                    className={`mt-2.5 text-xs leading-tight tracking-[0.01em] transition-colors duration-300 ${
                      isActive
                        ? 'text-white font-bold'
                        : isCompleted
                          ? 'text-[#C2ECD9] font-semibold'
                          : 'text-[#6A917F] font-medium'
                    } ${canClick ? 'group-hover:text-white' : ''}`}
                  >
                    {stage.title}
                  </span>
                </>
              );

              return (
                <li
                  key={stage.id}
                  aria-current={isActive ? 'step' : undefined}
                  className="flex flex-col items-center text-center min-w-0"
                >
                  {isInteractive ? (
                    <button
                      type="button"
                      disabled={disabled || isActive}
                      onClick={() => onSelectStage(stage.status)}
                      aria-label={`Set order status to ${stage.title}`}
                      className={`group flex flex-col items-center text-center min-w-0 rounded-xl p-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B36A] ${
                        canClick ? 'cursor-pointer' : isActive ? 'cursor-default' : 'cursor-not-allowed opacity-70'
                      }`}
                    >
                      {nodeContent}
                    </button>
                  ) : (
                    nodeContent
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Active Stage Highlight Card (clean, full-width English description) */}
        <div
          className={`mt-4 flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-all duration-500 motion-reduce:transition-none ${
            activeStage
              ? 'bg-[#D6B36A]/18 border-[#D6B36A]/55 shadow-[0_0_18px_rgba(214,179,106,0.14)]'
              : 'bg-[#0D241A] border-[#1D3C2E]'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              activeStage
                ? 'bg-[#241E14] border-[#D6B36A] text-white'
                : 'bg-[#221D15] border-[#254B3A] text-[#A8E6CB]'
            }`}
          >
            <ActiveStageIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white tracking-[0.01em]">
              {statusLabel}
            </div>
            <p className="text-xs text-[#C6EFE0] leading-snug mt-0.5">
              {description}
            </p>
          </div>
        </div>
      </div>

      {/* Mobile Vertical 5-Stage Journey */}
      <div className="relative sm:hidden pt-4">
        <div className="relative">
          {/* Vertical connector track */}
          <div
            aria-hidden="true"
            className="absolute top-[20px] bottom-[20px] left-[19px] w-[2px] rounded-full bg-[#221D15]"
          />
          <div
            aria-hidden="true"
            className="absolute top-[20px] bottom-[20px] left-[19px] w-[2px] rounded-full origin-top bg-gradient-to-b from-[#B8954F] via-[#D6B36A] to-[#E8CC8A] transition-transform duration-700 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleY(${progressRatio})` }}
          />

          <ol className="relative space-y-2.5">
            {JOURNEY_STAGES.map((stage, idx) => {
              const Icon = stage.Icon;
              const isCompleted = activeIndex > idx;
              const isActive = activeIndex === idx;

              const canClick = isInteractive && !disabled && !isActive;

              const mobileRowContent = (
                <>
                  <div className="relative shrink-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all duration-500 motion-reduce:transition-none ${
                        isActive
                          ? 'bg-[#241E14] border-[#D6B36A] text-white shadow-[0_0_16px_rgba(214,179,106,0.34)]'
                          : isCompleted
                            ? 'bg-[#221D15] border-[#D6B36A]/65 text-[#E8CC8A]'
                            : 'bg-[#0E241A] border-[#1D3C2E] text-[#5B8170]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    {isCompleted && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#D6B36A] text-[#111111] flex items-center justify-center"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 pt-1.5 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs leading-tight tracking-[0.01em] ${
                          isActive
                            ? 'text-white font-bold'
                            : isCompleted
                              ? 'text-[#C2ECD9] font-semibold'
                              : 'text-[#6A917F] font-medium'
                        }`}
                      >
                        {stage.title}
                      </span>
                      {isCompleted ? (
                        <span className="text-[10.5px] font-medium text-[#7EDCB4]">
                          Done
                        </span>
                      ) : canClick ? (
                        <span className="text-[10px] font-semibold text-[#7EDCB4]/90">
                          Set
                        </span>
                      ) : null}
                    </div>

                    {isActive && (
                      <p className="mt-1 text-[11.5px] text-[#C6EFE0] leading-snug">
                        {stage.description}
                      </p>
                    )}
                  </div>
                </>
              );

              return (
                <li
                  key={stage.id}
                  aria-current={isActive ? 'step' : undefined}
                >
                  {isInteractive ? (
                    <button
                      type="button"
                      disabled={disabled || isActive}
                      onClick={() => onSelectStage(stage.status)}
                      aria-label={`Set order status to ${stage.title}`}
                      className={`w-full relative flex items-start gap-3 rounded-xl px-2 py-2 -mx-2 border transition-all duration-500 ease-out motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B36A] ${
                        isActive
                          ? 'bg-[#D6B36A]/18 border-[#D6B36A]/65 shadow-[0_0_18px_rgba(214,179,106,0.2)] cursor-default'
                          : canClick
                            ? 'border-transparent hover:bg-[#D6B36A]/18 hover:border-[#D6B36A]/40 cursor-pointer'
                            : 'border-transparent opacity-70 cursor-not-allowed'
                      }`}
                    >
                      {mobileRowContent}
                    </button>
                  ) : (
                    <div
                      className={`relative flex items-start gap-3 rounded-xl px-2 py-2 -mx-2 border transition-all duration-500 ease-out motion-reduce:transition-none ${
                        isActive
                          ? 'bg-[#D6B36A]/18 border-[#D6B36A]/65 shadow-[0_0_18px_rgba(214,179,106,0.2)]'
                          : 'border-transparent'
                      }`}
                    >
                      {mobileRowContent}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Pre-confirmation message on mobile */}
        {!activeStage && (
          <div className="mt-3 rounded-xl bg-[#0D241A] border border-[#1D3C2E] px-3 py-2.5">
            <div className="text-xs font-semibold text-white">{statusLabel}</div>
            <p className="text-[11.5px] text-[#A8E6CB] leading-snug mt-0.5">
              {description}
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
