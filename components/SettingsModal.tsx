'use client';

import React from 'react';
import { ThemeMode } from '@/lib/types';
import { THEME_LIST } from '@/lib/theme';
import PWAInstallButton from './PWAInstallButton';
import AccountManagerSection from './AccountManagerSection';
import type { PublicAccount } from '@/lib/auth-types';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  DatabaseBackup,
  Download,
  FolderUp,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  Snowflake,
  Sparkles,
  Sun,
  UploadCloud,
  X,
} from 'lucide-react';
import type { CloudSyncStatus } from '@/lib/pos-api';
import { SUPABASE_SCHEMA_SQL } from '@/lib/supabase-schema';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  cloudStatus?: CloudSyncStatus;
  isSyncing?: boolean;
  lastSyncedAt?: number | null;
  onSyncPull?: () => void;
  onSyncPush?: () => void;
  onExportBackup?: () => void;
  onImportBackupFile?: (file: File) => void;
  backupFeedback?: string | null;
  syncFeedback?: string | null;
  currentAccount?: PublicAccount | null;
  accounts?: PublicAccount[];
  onAccountsUpdated?: (nextCurrent: PublicAccount, nextAll: PublicAccount[]) => void;
  onLogout?: () => void;
  activeBranchLabel?: string;
  activeBranchId?: string | null;
  pendingSyncCount?: number;
  isFlushingQueue?: boolean;
  onRetryQueue?: () => void;
}

export function getThemeIcon(mode: ThemeMode, className = 'w-4 h-4') {
  switch (mode) {
    case 'light':
      return <Snowflake className={className} />;
    case 'classic':
      return <Sun className={className} />;
    case 'dark':
      return <Moon className={className} />;
    case 'aura':
      return <Sparkles className={className} />;
  }
}

