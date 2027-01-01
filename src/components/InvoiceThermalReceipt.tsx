import React from 'react';
import type { BusinessSettings, Invoice } from '../types/business';
import { formatBanglaDate, formatTime12h } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';
import {
  BRAND_DISPLAY_STYLE,
  FONT_FAMILY_MONO,
  FONT_FAMILY_SANS,
} from '../utils/typography';

interface InvoiceThermalReceiptProps {
  invoice: Invoice;
  settings: Pick<BusinessSettings, 'shopName' | 'shopSubtitle' | 'address' | 'phone' | 'logoDataUrl' | 'invoiceFooter'>;
  widthMm: number;
  sheetRef?: React.Ref<HTMLDivElement>;
}

/**
 * Pure HEX-styled Compact Receipt Layout for 58mm & 80mm Thermal Printers.
 * Contains strictly customer-facing invoice details (NEVER Purchase Price / Profit).
 */
export const InvoiceThermalReceipt: React.FC<InvoiceThermalReceiptProps> = ({
  invoice,
  settings,
  widthMm,
  sheetRef,
}) => {
  const isMini = widthMm <= 62;
  const pxWidth = isMini ? 290 : 380;
  const baseFont = isMini ? 11 : 12.5;
  const smallFont = isMini ? 9.5 : 11;

  const statusText =
    invoice.status === 'paid'
      ? 'PAID / পরিশোধিত'
      : invoice.status === 'partial'
        ? 'PARTIAL / আংশিক'
        : invoice.status === 'unpaid'
          ? 'UNPAID / বকেয়া'
          : 'CANCELLED / বাতিল';

  return (
    <div
      ref={sheetRef}
      style={{
        width: `${pxWidth}px`,
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontFamily: FONT_FAMILY_SANS,
        fontSize: `${baseFont}px`,
        lineHeight: 1.4,
        padding: isMini ? '10px 8px' : '14px 12px',
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div style={{ textAlign: 'center', paddingBottom: '8px', borderBottom: '1.5px dashed #000000' }}>
        {settings.logoDataUrl && (
          <img
            src={settings.logoDataUrl}
            alt={settings.shopName}
            style={{
              width: isMini ? '40px' : '48px',
              height: isMini ? '40px' : '48px',
              objectFit: 'contain',
              margin: '0 auto 4px',
              display: 'block',
            }}
          />
        )}
        <div style={{ ...BRAND_DISPLAY_STYLE, fontSize: isMini ? '15px' : '17px', letterSpacing: '0.02em' }}>
          {settings.shopName || 'BAPARI SHOP'}
        </div>
        {settings.shopSubtitle && (
          <div style={{ fontSize: `${smallFont}px`, fontWeight: 600 }}>
            {settings.shopSubtitle}
          </div>
        )}
        {settings.address && (
          <div style={{ fontSize: `${smallFont - 0.5}px`, marginTop: '2px' }}>{settings.address}</div>
        )}
        {settings.phone && (
          <div style={{ fontSize: `${smallFont}px`, fontWeight: 700, marginTop: '2px' }}>
            Tel: {settings.phone}
          </div>
        )}
      </div>

      {/* Invoice Meta */}
      <div style={{ padding: '7px 0', borderBottom: '1px dashed #000000', fontSize: `${smallFont}px` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
          <span>ইনভয়েস নং:</span>
          <strong style={{ fontFamily: FONT_FAMILY_MONO }}>{invoice.invoiceNumber}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
          <span>তারিখ:</span>
          <span>{formatBanglaDate(invoice.invoiceDate)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
          <span>সময়:</span>
          <span>{formatTime12h(invoice.invoiceTime)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', marginTop: '2px' }}>
          <span>কাস্টমার:</span>
          <strong style={{ textAlign: 'right' }}>{invoice.customerName}</strong>
        </div>
        {invoice.customerPhone && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
            <span>মোবাইল:</span>
            <span style={{ fontFamily: FONT_FAMILY_MONO }}>{invoice.customerPhone}</span>
          </div>
        )}
        {invoice.deliveryAddress && (
          <div style={{ marginTop: '2px', wordBreak: 'break-word' }}>
            <span>ঠিকানা: </span>
            <span>{invoice.deliveryAddress}</span>
          </div>
        )}
      </div>

      {/* Items */}
      <div style={{ padding: '7px 0', borderBottom: '1.5px dashed #000000' }}>
        {invoice.invoiceType === 'itemized' ? (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontWeight: 700,
                fontSize: `${smallFont}px`,
                paddingBottom: '4px',
                borderBottom: '1px solid #000000',
                marginBottom: '5px',
              }}
            >
              <span>পণ্য (Qty × Rate)</span>
              <span>মোট</span>
            </div>
            {invoice.items.map((item, idx) => (
              <div
                key={item.id}
                style={{
                  marginBottom: idx === invoice.items.length - 1 ? 0 : '6px',
                  paddingBottom: idx === invoice.items.length - 1 ? 0 : '5px',
                  borderBottom: idx === invoice.items.length - 1 ? 'none' : '1px dotted #99938B',
                }}
              >
                <div style={{ fontWeight: 700, wordBreak: 'break-word' }}>
                  {idx + 1}. {item.description}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: `${smallFont}px`,
                    marginTop: '1px',
                  }}
                >
                  <span>
                    {item.productCode ? `${item.productCode} · ` : ''}
                    {item.quantity} × {formatBDT(item.unitPrice)}
                  </span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatBDT(item.lineTotal)}
                  </strong>
                </div>
              </div>
            ))}
          </>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span>{invoice.simpleDescription || 'সাধারণ বিক্রয়'}</span>
            <strong>{formatBDT(invoice.subtotal)}</strong>
          </div>
        )}
      </div>

      {/* Totals */}
      <div style={{ padding: '7px 0', borderBottom: '1.5px dashed #000000', fontSize: `${baseFont}px` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>সাবটোটাল:</span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.subtotal)}</span>
        </div>
        {invoice.discount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>ডিসকাউন্ট:</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>- {formatBDT(invoice.discount)}</span>
          </div>
        )}
        {(invoice.deliveryCharge ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>ডেলিভারি চার্জ:</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              + {formatBDT(invoice.deliveryCharge ?? 0)}
            </span>
          </div>
        )}
        {(invoice.otherCharges ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>অন্যান্য চার্জ:</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              + {formatBDT(invoice.otherCharges ?? 0)}
            </span>
          </div>
        )}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontWeight: 800,
            fontSize: `${baseFont + 1.5}px`,
            borderTop: '1px solid #000000',
            marginTop: '4px',
            paddingTop: '4px',
            textDecoration: invoice.status === 'cancelled' ? 'line-through' : 'none',
          }}
        >
          <span>সর্বমোট বিল:</span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.grandTotal)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '3px' }}>
          <span>পরিশোধিত:</span>
          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.totalPaid)}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>বকেয়া (Due):</span>
          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.dueAmount)}</strong>
        </div>
        {invoice.advanceAmount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: `${smallFont}px` }}>
            <span>অগ্রিম জমা:</span>
            <strong>{formatBDT(invoice.advanceAmount)}</strong>
          </div>
        )}
      </div>

      {/* Status & Footer */}
      <div style={{ textAlign: 'center', paddingTop: '8px' }}>
        <div
          style={{
            display: 'inline-block',
            border: '1.5px solid #000000',
            borderRadius: '4px',
            padding: '2px 8px',
            fontWeight: 800,
            fontSize: `${smallFont}px`,
            marginBottom: '6px',
          }}
        >
          {statusText}
        </div>
        <div style={{ fontSize: `${smallFont}px`, fontWeight: 600 }}>
          {settings.invoiceFooter || 'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল।'}
        </div>
      </div>
    </div>
  );
};
