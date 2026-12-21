import { NextRequest, NextResponse } from 'next/server';
import {
  getSupabaseServerClient,
  isMissingTableError,
  mapDomainExpenseToDb,
} from '@/lib/supabase-server';
import { requireRequestAuth, resolveAuthorizedBranch } from '@/lib/auth-server';
import { sanitizeExpense, sanitizeString } from '@/lib/pos-validation';

export const dynamic = 'force-dynamic';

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
    const expense = sanitizeExpense(body?.expense ?? body);
    if (!expense) {
      return NextResponse.json({ error: 'Invalid expense payload.' }, { status: 400 });
    }

    const { error } = await supabase
      .from('pos_expenses')
      .upsert(mapDomainExpenseToDb(expense, branchId), { onConflict: 'branch_id,id' });

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'pos_expenses table missing. Run updated SQL schema.', schemaMissing: true },
          { status: 503 }
        );
      }
      console.error('Supabase POST /expenses error:', error.message);
      return NextResponse.json({ error: 'Failed to save expense.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, expense, branchId });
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
    return NextResponse.json(
      { configured: false, error: 'Supabase not configured.' },
      { status: 503 }
    );
  }
  const { searchParams } = new URL(req.url);
  const branchId = resolveAuthorizedBranch(auth, searchParams.get('branch'));
  const id = sanitizeString(searchParams.get('id'), 100);
  if (!branchId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (!id) {
    return NextResponse.json({ error: 'Missing expense id.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('pos_expenses')
    .delete()
    .eq('branch_id', branchId)
    .eq('id', id);

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json(
        { error: 'pos_expenses table missing. Run updated SQL schema.', schemaMissing: true },
        { status: 503 }
      );
    }
    console.error('Supabase DELETE /expenses error:', error.message);
    return NextResponse.json({ error: 'Failed to delete expense.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id, branchId });
}
