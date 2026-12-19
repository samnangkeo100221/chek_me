import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  clearFailedLogins,
  getClientRateKey,
  loadAccountsFromStore,
  normalizeUsername,
  recordFailedLogin,
  signSessionToken,
  toPublicAccount,
  verifyPassword,
} from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { username?: unknown; password?: unknown };
    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      return NextResponse.json(
        { error: 'សូមបញ្ចូលឈ្មោះគណនី និងលេខសម្ងាត់។' },
        { status: 400 }
      );
    }

    const rateKey = getClientRateKey(req, username);
    if (!checkRateLimit(rateKey)) {
      return NextResponse.json(
        { error: 'ព្យាយាមខុសច្រើនដងពេក។ សូមរង់ចាំ ១០ នាទីសិន។' },
        { status: 429 }
      );
    }

    const { accounts, persistence } = await loadAccountsFromStore();
    if (!accounts.some((a) => a.id === 'owner')) {
      return NextResponse.json(
        { error: 'មិនទាន់បានកំណត់គណនីដំបូងទេ។', setupRequired: true },
        { status: 409 }
      );
    }

    const matched = accounts.find((a) => a.username.toLowerCase() === username);
    if (!matched || !verifyPassword(password, matched.password_hash)) {
      recordFailedLogin(rateKey);
      return NextResponse.json(
        { error: 'ឈ្មោះគណនី ឬលេខសម្ងាត់មិនត្រឹមត្រូវទេ។' },
        { status: 401 }
      );
    }

    clearFailedLogins(rateKey);
    const { token, expiresAt } = signSessionToken(matched);

    const visibleAccounts =
      matched.role === 'owner'
        ? accounts.map(toPublicAccount)
        : [toPublicAccount(matched)];

    return NextResponse.json({
      token,
      expiresAt,
      account: toPublicAccount(matched),
      accounts: visibleAccounts,
      persistence,
    });
  } catch {
    return NextResponse.json({ error: 'ទិន្នន័យស្នើសុំមិនត្រឹមត្រូវ។' }, { status: 400 });
  }
}