export default function SettingsModal({
  isOpen,
  onClose,
  themeMode,
  onChangeTheme,
  cloudStatus = 'checking',
  isSyncing = false,
  lastSyncedAt = null,
  onSyncPull,
  onSyncPush,
  onExportBackup,
  onImportBackupFile,
  backupFeedback = null,
  syncFeedback = null,
  currentAccount = null,
  accounts = [],
  onAccountsUpdated,
  onLogout,
  activeBranchLabel,
  activeBranchId = null,
  pendingSyncCount = 0,
  isFlushingQueue = false,
  onRetryQueue,
}: SettingsModalProps) {
  const [copiedSql, setCopiedSql] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      setCopiedSql(false);
    }
  };

  const handleBackupFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportBackupFile) {
      onImportBackupFile(file);
    }
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-150"
      style={{ backgroundColor: 'var(--t-modal-backdrop)' }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto theme-card"
        style={{
          backgroundColor: 'var(--t-surface-card)',
          borderColor: 'var(--t-border-card)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between pb-3 border-b"
          style={{ borderColor: 'var(--t-border)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center theme-crest"
            >
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2
                className="text-base font-bold"
                style={{ color: 'var(--t-text-primary)' }}
              >
                ការកំណត់រចនាប័ទ្មពណ៌ (Theme Settings)
              </h2>
              <p className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                ជ្រើសរើសផ្ទៃបង្ហាញ ៤ ប្រភេទ ដោយរក្សាទុកស្វ័យប្រវត្តិក្នុងឧបករណ៍នេះ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors hover:opacity-80"
            style={{ color: 'var(--t-text-muted)' }}
            aria-label="បិទ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account Credentials Manager (Owner edits all 3; Branch edits self) */}
        {currentAccount && onAccountsUpdated && (
          <AccountManagerSection
            currentAccount={currentAccount}
            accounts={accounts}
            onAccountsUpdated={onAccountsUpdated}
          />
        )}

        {/* Install App (PWA) Section */}
        <PWAInstallButton variant="card" />

        {/* Cloud Sync (Multi-device Supabase) Section */}
        <div
          className="rounded-2xl border p-3.5 space-y-2.5"
          style={{
            backgroundColor: 'var(--t-surface-nested)',
            borderColor: 'var(--t-border-strong)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
                style={
                  cloudStatus === 'connected'
                    ? {
                        backgroundColor: 'var(--t-emerald-soft)',
                        borderColor: 'var(--t-emerald-border)',
                        color: 'var(--t-emerald-text)',
                      }
                    : {
                        backgroundColor: 'var(--t-amber-soft)',
                        borderColor: 'var(--t-amber-border)',
                        color: 'var(--t-amber-text)',
                      }
                }
              >
                {cloudStatus === 'connected' ? (
                  <Cloud className="w-4 h-4" />
                ) : (
                  <CloudOff className="w-4 h-4" />
                )}
              </div>
              <div>
                <div className="text-sm font-bold flex flex-wrap items-center gap-1.5" style={{ color: 'var(--t-text-primary)' }}>
                  <span>ទិន្នន័យអនឡាញ (Supabase Cloud Sync)</span>
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-md border font-bold"
                    style={{
                      backgroundColor: 'var(--t-accent-soft)',
                      borderColor: 'var(--t-accent-soft-border)',
                      color: 'var(--t-accent)',
                    }}
                  >
                    {activeBranchId
                      ? `គណនី៖ ${activeBranchLabel || activeBranchId} (${activeBranchId})`
                      : 'សរុបម្ចាស់ (shop2 + shop3)'}
                  </span>
                </div>
                <div className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-muted)' }}>
                  {cloudStatus === 'connected'
                    ? `ភ្ជាប់រួចរាល់ — ធ្វើសមកាលកម្មស្វ័យប្រវត្តិលើគ្រប់ឧបករណ៍${
                        lastSyncedAt
                          ? ` (${new Date(lastSyncedAt).toLocaleTimeString('km-KH', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })})`
                          : ''
                      }`
                    : cloudStatus === 'checking'
                    ? 'កំពុងពិនិត្យការភ្ជាប់...'
                    : cloudStatus === 'schema_missing'
                    ? 'ភ្ជាប់ Supabase បានហើយ! នៅខ្វះតែបង្កើតតារាង — ចុច «ចម្លង SQL» ទៅ Run ក្នុង Supabase SQL Editor។'
                    : cloudStatus === 'auth_error'
                    ? 'Supabase បដិសេធសិទ្ធិ (42501)៖ សូមពិនិត្យ SUPABASE_SERVICE_ROLE_KEY ថាជា service_role / secret key (មិនមែន anon) ហើយ Run SQL ថ្មីដែលមាន GRANT។'
                    : cloudStatus === 'db_error'
                    ? 'មិនអាចភ្ជាប់ទៅ Supabase បានទេ។ កំពុងប្រើទិន្នន័យក្នុងឧបករណ៍។'
                    : 'កំពុងរក្សាទុកក្នុងឧបករណ៍នេះ (មិនទាន់ដាក់ SUPABASE_URL / KEY)'}
                </div>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5 shrink-0">
              {activeBranchLabel && (
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all"
                  style={{
                    backgroundColor: 'var(--t-surface-elevated)',
                    borderColor: 'var(--t-border-strong)',
                    color: 'var(--t-text-primary)',
                  }}
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'បានចម្លង SQL!' : 'ចម្លង SQL'}</span>
                </button>
              )}
              {onSyncPull && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncPull}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--t-surface-elevated)',
                    borderColor: 'var(--t-border-strong)',
                    color: 'var(--t-text-primary)',
                  }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {activeBranchId ? `ទាញយក (${activeBranchId}) → Local` : 'ទាញយកសរុប (២ ហាង)'}
                  </span>
                </button>
              )}
              {onSyncPush && cloudStatus === 'connected' && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onSyncPush}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold theme-cta transition-all disabled:opacity-60"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{activeBranchId ? `រក្សាទុក Local → (${activeBranchId})` : 'រក្សាទុក Local → Supabase'}</span>
                </button>
              )}
            </div>
          </div>

          <p className="text-[11px]" style={{ color: 'var(--t-text-muted)' }}>
            * គ្មានទិន្នន័យស្ទួន៖ ទិន្នន័យដែលមាន ID ដូចគ្នានឹងត្រូវអាប់ដេត ហើយទិន្នន័យដែលលុបនឹងត្រូវលុបដូចគ្នា (សួរបញ្ជាក់ជានិច្ច)។
          </p>

          {pendingSyncCount > 0 && (
            <div
              className="flex items-center justify-between gap-2 text-[11px] font-semibold px-2.5 py-2 rounded-lg border"
              style={{
                backgroundColor: 'var(--t-amber-soft)',
                borderColor: 'var(--t-amber-border)',
                color: 'var(--t-amber-text)',
              }}
            >
              <span>
                មានប្រតិបត្តិការរង់ចាំ Sync (Offline Queue)៖ {pendingSyncCount} ធាតុ
              </span>
              {onRetryQueue && (
                <button
                  type="button"
                  disabled={isFlushingQueue}
                  onClick={onRetryQueue}
                  className="px-2.5 py-1 rounded-lg border text-[10px] font-bold shrink-0 disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--t-surface-card)',
                    borderColor: 'var(--t-amber-border)',
                    color: 'var(--t-text-primary)',
                  }}
                >
                  {isFlushingQueue ? 'កំពុង Sync...' : 'Sync ឥឡូវ'}
                </button>
              )}
            </div>
          )}

          {syncFeedback && (
            <div
              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border"
              style={{
                backgroundColor: 'var(--t-accent-soft)',
                borderColor: 'var(--t-accent-soft-border)',
                color: 'var(--t-accent)',
              }}
            >
              {syncFeedback}
            </div>
          )}
        </div>

        {/* Backup & Restore Section */}
        <div
          className="rounded-2xl border p-3.5 space-y-2.5"
          style={{
            backgroundColor: 'var(--t-surface-nested)',
            borderColor: 'var(--t-border-strong)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
                style={{
                  backgroundColor: 'var(--t-accent-soft)',
                  borderColor: 'var(--t-accent-soft-border)',
                  color: 'var(--t-accent)',
                }}
              >
                <DatabaseBackup className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold" style={{ color: 'var(--t-text-primary)' }}>
                  បម្រុងទុក និងស្ដារទិន្នន័យ (Backup & Restore)
                </div>
                <div className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-muted)' }}>
                  ទាញយកឯកសារ .json រក្សាទុកក្នុងទូរស័ព្ទ/កុំព្យូទ័រ ឬស្ដារទិន្នន័យឡើងវិញបានគ្រប់ពេល
                </div>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5 shrink-0">
              {onExportBackup && (
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all"
                  style={{
                    backgroundColor: 'var(--t-surface-elevated)',
                    borderColor: 'var(--t-border-strong)',
                    color: 'var(--t-text-primary)',
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ទាញយក Backup</span>
                </button>
              )}
              {onImportBackupFile && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleBackupFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold theme-cta transition-all"
                  >
                    <FolderUp className="w-3.5 h-3.5" />
                    <span>ស្ដារ Backup</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {backupFeedback && (
            <div
              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border"
              style={{
                backgroundColor: 'var(--t-emerald-soft)',
                borderColor: 'var(--t-emerald-border)',
                color: 'var(--t-emerald-text)',
              }}
            >
              {backupFeedback}
            </div>
          )}
        </div>

        {/* 4 Theme Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {THEME_LIST.map((t) => {
            const isSelected = themeMode === t.id;
            const [bgSwatch, cardSwatch, primarySwatch, secondarySwatch] = t.swatches;

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className="group relative rounded-2xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5"
                style={{
                  backgroundColor: isSelected ? 'var(--t-accent-soft)' : 'var(--t-surface-nested)',
                  borderColor: isSelected ? 'var(--t-accent)' : 'var(--t-border-strong)',
                  boxShadow: isSelected ? 'var(--t-focus-ring)' : 'none',
                }}
              >
                {/* Live Miniature Preview Bar */}
                <div
                  className="h-20 rounded-xl border mb-3 p-2.5 flex flex-col justify-between overflow-hidden"
                  style={{
                    backgroundColor: bgSwatch,
                    borderColor: t.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.10)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-5 h-5 rounded-md flex items-center justify-center"
                        style={{ backgroundColor: primarySwatch, color: t.id === 'dark' ? '#0b0e14' : '#ffffff' }}
                      >
                        {getThemeIcon(t.id, 'w-3 h-3')}
                      </span>
                      <span
                        className="h-2 w-14 rounded-full"
                        style={{ backgroundColor: t.isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.22)' }}
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      {t.swatches.map((color, i) => (
                        <span
                          key={i}
                          className="w-2.5 h-2.5 rounded-full border border-white/40"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div
                      className="h-7 rounded-md border"
                      style={{
                        backgroundColor: cardSwatch,
                        borderColor: t.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
                      }}
                    />
                    <div
                      className="h-7 rounded-md"
                      style={{ backgroundColor: primarySwatch }}
                    />
                    <div
                      className="h-7 rounded-md"
                      style={{ backgroundColor: secondarySwatch, opacity: 0.85 }}
                    />
                  </div>
                </div>

                {/* Title & description */}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div
                      className="text-sm font-bold flex items-center gap-1.5"
                      style={{ color: 'var(--t-text-primary)' }}
                    >
                      <span>{t.labelKm}</span>
                    </div>
                    <div
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--t-accent)' }}
                    >
                      {t.labelEn}
                    </div>
                  </div>
                  {isSelected && (
                    <span className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 theme-cta">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <p
                  className="text-[11px] mt-1.5 leading-relaxed"
                  style={{ color: 'var(--t-text-muted)' }}
                >
                  {t.descriptionKm}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs"
          style={{ borderColor: 'var(--t-border)' }}
        >
          <div className="flex items-center gap-2">
            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all"
                style={{
                  backgroundColor: 'var(--t-rose-soft)',
                  borderColor: 'var(--t-rose-border)',
                  color: 'var(--t-rose-text)',
                }}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ចាកចេញពីគណនី</span>
              </button>
            )}
            <span className="hidden sm:inline" style={{ color: 'var(--t-text-muted)' }}>
              {activeBranchLabel ? `ទិន្នន័យ៖ ${activeBranchLabel}` : 'Print-Clean White Paper'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold theme-cta transition-all"
          >
            រួចរាល់
          </button>
        </div>
      </div>
    </div>
  );
}
