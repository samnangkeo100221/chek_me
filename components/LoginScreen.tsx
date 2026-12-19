'use client';

import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  Store,
  User,
  AlertCircle,
  Loader2,
  Database,
} from 'lucide-react';
import { loginWithCredentials, setupInitialAccounts } from '@/lib/pos-api';
import type { AuthSession } from '@/lib/auth-types';
import type { ThemeMode } from '@/lib/types';
import { THEME_LIST } from '@/lib/theme';
import { getThemeIcon } from './SettingsModal';

interface LoginScreenProps {
  setupRequired: boolean;
  persistence: 'supabase' | 'memory';
  schemaMissing?: boolean;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  onAuthenticated: (session: AuthSession) => void;
}

export default function LoginScreen({
  setupRequired,
  persistence,
  schemaMissing = false,
  themeMode,
  onChangeTheme,
  onAuthenticated,
}: LoginScreenProps) {
  const [isSetupMode, setIsSetupMode] = useState(setupRequired);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPasswords, setShowPasswords] = useState(false);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // First-run setup form state (3 accounts — NO Gmail!)
  const [ownerDisplayName, setOwnerDisplayName] = useState('ម្ចាស់ហាង');
  const [ownerUsername, setOwnerUsername] = useState('owner');
  const [ownerPassword, setOwnerPassword] = useState('');

  const [shop2DisplayName, setShop2DisplayName] = useState('ហាងទី២');
  const [shop2Username, setShop2Username] = useState('shop2');
  const [shop2Password, setShop2Password] = useState('');

  const [shop3DisplayName, setShop3DisplayName] = useState('ហាងទី៣');
  const [shop3Username, setShop3Username] = useState('shop3');
  const [shop3Password, setShop3Password] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await loginWithCredentials(loginUsername.trim(), loginPassword);
      if (res.session) {
        onAuthenticated(res.session);
        return;
      }
      if (res.setupRequired) {
        setIsSetupMode(true);
      }
      setErrorMsg(res.error || 'ឈ្មោះគណនី ឬលេខសម្ងាត់មិនត្រឹមត្រូវ។');
    } catch {
      setErrorMsg('មិនអាចភ្ជាប់ទៅ Server បានទេ។ សូមសាកល្បងម្ដងទៀត។');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await setupInitialAccounts({
        owner: {
          displayName: ownerDisplayName.trim(),
          username: ownerUsername.trim(),
          password: ownerPassword,
        },
        shop2: {
          displayName: shop2DisplayName.trim(),
          username: shop2Username.trim(),
          password: shop2Password,
        },
        shop3: {
          displayName: shop3DisplayName.trim(),
          username: shop3Username.trim(),
          password: shop3Password,
        },
      });
      if (res.session) {
        onAuthenticated(res.session);
        return;
      }
      setErrorMsg(res.error || 'មិនអាចបង្កើតគណនីបានទេ។');
    } catch {
      setErrorMsg('មានបញ្ហាក្នុងការបង្កើតគណនី។ សូមសាកល្បងម្ដងទៀត។');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 font-['Kantumruy_Pro',sans-serif]"
      style={{ color: 'var(--t-text-primary)' }}
    >
      {/* Subtle Top Theme Switcher */}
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

      {/* Main Auth Card */}
      <div
        className={`w-full rounded-3xl border p-5 sm:p-7 shadow-2xl theme-card space-y-5 ${
          isSetupMode ? 'max-w-2xl' : 'max-w-md'
        }`}
        style={{
          backgroundColor: 'var(--t-surface-card)',
          borderColor: 'var(--t-border-card)',
        }}
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center theme-crest shadow-md">
            {isSetupMode ? <ShieldCheck className="w-7 h-7" /> : <Store className="w-7 h-7" />}
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
              អាហារដ្ឋាន ចឹកមី
            </h1>
            <p className="text-xs font-medium mt-0.5" style={{ color: 'var(--t-text-muted)' }}>
              {isSetupMode
                ? 'កំណត់គណនីទាំង ៣ ដំបូង (ម្ចាស់ · ហាងទី២ · ហាងទី៣)'
                : 'ចូលប្រើប្រាស់ដោយឈ្មោះគណនី និងលេខសម្ងាត់ (មិនប្រើ Gmail)'}
            </p>
          </div>
        </div>

        {/* Supabase Migration Hint when running in memory mode */}
        {(persistence === 'memory' || schemaMissing) && (
          <div
            className="flex items-start gap-2.5 p-3 rounded-xl border text-[11px] leading-relaxed"
            style={{
              backgroundColor: 'var(--t-amber-soft)',
              borderColor: 'var(--t-amber-border)',
              color: 'var(--t-amber-text)',
            }}
          >
            <Database className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {schemaMissing
                ? 'ភ្ជាប់ Supabase បានហើយ ប៉ុន្តែត្រូវ Run SQL ថ្មី (Settings → ចម្លង SQL) ដើម្បីរក្សាទុកគណនី និងហាងទាំង ២ ឲ្យគង់វង្ស។'
                : 'កំពុងប្រើរបៀបរក្សាទុកបណ្ដោះអាសន្ន។ បន្ទាប់ពីចូលរួច អាច Run SQL ក្នុង Supabase ដើម្បីរក្សាទុកអនឡាញ។'}
            </span>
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

        {isSetupMode ? (
          <form onSubmit={handleSetupSubmit} className="space-y-4">
            {/* Show/Hide Passwords Toggle */}
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--t-text-muted)' }}>
                សូមបង្កើតឈ្មោះគណនីខុសគ្នាទាំង ៣ (លេខសម្ងាត់យ៉ាងតិច ៤ តួ)
              </span>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="flex items-center gap-1 font-semibold px-2 py-1 rounded-lg border"
                style={{
                  borderColor: 'var(--t-border-strong)',
                  color: 'var(--t-text-secondary)',
                }}
              >
                {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showPasswords ? 'លាក់' : 'បង្ហាញ'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3">
              {/* 1. Owner Account */}
              <div
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{
                  backgroundColor: 'var(--t-accent-soft)',
                  borderColor: 'var(--t-accent-soft-border)',
                }}
              >
                <div className="flex items-center gap-2 text-xs font-extrabold" style={{ color: 'var(--t-accent)' }}>
                  <ShieldCheck className="w-4 h-4" />
                  <span>១. គណនីម្ចាស់ (សិទ្ធិគ្រប់យ៉ាង & មើលហាងទី២ និងទី៣)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={ownerDisplayName}
                    onChange={(e) => setOwnerDisplayName(e.target.value)}
                    placeholder="ឈ្មោះបង្ហាញ"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={ownerUsername}
                    onChange={(e) => setOwnerUsername(e.target.value)}
                    placeholder="ឈ្មោះគណនី (Login)"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="លេខសម្ងាត់ម្ចាស់"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                </div>
              </div>

              {/* 2. Shop 2 Account */}
              <div
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{
                  backgroundColor: 'var(--t-surface-nested)',
                  borderColor: 'var(--t-border-strong)',
                }}
              >
                <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--t-text-primary)' }}>
                  <Store className="w-4 h-4" style={{ color: 'var(--t-emerald-text)' }} />
                  <span>២. គណនីហាងទី២ (ទិន្នន័យដាច់ដោយឡែក)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={shop2DisplayName}
                    onChange={(e) => setShop2DisplayName(e.target.value)}
                    placeholder="ឈ្មោះហាងទី២"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={shop2Username}
                    onChange={(e) => setShop2Username(e.target.value)}
                    placeholder="ឈ្មោះគណនី (Login)"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={shop2Password}
                    onChange={(e) => setShop2Password(e.target.value)}
                    placeholder="លេខសម្ងាត់ហាងទី២"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                </div>
              </div>

              {/* 3. Shop 3 Account */}
              <div
                className="rounded-2xl border p-3.5 space-y-2.5"
                style={{
                  backgroundColor: 'var(--t-surface-nested)',
                  borderColor: 'var(--t-border-strong)',
                }}
              >
                <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--t-text-primary)' }}>
                  <Store className="w-4 h-4" style={{ color: 'var(--t-amber-text)' }} />
                  <span>៣. គណនីហាងទី៣ (ទិន្នន័យដាច់ដោយឡែក)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={shop3DisplayName}
                    onChange={(e) => setShop3DisplayName(e.target.value)}
                    placeholder="ឈ្មោះហាងទី៣"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={shop3Username}
                    onChange={(e) => setShop3Username(e.target.value)}
                    placeholder="ឈ្មោះគណនី (Login)"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={shop3Password}
                    onChange={(e) => setShop3Password(e.target.value)}
                    placeholder="លេខសម្ងាត់ហាងទី៣"
                    className="rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl theme-cta font-extrabold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              <span>បង្កើតគណនីទាំង ៣ & ចូលប្រើប្រាស់</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold block" style={{ color: 'var(--t-text-secondary)' }}>
                ឈ្មោះគណនី (Username)
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--t-text-muted)' }}
                />
                <input
                  type="text"
                  required
                  autoFocus
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="បញ្ចូលឈ្មោះគណនី..."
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
                លេខសម្ងាត់ (Password)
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
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="បញ្ចូលលេខសម្ងាត់..."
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
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl theme-cta font-extrabold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>ចូលប្រើប្រាស់</span>
            </button>

            <p className="text-[11px] text-center" style={{ color: 'var(--t-text-muted)' }}>
              អាចកែប្រែឈ្មោះគណនី និងលេខសម្ងាត់បានគ្រប់ពេលនៅក្នុង <strong>Settings</strong> ក្រោយពេលចូលប្រើ។
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
