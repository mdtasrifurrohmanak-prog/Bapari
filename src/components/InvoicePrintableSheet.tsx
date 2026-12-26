import React from 'react';
import type { BusinessSettings, Invoice } from '../types/business';
import { formatBanglaDate, formatTime12h } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META } from '../utils/money';
import { ORDER_STATUS_META } from '../utils/orders';
import { InvoiceStamp } from './InvoiceStamp';

interface InvoicePrintableSheetProps {
  invoice: Invoice;
  settings: BusinessSettings;
  sheetRef?: React.Ref<HTMLDivElement>;
}

/**
 * Pure HEX-styled A4-proportioned Invoice Sheet so html2canvas-pro & window.print()
 * render Bengali Unicode typography, logo, tabular numbers, and status stamp identically.
 */
export const InvoicePrintableSheet: React.FC<InvoicePrintableSheetProps> = ({
  invoice,
  settings,
  sheetRef,
}) => {
  return (
    <div
      ref={sheetRef}
      className="invoice-printable-sheet"
      style={{
        width: '794px',
        backgroundColor: '#FFFFFF',
        color: '#0F1F17',
        fontFamily: '"Hind Siliguri", "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif',
        padding: '32px 36px',
        boxSizing: 'border-box',
        border: '1px solid #E2E8E4',
      }}
    >
      {/* Top Luxury Forest Green & Gold Header Band */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          paddingBottom: '20px',
          borderBottom: '2.5px solid #0D3B26',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', maxWidth: '62%' }}>
          {settings.logoDataUrl ? (
            <img
              src={settings.logoDataUrl}
              alt={settings.shopName}
              style={{
                width: '68px',
                height: '68px',
                objectFit: 'contain',
                borderRadius: '10px',
                border: '1px solid #E2E8E4',
                backgroundColor: '#FFFFFF',
                padding: '4px',
              }}
            />
          ) : (
            <img
              src="/assets/aistudio/AK.BD_b07fe4ff.png"
              alt={settings.shopName || 'Bapari Shop'}
              style={{
                width: '64px',
                height: '64px',
                objectFit: 'contain',
                borderRadius: '10px',
                border: '1px solid #E2E8E4',
                backgroundColor: '#ffffff',
                padding: '4px',
                flexShrink: 0,
              }}
            />
          )}

          <div>
            <h1
              className="font-display"
              style={{
                margin: 0,
                fontFamily: '"Abril Fatface", "Hind Siliguri", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", serif',
                fontSize: '26px',
                fontWeight: 400,
                fontSynthesis: 'none',
                color: '#0D3B26',
                letterSpacing: '0.025em',
                lineHeight: 1.15,
              }}
            >
              {settings.shopName || 'Bapari Shop'}
            </h1>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#9A7815',
                letterSpacing: '0.12em',
                marginTop: '2px',
              }}
            >
              {settings.shopSubtitle || 'জুতা · পাঞ্জাবি · থ্রি পিস'}
            </div>

            <div style={{ marginTop: '8px', fontSize: '12.5px', color: '#374151', lineHeight: 1.55 }}>
              {settings.ownerName && (
                <div>
                  <strong>প্রোপ্রাইটর:</strong> {settings.ownerName}
                </div>
              )}
              {settings.address && (
                <div>
                  <strong>ঠিকানা:</strong> {settings.address}
                </div>
              )}
              {settings.phone && (
                <div>
                  <strong>মোবাইল:</strong> {settings.phone}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Invoice Meta Box */}
        <div style={{ textAlign: 'right' }}>
          <div
            style={{
              display: 'inline-block',
              backgroundColor: '#0D3B26',
              color: '#FFFFFF',
              padding: '6px 14px',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 700,
              letterSpacing: '0.06em',
            }}
          >
            ক্যাশ মেমো / INVOICE
          </div>
          <div style={{ marginTop: '10px', fontSize: '13px', lineHeight: 1.65, color: '#1F2937' }}>
            <div>
              <span style={{ color: '#52665C' }}>ইনভয়েস নং: </span>
              <strong style={{ fontFamily: '"JetBrains Mono", monospace', color: '#0D3B26', fontSize: '14px' }}>
                {invoice.invoiceNumber}
              </strong>
            </div>
            <div>
              <span style={{ color: '#52665C' }}>তারিখ: </span>
              <strong>{formatBanglaDate(invoice.invoiceDate)}</strong>
            </div>
            <div>
              <span style={{ color: '#52665C' }}>সময়: </span>
              <span>{formatTime12h(invoice.invoiceTime)} (বাংলাদেশ সময়)</span>
            </div>
            {invoice.orderRequestId && (
              <div>
                <span style={{ color: '#52665C' }}>রিকোয়েস্ট: </span>
                <strong style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: '12px', color: '#0F1F17' }}>
                  {invoice.orderRequestId}
                </strong>
              </div>
            )}
            {invoice.orderStatus && (
              <div>
                <span style={{ color: '#52665C' }}>অর্ডার স্ট্যাটাস: </span>
                <strong style={{ color: '#0D3B26', fontSize: '12px' }}>
                  {ORDER_STATUS_META[invoice.orderStatus]?.shortBn ?? invoice.orderStatus}
                </strong>
              </div>
            )}
            {invoice.deliveryOption && (
              <div>
                <span style={{ color: '#52665C' }}>ডেলিভারি: </span>
                <span style={{ color: '#0F1F17', fontSize: '12px', fontWeight: 600 }}>
                  {invoice.deliveryOption}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Customer Info Bar */}
      <div
        style={{
          marginTop: '18px',
          padding: '12px 16px',
          backgroundColor: '#F7F9F8',
          border: '1px solid #DCE5DF',
          borderRadius: '8px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ fontSize: '11px', color: '#52665C', fontWeight: 600 }}>কাস্টমারের তথ্য</div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#0F1F17', marginTop: '2px' }}>
            {invoice.customerName}
          </div>
          {invoice.deliveryAddress && (
            <div style={{ fontSize: '12px', color: '#374151', marginTop: '3px', lineHeight: 1.45 }}>
              <strong>ডেলিভারি ঠিকানা:</strong> {invoice.deliveryAddress}
            </div>
          )}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: '11px', color: '#52665C', fontWeight: 600 }}>মোবাইল নম্বর</div>
          <div
            style={{
              fontSize: '14px',
              fontWeight: 600,
              color: '#0F1F17',
              marginTop: '2px',
              fontFamily: '"JetBrains Mono", monospace',
            }}
          >
            {invoice.customerPhone || 'দেওয়া হয়নি'}
          </div>
          {invoice.orderId && (
            <div style={{ fontSize: '10.5px', color: '#52665C', marginTop: '4px', fontFamily: '"JetBrains Mono", monospace' }}>
              অর্ডার আইডি: {invoice.orderId.slice(0, 18)}
            </div>
          )}
        </div>
      </div>

      {/* Line Items or Simple Sale Section */}
      <div style={{ marginTop: '18px' }}>
        {invoice.invoiceType === 'itemized' ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
            <thead>
              <tr style={{ backgroundColor: '#0D3B26', color: '#FFFFFF' }}>
                <th style={{ padding: '9px 10px', textAlign: 'left', width: '44px' }}>ক্রমিক</th>
                <th style={{ padding: '9px 10px', textAlign: 'left' }}>পণ্যের বিবরণ</th>
                <th style={{ padding: '9px 10px', textAlign: 'center', width: '76px' }}>পরিমাণ</th>
                <th style={{ padding: '9px 10px', textAlign: 'right', width: '110px' }}>একক দর</th>
                <th style={{ padding: '9px 10px', textAlign: 'right', width: '120px' }}>মোট টাকা</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, idx) => (
                <tr
                  key={item.id}
                  style={{
                    borderBottom: '1px solid #E2E8E4',
                    backgroundColor: idx % 2 === 1 ? '#FAFBFB' : '#FFFFFF',
                  }}
                >
                  <td style={{ padding: '9px 10px', color: '#52665C', fontVariantNumeric: 'tabular-nums' }}>
                    {idx + 1}
                  </td>
                  <td style={{ padding: '9px 10px', fontWeight: 600, color: '#0F1F17' }}>
                    <div>{item.description}</div>
                    {((item.selectedSize && !item.description.includes(item.selectedSize)) ||
                      (item.selectedColor && !item.description.includes(item.selectedColor))) && (
                      <div
                        style={{
                          marginTop: '3px',
                          fontSize: '11px',
                          fontWeight: 600,
                          color: '#0D3B26',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '8px',
                        }}
                      >
                        {item.selectedSize && !item.description.includes(item.selectedSize) && (
                          <span>সাইজ: {item.selectedSize}</span>
                        )}
                        {item.selectedColor && !item.description.includes(item.selectedColor) && (
                          <span>রঙ: {item.selectedColor}</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td
                    style={{
                      padding: '9px 10px',
                      textAlign: 'center',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {item.quantity}
                  </td>
                  <td
                    style={{
                      padding: '9px 10px',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatBDT(item.unitPrice)}
                  </td>
                  <td
                    style={{
                      padding: '9px 10px',
                      textAlign: 'right',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {formatBDT(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
            <thead>
              <tr style={{ backgroundColor: '#0D3B26', color: '#FFFFFF' }}>
                <th style={{ padding: '9px 12px', textAlign: 'left' }}>বিক্রয়ের বিবরণ (সাধারণ ইনভয়েস)</th>
                <th style={{ padding: '9px 12px', textAlign: 'right', width: '150px' }}>মোট মূল্য</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #E2E8E4' }}>
                <td style={{ padding: '12px', fontWeight: 600, color: '#0F1F17' }}>
                  {invoice.simpleDescription || 'জুতা বিক্রয় বাবদ মোট বিল'}
                </td>
                <td
                  style={{
                    padding: '12px',
                    textAlign: 'right',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatBDT(invoice.subtotal)}
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {/* Payment History + Totals Split */}
      <div
        style={{
          marginTop: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '24px',
        }}
      >
        {/* Left: Payment History */}
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontSize: '12.5px',
              fontWeight: 700,
              color: '#0D3B26',
              marginBottom: '8px',
              paddingBottom: '4px',
              borderBottom: '1px solid #DCE5DF',
            }}
          >
            পেমেন্টের বিবরণ ও ইতিহাস
          </div>
          {invoice.payments.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: '#991B1B', padding: '6px 0' }}>
              এখনও কোনো টাকা জমা দেওয়া হয়নি।
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ color: '#52665C', borderBottom: '1px solid #E2E8E4' }}>
                  <th style={{ padding: '5px 4px', textAlign: 'left' }}>তারিখ</th>
                  <th style={{ padding: '5px 4px', textAlign: 'left' }}>মাধ্যম</th>
                  <th style={{ padding: '5px 4px', textAlign: 'left' }}>রেফারেন্স</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>পরিমাণ</th>
                </tr>
              </thead>
              <tbody>
                {invoice.payments.map((p) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F3' }}>
                    <td style={{ padding: '6px 4px', color: '#374151' }}>
                      <div>{formatBanglaDate(p.paymentDate)}</div>
                      {p.paymentTime && (
                        <div style={{ fontSize: '10px', color: '#64748B' }}>{p.paymentTime}</div>
                      )}
                    </td>
                    <td style={{ padding: '6px 4px', fontWeight: 600, color: '#0F1F17' }}>
                      {PAYMENT_METHOD_META[p.method].labelBn}
                    </td>
                    <td style={{ padding: '6px 4px', color: '#52665C' }}>
                      <div>{p.reference || '—'}</div>
                      {p.note && (
                        <div style={{ fontSize: '10px', color: '#64748B' }}>{p.note}</div>
                      )}
                    </td>
                    <td
                      style={{
                        padding: '6px 4px',
                        textAlign: 'right',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#0D3B26',
                      }}
                    >
                      {formatBDT(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {invoice.notes && (
            <div
              style={{
                marginTop: '10px',
                padding: '8px 10px',
                backgroundColor: '#FAFBFB',
                border: '1px solid #E2E8E4',
                borderRadius: '6px',
                fontSize: '12px',
                color: '#374151',
              }}
            >
              <strong>মন্তব্য:</strong> {invoice.notes}
            </div>
          )}

          {invoice.status === 'cancelled' && (
            <div
              style={{
                marginTop: '10px',
                padding: '9px 11px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                borderRadius: '6px',
                fontSize: '12px',
                color: '#991B1B',
                lineHeight: 1.5,
              }}
            >
              <div>
                <strong>ইনভয়েস বাতিল (VOID)</strong>
                {invoice.cancelledByName ? ` — বাতিল করেছেন: ${invoice.cancelledByName}` : ''}
              </div>
              {invoice.cancelReason && (
                <div>
                  <strong>বাতিলের কারণ:</strong> {invoice.cancelReason}
                </div>
              )}
              {(invoice.reversedPaidAmount ?? 0) > 0 && (
                <div>
                  <strong>রিভার্সকৃত পেমেন্ট:</strong> {formatBDT(invoice.reversedPaidAmount ?? 0)}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Financial Summary */}
        <div
          style={{
            width: '270px',
            backgroundColor: '#F7F9F8',
            border: '1px solid #DCE5DF',
            borderRadius: '8px',
            padding: '12px 14px',
            flexShrink: 0,
          }}
        >
          {((invoice.deliveryCharge ?? 0) > 0 || (invoice.otherCharges ?? 0) > 0) ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
                <span style={{ color: '#52665C' }}>পণ্যের মূল্য</span>
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatBDT(
                    Math.max(
                      0,
                      invoice.subtotal - (invoice.deliveryCharge ?? 0) - (invoice.otherCharges ?? 0)
                    )
                  )}
                </strong>
              </div>
              {(invoice.deliveryCharge ?? 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
                  <span style={{ color: '#52665C' }}>ডেলিভারি চার্জ</span>
                  <strong style={{ color: '#0D3B26', fontVariantNumeric: 'tabular-nums' }}>
                    + {formatBDT(invoice.deliveryCharge ?? 0)}
                  </strong>
                </div>
              )}
              {(invoice.otherCharges ?? 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
                  <span style={{ color: '#52665C' }}>অন্যান্য চার্জ</span>
                  <strong style={{ color: '#0D3B26', fontVariantNumeric: 'tabular-nums' }}>
                    + {formatBDT(invoice.otherCharges ?? 0)}
                  </strong>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
              <span style={{ color: '#52665C' }}>মোট (Subtotal)</span>
              <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.subtotal)}</strong>
            </div>
          )}
          {invoice.discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
              <span style={{ color: '#52665C' }}>ছাড় (Discount)</span>
              <strong style={{ color: '#B45309', fontVariantNumeric: 'tabular-nums' }}>
                - {formatBDT(invoice.discount)}
              </strong>
            </div>
          )}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '15px',
              padding: '7px 0',
              marginTop: '4px',
              borderTop: '1px solid #CBD5E1',
              borderBottom: '1px solid #CBD5E1',
              color: invoice.status === 'cancelled' ? '#64748B' : '#0D3B26',
              textDecoration: invoice.status === 'cancelled' ? 'line-through' : 'none',
            }}
          >
            <strong>সর্বমোট বিল</strong>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.grandTotal)}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', padding: '6px 0 3px' }}>
            <span style={{ color: '#15803D', fontWeight: 600 }}>মোট পরিশোধিত</span>
            <strong style={{ color: '#15803D', fontVariantNumeric: 'tabular-nums' }}>
              {formatBDT(invoice.totalPaid)}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14.5px', padding: '4px 0' }}>
            <span style={{ color: invoice.dueAmount > 0 ? '#B91C1C' : '#0F1F17', fontWeight: 700 }}>
              বকেয়া (Due)
            </span>
            <strong
              style={{
                color: invoice.dueAmount > 0 ? '#B91C1C' : '#15803D',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatBDT(invoice.dueAmount)}
            </strong>
          </div>
          {invoice.advanceAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', padding: '3px 0' }}>
              <span style={{ color: '#0D3B26', fontWeight: 600 }}>অগ্রিম জমা</span>
              <strong style={{ color: '#0D3B26', fontVariantNumeric: 'tabular-nums' }}>
                {formatBDT(invoice.advanceAmount)}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Prominent Bottom Stamp Seal + Thank You Footer */}
      <div
        style={{
          marginTop: '28px',
          paddingTop: '18px',
          borderTop: '1.5px dashed #CBD5E1',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '20px',
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0D3B26' }}>
            {settings.invoiceFooter || 'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল।'}
          </div>
          <div style={{ fontSize: '11.5px', color: '#52665C', marginTop: '4px' }}>
            <span
              className="font-display"
              style={{
                fontFamily: '"Abril Fatface", "Hind Siliguri", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", serif',
                fontWeight: 400,
                fontSynthesis: 'none',
                letterSpacing: '0.02em',
                color: '#0D3B26',
              }}
            >
              {settings.shopName || 'Bapari Shop'}
            </span>{' '}
            · ইনভয়েস: {invoice.invoiceNumber}
          </div>
        </div>

        <div style={{ paddingRight: '8px', flexShrink: 0 }}>
          <InvoiceStamp status={invoice.status} />
        </div>
      </div>
    </div>
  );
};
