'use client';

import React, { useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  Save,
  ShieldCheck,
  Store,
  AlertCircle,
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
  currentPassword: string;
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
        currentPassword: '',
        newPassword: '',
      };
    });
    return map;
  });

  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [showPw, setShowPw] = useState(false);

  const visibleAccounts = currentAccount.role === 'owner' ? accounts : [currentAccount];

  const handleFieldChange = (id: string, field: keyof DraftState, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { displayName: '', username: '', currentPassword: '', newPassword: '' }),
        [field]: value,
      },
    }));
  };

  const handleSave = async (target: PublicAccount) => {
    const draft = drafts[target.id] || {
      displayName: target.displayName,
      username: target.username,
      currentPassword: '',
      newPassword: '',
    };
    setSavingId(target.id);
    setFeedback((prev) => {
      const next = { ...prev };
      delete next[target.id];
      return next;
    });

    try {
      const res = await updateAccountCredentials({
        targetId: target.id,
        displayName: draft.displayName.trim(),
        username: draft.username.trim(),
        ...(draft.newPassword ? { newPassword: draft.newPassword } : {}),
        ...(target.id === currentAccount.id && draft.currentPassword
          ? { currentPassword: draft.currentPassword }
          : {}),
      });

      if (res.ok && res.account && res.accounts) {
        onAccountsUpdated(res.account, res.accounts);
        setDrafts((prev) => ({
          ...prev,
          [target.id]: {
            displayName: res.accounts!.find((a) => a.id === target.id)?.displayName || draft.displayName,
            username: res.accounts!.find((a) => a.id === target.id)?.username || draft.username,
            currentPassword: '',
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
              {currentAccount.role === 'owner'
                ? 'គ្រប់គ្រងគណនីទាំង ៣ (ឈ្មោះ & លេខសម្ងាត់)'
                : 'កែប្រែគណនីរបស់អ្នក (ឈ្មោះ & លេខសម្ងាត់)'}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--t-text-muted)' }}>
              {currentAccount.role === 'owner'
                ? 'ម្ចាស់អាចកែឈ្មោះហាង ឈ្មោះគណនី និងលេខសម្ងាត់របស់ទាំង ៣ គណនីបាន'
                : 'បញ្ចូលលេខសម្ងាត់បច្ចុប្បន្នដើម្បីប្ដូរឈ្មោះគណនី ឬលេខសម្ងាត់ថ្មី'}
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
        {visibleAccounts.map((acc) => {
          const draft = drafts[acc.id] || {
            displayName: acc.displayName,
            username: acc.username,
            currentPassword: '',
            newPassword: '',
          };
          const isSelf = acc.id === currentAccount.id;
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
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: 'var(--t-text-primary)' }}>
                  {acc.role === 'owner' ? (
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
                    {acc.role === 'owner' ? 'គណនីម្ចាស់' : acc.id === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣'}
                    {isSelf ? ' (អ្នកកំពុងប្រើ)' : ''}
                  </span>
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={draft.displayName}
                  onChange={(e) => handleFieldChange(acc.id, 'displayName', e.target.value)}
                  placeholder="ឈ្មោះហាង/គណនី"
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
                {isSelf && (
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={draft.currentPassword}
                    onChange={(e) => handleFieldChange(acc.id, 'currentPassword', e.target.value)}
                    placeholder="លេខសម្ងាត់ចាស់ (បើប្ដូរ)"
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none"
                    style={{
                      backgroundColor: 'var(--t-surface-inset)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-primary)',
                    }}
                  />
                )}
                <input
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={draft.newPassword}
                  onChange={(e) => handleFieldChange(acc.id, 'newPassword', e.target.value)}
                  placeholder="លេខសម្ងាត់ថ្មី (ទុកទទេបើមិនប្ដូរ)"
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none ${
                    isSelf ? '' : 'sm:col-span-2'
                  }`}
                  style={{
                    backgroundColor: 'var(--t-surface-inset)',
                    borderColor: 'var(--t-border-strong)',
                    color: 'var(--t-text-primary)',
                  }}
                />
              </div>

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
