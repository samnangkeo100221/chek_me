import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseServerClient,
  mapDomainFoodToDb,
  mapDomainReceiptToDb,
} from '@/lib/supabase-server';
import {
  sanitizeFoodItem,
  sanitizeOrderItems,
  sanitizeReceipt,
  sanitizeTableName,
} from '@/lib/pos-validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ configured: false, error: 'Supabase not configured.' }, { status: 503 });
  }
  try {
    const body = await req.json();

    const tablesRaw = Array.isArray(body?.tablesList) ? body.tablesList : [];
    const tables = Array.from(
      new Set(
        tablesRaw
          .slice(0, 100)
          .map(sanitizeTableName)
          .filter((x: string | null): x is string => x !== null)
      )
    );

    const foods = (Array.isArray(body?.foodItems) ? body.foodItems : [])
      .slice(0, 500)
      .map(sanitizeFoodItem)
      .filter((x: ReturnType<typeof sanitizeFoodItem>): x is NonNullable<typeof x> => x !== null);

    const receipts = (Array.isArray(body?.salesReceipts) ? body.salesReceipts : [])
      .slice(0, 500)
      .map(sanitizeReceipt)
      .filter((x: ReturnType<typeof sanitizeReceipt>): x is NonNullable<typeof x> => x !== null);

    const rawOrders =
      body?.ordersByTable && typeof body.ordersByTable === 'object' && !Array.isArray(body.ordersByTable)
        ? (body.ordersByTable as Record<string, unknown>)
        : {};
    const nowIso = new Date().toISOString();
    const orderRows = Object.entries(rawOrders)
      .slice(0, 100)
      .map(([k, v]) => {
        const cleanName = sanitizeTableName(k);
        if (!cleanName) return null;
        return {
          table_name: cleanName,
          items: sanitizeOrderItems(v),
          updated_at: nowIso,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const tasks = [];
    if (tables.length > 0) {
      tasks.push(
        supabase
          .from('pos_tables')
          .upsert(
            tables.map((name, idx) => ({ name, sort_order: idx })),
            { onConflict: 'name' }
          )
      );
    }
    if (foods.length > 0) {
      tasks.push(
        supabase.from('pos_foods').upsert(foods.map(mapDomainFoodToDb), { onConflict: 'id' })
      );
    }
    if (orderRows.length > 0) {
      tasks.push(
        supabase.from('pos_table_orders').upsert(orderRows, { onConflict: 'table_name' })
      );
    }
    if (receipts.length > 0) {
      tasks.push(
        supabase.from('pos_receipts').upsert(receipts.map(mapDomainReceiptToDb), { onConflict: 'id' })
      );
    }

    const results = await Promise.all(tasks);
    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) {
      console.error('Supabase POST /sync error:', firstErr.message);
      return NextResponse.json({ error: 'Failed to push local data to Supabase.' }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      counts: {
        tables: tables.length,
        foods: foods.length,
        orders: orderRows.length,
        receipts: receipts.length,
      },
      syncedAt: Date.now(),
    });
  } catch {
    return NextResponse.json({ error: 'Invalid sync payload.' }, { status: 400 });
  }
}
