export interface FoodItem {
  id: string;
  name: string;
  category: string;
  initialLetter: string; // អក្សរដំបូង
  image: string; // Data URL or URL
  costPrice: number; // ថ្លៃដើម
  sellingPrice: number; // ថ្លៃលក់
  createdAt: number;
  available?: boolean;
}

export interface OrderItem {
  itemId: string;
  name: string;
  category: string;
  initialLetter: string;
  image: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  note?: string;
}

export interface SaleReceipt {
  id: string;
  invoiceNo: string;
  timestamp: number;
  tableNo: string;
  items: OrderItem[];
  subtotalAmount?: number; // សរុបមុនបញ្ចុះតម្លៃ
  discountType?: 'percent' | 'amount'; // ប្រភេទបញ្ចុះតម្លៃ
  discountValue?: number; // តម្លៃ % ឬ ៛ ដែលបញ្ចូល
  discountAmount?: number; // ចំនួនទឹកប្រាក់បញ្ចុះតម្លៃ (៛)
  totalAmount: number; // សរុបបុង (ក្រោយបញ្ចុះតម្លៃ)
  totalCost: number; // សរុបថ្លៃដើម
  totalProfit: number; // សរុបចំណេញ (ក្រោយបញ្ចុះតម្លៃ)
  cashReceived: number; // ប្រាក់ទទួលសរុបគិតជា ៛
  cashReceivedUsd?: number; // ប្រាក់ដុល្លារដែលទទួល ($)
  cashReceivedKhr?: number; // ប្រាក់រៀលដែលទទួល (៛)
  changeAmount: number; // ប្រាក់អាប់គិតជា ៛
  paymentMethod: 'cash' | 'khqr' | 'card';
  notes?: string;
}

export interface ExpenseItem {
  id: string;
  title: string;
  category: string;
  amount: number; // ចំណាយជា ៛
  expenseDate: string; // YYYY-MM-DD
  notes?: string;
  createdAt: number;
}

export type ViewMode = 'pos' | 'food' | 'reports';

export type ThemeMode = 'light' | 'classic' | 'dark' | 'aura';

export type CatalogLayout = 'grid' | 'list';

export interface FilterState {
  category: string;
  initialLetter: string;
  searchQuery: string;
}
