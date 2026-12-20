import { NextRequest, NextResponse } from 'next/server';
import {
  createPlaceholderBranchRecord,
  hashPassword,
  isValidAccountId,
  isValidEmail,
  isValidPassword,
  isValidUsername,
  normalizeEmail,
  normalizeUsername,
  requireRequestAuth,
  sanitizeDisplayName,
  saveAccountsToStore,
  signSessionToken,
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
      email?: unknown;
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

    // Owner account: allow updating display name, Gmail, and password (and refresh session token)
    if (target.role === 'owner') {
      const currentEmail = (target.owner_email || target.username || '').trim().toLowerCase();
      const nextEmail =
        body?.email !== undefined ? normalizeEmail(body.email) : currentEmail;

      if (!isValidEmail(nextEmail)) {
        return NextResponse.json(
          { error: 'ទម្រង់ Gmail មិនត្រឹមត្រូវទេ។ សូមបញ្ចូលដូចជា example@gmail.com' },
          { status: 400 }
        );
      }

      const emailConflict = auth.allAccounts.find(
        (a) => a.id !== 'owner' && a.username.toLowerCase() === nextEmail
      );
      if (emailConflict) {
        return NextResponse.json(
          { error: 'Gmail នេះត្រូវបានប្រើដោយគណនីផ្សេងរួចហើយ។' },
          { status: 409 }
        );
      }

      const emailChanged = nextEmail !== currentEmail;
      const hasNewOwnerPassword =
        typeof body?.newPassword === 'string' && body.newPassword.length > 0;
      let nextOwnerPasswordHash = target.password_hash;
      let nextOwnerVersion = target.session_version;

      if (hasNewOwnerPassword) {
        if (!isValidPassword(body.newPassword)) {
          return NextResponse.json(
            { error: 'លេខសម្ងាត់ថ្មីត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។' },
            { status: 400 }
          );
        }
        nextOwnerPasswordHash = hashPassword(body.newPassword);
        nextOwnerVersion += 1;
      } else if (emailChanged) {
        nextOwnerVersion += 1;
      }

      const updatedOwner: StoredAccountRecord = {
        ...target,
        display_name:
          body?.displayName !== undefined
            ? sanitizeDisplayName(body.displayName, target.display_name)
            : target.display_name,
        username: nextEmail,
        owner_email: nextEmail,
        password_hash: nextOwnerPasswordHash,
        session_version: nextOwnerVersion,
        updated_at: nowIso,
      };
      const saved = await saveAccountsToStore([updatedOwner]);
      if (!saved.ok) {
        return NextResponse.json(
          { error: 'មិនអាចកែប្រែព័ត៌មានគណនីម្ចាស់បានទេ។' },
          { status: 500 }
        );
      }
      const nextAll = auth.allAccounts.map((a) => (a.id === 'owner' ? updatedOwner : a));
      const refreshed =
        hasNewOwnerPassword || emailChanged ? signSessionToken(updatedOwner) : null;
      return NextResponse.json({
        ok: true,
        account: toPublicAccount(updatedOwner),
        accounts: nextAll.map(toPublicAccount),
        ...(refreshed ? { token: refreshed.token, expiresAt: refreshed.expiresAt } : {}),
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
