import type { ExpenseItem, FoodItem, OrderItem, SaleReceipt } from './types';
import type {
  AccountId,
  AuthSession,
  AuthStatusResponse,
  BranchId,
  BranchSummary,
  PublicAccount,
} from './auth-types';

export type CloudSyncStatus =
  | 'checking'
  | 'connected'
  | 'local'
  | 'schema_missing'
  | 'auth_error'
  | 'db_error';

export interface CloudPOSState {
  configured: boolean;
  branchId?: BranchId;
  status?: Exclude<CloudSyncStatus, 'checking'>;
  code?: string;
  tablesList?: string[];
  foodItems?: FoodItem[];
  ordersByTable?: Record<string, OrderItem[]>;
  salesReceipts?: SaleReceipt[];
  expenses?: ExpenseItem[];
  syncedAt?: number;
  error?: string;
}

export interface OwnerOverviewResponse {
  configured: boolean;
  status: Exclude<CloudSyncStatus, 'checking'>;
  branches: BranchSummary[];
  syncedAt?: number;
}

export interface SyncPushResult {
  ok: boolean;
  branchId?: BranchId;
  syncedAt?: number;
  counts?: { tables: number; foods: number; orders: number; receipts: number; expenses?: number };
  deleted?: { tables: number; foods: number; orders: number; receipts: number; expenses?: number };
  error?: string;
}

// =====================================================================
// In-memory Bearer token helper (never stored in localStorage!)
// =====================================================================
let activeBearerToken: string | null = null;

export function setClientAuthToken(token: string | null) {
  activeBearerToken = token;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...(extra || {}),
    ...(activeBearerToken ? { Authorization: `Bearer ${activeBearerToken}` } : {}),
  };
}

// =====================================================================
// Authentication APIs
// =====================================================================
export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status', { method: 'GET', cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Failed to check auth status');
  }
  return (await res.json()) as AuthStatusResponse;
}

export async function loginOwnerWithGoogle(
  idToken: string
): Promise<{ session?: AuthSession; error?: string }> {
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AuthSession> & { error?: string };
  if (!res.ok || !data.token || !data.account) {
    return { error: data.error || 'មិនអាចចូលដោយ Google (Gmail) បានទេ។' };
  }
  setClientAuthToken(data.token);
  return {
    session: {
      token: data.token,
      account: data.account,
      accounts: data.accounts || [data.account],
      persistence: data.persistence || 'memory',
      expiresAt: data.expiresAt || Date.now() + 86400000,
    },
  };
}

export async function loginOwnerWithPassword(
  email: string,
  password: string
): Promise<{ session?: AuthSession; error?: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginType: 'owner', email, password }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AuthSession> & {
    error?: string;
  };
  if (!res.ok || !data.token || !data.account) {
    return {
      error: data.error || 'Gmail ឬលេខសម្ងាត់ម្ចាស់ហាងមិនត្រឹមត្រូវ។',
    };
  }
  setClientAuthToken(data.token);
  return {
    session: {
      token: data.token,
      account: data.account,
      accounts: data.accounts || [data.account],
      persistence: data.persistence || 'memory',
      expiresAt: data.expiresAt || Date.now() + 86400000,
    },
  };
}

export async function loginWithBranch(
  branchId: BranchId,
  password: string
): Promise<{ session?: AuthSession; error?: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ branchId, password }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AuthSession> & {
    error?: string;
  };
  if (!res.ok || !data.token || !data.account) {
    return {
      error: data.error || 'លេខសម្ងាត់មិនត្រឹមត្រូវ។',
    };
  }
  setClientAuthToken(data.token);
  return {
    session: {
      token: data.token,
      account: data.account,
      accounts: data.accounts || [data.account],
      persistence: data.persistence || 'memory',
      expiresAt: data.expiresAt || Date.now() + 86400000,
    },
  };
}

export async function loginWithCredentials(
  username: string,
  password: string
): Promise<{ session?: AuthSession; error?: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AuthSession> & {
    error?: string;
  };
  if (!res.ok || !data.token || !data.account) {
    return {
      error: data.error || 'ឈ្មោះគណនី ឬលេខសម្ងាត់មិនត្រឹមត្រូវ។',
    };
  }
  setClientAuthToken(data.token);
  return {
    session: {
      token: data.token,
      account: data.account,
      accounts: data.accounts || [data.account],
      persistence: data.persistence || 'memory',
      expiresAt: data.expiresAt || Date.now() + 86400000,
    },
  };
}

