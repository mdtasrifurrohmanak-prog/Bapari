import React, { useState } from 'react';
import {
  CheckCircle2,
  Footprints,
  MessageCircle,
  Send,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  formatOrderSubmissionError,
  submitCustomerOrderRequest,
} from '../firebase/orderStore';
import type { CustomerProduct, CustomerProfile, OrderRequest } from '../types/business';
import { buildOrderFormInitialValues } from '../utils/customerProfile';
import { BD_DISTRICTS } from '../utils/orders';
import { parseCustomerMobileNumber } from '../utils/security';
import {
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
} from '../utils/variants';
import { VariantSelector } from './VariantSelector';

interface OrderRequestModalProps {
  product: CustomerProduct;
  sessionPhone: string;
  customerProfile?: CustomerProfile | null;
  whatsAppUrl: string | null;
  onClose: () => void;
  onSubmitted: (request: OrderRequest) => void;
}

export const OrderRequestModal: React.FC<OrderRequestModalProps> = ({
  product,
  sessionPhone,
  customerProfile,
  whatsAppUrl,
  onClose,
  onSubmitted,
}) => {
  const initialDraft = buildOrderFormInitialValues(customerProfile, sessionPhone, '');
  const [step, setStep] = useState<'form' | 'review' | 'success'>('form');
  const [customerName, setCustomerName] = useState(initialDraft.name);
  const [phone, setPhone] = useState(initialDraft.phone);
  const [district, setDistrict] = useState(initialDraft.district);
  const [upazila, setUpazila] = useState(initialDraft.upazila);
  const [villageArea, setVillageArea] = useState(initialDraft.villageArea);
  const [fullAddress, setFullAddress] = useState(initialDraft.fullAddress);
  const structuredVariants = hasStructuredVariants(product);
  const [selectedSize, setSelectedSize] = useState(structuredVariants ? '' : product.size || '');
  const [selectedColor, setSelectedColor] = useState(structuredVariants ? '' : product.color || '');
  const [quantity, setQuantity] = useState('1');
  const [customerNote, setCustomerNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdRequest, setCreatedRequest] = useState<OrderRequest | null>(null);

  const builtAddress = fullAddress.trim() || [villageArea.trim(), upazila.trim(), district.trim()].filter(Boolean).join(', ');
  const parsedQty = Math.max(1, Math.min(100, Math.floor(Number(quantity) || 1)));

  const handleContinueReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!customerName.trim()) {
      setError('আপনার পূর্ণ নাম লিখুন।');
      return;
    }
    if (!phone.trim()) {
      setError('মোবাইল নম্বর লিখুন।');
      return;
    }
    const parsedPhone = parseCustomerMobileNumber(phone);
    if (!parsedPhone.valid) {
      setError(parsedPhone.error || 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।');
      return;
    }
    if (!district.trim()) {
      setError('জেলা নির্বাচন করুন।');
      return;
    }
    if (!upazila.trim()) {
      setError('উপজেলা / থানা লিখুন।');
      return;
    }
    if (!villageArea.trim()) {
      setError('গ্রাম / এলাকা লিখুন।');
      return;
    }
    if (Number(quantity) < 1 || Number(quantity) > 100) {
      setError('পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।');
      return;
    }
    if (structuredVariants) {
      if (hasStructuredSizes(product) && !selectedSize) {
        setError('অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।');
        return;
      }
      if (hasStructuredColors(product) && !selectedColor) {
        setError('অনুগ্রহ করে একটি রঙ নির্বাচন করুন।');
        return;
      }
      const stock = getVariantStock(product, selectedSize, selectedColor);
      if (stock !== null && stock <= 0) {
        setError('দুঃখিত, নির্বাচিত সাইজ ও রঙটি বর্তমানে স্টক শেষ।');
        return;
      }
      if (stock !== null && parsedQty > stock) {
        setError(`দুঃখিত, এই ভ্যারিয়েন্টে মাত্র ${stock}টি স্টকে রয়েছে।`);
        return;
      }
    }
    setStep('review');
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const req = await submitCustomerOrderRequest({
        product,
        customerName,
        customerPhone: phone,
        sessionPhone,
        district,
        upazila,
        villageArea,
        fullAddress: builtAddress,
        selectedSize,
        selectedColor,
        quantity: parsedQty,
        customerNote,
      });
      setCreatedRequest(req);
      setStep('success');
      onSubmitted(req);
    } catch (err) {
      console.error('Order request submission failed:', err);
      setError(
        formatOrderSubmissionError(err, 'অর্ডার রিকোয়েস্ট জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[94dvh] rounded-t-3xl sm:rounded-2xl bg-[#1C1C1C] shadow-2xl border border-[#332A1D] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#1C1812] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#E8CC8A] flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>অর্ডার রিকোয়েস্ট (চূড়ান্ত দাম দোকান থেকে জানানো হবে)</span>
            </div>
            <h3 className="text-sm sm:text-base font-bold truncate">{product.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-white/80 hover:bg-white/15 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 'success' && createdRequest ? (
            <div className="text-center space-y-4 py-4">
              <div className="w-14 h-14 rounded-2xl bg-[#278A57]/15 border border-[#278A57]/45 text-[#68D391] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-mono-num font-bold text-[#D6B36A]">
                  রিকোয়েস্ট আইডি: {createdRequest.requestId}
                </div>
                <h4 className="text-base font-bold text-[#F5F0E6]">
                  আপনার অর্ডার রিকোয়েস্ট গ্রহণ করা হয়েছে।
                </h4>
                <p className="text-xs sm:text-sm text-[#D6CFC2] leading-relaxed">
                  আপনার অর্ডার রিকোয়েস্ট গ্রহণ করা হয়েছে। দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণ করে পাঠানো হবে।
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#181818] border border-[#332A1D] text-xs text-[#D6CFC2] space-y-1 text-left">
                <div><strong>পণ্য:</strong> {createdRequest.productName} ({createdRequest.productCode})</div>
                {(createdRequest.selectedSize || createdRequest.selectedColor) && (
                  <div>
                    <strong>সাইজ / রঙ:</strong>{' '}
                    {[
                      createdRequest.selectedSize ? `সাইজ: ${createdRequest.selectedSize}` : '',
                      createdRequest.selectedColor ? `রঙ: ${createdRequest.selectedColor}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <div><strong>পরিমাণ:</strong> {createdRequest.quantity}টি</div>
                <div><strong>ঠিকানা:</strong> {createdRequest.deliveryAddress}</div>
                <div><strong>স্ট্যাটাস:</strong> অ্যাডমিন যাচাইয়ের অপেক্ষায়</div>
              </div>
              <p className="text-[11px] text-[#B9B3A7]">
                এই মুহূর্তে কোনো চূড়ান্ত অর্ডার বা ইনভয়েস তৈরি হয়নি। দোকান থেকে দাম পাঠানোর পর আপনি <strong>“আমার অর্ডার”</strong> পাতায় গিয়ে কনফার্ম বা বাতিল করতে পারবেন।
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-sm font-bold transition"
              >
                ঠিক আছে
              </button>
            </div>
          ) : step === 'review' ? (
            <div className="space-y-4">
              <div className="text-xs font-bold text-[#D6B36A]">
                রিকোয়েস্ট জমা দেওয়ার আগে তথ্যগুলো মিলিয়ে নিন
              </div>

              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#181818] border border-[#332A1D]">
                <div className="w-14 h-14 rounded-lg bg-[#181818] border border-[#332A1D] overflow-hidden flex items-center justify-center shrink-0">
                  {product.imageDataUrl ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Footprints className="w-6 h-6 text-[#948D80]" />
                  )}
                </div>
                <div className="min-w-0 text-xs space-y-0.5">
                  <div className="font-bold text-[#F5F0E6]">{product.name}</div>
                  <div className="text-[#B9B3A7]">
                    কোড: <span className="font-mono-num font-semibold text-[#D6B36A]">{product.code}</span>
                    {' · '}পরিমাণ: <strong>{parsedQty}টি</strong>
                  </div>
                  {(selectedSize || selectedColor) && (
                    <div className="text-[#B9B3A7]">
                      {selectedSize ? `সাইজ: ${selectedSize}` : ''}
                      {selectedSize && selectedColor ? ' · ' : ''}
                      {selectedColor ? `রঙ: ${selectedColor}` : ''}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#181818] border border-[#332A1D] text-xs space-y-1.5 text-[#D6CFC2]">
                <div><strong>নাম:</strong> {customerName.trim()}</div>
                <div><strong>মোবাইল:</strong> <span className="font-mono-num">{phone.trim()}</span></div>
                <div><strong>জেলা / উপজেলা / এলাকা:</strong> {district.trim()}, {upazila.trim()}, {villageArea.trim()}</div>
                <div><strong>সম্পূর্ণ ঠিকানা:</strong> {builtAddress}</div>
                {customerNote.trim() && (
                  <div><strong>নোট:</strong> {customerNote.trim()}</div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#D6B36A]/12 border border-[#D6B36A]/40 text-[11px] text-[#F5E0A8] leading-relaxed">
                <strong>গুরুত্বপূর্ণ:</strong> এটি শুধুমাত্র একটি অর্ডার রিকোয়েস্ট। WhatsApp-এ নির্ধারিত দাম ও ডেলিভারি চার্জ দোকান থেকে পাঠানোর পর আপনার কনফার্মেশন ছাড়া চূড়ান্ত অর্ডার বা ইনভয়েস হবে না।
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 text-xs font-semibold text-[#FCA5A5]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('form')}
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-[#181818] text-[#F5F0E6] text-xs font-bold hover:bg-[#2C251B] transition"
                >
                  তথ্য পরিবর্তন
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'জমা হচ্ছে...' : 'রিকোয়েস্ট জমা দিন'}</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleContinueReview} className="space-y-3.5">
              {/* Auto-fetched Product Preview */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#181818] border border-[#332A1D]">
                <div className="w-14 h-14 rounded-lg bg-[#1C1C1C] border border-[#332A1D] overflow-hidden flex items-center justify-center shrink-0">
                  {product.imageDataUrl ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Footprints className="w-6 h-6 text-[#948D80]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                  <div className="font-bold text-[#F5F0E6] truncate">{product.name}</div>
                  <div className="text-[#B9B3A7]">
                    কোড: <span className="font-mono-num font-bold text-[#D6B36A]">{product.code}</span>
                    {' · '}{product.category}
                  </div>
                  <div className="text-[11px] text-[#68D391] font-semibold">
                    {product.inStock ? 'স্টকে আছে' : 'বর্তমানে স্টক শেষ'}
                  </div>
                </div>
              </div>

              {whatsAppUrl && (
                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#278A57]/15 border border-[#278A57]/45 text-[#68D391] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#D1FAE5] transition"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#68D391]" />
                  <span>আগে WhatsApp-এ দাম আলোচনা করে নিন</span>
                </a>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-bold text-[#F5F0E6]">আপনার পূর্ণ নাম *</span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="যেমন: মোঃ রহিম উদ্দিন"
                    className="checkout-input w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-[#F5F0E6]">মোবাইল নম্বর *</span>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="checkout-input w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm font-mono-num focus:outline-none focus:border-[#D6B36A]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-[#F5F0E6]">জেলা *</span>
                  <input
                    type="text"
                    required
                    list="bapari-bd-districts"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="জেলা নির্বাচন করুন"
                    className="checkout-input w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                  />
                  <datalist id="bapari-bd-districts">
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-[#F5F0E6]">উপজেলা / থানা *</span>
                  <input
                    type="text"
                    required
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    placeholder="যেমন: সাভার"
                    className="checkout-input w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[#F5F0E6]">গ্রাম / এলাকা / বাজার *</span>
                <input
                  type="text"
                  required
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                  placeholder="গ্রাম, মহল্লা বা বাজারের নাম"
                  className="checkout-input w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[#F5F0E6]">সম্পূর্ণ ডেলিভারি ঠিকানা *</span>
                <textarea
                  rows={2}
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="বাড়ি নং, রোড নং, ল্যান্ডমার্ক ইত্যাদি (খালি রাখলে উপরের ঠিকানা ব্যবহৃত হবে)"
                  className="checkout-input w-full rounded-xl border border-[#4A3A24] p-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              <VariantSelector
                product={product}
                selectedSize={selectedSize}
                selectedColor={selectedColor}
                quantity={parsedQty}
                onSelectSize={setSelectedSize}
                onSelectColor={setSelectedColor}
                onQuantityChange={(nextQty) => setQuantity(String(nextQty))}
                enforceVariantStock={true}
              />

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[#F5F0E6]">কাস্টমার নোট (ঐচ্ছিক)</span>
                <textarea
                  rows={2}
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="যেমন: WhatsApp-এ আলোচিত দাম বা ডেলিভারি সংক্রান্ত কোনো নির্দেশনা"
                  className="checkout-input w-full rounded-xl border border-[#4A3A24] p-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              {error && (
                <div className="p-3 rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 text-xs font-semibold text-[#FCA5A5]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-sm font-bold transition"
              >
                পরবর্তী ধাপ: তথ্য পর্যালোচনা করুন
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
