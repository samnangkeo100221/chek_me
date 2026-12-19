import { NextRequest, NextResponse } from 'next/server';
import {
  hashPassword,
  isValidAccountId,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  requireRequestAuth,
  sanitizeDisplayName,
  saveAccountsToStore,
  signSessionToken,
  toPublicAccount,
  verifyPassword,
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

  try {
    const body = (await req.json()) as {
      targetId?: unknown;
      displayName?: unknown;
      username?: unknown;
      newPassword?: unknown;
      currentPassword?: unknown;
    };

    const targetId = isValidAccountId(body?.targetId) ? body.targetId : auth.account.id;

    // Authorization: only owner may edit other accounts
    if (auth.account.role !== 'owner' && targetId !== auth.account.id) {
      return NextResponse.json(
        { error: 'អ្នកមានសិទ្ធិកែប្រែតែគណនីរបស់អ្នកប៉ុណ្ណោះ។' },
        { status: 403 }
      );
    }

    const target = auth.allAccounts.find((a) => a.id === targetId);
    if (!target) {
      return NextResponse.json({ error: 'រកមិនឃើញគណនីនេះទេ។' }, { status: 404 });
    }

    // Require current password when changing own credentials (owner editing shop2/shop3 bypasses branch currentPassword)
    const isEditingSelf = targetId === auth.account.id;
    const changingSensitive = body?.newPassword !== undefined && String(body.newPassword).length > 0;
    const nextUsername =
      body?.username !== undefined ? normalizeUsername(body.username) : target.username;
    const usernameChanged = nextUsername !== target.username;

    if (isEditingSelf && (changingSensitive || usernameChanged)) {
      const currentPw = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      if (!currentPw || !verifyPassword(currentPw, auth.account.password_hash)) {
        return NextResponse.json(
          { error: 'សូមបញ្ចូលលេខសម្ងាត់បច្ចុប្បន្នឲ្យបានត្រឹមត្រូវ។' },
          { status: 400 }
        );
      }
    }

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

    let nextPasswordHash = target.password_hash;
    let bumpedVersion = target.session_version;

    if (changingSensitive) {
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
      updated_at: new Date().toISOString(),
    };

    const saved = await saveAccountsToStore([updatedRecord]);
    if (!saved.ok) {
      return NextResponse.json(
        { error: 'មិនអាចកែប្រែគណនីបានទេ។' },
        { status: 500 }
      );
    }

    const nextAll = auth.allAccounts.map((a) => (a.id === targetId ? updatedRecord : a));
    const visibleAccounts =
      auth.account.role === 'owner'
        ? nextAll.map(toPublicAccount)
        : [toPublicAccount(updatedRecord)];

    const refreshedSession = isEditingSelf ? signSessionToken(updatedRecord) : null;

    return NextResponse.json({
      ok: true,
      account: toPublicAccount(isEditingSelf ? updatedRecord : auth.account),
      accounts: visibleAccounts,
      persistence: saved.persistence,
      ...(refreshedSession ? { token: refreshedSession.token, expiresAt: refreshedSession.expiresAt } : {}),
    });
  } catch {
    return NextResponse.json({ error: 'ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវ។' }, { status: 400 });
  }
}