export async function updateAccountCredentials(payload: {
  targetId: AccountId;
  displayName?: string;
  email?: string;
  username?: string;
  newPassword?: string;
  currentPassword?: string;
}): Promise<{
  ok: boolean;
  account?: PublicAccount;
  accounts?: PublicAccount[];
  token?: string;
  expiresAt?: number;
  error?: string;
}> {
  const res = await fetch('/api/auth/accounts', {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    account?: PublicAccount;
    accounts?: PublicAccount[];
    token?: string;
    expiresAt?: number;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || 'មិនអាចកែប្រែគណនីបានទេ។' };
  }
  if (data.token) {
    setClientAuthToken(data.token);
  }
  return {
    ok: true,
    account: data.account,
    accounts: data.accounts,
    token: data.token,
    expiresAt: data.expiresAt,
  };
}

// =====================================================================
// Branch-Scoped POS Cloud APIs
// =====================================================================
export async function fetchOwnerOverview(): Promise<OwnerOverviewResponse> {
  const res = await fetch('/api/pos/overview', {
    method: 'GET',
    cache: 'no-store',
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new Error('Failed to load owner overview');
  }
  return (await res.json()) as OwnerOverviewResponse;
}

export async function fetchCloudState(branchId: BranchId): Promise<CloudPOSState> {
  const res = await fetch(`/api/pos/state?branch=${encodeURIComponent(branchId)}`, {
    method: 'GET',
    cache: 'no-store',
    headers: authHeaders(),
  });
  const data = (await res.json()) as CloudPOSState;
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load cloud state');
  }
  return data;
}

export async function cloudSaveFood(branchId: BranchId, item: FoodItem): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/foods', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ branchId, item }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudDeleteFood(branchId: BranchId, id: string): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/pos/foods?branch=${encodeURIComponent(branchId)}&id=${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: authHeaders(),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudAddTable(
  branchId: BranchId,
  name: string,
  sortOrder: number
): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/tables', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ branchId, name, sortOrder }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudDeleteTable(branchId: BranchId, name: string): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/pos/tables?branch=${encodeURIComponent(branchId)}&name=${encodeURIComponent(name)}`,
      {
        method: 'DELETE',
        headers: authHeaders(),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudSaveTableOrder(
  branchId: BranchId,
  tableName: string,
  items: OrderItem[]
): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/orders', {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ branchId, tableName, items }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudTransferOrder(
  branchId: BranchId,
  sourceTable: string,
  targetTable: string
): Promise<OrderItem[] | null> {
  try {
    const res = await fetch('/api/pos/orders/transfer', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ branchId, sourceTable, targetTable }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; items?: OrderItem[] };
    return data.ok && Array.isArray(data.items) ? data.items : null;
  } catch {
    return null;
  }
}

export async function cloudSaveReceipt(branchId: BranchId, receipt: SaleReceipt): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/receipts', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ branchId, receipt }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudSaveExpense(branchId: BranchId, expense: ExpenseItem): Promise<boolean> {
  try {
    const res = await fetch('/api/pos/expenses', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ branchId, expense }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudDeleteExpense(branchId: BranchId, id: string): Promise<boolean> {
  try {
    const res = await fetch(
      `/api/pos/expenses?branch=${encodeURIComponent(branchId)}&id=${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: authHeaders(),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function cloudPushSnapshot(
  branchId: BranchId,
  payload: {
    tablesList: string[];
    foodItems: FoodItem[];
    ordersByTable: Record<string, OrderItem[]>;
    salesReceipts: SaleReceipt[];
    expenses?: ExpenseItem[];
  },
  mode: 'mirror' | 'merge' = 'mirror'
): Promise<SyncPushResult> {
  const res = await fetch('/api/pos/sync', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ branchId, ...payload, mode }),
  });
  const data = (await res.json().catch(() => ({}))) as SyncPushResult;
  if (!res.ok) {
    return { ok: false, error: data.error };
  }
  return {
    ok: Boolean(data.ok),
    branchId: data.branchId,
    syncedAt: data.syncedAt,
    counts: data.counts,
    deleted: data.deleted,
  };
}
