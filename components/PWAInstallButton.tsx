'use client';

import React, { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'menu' | 'card';
  onActionComplete?: () => void;
}

export default function PWAInstallButton({
  variant = 'header',
  onActionComplete,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isReady, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (!isReady) return null;

  // Already running as an installed standalone PWA
  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div
          className="rounded-2xl border p-3.5 flex items-center gap-3"
          style={{
            backgroundColor: 'var(--t-emerald-soft)',
            borderColor: 'var(--t-emerald-border)',
            color: 'var(--t-emerald-text)',
          }}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div className="text-xs">
            <div className="font-bold">បានដំឡើងជាកម្មវិធីរួចរាល់</div>
            <div className="opacity-90">កំពុងដំណើរការជា Standalone App នៅលើឧបករណ៍នេះ</div>
          </div>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) onActionComplete?.();
      return;
    }
    setShowGuide(true);
  };

  // Header variant only renders prominently when the browser supports 1-tap prompt
  // (or as a discreet icon button on mobile so users always have access)
  const trigger =
    variant === 'header' ? (
      isInstallable ? (
        <button
          type="button"
          onClick={handleClick}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold theme-cta transition-all whitespace-nowrap"
          title="ដំឡើងជាកម្មវិធី"
          aria-label="ដំឡើងជាកម្មវិធី"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">ដំឡើងកម្មវិធី</span>
        </button>
      ) : null
    ) : variant === 'menu' ? (
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all border"
        style={{
          backgroundColor: 'var(--t-accent-soft)',
          borderColor: 'var(--t-accent-soft-border)',
          color: 'var(--t-accent)',
        }}
      >
        <span className="flex items-center gap-2">
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>ដំឡើងជាកម្មវិធី (Install App)</span>
        </span>
        <Smartphone className="w-3.5 h-3.5 shrink-0 opacity-80" />
      </button>
    ) : (
      <div
        className="rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--t-surface-nested)',
          borderColor: 'var(--t-border-strong)',
        }}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 theme-crest">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold" style={{ color: 'var(--t-text-primary)' }}>
              ដំឡើងជាកម្មវិធីលើទូរស័ព្ទ (App)
            </div>
            <div className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-muted)' }}>
              {isInstallable
                ? 'ចុចប៊ូតុងដំឡើងដើម្បីប្រើ អាហារដ្ឋាន ចឹកមី ពេញអេក្រង់ដូចកម្មវិធីពិត'
                : isIOS
                ? 'ចុច Share → Add to Home Screen នៅលើ Safari'
                : 'បើកក្នុង Chrome ហើយចុច ម៉ឺនុយ (⋮) → ដំឡើងកម្មវិធី (Install App)'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClick}
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold theme-cta shrink-0 transition-all"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isInstallable ? 'ដំឡើងឥឡូវ' : 'របៀបដំឡើង'}</span>
        </button>
      </div>
    );

  return (
    <>
      {trigger}

      {showGuide && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-150"
          style={{ backgroundColor: 'var(--t-modal-backdrop)' }}
          role="dialog"
          aria-modal="true"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4 theme-card"
            style={{
              backgroundColor: 'var(--t-surface-card)',
              borderColor: 'var(--t-border-card)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between pb-2.5 border-b"
              style={{ borderColor: 'var(--t-border)' }}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center theme-crest">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--t-text-primary)' }}>
                  {isIOS ? 'របៀបដំឡើងលើ iPhone / iPad' : 'របៀបដំឡើងលើ Android / Chrome'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg hover:opacity-80"
                style={{ color: 'var(--t-text-muted)' }}
                aria-label="បិទ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs leading-relaxed" style={{ color: 'var(--t-text-secondary)' }}>
                <li className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent)' }}
                  >
                    ១
                  </span>
                  <span>
                    បើកគេហទំព័រនេះនៅក្នុងកម្មវិធី <strong>Safari</strong> រួចចុចប៊ូតុង{' '}
                    <Share className="inline w-3.5 h-3.5 mx-0.5" /> <strong>Share</strong>។
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent)' }}
                  >
                    ២
                  </span>
                  <span>
                    រំកិលចុះក្រោម រួចចុច <strong>Add to Home Screen</strong>។
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent)' }}
                  >
                    ៣
                  </span>
                  <span>
                    ចុច <strong>Add</strong> នៅខាងលើស្ដាំដើម្បីបញ្ចប់។
                  </span>
                </li>
              </ol>
            ) : (
              <>
              <ol className="space-y-2.5 text-xs leading-relaxed" style={{ color: 'var(--t-text-secondary)' }}>
                <li className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent)' }}
                  >
                    ១
                  </span>
                  <span>
                    បើកតំណភ្ជាប់នេះដោយផ្ទាល់នៅក្នុងកម្មវិធី <strong>Google Chrome</strong> (កុំបើកក្នុងផ្ទាំងតូច Telegram/Facebook)។
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent)' }}
                  >
                    ២
                  </span>
                  <span>
                    ចុចប៊ូតុង <MoreVertical className="inline w-3.5 h-3.5 mx-0.5" /> (ចំណុច ៣ ជ្រុងខាងលើស្ដាំ)។
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent)' }}
                  >
                    ៣
                  </span>
                  <span>
                    ជ្រើសរើស <strong>ដំឡើងកម្មវិធី (Install app)</strong> ឬ <strong>Add to Home screen</strong>។
                  </span>
                </li>
              </ol>
              <div
                className="rounded-xl border p-2.5 text-[11px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--t-amber-soft)',
                  borderColor: 'var(--t-amber-border)',
                  color: 'var(--t-amber-text)',
                }}
              >
                <strong>គន្លឹះសម្រាប់ទូរស័ព្ទ RAM 2GB–3GB:</strong> បើដំឡើងរួចបើកមិនចេញ សូមលុបរូបចាស់ចេញ រួចជ្រើសរើស{' '}
                <strong>«បង្កើតផ្លូវកាត់ (Create shortcut)»</strong> ជំនួសវិញ ដើម្បីបើកបានរលូនតាម Chrome។
              </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-xl text-xs font-bold theme-cta transition-all"
            >
              យល់ព្រម / បិទ
            </button>
          </div>
        </div>
      )}
    </>
  );
}
