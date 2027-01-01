import React from 'react';
import type { BusinessSettings, Invoice } from '../types/business';
import { formatBanglaDate, formatTime12h } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META } from '../utils/money';
import { ORDER_STATUS_META } from '../utils/orders';
import {
  BRAND_DISPLAY_STYLE,
  FONT_FAMILY_MONO,
  FONT_FAMILY_SANS,
} from '../utils/typography';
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
        color: '#202020',
        fontFamily: FONT_FAMILY_SANS,
        padding: '32px 36px',
        boxSizing: 'border-box',
        border: '1px solid #E5E1DA',
      }}
    >
      {/* Top Luxury Forest Green & Gold Header Band */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          paddingBottom: '20px',
          borderBottom: '2.5px solid #202020',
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
                border: '1px solid #E5E1DA',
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
                border: '1px solid #E5E1DA',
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
                ...BRAND_DISPLAY_STYLE,
                fontSize: '26px',
                color: '#202020',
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
                color: '#A93B26',
                letterSpacing: '0.12em',
                marginTop: '2px',
              }}
            >
              {settings.shopSubtitle || 'জুতা · পাঞ্জাবি · থ্রি পিস'}
            </div>

            <div style={{ marginTop: '8px', fontSize: '12.5px', color: '#292929', lineHeight: 1.55 }}>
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
              backgroundColor: '#202020',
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
          <div style={{ marginTop: '10px', fontSize: '13px', lineHeight: 1.65, color: '#292929' }}>
            <div>
              <span style={{ color: '#68645F' }}>ইনভয়েস নং: </span>
              <strong style={{ fontFamily: FONT_FAMILY_MONO, color: '#202020', fontSize: '14px' }}>
                {invoice.invoiceNumber}
              </strong>
            </div>
            <div>
              <span style={{ color: '#68645F' }}>তারিখ: </span>
              <strong>{formatBanglaDate(invoice.invoiceDate)}</strong>
            </div>
            <div>
              <span style={{ color: '#68645F' }}>সময়: </span>
              <span>{formatTime12h(invoice.invoiceTime)} (বাংলাদেশ সময়)</span>
            </div>
            {invoice.orderRequestId && (
              <div>
                <span style={{ color: '#68645F' }}>রিকোয়েস্ট: </span>
                <strong style={{ fontFamily: FONT_FAMILY_MONO, fontSize: '12px', color: '#202020' }}>
                  {invoice.orderRequestId}
                </strong>
              </div>
            )}
            {invoice.orderStatus && (
              <div>
                <span style={{ color: '#68645F' }}>অর্ডার স্ট্যাটাস: </span>
                <strong style={{ color: '#202020', fontSize: '12px' }}>
                  {ORDER_STATUS_META[invoice.orderStatus]?.shortBn ?? invoice.orderStatus}
                </strong>
              </div>
            )}
            {invoice.deliveryOption && (
              <div>
                <span style={{ color: '#68645F' }}>ডেলিভারি: </span>
                <span style={{ color: '#202020', fontSize: '12px', fontWeight: 600 }}>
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
          backgroundColor: '#F8F7F4',
          border: '1px solid #E5E1DA',
          borderRadius: '8px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ fontSize: '11px', color: '#68645F', fontWeight: 600 }}>কাস্টমারের তথ্য</div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: '#202020', marginTop: '2px' }}>
            {invoice.customerName}
          </div>
          {invoice.deliveryAddress && (
            <div style={{ fontSize: '12px', color: '#292929', marginTop: '3px', lineHeight: 1.45 }}>
              <strong>ডেলিভারি ঠিকানা:</strong> {invoice.deliveryAddress}
            </div>
          )}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: '11px', color: '#68645F', fontWeight: 600 }}>মোবাইল নম্বর</div>
          <div
            style={{
              fontSize: '14px',
              fontWeight: 600,
              color: '#202020',
              marginTop: '2px',
              fontFamily: FONT_FAMILY_MONO,
            }}
          >
            {invoice.customerPhone || 'দেওয়া হয়নি'}
          </div>
          {invoice.orderId && (
            <div style={{ fontSize: '10.5px', color: '#68645F', marginTop: '4px', fontFamily: FONT_FAMILY_MONO }}>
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
              <tr style={{ backgroundColor: '#202020', color: '#FFFFFF' }}>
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
                    borderBottom: '1px solid #E5E1DA',
                    backgroundColor: idx % 2 === 1 ? '#F8F7F4' : '#FFFFFF',
                  }}
                >
                  <td style={{ padding: '9px 10px', color: '#68645F', fontVariantNumeric: 'tabular-nums' }}>
                    {idx + 1}
                  </td>
                  <td style={{ padding: '9px 10px', fontWeight: 600, color: '#202020' }}>
                    <div>{item.description}</div>
                    {((item.selectedSize && !item.description.includes(item.selectedSize)) ||
                      (item.selectedColor && !item.description.includes(item.selectedColor))) && (
                      <div
                        style={{
                          marginTop: '3px',
                          fontSize: '11px',
                          fontWeight: 600,
                          color: '#202020',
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
              <tr style={{ backgroundColor: '#202020', color: '#FFFFFF' }}>
                <th style={{ padding: '9px 12px', textAlign: 'left' }}>বিক্রয়ের বিবরণ (সাধারণ ইনভয়েস)</th>
                <th style={{ padding: '9px 12px', textAlign: 'right', width: '150px' }}>মোট মূল্য</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #E5E1DA' }}>
                <td style={{ padding: '12px', fontWeight: 600, color: '#202020' }}>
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
              color: '#202020',
              marginBottom: '8px',
              paddingBottom: '4px',
              borderBottom: '1px solid #E5E1DA',
            }}
          >
            পেমেন্টের বিবরণ ও ইতিহাস
          </div>
          {invoice.payments.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: '#B42318', padding: '6px 0' }}>
              এখনও কোনো টাকা জমা দেওয়া হয়নি।
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ color: '#68645F', borderBottom: '1px solid #E5E1DA' }}>
                  <th style={{ padding: '5px 4px', textAlign: 'left' }}>তারিখ</th>
                  <th style={{ padding: '5px 4px', textAlign: 'left' }}>মাধ্যম</th>
                  <th style={{ padding: '5px 4px', textAlign: 'left' }}>রেফারেন্স</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>পরিমাণ</th>
                </tr>
              </thead>
              <tbody>
                {invoice.payments.map((p) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #F1EFEA' }}>
                    <td style={{ padding: '6px 4px', color: '#292929' }}>
                      <div>{formatBanglaDate(p.paymentDate)}</div>
                      {p.paymentTime && (
                        <div style={{ fontSize: '10px', color: '#68645F' }}>{p.paymentTime}</div>
                      )}
                    </td>
                    <td style={{ padding: '6px 4px', fontWeight: 600, color: '#202020' }}>
                      {PAYMENT_METHOD_META[p.method].labelBn}
                    </td>
                    <td style={{ padding: '6px 4px', color: '#68645F' }}>
                      <div>{p.reference || '—'}</div>
                      {p.note && (
                        <div style={{ fontSize: '10px', color: '#68645F' }}>{p.note}</div>
                      )}
                    </td>
                    <td
                      style={{
                        padding: '6px 4px',
                        textAlign: 'right',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: '#202020',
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
                backgroundColor: '#F8F7F4',
                border: '1px solid #E5E1DA',
                borderRadius: '6px',
                fontSize: '12px',
                color: '#292929',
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
                color: '#B42318',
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
            backgroundColor: '#F8F7F4',
            border: '1px solid #E5E1DA',
            borderRadius: '8px',
            padding: '12px 14px',
            flexShrink: 0,
          }}
        >
          {((invoice.deliveryCharge ?? 0) > 0 || (invoice.otherCharges ?? 0) > 0) ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
                <span style={{ color: '#68645F' }}>পণ্যের মূল্য</span>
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
                  <span style={{ color: '#68645F' }}>ডেলিভারি চার্জ</span>
                  <strong style={{ color: '#202020', fontVariantNumeric: 'tabular-nums' }}>
                    + {formatBDT(invoice.deliveryCharge ?? 0)}
                  </strong>
                </div>
              )}
              {(invoice.otherCharges ?? 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
                  <span style={{ color: '#68645F' }}>অন্যান্য চার্জ</span>
                  <strong style={{ color: '#202020', fontVariantNumeric: 'tabular-nums' }}>
                    + {formatBDT(invoice.otherCharges ?? 0)}
                  </strong>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
              <span style={{ color: '#68645F' }}>মোট (Subtotal)</span>
              <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.subtotal)}</strong>
            </div>
          )}
          {invoice.discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '4px 0' }}>
              <span style={{ color: '#68645F' }}>ছাড় (Discount)</span>
              <strong style={{ color: '#92400E', fontVariantNumeric: 'tabular-nums' }}>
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
              borderTop: '1px solid #D8D2C9',
              borderBottom: '1px solid #D8D2C9',
              color: invoice.status === 'cancelled' ? '#68645F' : '#202020',
              textDecoration: invoice.status === 'cancelled' ? 'line-through' : 'none',
            }}
          >
            <strong>সর্বমোট বিল</strong>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBDT(invoice.grandTotal)}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', padding: '6px 0 3px' }}>
            <span style={{ color: '#166534', fontWeight: 600 }}>মোট পরিশোধিত</span>
            <strong style={{ color: '#166534', fontVariantNumeric: 'tabular-nums' }}>
              {formatBDT(invoice.totalPaid)}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14.5px', padding: '4px 0' }}>
            <span style={{ color: invoice.dueAmount > 0 ? '#B42318' : '#202020', fontWeight: 700 }}>
              বকেয়া (Due)
            </span>
            <strong
              style={{
                color: invoice.dueAmount > 0 ? '#B42318' : '#166534',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatBDT(invoice.dueAmount)}
            </strong>
          </div>
          {invoice.advanceAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', padding: '3px 0' }}>
              <span style={{ color: '#202020', fontWeight: 600 }}>অগ্রিম জমা</span>
              <strong style={{ color: '#202020', fontVariantNumeric: 'tabular-nums' }}>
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
          borderTop: '1.5px dashed #D8D2C9',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '20px',
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#202020' }}>
            {settings.invoiceFooter || 'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল।'}
          </div>
          <div style={{ fontSize: '11.5px', color: '#68645F', marginTop: '4px' }}>
            <span
              className="font-display"
              style={{
                ...BRAND_DISPLAY_STYLE,
                letterSpacing: '0.02em',
                color: '#202020',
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
