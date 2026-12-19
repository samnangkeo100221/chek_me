import { NextResponse } from 'next/server';
import {
  getSupabaseServerClient,
  mapDbFoodToDomain,
  mapDbReceiptToDomain,
  mapDomainFoodToDb,
  mapDomainReceiptToDb,
  type DbFoodRow,
  type DbReceiptRow,
} from '@/lib/supabase-server';
import { DEFAULT_TABLES, INITIAL_FOOD_ITEMS, INITIAL_SALES_RECEIPTS } from '@/lib/data';
import type { OrderItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('could not find the table');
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

export async function GET() {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { configured: false, status: 'local', message: 'Supabase credentials are not configured.' },
      { status: 200 }
    );
  }

  try {
    const [tablesRes, foodsRes, ordersRes, receiptsRes] = await Promise.all([
      supabase
        .from('pos_tables')
        .select('name, sort_order')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('pos_foods')
        .select(
          'id, name, category, initial_letter, image, cost_price, selling_price, available, created_at'
        )
        .order('created_at', { ascending: false }),
      supabase.from('pos_table_orders').select('table_name, items'),
      supabase
        .from('pos_receipts')
        .select(
          'id, invoice_no, timestamp, table_no, items, total_amount, total_cost, total_profit, cash_received, change_amount, payment_method, notes'
        )
        .order('timestamp', { ascending: false })
        .limit(500),
    ]);

    const errors = [tablesRes.error, foodsRes.error, ordersRes.error, receiptsRes.error].filter(
      Boolean
    ) as Array<{ code?: string; message?: string }>;

    if (errors.length > 0) {
      const missingTable = errors.some(isMissingTableError);
      const authFailed = errors.some(isAuthError);

      if (missingTable) {
        return NextResponse.json(
          {
            configured: true,
            status: 'schema_missing',
            code: errors[0].code || 'SCHEMA_MISSING',
            error: 'Supabase tables are not created yet. Run supabase/schema.sql in SQL Editor.',
          },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (authFailed) {
        return NextResponse.json(
          {
            configured: true,
            status: 'auth_error',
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
          code: errors[0].code || 'DB_ERROR',
          error: 'Failed to load data from Supabase.',
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let tablesList = (tablesRes.data || []).map((r) => r.name);
    let foodItems = ((foodsRes.data as DbFoodRow[] | null) || []).map(mapDbFoodToDomain);
    let salesReceipts = ((receiptsRes.data as DbReceiptRow[] | null) || []).map(
      mapDbReceiptToDomain
    );
    const ordersByTable: Record<string, OrderItem[]> = {};

    (ordersRes.data || []).forEach((row) => {
      if (row && typeof row.table_name === 'string') {
        ordersByTable[row.table_name] = Array.isArray(row.items) ? (row.items as OrderItem[]) : [];
      }
    });

    // Auto-seed default restaurant menu and tables ONLY on a brand-new empty database
    if (tablesList.length === 0 && foodItems.length === 0 && salesReceipts.length === 0) {
      const tableRows = DEFAULT_TABLES.map((name, idx) => ({ name, sort_order: idx }));
      const foodRows = INITIAL_FOOD_ITEMS.map(mapDomainFoodToDb);
      const receiptRows = INITIAL_SALES_RECEIPTS.map(mapDomainReceiptToDb);

      await Promise.all([
        supabase.from('pos_tables').upsert(tableRows, { onConflict: 'name' }),
        supabase.from('pos_foods').upsert(foodRows, { onConflict: 'id' }),
        supabase.from('pos_receipts').upsert(receiptRows, { onConflict: 'id' }),
      ]);

      tablesList = DEFAULT_TABLES;
      foodItems = INITIAL_FOOD_ITEMS;
      salesReceipts = INITIAL_SALES_RECEIPTS;
    }

    return NextResponse.json(
      {
        configured: true,
        status: 'connected',
        tablesList,
        foodItems,
        ordersByTable,
        salesReceipts,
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
        code: 'CONNECTION_ERROR',
        error: 'Unable to reach Supabase server.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
