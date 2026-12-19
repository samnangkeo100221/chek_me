import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient, mapDomainReceiptToDb } from '@/lib/supabase-server';
import { sanitizeReceipt } from '@/lib/pos-validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured.' }, { status: 503 });
  }
  try {
    const body = await req.json();
    const receipt = sanitizeReceipt(body?.receipt ?? body);
    if (!receipt) {
      return NextResponse.json({ error: 'Invalid receipt payload.' }, { status: 400 });
    }

    const { error } = await supabase
      .from('pos_receipts')
      .upsert(mapDomainReceiptToDb(receipt), { onConflict: 'id' });

    if (error) {
      console.error('Supabase POST /receipts error:', error.message);
      return NextResponse.json({ error: 'Failed to save receipt.' }, { status: 500 });
    }

    // Clear the checked-out table order
    await supabase.from('pos_table_orders').upsert(
      {
        table_name: receipt.tableNo,
        items: [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'table_name' }
    );

    return NextResponse.json({ ok: true, receipt });
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
