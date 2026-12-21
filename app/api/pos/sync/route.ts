import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseServerClient,
  isMissingColumnError,
  isMissingTableError,
  mapDomainExpenseToDb,
  mapDomainFoodToDb,
  mapDomainReceiptToDb,
  mapDomainReceiptToDbLegacy,
} from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import {
  sanitizeExpense,
  sanitizeFoodItem,
  sanitizeOrderItems,
  sanitizeReceipt,
  sanitizeTableName,
} from '@/lib/pos-validation';
import type { ExpenseItem, FoodItem, SaleReceipt } from '@/lib/types';
import type { BranchId } from '@/lib/auth-types';

export const dynamic = 'force-dynamic';

async function deleteMissingKeysForBranch(
  supabase: NonNullable<ReturnType<typeof getSupabaseServerClient>>,
  table: string,
  pkColumn: string,
  branchId: BranchId,
  keepKeys: Set<string>
): Promise<{ deleted: number; error: string | null }> {
  const { data: existingRows, error: readErr } = await supabase
    .from(table)
    .select(pkColumn)
    .eq('branch_id', branchId);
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

  for (let i = 0; i < toDelete.length; i += 100) {
    const batch = toDelete.slice(i, i + 100);
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq('branch_id', branchId)
      .in(pkColumn, batch);
    if (delErr) {
      return { deleted: i, error: delErr.message };
    }
  }
  return { deleted: toDelete.length, error: null };
}

