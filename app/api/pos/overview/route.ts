import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient, isMissingTableError } from '@/lib/supabase-server';
import { requireRequestAuth } from '@/lib/auth-server';
import { getLocalDateKey } from '@/lib/data';
import type { BranchId, BranchSummary } from '@/lib/auth-types';
import type { OrderItem } from '@/lib/types';

export const dynamic = 'force-dynamic';

function isMissingColumnOrTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205' || err.code === '42703') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('could not find');
}

export async function GET(req: NextRequest) {
  const auth = await requireRequestAuth(req);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (auth.account.role !== 'owner') {
    return NextResponse.json({ error: 'Owner access required.' }, { status: 403 });
  }

  const supabase = getSupabaseServerClient();
  const branchIds: BranchId[] = ['shop2', 'shop3'];
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  const buildEmptySummary = (branchId: BranchId): BranchSummary => {
    const acc = auth.allAccounts.find((a) => a.id === branchId);
    return {
      branchId,
      displayName: acc?.display_name || (branchId === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣'),
      username: acc?.username || branchId,
      tablesCount: 0,
      occupiedTables: 0,
      foodsCount: 0,
      totalUnpaid: 0,
      receiptsCount: 0,
      todayReceiptsCount: 0,
      todayRevenue: 0,
      todayProfit: 0,
      todayExpenses: 0,
      todayNetProfit: 0,
      totalRevenue: 0,
      totalProfit: 0,
      totalExpenses: 0,
      totalNetProfit: 0,
      recentReceipts: [],
    };
  };

  if (!supabase) {
    return NextResponse.json(
      {
        configured: false,
        status: 'local',
        branches: branchIds.map(buildEmptySummary),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const todayDateKey = getLocalDateKey(todayMs);
    const branchResults = await Promise.all(
      branchIds.map(async (branchId) => {
        const [tablesRes, foodsRes, ordersRes, receiptsRes, expensesRes] = await Promise.all([
          supabase.from('pos_tables').select('name').eq('branch_id', branchId),
          supabase.from('pos_foods').select('id').eq('branch_id', branchId),
          supabase.from('pos_table_orders').select('table_name, items').eq('branch_id', branchId),
          supabase
            .from('pos_receipts')
            .select('id, invoice_no, timestamp, table_no, total_amount, total_profit, payment_method')
            .eq('branch_id', branchId)
            .order('timestamp', { ascending: false })
            .limit(500),
          supabase
            .from('pos_expenses')
            .select('amount, expense_date')
            .eq('branch_id', branchId)
            .limit(500),
        ]);
        const err = tablesRes.error || foodsRes.error || ordersRes.error || receiptsRes.error;
        return { branchId, tablesRes, foodsRes, ordersRes, receiptsRes, expensesRes, err };
      })
    );

    const firstErr = branchResults.find((r) => r.err)?.err || null;
    if (firstErr) {
      const code = String((firstErr as { code?: string }).code || '');
      const msg = String((firstErr as { message?: string }).message || '').toLowerCase();
      const isAuthErr =
        code === '42501' ||
        code === 'PGRST301' ||
        code === '401' ||
        msg.includes('permission denied') ||
        msg.includes('invalid api key');
      return NextResponse.json(
        {
          configured: true,
          status: isMissingColumnOrTable(firstErr)
            ? 'schema_missing'
            : isAuthErr
            ? 'auth_error'
            : 'db_error',
          branches: branchIds.map(buildEmptySummary),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const summaries = branchResults.map(
      ({ branchId, tablesRes, foodsRes, ordersRes, receiptsRes, expensesRes }): BranchSummary => {
        const base = buildEmptySummary(branchId);
        const bTables = tablesRes.data || [];
        const bFoods = foodsRes.data || [];
        const bOrders = ordersRes.data || [];
        const bReceipts = receiptsRes.data || [];
        const bExpenses =
          expensesRes.error && isMissingTableError(expensesRes.error)
            ? []
            : expensesRes.data || [];

        let occupiedTables = 0;
        let totalUnpaid = 0;
        bOrders.forEach((row) => {
          const items = Array.isArray(row.items) ? (row.items as OrderItem[]) : [];
          if (items.length > 0) {
            occupiedTables += 1;
            totalUnpaid += items.reduce(
              (sum, it) => sum + (Number(it.sellingPrice) || 0) * (Number(it.quantity) || 0),
              0
            );
          }
        });

        let totalRevenue = 0;
        let totalProfit = 0;
        let todayRevenue = 0;
        let todayProfit = 0;
        let todayReceiptsCount = 0;

        bReceipts.forEach((r) => {
          const amt = Number(r.total_amount) || 0;
          const prof = Number(r.total_profit) || 0;
          const ts = Number(r.timestamp) || 0;
          totalRevenue += amt;
          totalProfit += prof;
          if (ts >= todayMs) {
            todayRevenue += amt;
            todayProfit += prof;
            todayReceiptsCount += 1;
          }
        });

        let totalExpenses = 0;
        let todayExpenses = 0;
        bExpenses.forEach((ex) => {
          const amt = Number(ex.amount) || 0;
          totalExpenses += amt;
          if (ex.expense_date === todayDateKey) {
            todayExpenses += amt;
          }
        });

        return {
          ...base,
          tablesCount: bTables.length,
          occupiedTables,
          foodsCount: bFoods.length,
          totalUnpaid,
          receiptsCount: bReceipts.length,
          todayReceiptsCount,
          todayRevenue,
          todayProfit,
          todayExpenses,
          todayNetProfit: todayProfit - todayExpenses,
          totalRevenue,
          totalProfit,
          totalExpenses,
          totalNetProfit: totalProfit - totalExpenses,
          recentReceipts: bReceipts.slice(0, 12).map((r) => ({
            id: String(r.id),
            invoiceNo: String(r.invoice_no),
            timestamp: Number(r.timestamp) || 0,
            tableNo: String(r.table_no),
            totalAmount: Number(r.total_amount) || 0,
            totalProfit: Number(r.total_profit) || 0,
            paymentMethod:
              r.payment_method === 'khqr' || r.payment_method === 'card'
                ? r.payment_method
                : 'cash',
          })),
        };
      }
    );

    return NextResponse.json(
      {
        configured: true,
        status: 'connected',
        branches: summaries,
        syncedAt: Date.now(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      {
        configured: true,
        status: 'db_error',
        branches: branchIds.map(buildEmptySummary),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
