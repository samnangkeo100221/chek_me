'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Save,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { updateAccountCredentials } from '@/lib/pos-api';
import type { PublicAccount } from '@/lib/auth-types';

interface AccountManagerSectionProps {
  currentAccount: PublicAccount;
  accounts: PublicAccount[];
  onAccountsUpdated: (nextCurrent: PublicAccount, nextAll: PublicAccount[]) => void;
}

interface DraftState {
  displayName: string;
  username: string;
  email: string;
  newPassword: string;
}

export default function AccountManagerSection({
  currentAccount,
  accounts,
  onAccountsUpdated,
}: AccountManagerSectionProps) {
  const [drafts, setDrafts] = useState<Record<string, DraftState>>(() => {
    const map: Record<string, DraftState> = {};
    accounts.forEach((a) => {
      map[a.id] = {
        displayName: a.displayName,
        username: a.username,
        email: a.email || a.username,
        newPassword: '',
      };
    });
    return map;
  });

  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [showPw, setShowPw] = useState(false);

  // Branch accounts cannot modify usernames or passwords — strictly read-only info card
  if (currentAccount.role !== 'owner') {
    return (
      <div
        className="rounded-2xl border p-3.5 flex items-start gap-2.5"
        style={{
          backgroundColor: 'var(--t-surface-nested)',
          borderColor: 'var(--t-border-strong)',
        }}
      >
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
          style={{
            backgroundColor: 'var(--t-accent-soft)',
            borderColor: 'var(--t-accent-soft-border)',
            color: 'var(--t-accent)',
          }}
        >
          <Lock className="w-4 h-4" />
        </div>
        <div className="space-y-0.5">
          <div className="text-sm font-bold" style={{ color: 'var(--t-text-primary)' }}>
            គណនី៖ {currentAccount.displayName} ({currentAccount.username})
          </div>
          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-muted)' }}>
            ឈ្មោះគណនី និងលេខសម្ងាត់ អាចកំណត់ និងកែប្រែបានតែដោយម្ចាស់ហាងប៉ុណ្ណោះ។
          </p>
        </div>
      </div>
    );
  }

  const orderedAccounts: PublicAccount[] = (['owner', 'shop2', 'shop3'] as const)
    .map((id) => accounts.find((a) => a.id === id))
    .filter((a): a is PublicAccount => Boolean(a));

  const handleFieldChange = (id: string, field: keyof DraftState, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { displayName: '', username: '', email: '', newPassword: '' }),
        [field]: value,
      },
    }));
  };

  const handleSave = async (target: PublicAccount) => {
    const draft = drafts[target.id] || {
      displayName: target.displayName,
      username: target.username,
      email: target.email || target.username,
      newPassword: '',
    };
    setSavingId(target.id);
    setFeedback((prev) => {
      const next = { ...prev };
      delete next[target.id];
      return next;
    });

    try {
      const payload =
        target.role === 'owner'
          ? {
              targetId: target.id,
              displayName: draft.displayName.trim(),
              email: draft.email.trim(),
              ...(draft.newPassword ? { newPassword: draft.newPassword } : {}),
            }
          : {
              targetId: target.id,
              displayName: draft.displayName.trim(),
              username: draft.username.trim(),
              ...(draft.newPassword ? { newPassword: draft.newPassword } : {}),
            };

      const res = await updateAccountCredentials(payload);

      if (res.ok && res.account && res.accounts) {
        onAccountsUpdated(res.account, res.accounts);
        const updated = res.accounts.find((a) => a.id === target.id);
        setDrafts((prev) => ({
          ...prev,
          [target.id]: {
            displayName: updated?.displayName || draft.displayName,
            username: updated?.username || draft.username,
            email: updated?.email || updated?.username || draft.email,
            newPassword: '',
          },
        }));
        setFeedback((prev) => ({
          ...prev,
          [target.id]: { ok: true, text: 'បានរក្សាទុកការកែប្រែគណនីរួចរាល់!' },
        }));
      } else {
        setFeedback((prev) => ({
          ...prev,
          [target.id]: { ok: false, text: res.error || 'មិនអាចកែប្រែគណនីបានទេ។' },
        }));
      }
    } catch {
      setFeedback((prev) => ({
        ...prev,
        [target.id]: { ok: false, text: 'មានបញ្ហាពេលភ្ជាប់ទៅ Server។' },
      }));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div
      className="rounded-2xl border p-3.5 space-y-3"
      style={{
        backgroundColor: 'var(--t-surface-nested)',
        borderColor: 'var(--t-border-strong)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center border shrink-0"
            style={{
              backgroundColor: 'var(--t-accent-soft)',
              borderColor: 'var(--t-accent-soft-border)',
              color: 'var(--t-accent)',
            }}
          >
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold" style={{ color: 'var(--t-text-primary)' }}>
              គ្រប់គ្រងគណនី (ម្ចាស់ហាងតែម្នាក់គត់)
            </div>
            <div className="text-[11px]" style={{ color: 'var(--t-text-muted)' }}>
              កែប្រែ Gmail/លេខសម្ងាត់ម្ចាស់ និងឈ្មោះ/លេខសម្ងាត់ហាងទី២ និងទី៣
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowPw((v) => !v)}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0"
          style={{
            borderColor: 'var(--t-border-strong)',
            color: 'var(--t-text-secondary)',
          }}
        >
          {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{showPw ? 'លាក់' : 'បង្ហាញ'}</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {orderedAccounts.map((acc) => {
          const draft = drafts[acc.id] || {
            displayName: acc.displayName,
            username: acc.username,
            email: acc.email || acc.username,
            newPassword: '',
          };
          const isOwner = acc.role === 'owner';
          const isSaving = savingId === acc.id;
          const msg = feedback[acc.id];

          return (
            <div
              key={acc.id}
              className="rounded-xl border p-3 space-y-2"
              style={{
                backgroundColor: 'var(--t-surface-card)',
                borderColor: 'var(--t-border)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
                  {isOwner ? (
                    <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
                  ) : (
                    <Store
                      className="w-3.5 h-3.5"
                      style={{
                        color: acc.id === 'shop2' ? 'var(--t-emerald-text)' : 'var(--t-amber-text)',
                      }}
                    />
                  )}
                  <span>
                    {isOwner ? 'គណនីម្ចាស់ (Gmail)' : acc.id === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣'}
                  </span>
                  {!isOwner && acc.hasPassword === false && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded border font-semibold"
                      style={{
                        backgroundColor: 'var(--t-amber-soft)',
                        borderColor: 'var(--t-amber-border)',
                        color: 'var(--t-amber-text)',
                      }}
                    >
                      មិនទាន់កំណត់លេខសម្ងាត់
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave(acc)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold theme-cta disabled:opacity-60"
                >
                  {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                  <span>រក្សាទុក</span>
                </button>
              </div>

              {isOwner ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draft.displayName}
                    onChange={(e) => handleFieldChange(acc.id, 'displayName', e.target.value)}
                    placeholder="ឈ្មោះបង្ហាញម្ចាស់"
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <div className="relative">
                    <Mail
                      className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--t-accent)' }}
                    />
                    <input
                      type="email"
                      autoComplete="email"
                      value={draft.email}
                      onChange={(e) => handleFieldChange(acc.id, 'email', e.target.value)}
                      placeholder="Gmail ម្ចាស់ហាង"
                      className="w-full rounded-lg border pl-8 pr-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                      style={{
                        backgroundColor: 'var(--t-surface-inset)',
                        borderColor: 'var(--t-border-strong)',
                        color: 'var(--t-text-primary)',
                      }}
                    />
                  </div>
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={draft.newPassword}
                    onChange={(e) => handleFieldChange(acc.id, 'newPassword', e.target.value)}
                    placeholder="លេខសម្ងាត់ថ្មីម្ចាស់ (ទុកទទេបើមិនប្ដូរ)"
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none sm:col-span-2"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draft.displayName}
                    onChange={(e) => handleFieldChange(acc.id, 'displayName', e.target.value)}
                    placeholder="ឈ្មោះហាង"
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type="text"
                    autoComplete="off"
                    value={draft.username}
                    onChange={(e) => handleFieldChange(acc.id, 'username', e.target.value)}
                    placeholder="ឈ្មោះគណនី (Login)"
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={draft.newPassword}
                    onChange={(e) => handleFieldChange(acc.id, 'newPassword', e.target.value)}
                    placeholder={
                      acc.hasPassword
                        ? 'លេខសម្ងាត់ថ្មី (ទុកទទេបើមិនប្ដូរ)'
                        : 'កំណត់លេខសម្ងាត់យ៉ាងតិច ៤ តួ'
                    }
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none sm:col-span-2"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                </div>
              )}

              {msg && (
                <div
                  className="flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-lg border"
                  style={
                    msg.ok
                      ? {
                          backgroundColor: 'var(--t-emerald-soft)',
                          borderColor: 'var(--t-emerald-border)',
                          color: 'var(--t-emerald-text)',
                        }
                      : {
                          backgroundColor: 'var(--t-rose-soft)',
                          borderColor: 'var(--t-rose-border)',
                          color: 'var(--t-rose-text)',
                        }
                  }
                >
                  {msg.ok ? <Check className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
                  <span>{msg.text}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
