import type { FoodItem, OrderItem, SaleReceipt } from './types';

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

  // Recompute authoritative totals from validated items
  const totalAmount = items.reduce((sum, it) => sum + it.sellingPrice * it.quantity, 0);
  const totalCost = items.reduce((sum, it) => sum + it.costPrice * it.quantity, 0);
  const totalProfit = totalAmount - totalCost;
  const cashReceived = sanitizeNumber(obj.cashReceived, 0, MAX_MONEY);
  const changeAmount = Math.max(0, cashReceived - totalAmount);
  const methodRaw = obj.paymentMethod;
  const paymentMethod: 'cash' | 'khqr' | 'card' =
    methodRaw === 'khqr' || methodRaw === 'card' ? methodRaw : 'cash';
  const notes = sanitizeString(obj.notes, MAX_TEXT_MEDIUM);
  const timestamp = Math.round(sanitizeNumber(obj.timestamp, 0, 9_999_999_999_999)) || Date.now();

  return {
    id,
    invoiceNo,
    timestamp,
    tableNo,
    items,
    totalAmount,
    totalCost,
    totalProfit,
    cashReceived,
    changeAmount,
    paymentMethod,
    ...(notes ? { notes } : {}),
  };
}
