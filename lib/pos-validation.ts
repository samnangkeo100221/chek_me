import type { ExpenseItem, FoodItem, OrderItem, SaleReceipt } from './types';
import { KHR_PER_USD, getLocalDateKey } from './data';

const MAX_TEXT_SHORT = 120;
const MAX_TEXT_MEDIUM = 500;
const MAX_IMAGE_LEN = 2_000_000; // ~1.5 MB base64/data URL max
const MAX_ITEMS_PER_ORDER = 300;
const MAX_MONEY = 1_000_000_000;

export function sanitizeString(value: unknown, maxLen = MAX_TEXT_SHORT): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeNumber(value: unknown, min = 0, max = MAX_MONEY): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(Math.max(n, min), max);
}

export function sanitizeDateKey(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  return getLocalDateKey();
}

export function sanitizeImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_LEN) return '';
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return '';
}

export function sanitizeTableName(value: unknown): string | null {
  const clean = sanitizeString(value, 60);
  if (!clean) return null;
  return clean;
}

export function sanitizeFoodItem(raw: unknown): FoodItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeString(obj.id, 100);
  const name = sanitizeString(obj.name, MAX_TEXT_SHORT);
  if (!id || !name) return null;

  const category = sanitizeString(obj.category, 80) || 'ផ្សេងៗ';
  const initialLetter = sanitizeString(obj.initialLetter, 8) || name.charAt(0);
  const costPrice = sanitizeNumber(obj.costPrice, 0, MAX_MONEY);
  const sellingPrice = sanitizeNumber(obj.sellingPrice, 0, MAX_MONEY);
  const createdAt = Math.round(sanitizeNumber(obj.createdAt, 0, 9_999_999_999_999)) || Date.now();
  const available = typeof obj.available === 'boolean' ? obj.available : true;

  return {
    id,
    name,
    category,
    initialLetter,
    image: sanitizeImageUrl(obj.image),
    costPrice,
    sellingPrice,
    createdAt,
    available,
  };
}

export function sanitizeOrderItem(raw: unknown): OrderItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const itemId = sanitizeString(obj.itemId, 100);
  const name = sanitizeString(obj.name, MAX_TEXT_SHORT);
  if (!itemId || !name) return null;

  const quantity = Math.round(sanitizeNumber(obj.quantity, 1, 9999));
  const note = sanitizeString(obj.note, MAX_TEXT_MEDIUM);

  return {
    itemId,
    name,
    category: sanitizeString(obj.category, 80) || 'ផ្សេងៗ',
    initialLetter: sanitizeString(obj.initialLetter, 8) || name.charAt(0),
    image: sanitizeImageUrl(obj.image),
    costPrice: sanitizeNumber(obj.costPrice, 0, MAX_MONEY),
    sellingPrice: sanitizeNumber(obj.sellingPrice, 0, MAX_MONEY),
    quantity,
    ...(note ? { note } : {}),
  };
}

export function sanitizeOrderItems(raw: unknown): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  const out: OrderItem[] = [];
  for (let i = 0; i < Math.min(raw.length, MAX_ITEMS_PER_ORDER); i++) {
    const clean = sanitizeOrderItem(raw[i]);
    if (clean) out.push(clean);
  }
  return out;
}

export function sanitizeReceipt(raw: unknown): SaleReceipt | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeString(obj.id, 100);
  const invoiceNo = sanitizeString(obj.invoiceNo, 100);
  const tableNo = sanitizeString(obj.tableNo, 60);
  const items = sanitizeOrderItems(obj.items);
  if (!id || !invoiceNo || !tableNo || items.length === 0) return null;

  // Recompute authoritative totals & discounts from validated items
  const subtotalAmount = items.reduce((sum, it) => sum + it.sellingPrice * it.quantity, 0);
  const totalCost = items.reduce((sum, it) => sum + it.costPrice * it.quantity, 0);

  const rawDiscountType = obj.discountType;
  const discountType: 'percent' | 'amount' | undefined =
    rawDiscountType === 'percent' || rawDiscountType === 'amount' ? rawDiscountType : undefined;

  let discountValue = 0;
  let discountAmount = 0;
  if (discountType === 'percent') {
    discountValue = sanitizeNumber(obj.discountValue, 0, 100);
    discountAmount = Math.round((subtotalAmount * discountValue) / 100);
  } else if (discountType === 'amount') {
    discountValue = sanitizeNumber(obj.discountValue, 0, subtotalAmount);
    discountAmount = Math.round(discountValue);
  } else if (obj.discountAmount !== undefined) {
    discountAmount = Math.round(sanitizeNumber(obj.discountAmount, 0, subtotalAmount));
    discountValue = discountAmount;
  }

  discountAmount = Math.min(Math.max(0, discountAmount), subtotalAmount);
  const totalAmount = Math.max(0, subtotalAmount - discountAmount);
  const totalProfit = totalAmount - totalCost;

  const hasDualCash =
    obj.cashReceivedUsd !== undefined || obj.cashReceivedKhr !== undefined;
  const cashReceivedUsd = sanitizeNumber(obj.cashReceivedUsd, 0, MAX_MONEY / KHR_PER_USD);
  const cashReceivedKhr = Math.round(sanitizeNumber(obj.cashReceivedKhr, 0, MAX_MONEY));

  const rawCashReceived = hasDualCash
    ? Math.round(cashReceivedUsd * KHR_PER_USD + cashReceivedKhr)
    : sanitizeNumber(obj.cashReceived, 0, MAX_MONEY);

  const methodRaw = obj.paymentMethod;
  const paymentMethod: 'cash' | 'khqr' | 'card' =
    methodRaw === 'khqr' || methodRaw === 'card' ? methodRaw : 'cash';

  const cashReceived =
    paymentMethod === 'cash' ? Math.max(rawCashReceived, totalAmount) : totalAmount;
  const changeAmount = paymentMethod === 'cash' ? Math.max(0, cashReceived - totalAmount) : 0;

  const notes = sanitizeString(obj.notes, MAX_TEXT_MEDIUM);
  const timestamp = Math.round(sanitizeNumber(obj.timestamp, 0, 9_999_999_999_999)) || Date.now();

  return {
    id,
    invoiceNo,
    timestamp,
    tableNo,
    items,
    subtotalAmount,
    ...(discountAmount > 0 && discountType
      ? { discountType, discountValue, discountAmount }
      : { discountAmount: 0 }),
    totalAmount,
    totalCost,
    totalProfit,
    cashReceived,
    ...(paymentMethod === 'cash' && (cashReceivedUsd > 0 || cashReceivedKhr > 0)
      ? { cashReceivedUsd, cashReceivedKhr }
      : {}),
    changeAmount,
    paymentMethod,
    ...(notes ? { notes } : {}),
  };
}

export function sanitizeExpense(raw: unknown): ExpenseItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeString(obj.id, 100);
  const title = sanitizeString(obj.title, MAX_TEXT_SHORT);
  const amount = Math.round(sanitizeNumber(obj.amount, 0, MAX_MONEY));
  if (!id || !title || amount <= 0) return null;

  const category = sanitizeString(obj.category, 80) || 'ផ្សេងៗ';
  const expenseDate = sanitizeDateKey(obj.expenseDate);
  const notes = sanitizeString(obj.notes, MAX_TEXT_MEDIUM);
  const createdAt = Math.round(sanitizeNumber(obj.createdAt, 0, 9_999_999_999_999)) || Date.now();

  return {
    id,
    title,
    category,
    amount,
    expenseDate,
    ...(notes ? { notes } : {}),
    createdAt,
  };
}
