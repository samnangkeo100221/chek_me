'use client';

import React, { useEffect } from 'react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('App error boundary:', error);
  }, [error]);

  const handleClearCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore cleanup failures
    }
    window.location.href = '/';
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#090b10] text-[#f4f2ec]">
      <div className="w-full max-w-sm rounded-2xl border border-amber-500/30 bg-[#12161f] p-6 text-center space-y-4">
        <h2 className="text-lg font-bold text-[#f8de8c]">អាហារដ្ឋាន ចឹកមី</h2>
        <p className="text-sm text-[#d1cab9] leading-relaxed">
          មានបញ្ហាបច្ចេកទេសបន្តិចបន្តួចពេលបើកកម្មវិធី។ សូមចុចព្យាយាមម្ដងទៀត ឬសម្អាតឃ្លាំងផ្ទុក (Cache)។
        </p>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full py-2.5 rounded-xl bg-amber-500 text-[#0b0e14] font-bold text-sm"
          >
            ព្យាយាមម្ដងទៀត
          </button>
          <button
            type="button"
            onClick={handleClearCacheAndReload}
            className="w-full py-2.5 rounded-xl border border-[#2e3545] bg-[#181c26] text-[#e5dfd2] font-semibold text-xs"
          >
            សម្អាត Cache និងបើកឡើងវិញ
          </button>
        </div>
      </div>
    </div>
  );
}
