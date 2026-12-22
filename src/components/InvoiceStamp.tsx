import React from 'react';
import type { InvoiceStatus } from '../types/business';

interface InvoiceStampProps {
  status: InvoiceStatus;
  compact?: boolean;
}

/**
 * Uses explicit HEX colors only (no Tailwind oklch utilities) so html2canvas PDF capture
 * renders the stamp seal with 100% precision on every browser including iOS Safari.
 */
export const InvoiceStamp: React.FC<InvoiceStampProps> = ({ status, compact = false }) => {
  if (status === 'paid') {
    return (
      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          border: compact ? '2.5px solid #15803D' : '3.5px solid #15803D',
          borderRadius: '10px',
          padding: compact ? '6px 14px' : '10px 22px',
          backgroundColor: 'rgba(22, 163, 74, 0.06)',
          transform: 'rotate(-5deg)',
          boxShadow: 'inset 0 0 0 2px rgba(21, 128, 61, 0.25)',
          color: '#15803D',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: compact ? '16px' : '22px',
            fontWeight: 800,
            letterSpacing: '0.08em',
            lineHeight: 1.1,
            color: '#15803D',
          }}
        >
          <span>✓</span>
          <span>PAID</span>
        </div>
        <div
          style={{
            marginTop: '3px',
            paddingTop: '3px',
            borderTop: '1px solid rgba(21, 128, 61, 0.35)',
            fontSize: compact ? '9px' : '10.5px',
            fontWeight: 700,
            letterSpacing: '0.12em',
            color: '#166534',
            textAlign: 'center',
          }}
        >
          FULL PAYMENT RECEIVED
        </div>
      </div>
    );
  }

  if (status === 'partial') {
    return (
      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          border: compact ? '2.5px solid #B45309' : '3.5px solid #B45309',
          borderRadius: '10px',
          padding: compact ? '6px 14px' : '10px 20px',
          backgroundColor: 'rgba(217, 119, 6, 0.07)',
          transform: 'rotate(-4deg)',
          boxShadow: 'inset 0 0 0 2px rgba(180, 83, 9, 0.22)',
          color: '#B45309',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            fontSize: compact ? '15px' : '20px',
            fontWeight: 800,
            letterSpacing: '0.08em',
            lineHeight: 1.1,
            color: '#B45309',
          }}
        >
          PARTIAL PAID
        </div>
        <div
          style={{
            marginTop: '3px',
            paddingTop: '3px',
            borderTop: '1px solid rgba(180, 83, 9, 0.35)',
            fontSize: compact ? '9px' : '10px',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: '#92400E',
          }}
        >
          আংশিক পরিশোধিত · বকেয়া রয়েছে
        </div>
      </div>
    );
  }

  if (status === 'unpaid') {
    return (
      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          border: compact ? '2.5px solid #B91C1C' : '3.5px solid #B91C1C',
          borderRadius: '10px',
          padding: compact ? '6px 14px' : '10px 22px',
          backgroundColor: 'rgba(220, 38, 38, 0.06)',
          transform: 'rotate(-4deg)',
          boxShadow: 'inset 0 0 0 2px rgba(185, 28, 28, 0.22)',
          color: '#B91C1C',
          userSelect: 'none',
        }}
      >
        <div
          style={{
            fontSize: compact ? '15px' : '21px',
            fontWeight: 800,
            letterSpacing: '0.1em',
            lineHeight: 1.1,
            color: '#B91C1C',
          }}
        >
          UNPAID
        </div>
        <div
          style={{
            marginTop: '3px',
            paddingTop: '3px',
            borderTop: '1px solid rgba(185, 28, 28, 0.35)',
            fontSize: compact ? '9px' : '10px',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: '#991B1B',
          }}
        >
          অপরিশোধিত · সম্পূর্ণ বকেয়া
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        border: '3px solid #475569',
        borderRadius: '10px',
        padding: compact ? '6px 14px' : '9px 20px',
        backgroundColor: 'rgba(71, 85, 105, 0.08)',
        transform: 'rotate(-4deg)',
        color: '#475569',
        userSelect: 'none',
      }}
    >
      <div style={{ fontSize: compact ? '14px' : '19px', fontWeight: 800, letterSpacing: '0.08em' }}>
        CANCELLED / VOID
      </div>
      <div style={{ fontSize: '10px', fontWeight: 600, marginTop: '2px' }}>বাতিলকৃত ইনভয়েস</div>
    </div>
  );
};
