import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase-server';
import { sanitizeOrderItems, sanitizeTableName } from '@/lib/pos-validation';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured.' }, { status: 503 });
  }
  try {
    const body = await req.json();
    const tableName = sanitizeTableName(body?.tableName);
    if (!tableName) {
      return NextResponse.json({ error: 'Invalid table name.' }, { status: 400 });
    }
    const items = sanitizeOrderItems(body?.items);

    const { error } = await supabase.from('pos_table_orders').upsert(
      {
        table_name: tableName,
        items,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'table_name' }
    );

    if (error) {
      console.error('Supabase PUT /orders error:', error.message);
      return NextResponse.json({ error: 'Failed to save table order.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, tableName, itemCount: items.length });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
