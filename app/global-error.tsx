'use client';

import React from 'react';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const handleHardReset = async () => {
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
      // ignore
    }
    window.location.href = '/';
  };

  return (
    <html lang="km">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#090b10',
          color: '#f4f2ec',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: 20,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            maxWidth: 340,
            width: '100%',
            background: '#12161f',
            border: '1px solid rgba(240,192,74,0.3)',
            borderRadius: 18,
            padding: 24,
          }}
        >
          <h1 style={{ fontSize: 18, margin: '0 0 8px', color: '#f8de8c' }}>
            អាហារដ្ឋាន ចឹកមី
          </h1>
          <p style={{ fontSize: 13, color: '#d1cab9', margin: '0 0 18px', lineHeight: 1.6 }}>
            កម្មវិធីជួបបញ្ហាពេលផ្ទុក។ សូមចុចប៊ូតុងខាងក្រោមដើម្បីបើកឡើងវិញ។
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              width: '100%',
              padding: '11px 16px',
              border: 'none',
              borderRadius: 12,
              background: '#eab308',
              color: '#0b0e14',
              fontWeight: 700,
              fontSize: 14,
              marginBottom: 8,
            }}
          >
            ព្យាយាមម្ដងទៀត
          </button>
          <button
            type="button"
            onClick={handleHardReset}
            style={{
              width: '100%',
              padding: '10px 16px',
              border: '1px solid #2e3545',
              borderRadius: 12,
              background: '#181c26',
              color: '#e5dfd2',
              fontWeight: 600,
              fontSize: 12,
            }}
          >
            សម្អាត Cache និងបើកឡើងវិញ
          </button>
        </div>
      </body>
    </html>
  );
}
