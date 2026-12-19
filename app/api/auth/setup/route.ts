import { NextRequest, NextResponse } from 'next/server';
import {
  hashPassword,
  isValidPassword,
  isValidUsername,
  loadAccountsFromStore,
  normalizeUsername,
  sanitizeDisplayName,
  saveAccountsToStore,
  signSessionToken,
  toPublicAccount,
  type StoredAccountRecord,
} from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

interface SetupEntry {
  displayName?: unknown;
  username?: unknown;
  password?: unknown;
}

export async function POST(req: NextRequest) {
  try {
    const { accounts } = await loadAccountsFromStore();
    if (accounts.some((a) => a.id === 'owner')) {
      return NextResponse.json(
        { error: 'ប្រព័ន្ធបានកំណត់គណនីរួចរាល់ហើយ។ សូមចូលប្រើប្រាស់ (Login)។' },
        { status: 409 }
      );
    }

    const body = (await req.json()) as {
      owner?: SetupEntry;
      shop2?: SetupEntry;
      shop3?: SetupEntry;
    };

    const specs: Array<{
      id: 'owner' | 'shop2' | 'shop3';
      role: 'owner' | 'branch';
      branchId: 'shop2' | 'shop3' | null;
      defaultName: string;
      input?: SetupEntry;
    }> = [
      { id: 'owner', role: 'owner', branchId: null, defaultName: 'ម្ចាស់ហាង', input: body?.owner },
      { id: 'shop2', role: 'branch', branchId: 'shop2', defaultName: 'ហាងទី២', input: body?.shop2 },
      { id: 'shop3', role: 'branch', branchId: 'shop3', defaultName: 'ហាងទី៣', input: body?.shop3 },
    ];

    const seenUsernames = new Set<string>();
    const nowIso = new Date().toISOString();
    const records: StoredAccountRecord[] = [];

    for (const spec of specs) {
      const username = normalizeUsername(spec.input?.username);
      const password = spec.input?.password;
      const displayName = sanitizeDisplayName(spec.input?.displayName, spec.defaultName);

      if (!isValidUsername(username)) {
        return NextResponse.json(
          { error: `ឈ្មោះគណនី "${spec.defaultName}" ត្រូវមានយ៉ាងតិច ២ តួ និងគ្មានដកឃ្លា។` },
          { status: 400 }
        );
      }
      if (!isValidPassword(password)) {
        return NextResponse.json(
          { error: `លេខសម្ងាត់ "${spec.defaultName}" ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។` },
          { status: 400 }
        );
      }
      if (seenUsernames.has(username)) {
        return NextResponse.json(
          { error: 'ឈ្មោះគណនីទាំង ៣ ត្រូវតែខុសគ្នា (មិនអាចស្ទួនបានទេ)។' },
          { status: 400 }
        );
      }
      seenUsernames.add(username);

      records.push({
        id: spec.id,
        role: spec.role,
        branch_id: spec.branchId,
        display_name: displayName,
        username,
        password_hash: hashPassword(password),
        session_version: 1,
        updated_at: nowIso,
      });
    }

    const saved = await saveAccountsToStore(records);
    if (!saved.ok) {
      return NextResponse.json(
        { error: 'មិនអាចរក្សាទុកគណនីបានទេ។ សូមសាកល្បងម្ដងទៀត។' },
        { status: 500 }
      );
    }

    const ownerRecord = records.find((r) => r.id === 'owner')!;
    const { token, expiresAt } = signSessionToken(ownerRecord);

    return NextResponse.json({
      token,
      expiresAt,
      account: toPublicAccount(ownerRecord),
      accounts: records.map(toPublicAccount),
      persistence: saved.persistence,
    });
  } catch {
    return NextResponse.json({ error: 'ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវ។' }, { status: 400 });
  }
}
