import type { BranchId } from './auth-types';
import type { ExpenseItem, FoodItem, OrderItem, SaleReceipt } from './types';

export type OfflineQueueOp =
  | { id: string; key: string; createdAt: number; type: 'add-table'; name: string; sortOrder: number }
  | { id: string; key: string; createdAt: number; type: 'delete-table'; name: string }
  | { id: string; key: string; createdAt: number; type: 'save-food'; item: FoodItem }
  | { id: string; key: string; createdAt: number; type: 'delete-food'; foodId: string }
  | { id: string; key: string; createdAt: number; type: 'save-order'; tableName: string; items: OrderItem[] }
  | { id: string; key: string; createdAt: number; type: 'transfer-order'; sourceTable: string; targetTable: string }
  | { id: string; key: string; createdAt: number; type: 'save-receipt'; receipt: SaleReceipt }
  | { id: string; key: string; createdAt: number; type: 'save-expense'; expense: ExpenseItem }
  | { id: string; key: string; createdAt: number; type: 'delete-expense'; expenseId: string };

type QueueOpInput =
  | { type: 'add-table'; name: string; sortOrder: number }
  | { type: 'delete-table'; name: string }
  | { type: 'save-food'; item: FoodItem }
  | { type: 'delete-food'; foodId: string }
  | { type: 'save-order'; tableName: string; items: OrderItem[] }
  | { type: 'transfer-order'; sourceTable: string; targetTable: string }
  | { type: 'save-receipt'; receipt: SaleReceipt }
  | { type: 'save-expense'; expense: ExpenseItem }
  | { type: 'delete-expense'; expenseId: string };

export interface OfflineFlushHandlers {
  addTable: (branchId: BranchId, name: string, sortOrder: number) => Promise<boolean>;
  deleteTable: (branchId: BranchId, name: string) => Promise<boolean>;
  saveFood: (branchId: BranchId, item: FoodItem) => Promise<boolean>;
  deleteFood: (branchId: BranchId, foodId: string) => Promise<boolean>;
  saveOrder: (branchId: BranchId, tableName: string, items: OrderItem[]) => Promise<boolean>;
  transferOrder: (branchId: BranchId, sourceTable: string, targetTable: string) => Promise<boolean>;
  saveReceipt: (branchId: BranchId, receipt: SaleReceipt) => Promise<boolean>;
  saveExpense: (branchId: BranchId, expense: ExpenseItem) => Promise<boolean>;
  deleteExpense: (branchId: BranchId, expenseId: string) => Promise<boolean>;
}

const MAX_QUEUE_LEN = 300;
const flushingBranches = new Set<BranchId>();

function queueStorageKey(branchId: BranchId): string {
  return `chak_mey_pos_${branchId}_sync_queue_v1`;
}

function opCoalesceKey(op: QueueOpInput): string {
  switch (op.type) {
    case 'add-table':
    case 'delete-table':
      return `table:${op.name}`;
    case 'save-food':
      return `food:${op.item.id}`;
    case 'delete-food':
      return `food:${op.foodId}`;
    case 'save-order':
      return `order:${op.tableName}`;
    case 'transfer-order':
      return `transfer:${op.sourceTable}:${op.targetTable}:${Date.now()}`;
    case 'save-receipt':
      return `receipt:${op.receipt.id}`;
    case 'save-expense':
      return `expense:${op.expense.id}`;
    case 'delete-expense':
      return `expense:${op.expenseId}`;
  }
}

export function getOfflineQueue(branchId: BranchId): OfflineQueueOp[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(queueStorageKey(branchId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueOp[]) : [];
  } catch {
    return [];
  }
}

export function getOfflineQueueCount(branchId: BranchId): number {
  return getOfflineQueue(branchId).length;
}

function saveOfflineQueue(branchId: BranchId, ops: OfflineQueueOp[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = ops.slice(-MAX_QUEUE_LEN);
    window.localStorage.setItem(queueStorageKey(branchId), JSON.stringify(trimmed));
  } catch {}
}

export function enqueueOfflineOp(branchId: BranchId, input: QueueOpInput): number {
  const existing = getOfflineQueue(branchId);
  const key = opCoalesceKey(input);
  const now = Date.now();
  const nextOp = {
    ...input,
    id: `q-${now}-${Math.random().toString(36).slice(2, 7)}`,
    key,
    createdAt: now,
  } as OfflineQueueOp;

  // Coalesce latest update for the same entity (preserve receipts/transfers in order)
  const filtered =
    input.type === 'save-receipt' || input.type === 'transfer-order'
      ? existing.filter((op) => op.key !== key)
      : existing.filter((op) => op.key !== key);

  const next = [...filtered, nextOp];
  saveOfflineQueue(branchId, next);
  return next.length;
}

export function clearOfflineQueue(branchId: BranchId): void {
  saveOfflineQueue(branchId, []);
}

export async function flushOfflineQueue(
  branchId: BranchId,
  handlers: OfflineFlushHandlers
): Promise<{ synced: number; remaining: number; skipped: boolean }> {
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { synced: 0, remaining: getOfflineQueueCount(branchId), skipped: true };
  }
  if (flushingBranches.has(branchId)) {
    return { synced: 0, remaining: getOfflineQueueCount(branchId), skipped: true };
  }

  const queue = getOfflineQueue(branchId);
  if (queue.length === 0) {
    return { synced: 0, remaining: 0, skipped: false };
  }

  flushingBranches.add(branchId);
  let synced = 0;
  const succeededIds = new Set<string>();

  try {
    for (const op of queue) {
      let ok = false;
      try {
        switch (op.type) {
          case 'add-table':
            ok = await handlers.addTable(branchId, op.name, op.sortOrder);
            break;
          case 'delete-table':
            ok = await handlers.deleteTable(branchId, op.name);
            break;
          case 'save-food':
            ok = await handlers.saveFood(branchId, op.item);
            break;
          case 'delete-food':
            ok = await handlers.deleteFood(branchId, op.foodId);
            break;
          case 'save-order':
            ok = await handlers.saveOrder(branchId, op.tableName, op.items);
            break;
          case 'transfer-order':
            ok = await handlers.transferOrder(branchId, op.sourceTable, op.targetTable);
            break;
          case 'save-receipt':
            ok = await handlers.saveReceipt(branchId, op.receipt);
            break;
          case 'save-expense':
            ok = await handlers.saveExpense(branchId, op.expense);
            break;
          case 'delete-expense':
            ok = await handlers.deleteExpense(branchId, op.expenseId);
            break;
        }
      } catch {
        ok = false;
      }

      if (ok) {
        succeededIds.add(op.id);
        synced += 1;
      } else {
        // Stop on first failure to preserve ordering and avoid hammering an offline server
        break;
      }
    }

    // Re-read queue in case new ops arrived while flushing
    const latest = getOfflineQueue(branchId);
    const remainingOps = latest.filter((op) => !succeededIds.has(op.id));
    saveOfflineQueue(branchId, remainingOps);
    return { synced, remaining: remainingOps.length, skipped: false };
  } finally {
    flushingBranches.delete(branchId);
  }
}
