import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import { sanitizeNumber, sanitizeTableName } from '@/lib/pos-validation';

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
    const tableName = sanitizeTableName(body?.name);
    if (!tableName) {
      return NextResponse.json({ error: 'Invalid table name.' }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from('pos_tables')
      .select('sort_order')
      .eq('branch_id', branchId)
      .order('sort_order', { ascending: false })
      .limit(1);

    const fallbackOrder = (existing && existing[0] ? Number(existing[0].sort_order) + 1 : 0) || 0;
    const sortOrder =
      body?.sortOrder !== undefined ? Math.round(sanitizeNumber(body.sortOrder, 0, 10_000)) : fallbackOrder;

    const { error } = await supabase
      .from('pos_tables')
      .upsert(
        { branch_id: branchId, name: tableName, sort_order: sortOrder },
        { onConflict: 'branch_id,name' }
      );

    if (error) {
      console.error('Supabase POST /tables error:', error.message);
      return NextResponse.json({ error: 'Failed to save table.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, name: tableName, branchId });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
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
    const tableName = sanitizeTableName(searchParams.get('name'));
    if (!tableName) {
      return NextResponse.json({ error: 'Missing table name.' }, { status: 400 });
    }

    const [tblDel, ordDel] = await Promise.all([
      supabase.from('pos_tables').delete().eq('branch_id', branchId).eq('name', tableName),
      supabase
        .from('pos_table_orders')
        .delete()
        .eq('branch_id', branchId)
        .eq('table_name', tableName),
    ]);

    if (tblDel.error || ordDel.error) {
      console.error('Supabase DELETE /tables error:', tblDel.error?.message || ordDel.error?.message);
      return NextResponse.json({ error: 'Failed to delete table.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, name: tableName, branchId });
  } catch {
    return NextResponse.json({ error: 'Failed to delete table.' }, { status: 500 });
  }
}
