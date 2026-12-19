import { NextRequest, NextResponse } from 'next/server';
import {
  createPlaceholderBranchRecord,
  getLinkedOwnerEmail,
  loadAccountsFromStore,
  sanitizeDisplayName,
  saveAccountsToStore,
  signSessionToken,
  toPublicAccount,
  type StoredAccountRecord,
} from '@/lib/auth-server';
import { verifyFirebaseIdToken } from '@/lib/firebase-verify';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { idToken?: unknown };
    const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';
    if (!idToken) {
      return NextResponse.json(
        { error: 'មិនមានសញ្ញាសម្គាល់ Google (ID Token) ទេ។' },
        { status: 400 }
      );
    }

    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      return NextResponse.json(
        { error: 'ការផ្ទៀងផ្ទាត់ Gmail មិនត្រឹមត្រូវ ឬផុតកំណត់។ សូមចូលម្ដងទៀត។' },
        { status: 401 }
      );
    }

    const { accounts, persistence } = await loadAccountsFromStore();
    const existingOwner = accounts.find((a) => a.id === 'owner');
    const configuredEnvEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
    const authorizedEmail = configuredEnvEmail || getLinkedOwnerEmail(existingOwner);

    // If an owner Gmail is already configured/linked, strictly reject any other Gmail
    if (authorizedEmail && verified.email !== authorizedEmail) {
      return NextResponse.json(
        { error: 'គណនី Gmail នេះមិនមែនជាគណនីម្ចាស់ហាងដែលបានភ្ជាប់ទេ។' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const recordsToSave: StoredAccountRecord[] = [];

    let ownerRecord: StoredAccountRecord;
    if (existingOwner) {
      const needsEmailBind =
        existingOwner.owner_email?.toLowerCase() !== verified.email;
      ownerRecord = needsEmailBind
        ? {
            ...existingOwner,
            owner_email: verified.email,
            updated_at: nowIso,
          }
        : existingOwner;
      if (needsEmailBind) {
        recordsToSave.push(ownerRecord);
      }
    } else {
      ownerRecord = {
        id: 'owner',
        role: 'owner',
        branch_id: null,
        display_name: sanitizeDisplayName(verified.name, 'ម្ចាស់ហាង'),
        username: verified.email,
        owner_email: verified.email,
        password_hash: 'google$oauth',
        session_version: 1,
        updated_at: nowIso,
      };
      recordsToSave.push(ownerRecord);
    }

    // Ensure placeholder branch records exist (disabled until owner sets passwords in Settings)
    let shop2Record = accounts.find((a) => a.id === 'shop2');
    if (!shop2Record) {
      shop2Record = createPlaceholderBranchRecord('shop2', nowIso);
      recordsToSave.push(shop2Record);
    }
    let shop3Record = accounts.find((a) => a.id === 'shop3');
    if (!shop3Record) {
      shop3Record = createPlaceholderBranchRecord('shop3', nowIso);
      recordsToSave.push(shop3Record);
    }

    let finalPersistence = persistence;
    if (recordsToSave.length > 0) {
      const saved = await saveAccountsToStore(recordsToSave);
      if (!saved.ok) {
        return NextResponse.json(
          {
            error: `មិនអាចភ្ជាប់គណនីម្ចាស់ទៅ Supabase បានទេ។ ${
              saved.error ? `(${saved.error})` : ''
            }`.trim(),
          },
          { status: 500 }
        );
      }
      finalPersistence = saved.persistence;
    }

    const finalAccounts: StoredAccountRecord[] = [ownerRecord, shop2Record, shop3Record];
    const { token, expiresAt } = signSessionToken(ownerRecord);

    return NextResponse.json({
      token,
      expiresAt,
      account: toPublicAccount(ownerRecord),
      accounts: finalAccounts.map(toPublicAccount),
      persistence: finalPersistence,
    });
  } catch {
    return NextResponse.json(
      { error: 'មានបញ្ហាក្នុងការចូលដោយ Google (Gmail)។' },
      { status: 400 }
    );
  }
}
