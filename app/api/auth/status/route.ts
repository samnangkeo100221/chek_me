import { NextResponse } from 'next/server';
import { getLinkedOwnerEmail, loadAccountsFromStore } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { accounts, persistence, schemaMissing, permissionDenied, keyIssue } =
      await loadAccountsFromStore();
    const owner = accounts.find((a) => a.id === 'owner');
    const ownerLinked = Boolean(getLinkedOwnerEmail(owner));
    return NextResponse.json(
      {
        ownerLinked,
        persistence,
        schemaMissing,
        permissionDenied,
        keyIssue,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      {
        ownerLinked: false,
        persistence: 'memory',
        schemaMissing: false,
        permissionDenied: false,
        keyIssue: null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
