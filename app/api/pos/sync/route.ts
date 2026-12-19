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

import type { FoodItem, SaleReceipt } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function deleteMissingKeys(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  table: string,
  pkColumn: string,
  keepKeys: Set<string>
): Promise<{ deleted: number; error: string | null }> {
  const { data: existingRows, error: readErr } = await supabase.from(table).select(pkColumn);
  if (readErr) {
    return { deleted: 0, error: readErr.message };
  }
  const rows = (existingRows || []) as unknown as Array<Record<string, unknown>>;
  const toDelete = rows
    .map((r) => String(r[pkColumn] ?? ''))
    .filter((k) => k.length > 0 && !keepKeys.has(k));

  if (toDelete.length === 0) {
    return { deleted: 0, error: null };
  }

  // Delete in safe batches of 100
  for (let i = 0; i < toDelete.length; i += 100) {
    const batch = toDelete.slice(i, i + 100);
    const { error: delErr } = await supabase.from(table).delete().in(pkColumn, batch);
    if (delErr) {
      return { deleted: i, error: delErr.message };
    }
  }
  return { deleted: toDelete.length, error: null };
}

export async function POST(req: NextRequest) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { configured: false, error: 'Supabase not configured.' },
      { status: 503 }
    );
  }
  try {
    const body = await req.json();
    const isMirror = body?.mode === 'mirror';

    const tablesRaw = Array.isArray(body?.tablesList) ? body.tablesList : [];
    const tables: string[] = Array.from(
      new Set(
        tablesRaw
          .slice(0, 100)
          .map(sanitizeTableName)
          .filter((x: string | null): x is string => x !== null)
      )
    );

    if (isMirror && !Array.isArray(body?.tablesList)) {
      return NextResponse.json(
        { error: 'Invalid tablesList payload for mirror sync.' },
        { status: 400 }
      );
    }

    const foods: FoodItem[] = (Array.isArray(body?.foodItems) ? body.foodItems : [])
      .slice(0, 500)
      .map((entry: unknown) => sanitizeFoodItem(entry))
      .filter((x: FoodItem | null): x is FoodItem => x !== null);

    // Deduplicate incoming arrays by PK to guarantee zero duplicate conflicts
    const foodsById = new Map<string, FoodItem>(foods.map((f) => [f.id, f]));
    const uniqueFoods = Array.from(foodsById.values());

    const receipts: SaleReceipt[] = (Array.isArray(body?.salesReceipts) ? body.salesReceipts : [])
      .slice(0, 500)
      .map((entry: unknown) => sanitizeReceipt(entry))
      .filter((x: SaleReceipt | null): x is SaleReceipt => x !== null);
    const receiptsById = new Map<string, SaleReceipt>(receipts.map((r) => [r.id, r]));
    const uniqueReceipts = Array.from(receiptsById.values());

    const rawOrders =
      body?.ordersByTable &&
      typeof body.ordersByTable === 'object' &&
      !Array.isArray(body.ordersByTable)
        ? (body.ordersByTable as Record<string, unknown>)
        : {};
    const nowIso = new Date().toISOString();
    const ordersMap = new Map<string, { table_name: string; items: ReturnType<typeof sanitizeOrderItems>; updated_at: string }>();
    Object.entries(rawOrders)
      .slice(0, 100)
      .forEach(([k, v]) => {
        const cleanName = sanitizeTableName(k);
        if (!cleanName) return;
        const cleanItems = sanitizeOrderItems(v);
        ordersMap.set(cleanName, {
          table_name: cleanName,
          items: cleanItems,
          updated_at: nowIso,
        });
      });
    const orderRows = Array.from(ordersMap.values());

    // Step 1: Upsert all current local records by primary key (updates existing IDs, inserts new ones)
    const upsertTasks = [];
    if (tables.length > 0) {
      upsertTasks.push(
        supabase
          .from('pos_tables')
          .upsert(
            tables.map((name, idx) => ({ name, sort_order: idx })),
            { onConflict: 'name' }
          )
      );
    }
    if (uniqueFoods.length > 0) {
      upsertTasks.push(
        supabase
          .from('pos_foods')
          .upsert(uniqueFoods.map(mapDomainFoodToDb), { onConflict: 'id' })
      );
    }
    if (orderRows.length > 0) {
      upsertTasks.push(
        supabase.from('pos_table_orders').upsert(orderRows, { onConflict: 'table_name' })
      );
    }
    if (uniqueReceipts.length > 0) {
      upsertTasks.push(
        supabase
          .from('pos_receipts')
          .upsert(uniqueReceipts.map(mapDomainReceiptToDb), { onConflict: 'id' })
      );
    }

    const upsertResults = await Promise.all(upsertTasks);
    const firstUpsertErr = upsertResults.find((r) => r.error)?.error;
    if (firstUpsertErr) {
      console.error('Supabase POST /sync upsert error:', firstUpsertErr.message);
      return NextResponse.json(
        { error: 'Failed to save local data to Supabase.' },
        { status: 500 }
      );
    }

    // Step 2: In mirror mode, remove records from Supabase that were deleted locally
    let deletedCounts = { tables: 0, foods: 0, orders: 0, receipts: 0 };
    if (isMirror) {
      const keepTables = new Set(tables);
      const keepFoods = new Set(uniqueFoods.map((f) => f.id));
      const keepOrders = new Set(orderRows.map((o) => o.table_name));
      const keepReceipts = new Set(uniqueReceipts.map((r) => r.id));

      const [delTables, delFoods, delOrders, delReceipts] = await Promise.all([
        deleteMissingKeys(supabase, 'pos_tables', 'name', keepTables),
        deleteMissingKeys(supabase, 'pos_foods', 'id', keepFoods),
        deleteMissingKeys(supabase, 'pos_table_orders', 'table_name', keepOrders),
        deleteMissingKeys(supabase, 'pos_receipts', 'id', keepReceipts),
      ]);

      const firstDelErr = delTables.error || delFoods.error || delOrders.error || delReceipts.error;
      if (firstDelErr) {
        console.error('Supabase POST /sync delete error:', firstDelErr);
        return NextResponse.json(
          { error: 'Data updated, but failed to prune deleted records.' },
          { status: 500 }
        );
      }

      deletedCounts = {
        tables: delTables.deleted,
        foods: delFoods.deleted,
        orders: delOrders.deleted,
        receipts: delReceipts.deleted,
      };
    }

    return NextResponse.json({
      ok: true,
      mode: isMirror ? 'mirror' : 'merge',
      counts: {
        tables: tables.length,
        foods: uniqueFoods.length,
        orders: orderRows.length,
        receipts: uniqueReceipts.length,
      },
      deleted: deletedCounts,
      syncedAt: Date.now(),
    });
  } catch {
    return NextResponse.json({ error: 'Invalid sync payload.' }, { status: 400 });
  }
}
