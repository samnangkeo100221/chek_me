'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { loginOwnerWithGoogle, loginOwnerWithPassword, loginWithBranch } from '@/lib/pos-api';
import { signInOwnerWithGoogle } from '@/lib/firebase-client';
import { SUPABASE_SCHEMA_SQL } from '@/lib/supabase-schema';
import type { AuthSession, BranchId, BranchOption } from '@/lib/auth-types';
import type { ThemeMode } from '@/lib/types';
import { THEME_LIST } from '@/lib/theme';
import { getThemeIcon } from './SettingsModal';

interface LoginScreenProps {
  ownerLinked: boolean;
  persistence: 'supabase' | 'memory';
  branches?: BranchOption[];
  schemaMissing?: boolean;
  permissionDenied?: boolean;
  keyIssue?: 'anon_key' | 'missing_grant' | null;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  onAuthenticated: (session: AuthSession) => void;
}

const DEFAULT_BRANCHES: BranchOption[] = [
  { id: 'shop2', displayName: 'ហាងទី២' },
  { id: 'shop3', displayName: 'ហាងទី៣' },
];

export default function LoginScreen({
  ownerLinked,
  persistence,
  branches = DEFAULT_BRANCHES,
  schemaMissing = false,
  permissionDenied = false,
  keyIssue = null,
  themeMode,
  onChangeTheme,
  onAuthenticated,
}: LoginScreenProps) {
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPasswords, setShowPasswords] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<'owner' | BranchId>('owner');

  const [loginPassword, setLoginPassword] = useState('');
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  const branchOptions = branches.length >= 2 ? branches : DEFAULT_BRANCHES;
  const shop2Option = branchOptions.find((b) => b.id === 'shop2') || DEFAULT_BRANCHES[0];
  const shop3Option = branchOptions.find((b) => b.id === 'shop3') || DEFAULT_BRANCHES[1];
  const selectedBranchLabel =
    selectedAccount === 'owner'
      ? ''
      : branchOptions.find((b) => b.id === selectedAccount)?.displayName ||
        (selectedAccount === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣');

  const handleSelectAccount = (target: 'owner' | BranchId) => {
    setSelectedAccount(target);
    setErrorMsg(null);
    if (target !== 'owner') {
      setLoginPassword('');
      window.setTimeout(() => passwordInputRef.current?.focus(), 0);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      setCopiedSql(false);
    }
  };

  const handleGoogleOwnerLogin = async () => {
    setErrorMsg(null);
    setIsGoogleLoading(true);
    try {
      const { idToken } = await signInOwnerWithGoogle();
      const res = await loginOwnerWithGoogle(idToken);
      if (res.session) {
        onAuthenticated(res.session);
        return;
      }
      setErrorMsg(res.error || 'មិនអាចចូលគណនីម្ចាស់ដោយ Gmail បានទេ។');
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('បានបោះបង់ការចូលដោយ Google។ សូមចុចម្ដងទៀត។');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('កម្មវិធីរុករកបានទប់ស្កាត់ Popup។ សូមអនុញ្ញាត Popup រួចសាកល្បងម្ដងទៀត។');
      } else {
        setErrorMsg('មិនអាចភ្ជាប់ទៅ Google Sign-In បានទេ។ សូមសាកល្បងម្ដងទៀត។');
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleOwnerPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await loginOwnerWithPassword(ownerEmail.trim(), ownerPassword);
      if (res.session) {
        onAuthenticated(res.session);
        return;
      }
      setErrorMsg(res.error || 'Gmail ឬលេខសម្ងាត់ម្ចាស់ហាងមិនត្រឹមត្រូវ។');
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅ Server បានទេ។ សូមសាកល្បងម្ដងទៀត។');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBranchLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAccount === 'owner') return;
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await loginWithBranch(selectedAccount, loginPassword);
      if (res.session) {
        onAuthenticated(res.session);
        return;
      }
      setErrorMsg(res.error || 'លេខសម្ងាត់មិនត្រឹមត្រូវ។');
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅ Server បានទេ។ សូមសាកល្បងម្ដងទៀត។');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 font-['Kantumruy_Pro',sans-serif]"
      style={{ color: 'var(--t-text-primary)' }}
    >
      {/* Top Theme Switcher */}
      <div
        className="mb-4 flex items-center gap-1 p-1 rounded-xl border"
        style={{
          backgroundColor: 'var(--t-surface-card)',
          borderColor: 'var(--t-border-strong)',
        }}
      >
        {THEME_LIST.map((t) => {
          const isActive = themeMode === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTheme(t.id)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                isActive ? 'theme-cta' : 'hover:opacity-90'
              }`}
              style={isActive ? undefined : { color: 'var(--t-text-muted)' }}
            >
              {getThemeIcon(t.id, 'w-3.5 h-3.5')}
              <span className="hidden sm:inline">{t.shortLabelKm}</span>
            </button>
          );
        })}
      </div>

      {/* Main Login Card */}
      <div
        className="w-full max-w-md rounded-3xl border p-5 sm:p-7 shadow-2xl theme-card space-y-5"
        style={{
          backgroundColor: 'var(--t-surface-card)',
          borderColor: 'var(--t-border-card)',
        }}
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center theme-crest shadow-md">
            <Store className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
              អាហារដ្ឋាន ចឹកមី
            </h1>
            <p className="text-xs font-medium mt-0.5" style={{ color: 'var(--t-text-muted)' }}>
              ម្ចាស់ហាងចូលដោយ Gmail & លេខសម្ងាត់ · ហាងទី២ និងទី៣ រើសហាងរួចបញ្ចូលលេខសម្ងាត់
            </p>
          </div>
        </div>

        {/* Single Row Account Selector: ម្ចាស់ | ហាងទី២ | ហាងទី៣ */}
        <div
          className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl border"
          style={{
            backgroundColor: 'var(--t-surface-inset)',
            borderColor: 'var(--t-border-strong)',
          }}
        >
          <button
            type="button"
            aria-pressed={selectedAccount === 'owner'}
            onClick={() => handleSelectAccount('owner')}
            className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-xs font-extrabold transition-all whitespace-nowrap ${
              selectedAccount === 'owner' ? 'theme-cta shadow-sm' : 'hover:opacity-90'
            }`}
            style={selectedAccount === 'owner' ? undefined : { color: 'var(--t-text-muted)' }}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>ម្ចាស់</span>
          </button>

          {[shop2Option, shop3Option].map((branch) => {
            const isSelected = selectedAccount === branch.id;
            return (
              <button
                key={branch.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectAccount(branch.id)}
                className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-xs font-extrabold transition-all whitespace-nowrap ${
                  isSelected ? 'theme-cta shadow-sm' : 'hover:opacity-90'
                }`}
                style={isSelected ? undefined : { color: 'var(--t-text-muted)' }}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{branch.displayName}</span>
              </button>
            );
          })}
        </div>

        {/* Supabase Migration / Permission Hint */}
        {(persistence === 'memory' || schemaMissing || permissionDenied) && (
          <div
            className="flex flex-col gap-2 p-3 rounded-xl border text-[11px] leading-relaxed"
            style={{
              backgroundColor: 'var(--t-amber-soft)',
              borderColor: 'var(--t-amber-border)',
              color: 'var(--t-amber-text)',
            }}
          >
            <div className="flex items-start gap-2">
              <Database className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {permissionDenied
                  ? keyIssue === 'anon_key'
                    ? 'តម្លៃ SUPABASE_SERVICE_ROLE_KEY កំពុងដាក់ខុសជា Anon/Publishable Key! សូមប្ដូរទៅដាក់ service_role (secret) Key ក្នុង Settings → Secrets ដើម្បីឲ្យអាន/រក្សាទុក Supabase បាន។'
                    : 'Supabase បដិសេធសិទ្ធិ (42501): សូមចម្លង SQL ថ្មី (មាន GRANT service_role) ទៅ Run ក្នុង Supabase SQL Editor ហើយពិនិត្យថា SUPABASE_SERVICE_ROLE_KEY ជា service_role / secret key (មិនមែន anon key)។'
                  : schemaMissing
                  ? 'ភ្ជាប់ Supabase បានហើយ ប៉ុន្តែមិនទាន់ Run SQL បង្កើតតារាង pos_accounts ទេ។ អ្នកអាចចូលប្រើបានឥឡូវ ហើយចម្លង SQL ទៅ Run ក្នុង Supabase SQL Editor ដើម្បីរក្សាទុកអនឡាញគង់វង្ស។'
                  : 'បន្ទាប់ពីចូលរួច អាច Run SQL ក្នុង Supabase ដើម្បីរក្សាទុកទិន្នន័យ និងគណនីអនឡាញ។'}
              </span>
            </div>
            {(schemaMissing || permissionDenied) && (
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold text-[11px] transition-all"
                style={{
                  backgroundColor: 'var(--t-surface-card)',
                  borderColor: 'var(--t-amber-border)',
                  color: 'var(--t-amber-text)',
                }}
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'បានចម្លង SQL!' : 'ចម្លង SQL ទៅ Run ក្នុង Supabase'}</span>
              </button>
            )}
          </div>
        )}

        {/* Inline Error Message */}
        {errorMsg && (
          <div
            className="flex items-center gap-2 p-3 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--t-rose-soft)',
              borderColor: 'var(--t-rose-border)',
              color: 'var(--t-rose-text)',
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {selectedAccount === 'owner' ? (
          <div className="space-y-4">
            {/* Owner Gmail + Password Form */}
            <form onSubmit={handleOwnerPasswordSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold block" style={{ color: 'var(--t-text-secondary)' }}>
                  Gmail ម្ចាស់ហាង
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--t-text-muted)' }}
                  />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full rounded-xl border pl-10 pr-4 py-2.5 text-sm font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold block" style={{ color: 'var(--t-text-secondary)' }}>
                  លេខសម្ងាត់ម្ចាស់ហាង
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--t-text-muted)' }}
                  />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="បញ្ចូលលេខសម្ងាត់ម្ចាស់ហាង..."
                    className="w-full rounded-xl border pl-10 pr-10 py-2.5 text-sm font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:opacity-80"
                    style={{ color: 'var(--t-text-muted)' }}
                    aria-label="បង្ហាញឬលាក់លេខសម្ងាត់"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isGoogleLoading}
                className="w-full py-3 rounded-xl theme-cta font-extrabold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                <span>ចូលជាម្ចាស់ហាង</span>
              </button>
            </form>

            {/* Optional Divider + Google Sign-In */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--t-border-strong)' }} />
              <span className="text-[11px] font-bold" style={{ color: 'var(--t-text-muted)' }}>
                ឬ
              </span>
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--t-border-strong)' }} />
            </div>

            <button
              type="button"
              disabled={isGoogleLoading || isSubmitting}
              onClick={() => void handleGoogleOwnerLogin()}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-800 border border-slate-300 shadow-sm font-bold text-sm flex items-center justify-center gap-2.5 transition-all disabled:opacity-60"
            >
              {isGoogleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="w-4 h-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              <span>
                {ownerLinked ? 'ចូលដោយ Google (Gmail)' : 'ភ្ជាប់ & ចូលដោយ Google (Gmail)'}
              </span>
            </button>

            <p className="text-[11px] leading-relaxed text-center" style={{ color: 'var(--t-text-muted)' }}>
              ក្រោយចូលរួច អាចចូល Settings ដើម្បីកែប្រែ Gmail និងលេខសម្ងាត់បាន។
            </p>
          </div>
        ) : (
          /* Branch Password Login Form */
          <form onSubmit={handleBranchLoginSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-bold block" style={{ color: 'var(--t-text-secondary)' }}>
                លេខសម្ងាត់ ({selectedBranchLabel})
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--t-text-muted)' }}
                />
                <input
                  ref={passwordInputRef}
                  type={showPasswords ? 'text' : 'password'}
                  inputMode="numeric"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder={`បញ្ចូលលេខសម្ងាត់ ${selectedBranchLabel}...`}
                  className="w-full rounded-xl border pl-10 pr-10 py-2.5 text-sm font-semibold tracking-wider focus:outline-none"
                  style={{
                    backgroundColor: 'var(--t-surface-inset)',
                    borderColor: 'var(--t-border-strong)',
                    color: 'var(--t-text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:opacity-80"
                  style={{ color: 'var(--t-text-muted)' }}
                  aria-label="បង្ហាញឬលាក់លេខសម្ងាត់"
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isGoogleLoading}
              className="w-full py-3 rounded-xl theme-cta font-extrabold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>ចូល{selectedBranchLabel}</span>
            </button>

            <p className="text-[11px] text-center" style={{ color: 'var(--t-text-muted)' }}>
              បញ្ចូលលេខសម្ងាត់ដើម្បីចូល {selectedBranchLabel}។
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
