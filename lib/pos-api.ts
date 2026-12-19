import type { FoodItem, OrderItem, SaleReceipt } from './types';

export type CloudSyncStatus =
  | 'checking'
  | 'connected'
  | 'local'
  | 'schema_missing'
  | 'auth_error'
  | 'db_error';

export interface CloudPOSState {
  configured: boolean;
  status?: Exclude<CloudSyncStatus, 'checking'>;
  code?: string;
  tablesList?: string[];
  foodItems?: FoodItem[];
  ordersByTable?: Record<string, OrderItem[]>;
  salesReceipts?: SaleReceipt[];
  syncedAt?: number;
  error?: string;
}

export async function fetchCloudState(): Promise<CloudPOSState> {
  const res = await fetch('/api/pos/state', {
    method: 'GET',
    cache: 'no-store',
  });
  const data = (await res.json()) as CloudPOSState;
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load cloud state');
  }
  return data;
}

export async function cloudSaveFood(item: FoodItem): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/foods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudDeleteFood(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/pos/foods?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudReplaceFoods(items: FoodItem[]): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/foods', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudAddTable(name: string, sortOrder: number): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/tables', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, sortOrder }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudDeleteTable(name: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/pos/tables?name=${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudSaveTableOrder(
  tableName: string,
  items: OrderItem[]
): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tableName, items }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudTransferOrder(
  sourceTable: string,
  targetTable: string
): Promise<OrderItem[] | null> {
  try {
    const res = await fetch('/api/pos/orders/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceTable, targetTable }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; items?: OrderItem[] };
    return data.ok && Array.isArray(data.items) ? data.items : null;
  } catch {
    return null;
  }
}

export async function cloudSaveReceipt(receipt: SaleReceipt): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receipt }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface SyncPushResult {
  ok: boolean;
  syncedAt?: number;
  counts?: { tables: number; foods: number; orders: number; receipts: number };
  deleted?: { tables: number; foods: number; orders: number; receipts: number };
  error?: string;
}

export async function cloudPushSnapshot(
  payload: {
    tablesList: string[];
    foodItems: FoodItem[];
    ordersByTable: Record<string, OrderItem[]>;
    salesReceipts: SaleReceipt[];
  },
  mode: 'mirror' | 'merge' = 'mirror'
): Promise<SyncPushResult> {
  const res = await fetch('/api/pos/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, mode }),
  });
  const data = (await res.json().catch(() => ({}))) as SyncPushResult;
  if (!res.ok) {
    return { ok: false, error: data.error };
  }
  return {
    ok: Boolean(data.ok),
    syncedAt: data.syncedAt,
    counts: data.counts,
    deleted: data.deleted,
  };
}
