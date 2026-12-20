import { NextResponse } from 'next/server';
import { getLinkedOwnerEmail, loadAccountsFromStore } from '@/lib/auth-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { accounts, persistence, schemaMissing, permissionDenied, keyIssue } =
      await loadAccountsFromStore();
    const owner = accounts.find((a) => a.id === 'owner');
    const ownerLinked = Boolean(getLinkedOwnerEmail(owner));
    const branches = (['shop2', 'shop3'] as const).map((branchId) => {
      const found = accounts.find((a) => a.id === branchId);
      return {
        id: branchId,
        displayName: found?.display_name || (branchId === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣'),
      };
    });
    return NextResponse.json(
      {
        ownerLinked,
        persistence,
        branches,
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
        branches: [
          { id: 'shop2', displayName: 'ហាងទី២' },
          { id: 'shop3', displayName: 'ហាងទី៣' },
        ],
        schemaMissing: false,
        permissionDenied: false,
        keyIssue: null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
