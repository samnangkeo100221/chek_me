import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  clearFailedLogins,
  getClientRateKey,
  getLinkedOwnerEmail,
  isValidBranchId,
  loadAccountsFromStore,
  normalizeEmail,
  normalizeUsername,
  recordFailedLogin,
  signSessionToken,
  toPublicAccount,
  verifyPassword,
} from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      loginType?: unknown;
      branchId?: unknown;
      email?: unknown;
      username?: unknown;
      password?: unknown;
    };
    const isOwnerLogin = body?.loginType === 'owner';
    const branchId = isOwnerLogin ? null : isValidBranchId(body?.branchId) ? body.branchId : null;
    const email = normalizeEmail(body?.email ?? (isOwnerLogin ? body?.username : ''));
    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (isOwnerLogin || (!branchId && username.includes('@'))) {
      const loginEmail = email || username;
      if (!loginEmail || !password) {
        return NextResponse.json(
          { error: 'សូមបញ្ចូល Gmail និងលេខសម្ងាត់ម្ចាស់ហាង។' },
          { status: 400 }
        );
      }

      const rateKey = getClientRateKey(req, `owner:${loginEmail}`);
      if (!checkRateLimit(rateKey)) {
        return NextResponse.json(
          { error: 'ព្យាយាមខុសច្រើនដងពេក។ សូមរង់ចាំ ១០ នាទីសិន។' },
          { status: 429 }
        );
      }

      const { accounts, persistence } = await loadAccountsFromStore();
      const owner = accounts.find((a) => a.role === 'owner');
      const ownerEmail = getLinkedOwnerEmail(owner);

      if (
        !owner ||
        !ownerEmail ||
        ownerEmail !== loginEmail ||
        !verifyPassword(password, owner.password_hash)
      ) {
        recordFailedLogin(rateKey);
        return NextResponse.json(
          { error: 'Gmail ឬលេខសម្ងាត់ម្ចាស់ហាងមិនត្រឹមត្រូវ។' },
          { status: 401 }
        );
      }

      clearFailedLogins(rateKey);
      const { token, expiresAt } = signSessionToken(owner);

      return NextResponse.json({
        token,
        expiresAt,
        account: toPublicAccount(owner),
        accounts: accounts.map(toPublicAccount),
        persistence,
      });
    }

    if ((!branchId && !username) || !password) {
      return NextResponse.json(
        {
          error: branchId
            ? 'សូមបញ្ចូលលេខសម្ងាត់។'
            : 'សូមរើសហាង ឬបញ្ចូលឈ្មោះគណនី និងលេខសម្ងាត់។',
        },
        { status: 400 }
      );
    }

    const rateKey = getClientRateKey(req, branchId || username);
    if (!checkRateLimit(rateKey)) {
      return NextResponse.json(
        { error: 'ព្យាយាមខុសច្រើនដងពេក។ សូមរង់ចាំ ១០ នាទីសិន។' },
        { status: 429 }
      );
    }

    const { accounts, persistence } = await loadAccountsFromStore();
    const matched = branchId
      ? accounts.find((a) => a.role === 'branch' && a.id === branchId)
      : accounts.find((a) => a.role === 'branch' && a.username.toLowerCase() === username);

    if (!matched || !verifyPassword(password, matched.password_hash)) {
      recordFailedLogin(rateKey);
      return NextResponse.json(
        {
          error: branchId
            ? 'លេខសម្ងាត់មិនត្រឹមត្រូវ។ សូមសាកល្បងម្ដងទៀត។'
            : 'ឈ្មោះគណនី ឬលេខសម្ងាត់មិនត្រឹមត្រូវ។',
        },
        { status: 401 }
      );
    }

    clearFailedLogins(rateKey);
    const { token, expiresAt } = signSessionToken(matched);

    return NextResponse.json({
      token,
      expiresAt,
      account: toPublicAccount(matched),
      accounts: [toPublicAccount(matched)],
      persistence,
    });
  } catch {
    return NextResponse.json({ error: 'ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវ។' }, { status: 400 });
  }
}
