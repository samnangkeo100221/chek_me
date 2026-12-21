import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseServerClient,
  isMissingColumnError,
  isMissingTableError,
  mapDbExpenseToDomain,
  mapDbFoodToDomain,
  mapDbReceiptToDomain,
  type DbExpenseRow,
  type DbFoodRow,
  type DbReceiptRow,
} from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import type { OrderItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

function isMissingTableOrColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205' || err.code === '42703') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('could not find');
}

function isAuthError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === 'PGRST301' || err.code === '401' || err.code === '42501') return true;
  const msg = (err.message || '').toLowerCase();
  return (
    msg.includes('invalid api key') ||
    msg.includes('jwt') ||
    msg.includes('permission denied') ||
    msg.includes('unauthorized')
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const branchId = resolveAuthorizedBranch(auth, searchParams.get('branch'));
  if (!branchId) {
    return NextResponse.json({ error: 'Branch not resolved.' }, { status: 403 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      {
        configured: false,
        status: 'local',
        branchId,
        message: 'Supabase credentials are not configured.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [tablesRes, foodsRes, ordersRes, receiptsResInitial, expensesRes] = await Promise.all([
      supabase
        .from('pos_tables')
        .select('name, sort_order')
        .eq('branch_id', branchId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('pos_foods')
        .select(
          'id, name, category, initial_letter, image, cost_price, selling_price, available, created_at'
        )
        .eq('branch_id', branchId)
        .order('created_at', { ascending: false }),
      supabase.from('pos_table_orders').select('table_name, items').eq('branch_id', branchId),
      supabase
        .from('pos_receipts')
        .select(
          'id, invoice_no, timestamp, table_no, items, subtotal_amount, discount_type, discount_value, discount_amount, total_amount, total_cost, total_profit, cash_received, cash_received_usd, cash_received_khr, change_amount, payment_method, notes'
        )
        .eq('branch_id', branchId)
        .order('timestamp', { ascending: false })
        .limit(500),
      supabase
        .from('pos_expenses')
        .select('id, title, category, amount, expense_date, notes, created_at')
        .eq('branch_id', branchId)
        .order('created_at', { ascending: false })
        .limit(500),
    ]);

    let receiptsRows: DbReceiptRow[] = (receiptsResInitial.data as unknown as DbReceiptRow[] | null) || [];
    let receiptsError = receiptsResInitial.error;
    if (receiptsError && isMissingColumnError(receiptsError)) {
      const legacyRes = await supabase
        .from('pos_receipts')
        .select(
          'id, invoice_no, timestamp, table_no, items, total_amount, total_cost, total_profit, cash_received, change_amount, payment_method, notes'
        )
        .eq('branch_id', branchId)
        .order('timestamp', { ascending: false })
        .limit(500);
      receiptsError = legacyRes.error;
      receiptsRows = (legacyRes.data as unknown as DbReceiptRow[] | null) || [];
    }

    const errors = [tablesRes.error, foodsRes.error, ordersRes.error, receiptsError].filter(
      Boolean
    ) as Array<{ code?: string; message?: string }>;

    if (errors.length > 0) {
      const missingTable = errors.some(isMissingTableOrColumnError);
      const authFailed = errors.some(isAuthError);

      if (missingTable) {
        return NextResponse.json(
          {
            configured: true,
            status: 'schema_missing',
            branchId,
            code: errors[0].code || 'SCHEMA_MISSING',
            error: 'Supabase tables need migration. Run updated supabase/schema.sql in SQL Editor.',
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (authFailed) {
        return NextResponse.json(
          {
            configured: true,
            status: 'auth_error',
            branchId,
            code: errors[0].code || 'AUTH_ERROR',
            error: 'Invalid Supabase API key or insufficient permissions.',
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      return NextResponse.json(
        {
          configured: true,
          status: 'db_error',
          branchId,
          code: errors[0].code || 'DB_ERROR',
          error: 'Failed to load data from Supabase.',
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const tablesList = (tablesRes.data || []).map((r) => r.name);
    const foodItems = ((foodsRes.data as DbFoodRow[] | null) || []).map(mapDbFoodToDomain);
    const salesReceipts = receiptsRows.map(mapDbReceiptToDomain);
    const expenses =
      !expensesRes.error || isMissingTableError(expensesRes.error)
        ? ((expensesRes.data as DbExpenseRow[] | null) || []).map(mapDbExpenseToDomain)
        : [];
    const ordersByTable: Record<string, OrderItem[]> = {};

    (ordersRes.data || []).forEach((row) => {
      if (row && typeof row.table_name === 'string') {
        ordersByTable[row.table_name] = Array.isArray(row.items) ? (row.items as OrderItem[]) : [];
      }
    });

    return NextResponse.json(
      {
        configured: true,
        status: 'connected',
        branchId,
        tablesList,
        foodItems,
        ordersByTable,
        salesReceipts,
        expenses,
        syncedAt: Date.now(),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch {
    return NextResponse.json(
      {
        configured: true,
        status: 'db_error',
        branchId,
        code: 'CONNECTION_ERROR',
        error: 'Unable to reach Supabase server.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