export async function POST(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { configured: false, error: 'Supabase not configured.' },
      { status: 503 }
    );
  }
  try {
    const body = await req.json();
    const branchId = resolveAuthorizedBranch(auth, body?.branchId);
    if (!branchId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const isMirror = body?.mode === 'mirror';

    if (isMirror && !Array.isArray(body?.tablesList)) {
      return NextResponse.json(
        { error: 'Invalid tablesList payload for mirror sync.' },
        { status: 400 }
      );
    }

    const tablesRaw = Array.isArray(body?.tablesList) ? body.tablesList : [];
    const tables: string[] = Array.from(
      new Set(
        tablesRaw
          .slice(0, 100)
          .map(sanitizeTableName)
          .filter((x: string | null): x is string => x !== null)
      )
    );

    const foods: FoodItem[] = (Array.isArray(body?.foodItems) ? body.foodItems : [])
      .slice(0, 500)
      .map((entry: unknown) => sanitizeFoodItem(entry))
      .filter((x: FoodItem | null): x is FoodItem => x !== null);
    const foodsById = new Map<string, FoodItem>(foods.map((f) => [f.id, f]));
    const uniqueFoods = Array.from(foodsById.values());

    const receipts: SaleReceipt[] = (Array.isArray(body?.salesReceipts) ? body.salesReceipts : [])
      .slice(0, 500)
      .map((entry: unknown) => sanitizeReceipt(entry))
      .filter((x: SaleReceipt | null): x is SaleReceipt => x !== null);
    const receiptsById = new Map<string, SaleReceipt>(receipts.map((r) => [r.id, r]));
    const uniqueReceipts = Array.from(receiptsById.values());

    const hasExpensesArray = Array.isArray(body?.expenses);
    const expenses: ExpenseItem[] = (hasExpensesArray ? body.expenses : [])
      .slice(0, 500)
      .map((entry: unknown) => sanitizeExpense(entry))
      .filter((x: ExpenseItem | null): x is ExpenseItem => x !== null);
    const uniqueExpenses = Array.from(new Map(expenses.map((e) => [e.id, e])).values());

    const rawOrders =
      body?.ordersByTable &&
      typeof body.ordersByTable === 'object' &&
      !Array.isArray(body.ordersByTable)
        ? (body.ordersByTable as Record<string, unknown>)
        : {};
    const nowIso = new Date().toISOString();
    const ordersMap = new Map<
      string,
      { branch_id: BranchId; table_name: string; items: ReturnType<typeof sanitizeOrderItems>; updated_at: string }
    >();
    Object.entries(rawOrders)
      .slice(0, 100)
      .forEach(([k, v]) => {
        const cleanName = sanitizeTableName(k);
        if (!cleanName) return;
        const cleanItems = sanitizeOrderItems(v);
        ordersMap.set(cleanName, {
          branch_id: branchId,
          table_name: cleanName,
          items: cleanItems,
          updated_at: nowIso,
        });
      });
    const orderRows = Array.from(ordersMap.values());

    const upsertTasks = [];
    if (tables.length > 0) {
      upsertTasks.push(
        supabase
          .from('pos_tables')
          .upsert(
            tables.map((name, idx) => ({ branch_id: branchId, name, sort_order: idx })),
            { onConflict: 'branch_id,name' }
          )
      );
    }
    if (uniqueFoods.length > 0) {
      upsertTasks.push(
        supabase
          .from('pos_foods')
          .upsert(
            uniqueFoods.map((f) => mapDomainFoodToDb(f, branchId)),
            { onConflict: 'branch_id,id' }
          )
      );
    }
    if (orderRows.length > 0) {
      upsertTasks.push(
        supabase
          .from('pos_table_orders')
          .upsert(orderRows, { onConflict: 'branch_id,table_name' })
      );
    }
    if (uniqueReceipts.length > 0) {
      upsertTasks.push(
        (async () => {
          const initial = await supabase
            .from('pos_receipts')
            .upsert(
              uniqueReceipts.map((r) => mapDomainReceiptToDb(r, branchId)),
              { onConflict: 'branch_id,id' }
            );
          if (initial.error && isMissingColumnError(initial.error)) {
            return supabase
              .from('pos_receipts')
              .upsert(
                uniqueReceipts.map((r) => mapDomainReceiptToDbLegacy(r, branchId)),
                { onConflict: 'branch_id,id' }
              );
          }
          return initial;
        })()
      );
    }
    if (uniqueExpenses.length > 0) {
      upsertTasks.push(
        (async () => {
          const res = await supabase
            .from('pos_expenses')
            .upsert(
              uniqueExpenses.map((e) => mapDomainExpenseToDb(e, branchId)),
              { onConflict: 'branch_id,id' }
            );
          if (res.error && isMissingTableError(res.error)) {
            return { error: null };
          }
          return res;
        })()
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

    let deletedCounts = { tables: 0, foods: 0, orders: 0, receipts: 0, expenses: 0 };
    if (isMirror) {
      const keepTables = new Set(tables);
      const keepFoods = new Set(uniqueFoods.map((f) => f.id));
      const keepOrders = new Set(orderRows.map((o) => o.table_name));
      const keepReceipts = new Set(uniqueReceipts.map((r) => r.id));
      const keepExpenses = new Set(uniqueExpenses.map((e) => e.id));

      const [delTables, delFoods, delOrders, delReceipts, delExpenses] = await Promise.all([
        deleteMissingKeysForBranch(supabase, 'pos_tables', 'name', branchId, keepTables),
        deleteMissingKeysForBranch(supabase, 'pos_foods', 'id', branchId, keepFoods),
        deleteMissingKeysForBranch(supabase, 'pos_table_orders', 'table_name', branchId, keepOrders),
        deleteMissingKeysForBranch(supabase, 'pos_receipts', 'id', branchId, keepReceipts),
        hasExpensesArray
          ? deleteMissingKeysForBranch(supabase, 'pos_expenses', 'id', branchId, keepExpenses).then(
              (r) =>
                r.error && isMissingTableError({ message: r.error })
                  ? { deleted: 0, error: null }
                  : r
            )
          : Promise.resolve({ deleted: 0, error: null }),
      ]);

      const firstDelErr =
        delTables.error || delFoods.error || delOrders.error || delReceipts.error || delExpenses.error;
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
        expenses: delExpenses.deleted,
      };
    }

    return NextResponse.json({
      ok: true,
      branchId,
      mode: isMirror ? 'mirror' : 'merge',
      counts: {
        tables: tables.length,
        foods: uniqueFoods.length,
        orders: orderRows.length,
        receipts: uniqueReceipts.length,
        expenses: uniqueExpenses.length,
      },
      deleted: deletedCounts,
      syncedAt: Date.now(),
    });
  } catch {
    return NextResponse.json({ error: 'Invalid sync payload.' }, { status: 400 });
  }
}
