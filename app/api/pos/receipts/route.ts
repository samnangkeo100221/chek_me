import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseServerClient,
  isMissingColumnError,
  mapDomainReceiptToDb,
  mapDomainReceiptToDbLegacy,
} from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import { sanitizeReceipt } from '@/lib/pos-validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured.' }, { status: 503 });
  }
  try {
    const body = await req.json();
    const branchId = resolveAuthorizedBranch(auth, body?.branchId);
    if (!branchId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const receipt = sanitizeReceipt(body?.receipt ?? body);
    if (!receipt) {
      return NextResponse.json({ error: 'Invalid receipt payload.' }, { status: 400 });
    }

    let { error } = await supabase
      .from('pos_receipts')
      .upsert(mapDomainReceiptToDb(receipt, branchId), { onConflict: 'branch_id,id' });

    if (error && isMissingColumnError(error)) {
      const retry = await supabase
        .from('pos_receipts')
        .upsert(mapDomainReceiptToDbLegacy(receipt, branchId), { onConflict: 'branch_id,id' });
      error = retry.error;
    }

    if (error) {
      console.error('Supabase POST /receipts error:', error.message);
      return NextResponse.json({ error: 'Failed to save receipt.' }, { status: 500 });
    }

    await supabase.from('pos_table_orders').upsert(
      {
        branch_id: branchId,
        table_name: receipt.tableNo,
        items: [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'branch_id,table_name' }
    );

    return NextResponse.json({ ok: true, receipt, branchId });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
