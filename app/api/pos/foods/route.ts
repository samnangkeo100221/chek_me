import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient, mapDomainFoodToDb } from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import { sanitizeFoodItem, sanitizeString } from '@/lib/pos-validation';
import type { FoodItem, OrderItem } from '@/lib/types';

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
    const item = sanitizeFoodItem(body?.item ?? body);
    if (!item) {
      return NextResponse.json({ error: 'Invalid food item.' }, { status: 400 });
    }
    const { error } = await supabase
      .from('pos_foods')
      .upsert(mapDomainFoodToDb(item, branchId), { onConflict: 'branch_id,id' });
    if (error) {
      console.error('Supabase POST /foods error:', error.message);
      return NextResponse.json({ error: 'Failed to save food item.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, item, branchId });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured.' }, { status: 503 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const branchId = resolveAuthorizedBranch(auth, searchParams.get('branch'));
    if (!branchId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const id = sanitizeString(searchParams.get('id'), 100);
    if (!id) {
      return NextResponse.json({ error: 'Missing food id.' }, { status: 400 });
    }
    const { error } = await supabase
      .from('pos_foods')
      .delete()
      .eq('branch_id', branchId)
      .eq('id', id);
    if (error) {
      console.error('Supabase DELETE /foods error:', error.message);
      return NextResponse.json({ error: 'Failed to delete food item.' }, { status: 500 });
    }

    const { data: orders } = await supabase
      .from('pos_table_orders')
      .select('table_name, items')
      .eq('branch_id', branchId);
    if (Array.isArray(orders)) {
      const updates = orders
        .filter((row) => Array.isArray(row.items) && row.items.some((it: OrderItem) => it.itemId === id))
        .map((row) =>
          supabase
            .from('pos_table_orders')
            .update({
              items: (row.items as OrderItem[]).filter((it) => it.itemId !== id),
              updated_at: new Date().toISOString(),
            })
            .eq('branch_id', branchId)
            .eq('table_name', row.table_name)
        );
      await Promise.all(updates);
    }

    return NextResponse.json({ ok: true, id, branchId });
  } catch {
    return NextResponse.json({ error: 'Failed to delete food item.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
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
    const rawItems: unknown[] | null = Array.isArray(body?.items) ? (body.items as unknown[]) : null;
    if (!rawItems) {
      return NextResponse.json({ error: 'Invalid foods array.' }, { status: 400 });
    }
    const validItems: FoodItem[] = rawItems
      .slice(0, 500)
      .map((entry) => sanitizeFoodItem(entry))
      .filter((x): x is FoodItem => x !== null);

    if (validItems.length > 0) {
      const { error: insError } = await supabase
        .from('pos_foods')
        .upsert(
          validItems.map((it) => mapDomainFoodToDb(it, branchId)),
          { onConflict: 'branch_id,id' }
        );
      if (insError) {
        console.error('Supabase PUT /foods insert error:', insError.message);
        return NextResponse.json({ error: 'Failed to save foods.' }, { status: 500 });
      }
      const keepIds = new Set(validItems.map((it) => it.id));
      const { data: existingRows } = await supabase
        .from('pos_foods')
        .select('id')
        .eq('branch_id', branchId);
      const toRemove = (existingRows || [])
        .map((r) => String(r.id))
        .filter((id) => !keepIds.has(id));
      if (toRemove.length > 0) {
        await supabase.from('pos_foods').delete().eq('branch_id', branchId).in('id', toRemove);
      }
    } else {
      const { error: delError } = await supabase
        .from('pos_foods')
        .delete()
        .eq('branch_id', branchId);
      if (delError) {
        console.error('Supabase PUT /foods clear error:', delError.message);
        return NextResponse.json({ error: 'Failed to clear foods.' }, { status: 500 });
      }
    }
    return NextResponse.json({ ok: true, count: validItems.length, branchId });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
