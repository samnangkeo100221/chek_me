'use client';

import React from 'react';
import { RefreshCw, WifiOff, CloudUpload } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/usePWAInstall';

interface OfflineIndicatorProps {
  pendingCount?: number;
  isFlushing?: boolean;
  onRetrySync?: () => void;
}

export default function OfflineIndicator({
  pendingCount = 0,
  isFlushing = false,
  onRetrySync,
}: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      className="no-print fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-xl backdrop-blur-md max-w-[92vw]"
      style={{
        backgroundColor: !isOnline ? 'var(--t-amber-soft)' : 'var(--t-accent-soft)',
        borderColor: !isOnline ? 'var(--t-amber-border)' : 'var(--t-accent-soft-border)',
        color: !isOnline ? 'var(--t-amber-text)' : 'var(--t-accent)',
      }}
      role="status"
      aria-live="polite"
    >
      {!isOnline ? (
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
      ) : isFlushing ? (
        <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
      ) : (
        <CloudUpload className="w-3.5 h-3.5 shrink-0" />
      )}
      <span className="truncate">
        {!isOnline
          ? pendingCount > 0
            ? `គ្មានអ៊ីនធឺណិត — រង់ចាំ Sync ${pendingCount} ប្រតិបត្តិការ`
            : 'គ្មានអ៊ីនធឺណិត — កំពុងប្រើទិន្នន័យរក្សាទុកក្នុងឧបករណ៍'
          : isFlushing
          ? `កំពុង Sync ${pendingCount} ប្រតិបត្តិការទៅ Supabase...`
          : `មាន ${pendingCount} ប្រតិបត្តិការរង់ចាំ Sync ទៅ Supabase`}
      </span>
      {isOnline && pendingCount > 0 && onRetrySync && !isFlushing && (
        <button
          type="button"
          onClick={onRetrySync}
          className="px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 transition-opacity hover:opacity-80"
          style={{
            backgroundColor: 'var(--t-surface-card)',
            borderColor: 'var(--t-accent-soft-border)',
            color: 'var(--t-text-primary)',
          }}
        >
          Sync ឥឡូវ
        </button>
      )}
    </div>
  );
}
