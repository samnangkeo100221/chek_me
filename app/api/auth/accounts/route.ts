import { NextRequest, NextResponse } from 'next/server';
import {
  createPlaceholderBranchRecord,
  hashPassword,
  isValidAccountId,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  requireRequestAuth,
  sanitizeDisplayName,
  saveAccountsToStore,
  toPublicAccount,
  type StoredAccountRecord,
} from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const visibleAccounts =
    auth.account.role === 'owner'
      ? auth.allAccounts.map(toPublicAccount)
      : [toPublicAccount(auth.account)];

  return NextResponse.json(
    {
      account: toPublicAccount(auth.account),
      accounts: visibleAccounts,
      persistence: auth.persistence,
      schemaMissing: auth.schemaMissing,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Strictly enforce: ONLY the owner account can set or modify usernames and passwords
  if (auth.account.role !== 'owner') {
    return NextResponse.json(
      { error: 'មានតែគណនីម្ចាស់ហាងប៉ុណ្ណោះដែលអាចកំណត់ និងកែប្រែឈ្មោះ ឬលេខសម្ងាត់បាន។' },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      targetId?: unknown;
      displayName?: unknown;
      username?: unknown;
      newPassword?: unknown;
    };

    const targetId = isValidAccountId(body?.targetId) ? body.targetId : null;
    if (!targetId) {
      return NextResponse.json({ error: 'គណនីគោលដៅមិនត្រឹមត្រូវ។' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    let target = auth.allAccounts.find((a) => a.id === targetId);
    if (!target && (targetId === 'shop2' || targetId === 'shop3')) {
      target = createPlaceholderBranchRecord(targetId, nowIso);
    }
    if (!target) {
      return NextResponse.json({ error: 'រកមិនឃើញគណនីនេះទេ។' }, { status: 404 });
    }

    // Owner account itself uses Gmail login — only display name can be edited
    if (target.role === 'owner') {
      const updatedOwner: StoredAccountRecord = {
        ...target,
        display_name:
          body?.displayName !== undefined
            ? sanitizeDisplayName(body.displayName, target.display_name)
            : target.display_name,
        updated_at: nowIso,
      };
      const saved = await saveAccountsToStore([updatedOwner]);
      if (!saved.ok) {
        return NextResponse.json({ error: 'មិនអាចកែប្រែឈ្មោះម្ចាស់បានទេ។' }, { status: 500 });
      }
      const nextAll = auth.allAccounts.map((a) => (a.id === 'owner' ? updatedOwner : a));
      return NextResponse.json({
        ok: true,
        account: toPublicAccount(updatedOwner),
        accounts: nextAll.map(toPublicAccount),
        persistence: saved.persistence,
      });
    }

    const nextUsername =
      body?.username !== undefined ? normalizeUsername(body.username) : target.username;
    const usernameChanged = nextUsername !== target.username;

    if (!isValidUsername(nextUsername)) {
      return NextResponse.json(
        { error: 'ឈ្មោះគណនីត្រូវមានយ៉ាងតិច ២ តួ និងគ្មានដកឃ្លា។' },
        { status: 400 }
      );
    }

    const conflict = auth.allAccounts.find(
      (a) => a.id !== targetId && a.username.toLowerCase() === nextUsername
    );
    if (conflict) {
      return NextResponse.json(
        { error: 'ឈ្មោះគណនីនេះត្រូវបានប្រើដោយគណនីផ្សេងរួចហើយ។' },
        { status: 409 }
      );
    }

    const hasNewPassword =
      typeof body?.newPassword === 'string' && body.newPassword.length > 0;
    let nextPasswordHash = target.password_hash;
    let bumpedVersion = target.session_version;

    if (hasNewPassword) {
      if (!isValidPassword(body.newPassword)) {
        return NextResponse.json(
          { error: 'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។' },
          { status: 400 }
        );
      }
      nextPasswordHash = hashPassword(body.newPassword);
      bumpedVersion += 1;
    } else if (usernameChanged) {
      bumpedVersion += 1;
    }

    const updatedRecord: StoredAccountRecord = {
      ...target,
      display_name:
        body?.displayName !== undefined
          ? sanitizeDisplayName(body.displayName, target.display_name)
          : target.display_name,
      username: nextUsername,
      password_hash: nextPasswordHash,
      session_version: bumpedVersion,
      updated_at: nowIso,
    };

    const saved = await saveAccountsToStore([updatedRecord]);
    if (!saved.ok) {
      return NextResponse.json({ error: 'មិនអាចកែប្រែគណនីបានទេ។' }, { status: 500 });
    }

    const existsInAll = auth.allAccounts.some((a) => a.id === targetId);
    const nextAll = existsInAll
      ? auth.allAccounts.map((a) => (a.id === targetId ? updatedRecord : a))
      : [...auth.allAccounts, updatedRecord];

    return NextResponse.json({
      ok: true,
      account: toPublicAccount(auth.account),
      accounts: nextAll.map(toPublicAccount),
      persistence: saved.persistence,
    });
  } catch {
    return NextResponse.json({ error: 'ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវ។' }, { status: 400 });
  }
}
