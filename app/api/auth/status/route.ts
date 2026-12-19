import { NextResponse } from 'next/server';
import { loadAccountsFromStore } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { accounts, persistence, schemaMissing } = await loadAccountsFromStore();
    const hasOwner = accounts.some((a) => a.id === 'owner');
    return NextResponse.json(
      {
        setupRequired: !hasOwner,
        persistence,
        schemaMissing,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { setupRequired: true, persistence: 'memory', schemaMissing: false },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
