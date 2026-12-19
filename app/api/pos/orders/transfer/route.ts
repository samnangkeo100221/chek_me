import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import { sanitizeOrderItems, sanitizeTableName } from '@/lib/pos-validation';
import type { OrderItem } from '@/lib/types';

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
    const sourceTable = sanitizeTableName(body?.sourceTable);
    const targetTable = sanitizeTableName(body?.targetTable);
    if (!sourceTable || !targetTable || sourceTable === targetTable) {
      return NextResponse.json({ error: 'Invalid transfer tables.' }, { status: 400 });
    }

    const [srcRes, tgtRes] = await Promise.all([
      supabase
        .from('pos_table_orders')
        .select('items')
        .eq('branch_id', branchId)
        .eq('table_name', sourceTable)
        .maybeSingle(),
      supabase
        .from('pos_table_orders')
        .select('items')
        .eq('branch_id', branchId)
        .eq('table_name', targetTable)
        .maybeSingle(),
    ]);

    if (srcRes.error || tgtRes.error) {
      console.error('Supabase transfer read error:', srcRes.error?.message || tgtRes.error?.message);
      return NextResponse.json({ error: 'Failed to read table orders.' }, { status: 500 });
    }

    const sourceItems = sanitizeOrderItems(srcRes.data?.items);
    const targetItems = sanitizeOrderItems(tgtRes.data?.items);

    const merged: OrderItem[] = [...targetItems];
    sourceItems.forEach((sItem) => {
      const idx = merged.findIndex(
        (t) =>
          t.itemId === sItem.itemId &&
          (t.note || '') === (sItem.note || '') &&
          t.sellingPrice === sItem.sellingPrice
      );
      if (idx >= 0) {
        merged[idx] = { ...merged[idx], quantity: merged[idx].quantity + sItem.quantity };
      } else {
        merged.push({ ...sItem });
      }
    });

    const nowIso = new Date().toISOString();
    const [clearRes, saveRes] = await Promise.all([
      supabase.from('pos_table_orders').upsert(
        { branch_id: branchId, table_name: sourceTable, items: [], updated_at: nowIso },
        { onConflict: 'branch_id,table_name' }
      ),
      supabase.from('pos_table_orders').upsert(
        { branch_id: branchId, table_name: targetTable, items: merged, updated_at: nowIso },
        { onConflict: 'branch_id,table_name' }
      ),
    ]);

    if (clearRes.error || saveRes.error) {
      console.error('Supabase transfer write error:', clearRes.error?.message || saveRes.error?.message);
      return NextResponse.json({ error: 'Failed to transfer table order.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, sourceTable, targetTable, items: merged, branchId });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
