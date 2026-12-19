import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FoodItem, OrderItem, SaleReceipt } from './types';
import type { BranchId } from './auth-types';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function readSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  } catch {
    return null;
  }
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return readSupabaseConfig() !== null;
}

/**
 * Safely inspects the key prefix or JWT role claim (without ever logging/returning the key).
 * Returns 'anon' if a browser/publishable key was mistakenly placed in SUPABASE_SERVICE_ROLE_KEY.
 */
export function getSupabaseKeyRole(): 'service_role' | 'anon' | 'unknown' | 'missing' {
  const cfg = readSupabaseConfig();
  if (!cfg) return 'missing';
  const k = cfg.key;
  if (k.startsWith('sb_publishable_')) return 'anon';
  if (k.startsWith('sb_secret_')) return 'service_role';
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: unknown;
      };
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const cfg = readSupabaseConfig();
  if (!cfg) return null;
  const nextKey = `${cfg.url}|${cfg.key.slice(0, 8)}`;
  if (cachedClient && cachedConfigKey === nextKey) {
    return cachedClient;
  }
  cachedClient = createClient(cfg.url, cfg.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedConfigKey = nextKey;
  return cachedClient;
}

// =====================================================================
// Row <-> Domain Mappers (branch_id scoped)
// =====================================================================
export interface DbFoodRow {
  branch_id?: string;
  id: string;
  name: string;
  category: string;
  initial_letter: string;
  image: string;
  cost_price: number | string;
  selling_price: number | string;
  available: boolean;
  created_at: number | string;
}

export interface DbReceiptRow {
  branch_id?: string;
  id: string;
  invoice_no: string;
  timestamp: number | string;
  table_no: string;
  items: OrderItem[];
  total_amount: number | string;
  total_cost: number | string;
  total_profit: number | string;
  cash_received: number | string;
  change_amount: number | string;
  payment_method: 'cash' | 'khqr' | 'card';
  notes?: string | null;
}

export function mapDbFoodToDomain(row: DbFoodRow): FoodItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    initialLetter: row.initial_letter || row.name.charAt(0),
    image: row.image || '',
    costPrice: Number(row.cost_price) || 0,
    sellingPrice: Number(row.selling_price) || 0,
    createdAt: Number(row.created_at) || Date.now(),
    available: typeof row.available === 'boolean' ? row.available : true,
  };
}

export function mapDomainFoodToDb(item: FoodItem, branchId: BranchId) {
  return {
    branch_id: branchId,
    id: item.id,
    name: item.name,
    category: item.category,
    initial_letter: item.initialLetter,
    image: item.image || '',
    cost_price: item.costPrice,
    selling_price: item.sellingPrice,
    available: item.available ?? true,
    created_at: item.createdAt,
    updated_at: new Date().toISOString(),
  };
}

export function mapDbReceiptToDomain(row: DbReceiptRow): SaleReceipt {
  return {
    id: row.id,
    invoiceNo: row.invoice_no,
    timestamp: Number(row.timestamp) || Date.now(),
    tableNo: row.table_no,
    items: Array.isArray(row.items) ? row.items : [],
    totalAmount: Number(row.total_amount) || 0,
    totalCost: Number(row.total_cost) || 0,
    totalProfit: Number(row.total_profit) || 0,
    cashReceived: Number(row.cash_received) || 0,
    changeAmount: Number(row.change_amount) || 0,
    paymentMethod:
      row.payment_method === 'khqr' || row.payment_method === 'card'
        ? row.payment_method
        : 'cash',
    ...(row.notes ? { notes: row.notes } : {}),
  };
}

export function mapDomainReceiptToDb(receipt: SaleReceipt, branchId: BranchId) {
  return {
    branch_id: branchId,
    id: receipt.id,
    invoice_no: receipt.invoiceNo,
    timestamp: receipt.timestamp,
    table_no: receipt.tableNo,
    items: receipt.items,
    total_amount: receipt.totalAmount,
    total_cost: receipt.totalCost,
    total_profit: receipt.totalProfit,
    cash_received: receipt.cashReceived,
    change_amount: receipt.changeAmount,
    payment_method: receipt.paymentMethod,
    notes: receipt.notes || null,
  };
}
