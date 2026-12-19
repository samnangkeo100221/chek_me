'use client';

import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/usePWAInstall';

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="no-print fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-xl backdrop-blur-md"
      style={{
        backgroundColor: 'var(--t-amber-soft)',
        borderColor: 'var(--t-amber-border)',
        color: 'var(--t-amber-text)',
      }}
      role="status"
      aria-live="polite"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>គ្មានអ៊ីនធឺណិត — កំពុងប្រើទិន្នន័យរក្សាទុកក្នុងឧបករណ៍</span>
    </div>
  );
}
