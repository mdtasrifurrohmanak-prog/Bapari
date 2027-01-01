import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'অপ্রত্যাশিত একটি ত্রুটি ঘটেছে।',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (friendly.includes('Missing or insufficient permissions') || friendly.includes('permission-denied')) {
        friendly = 'এই তথ্য দেখা বা পরিবর্তনের অনুমতি আপনার অ্যাকাউন্টে নেই।';
      } else if (friendly.includes('Quota exceeded')) {
        friendly = 'আজকের বিনামূল্যে ফায়ারস্টোর ব্যবহারের সীমা শেষ হয়েছে। অনুগ্রহ করে আগামীকাল আবার চেষ্টা করুন।';
      }

      return (
        <div className="min-h-dvh bg-[var(--theme-bg)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-[var(--theme-heading)]">কিছু একটা সমস্যা হয়েছে</h2>
            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[var(--theme-btn-primary-hover)]"
            >
              <RefreshCw className="w-4 h-4" />
              <span>অ্যাপ রিলোড করুন</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
