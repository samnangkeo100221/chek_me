import { FoodItem, SaleReceipt } from './types';

export const STORE_NAME = 'អាហារដ្ឋាន ចឹកមី';

export const DEFAULT_TABLES: string[] = [];

export const DEFAULT_CATEGORIES = [
  'ទាំងអស់',
  'បាយ និង ឆា',
  'ស៊ុប និង សម្ល',
  'គុយទាវ និង មី',
  'ភេសជ្ជៈ',
  'បង្អែម',
];

export const EXPENSE_CATEGORIES = [
  'គ្រឿងផ្សំ / បន្លែសាច់',
  'ទឹកកក / ភេសជ្ជៈ',
  'ហ្គាស / ភ្លើង / ទឹក',
  'ប្រាក់ខែបុគ្គលិក',
  'ជួលតូប / កន្លែង',
  'ផ្សេងៗ',
];

// Helper to extract first Khmer / alphanumeric consonant
export function extractInitialLetter(text: string): string {
  if (!text) return '';
  const trimmed = text.trim();
  // Return first character
  return trimmed.charAt(0);
}

// Exchange rate default: 4,100 KHR = 1 USD
export const KHR_PER_USD = 4100;

export function formatKHR(amount: number): string {
  return Math.round(amount).toLocaleString('en-US') + ' ៛';
}

export function formatUSD(amount: number): string {
  const usd = amount / KHR_PER_USD;
  return '$' + usd.toFixed(2);
}

export function getLocalDateKey(input: number | Date = Date.now()): string {
  const d = typeof input === 'number' ? new Date(input) : input;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Generate inline SVG food illustrations for reliable, offline-ready high-fidelity visuals
export function createFoodPlaceholderSvg(name: string, category: string, color: string): string {
  const emoji =
    category.includes('បាយ') || category.includes('ឆា')
      ? '🍚'
      : category.includes('ស៊ុប') || category.includes('សម្ល')
      ? '🍲'
      : category.includes('គុយទាវ') || category.includes('មី')
      ? '🍜'
      : category.includes('ភេសជ្ជៈ')
      ? '🥤'
      : category.includes('បង្អែម')
      ? '🍧'
      : '🍽️';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${color}" stop-opacity="0.9" />
        <stop offset="100%" stop-color="#18181b" stop-opacity="1" />
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="40%" r="50%">
        <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.3" />
        <stop offset="100%" stop-color="#fbbf24" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <circle cx="200" cy="130" r="100" fill="url(#glow)"/>
    <circle cx="200" cy="130" r="65" fill="#27272a" stroke="#fbbf24" stroke-width="2" stroke-opacity="0.4"/>
    <text x="200" y="145" font-size="52" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
    <rect x="30" y="225" width="340" height="48" rx="10" fill="#09090b" fill-opacity="0.75" stroke="#3f3f46" stroke-width="1"/>
    <text x="200" y="255" font-family="sans-serif" font-size="16" font-weight="600" fill="#f4f4f5" text-anchor="middle">${name}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const INITIAL_FOOD_ITEMS: FoodItem[] = [];

export const INITIAL_SALES_RECEIPTS: SaleReceipt[] = [];
