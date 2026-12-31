import React, { useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { verifyPin } from '../utils/security';

interface PinLockScreenProps {
  shopName: string;
  ownerName: string;
  pinHash: string;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  shopName,
  ownerName,
  pinHash,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleDigit = async (digit: string) => {
    if (checking || pin.length >= 6) return;
    setError('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      setChecking(true);
      const ok = await verifyPin(next, pinHash);
      setChecking(false);
      if (ok) {
        onUnlock();
      } else {
        setError('ভুল পিন নম্বর! আবার চেষ্টা করুন।');
        setPin('');
      }
    }
  };

  const handleBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  return (
    <div className="min-h-dvh bg-[#111111] text-white flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#1C1812] border border-[#D6B36A]/50 flex items-center justify-center mb-4">
          <Lock className="w-7 h-7 text-[#D6B36A]" />
        </div>
        <h1 className="font-display text-xl font-bold tracking-wide text-white">{shopName}</h1>
        <p className="text-xs text-[#A7C4B5] mt-1">{ownerName}</p>
        <p className="text-sm text-white/90 mt-5 font-medium">অ্যাপ আনলক করতে ৪ সংখ্যার পিন দিন</p>

        {/* PIN Dots */}
        <div className="flex items-center gap-4 my-6">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-4 h-4 rounded-full border transition-all ${
                idx < pin.length
                  ? 'bg-[#D6B36A] border-[#D6B36A] scale-110'
                  : 'border-white/35 bg-transparent'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="text-xs text-rose-300 font-medium mb-4">{error}</p>
        )}

        {/* Touch Keypad */}
        <div className="grid grid-cols-3 gap-3 w-full">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-14 rounded-2xl bg-[#1C1812] border border-white/10 text-xl font-semibold text-white hover:bg-[#241E14] active:scale-95 transition flex items-center justify-center font-mono-num"
            >
              {digit}
            </button>
          ))}
          <div className="h-14 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#D6B36A]/60" />
          </div>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-[#1C1812] border border-white/10 text-xl font-semibold text-white hover:bg-[#241E14] active:scale-95 transition flex items-center justify-center font-mono-num"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="মুছুন"
            className="h-14 rounded-2xl bg-[#1C1C1C] border border-[#4A3A24] text-[#F5F0E6] hover:border-[#D6B36A] active:scale-95 transition flex items-center justify-center"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
