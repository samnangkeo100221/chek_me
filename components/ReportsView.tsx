'use client';

import React, { useState, useMemo } from 'react';
import { ExpenseItem, SaleReceipt, ThemeMode } from '@/lib/types';
import { THEME_MAP } from '@/lib/theme';
import { EXPENSE_CATEGORIES, formatKHR, formatUSD, getLocalDateKey } from '@/lib/data';
import ReceiptModal from './ReceiptModal';
import ConfirmDialog from './ConfirmDialog';
import {
  TrendingUp,
  Receipt,
  DollarSign,
  Eye,
  PieChart as PieIcon,
  BarChart3,
  Percent,
  Search,
  Download,
  Wallet,
  Plus,
  Trash2,
  CreditCard,
  QrCode,
  Calendar,
} from 'lucide-react';

interface ReportsViewProps {
  salesReceipts: SaleReceipt[];
  expenses?: ExpenseItem[];
  onAddExpense?: (expense: ExpenseItem) => void;
  onDeleteExpense?: (id: string) => void;
  branchLabel?: string;
  themeMode: ThemeMode;
}

type DateRange = 'today' | 'yesterday' | 'week' | 'month' | 'custom' | 'all';

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function ReportsView({
  salesReceipts,
  expenses = [],
  onAddExpense,
  onDeleteExpense,
  branchLabel = 'chak-mey',
  themeMode,
}: ReportsViewProps) {
  const chartPalette = THEME_MAP[themeMode]?.chart || THEME_MAP.dark.chart;
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const [selectedRange, setSelectedRange] = useState<DateRange>('all');
  const [customFrom, setCustomFrom] = useState<string>(todayKey);
  const [customTo, setCustomTo] = useState<string>(todayKey);
  const [receiptSearch, setReceiptSearch] = useState<string>('');
  const [activeReceipt, setActiveReceipt] = useState<SaleReceipt | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  // Daily expense form state
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayKey);
  const [expNotes, setExpNotes] = useState('');
  const [expenseToDelete, setExpenseToDelete] = useState<ExpenseItem | null>(null);

  // Date bounds calculation (local timezone)
  const dateBounds = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const startOfWeek = startOfToday - 86400000 * 6;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let minTs: number | null = null;
    let maxTs: number | null = null;
    let minKey: string | null = null;
    let maxKey: string | null = null;

    if (selectedRange === 'today') {
      minTs = startOfToday;
      minKey = getLocalDateKey(startOfToday);
      maxKey = minKey;
    } else if (selectedRange === 'yesterday') {
      minTs = startOfYesterday;
      maxTs = startOfToday - 1;
      minKey = getLocalDateKey(startOfYesterday);
      maxKey = minKey;
    } else if (selectedRange === 'week') {
      minTs = startOfWeek;
      minKey = getLocalDateKey(startOfWeek);
      maxKey = getLocalDateKey(startOfToday);
    } else if (selectedRange === 'month') {
      minTs = startOfMonth;
      minKey = getLocalDateKey(startOfMonth);
      maxKey = getLocalDateKey(startOfToday);
    } else if (selectedRange === 'custom') {
      const fromKey = customFrom && customTo && customFrom > customTo ? customTo : customFrom;
      const toKey = customFrom && customTo && customFrom > customTo ? customFrom : customTo;
      if (fromKey) {
        const [y, m, d] = fromKey.split('-').map(Number);
        minTs = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0).getTime();
        minKey = fromKey;
      }
      if (toKey) {
        const [y, m, d] = toKey.split('-').map(Number);
        maxTs = new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999).getTime();
        maxKey = toKey;
      }
    }

    return { minTs, maxTs, minKey, maxKey };
  }, [selectedRange, customFrom, customTo]);

  // Filter receipts by date range
  const dateFilteredReceipts = useMemo(() => {
    return salesReceipts.filter((rec) => {
      if (dateBounds.minTs !== null && rec.timestamp < dateBounds.minTs) return false;
      if (dateBounds.maxTs !== null && rec.timestamp > dateBounds.maxTs) return false;
      return true;
    });
  }, [salesReceipts, dateBounds]);

  // Filter receipts by search query (invoiceNo, tableNo, dish name, notes)
  const filteredReceipts = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    if (!q) return dateFilteredReceipts;
    return dateFilteredReceipts.filter((rec) => {
      if (rec.invoiceNo.toLowerCase().includes(q)) return true;
      if ((rec.tableNo || '').toLowerCase().includes(q)) return true;
      if ((rec.notes || '').toLowerCase().includes(q)) return true;
      if (rec.items.some((it) => it.name.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [dateFilteredReceipts, receiptSearch]);

  // Filter expenses by active date range
  const filteredExpenses = useMemo(() => {
    return expenses.filter((ex) => {
      if (dateBounds.minKey && ex.expenseDate < dateBounds.minKey) return false;
      if (dateBounds.maxKey && ex.expenseDate > dateBounds.maxKey) return false;
      return true;
    });
  }, [expenses, dateBounds]);

  // Aggregate Key Statistics (including expenses -> True Net Profit)
  const stats = useMemo(() => {
    let totalRevenue = 0;
    let totalCost = 0;
    let totalDiscount = 0;
    let grossProfit = 0;
    let totalItemsSold = 0;

    dateFilteredReceipts.forEach((rec) => {
      totalRevenue += rec.totalAmount;
      totalCost += rec.totalCost;
      totalDiscount += rec.discountAmount || 0;
      grossProfit += rec.totalProfit;
      rec.items.forEach((item) => {
        totalItemsSold += item.quantity;
      });
    });

    const totalExpenses = filteredExpenses.reduce((sum, ex) => sum + ex.amount, 0);
    const trueNetProfit = grossProfit - totalExpenses;

    const profitMargin =
      totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : '0';
    const netMargin =
      totalRevenue > 0 ? ((trueNetProfit / totalRevenue) * 100).toFixed(1) : '0';
    const averageOrderValue =
      dateFilteredReceipts.length > 0 ? Math.round(totalRevenue / dateFilteredReceipts.length) : 0;

    return {
      totalRevenue,
      totalCost,
      totalDiscount,
      grossProfit,
      totalExpenses,
      trueNetProfit,
      totalItemsSold,
      profitMargin,
      netMargin,
      averageOrderValue,
      orderCount: dateFilteredReceipts.length,
    };
  }, [dateFilteredReceipts, filteredExpenses]);

  // Payment Method Breakdown (Cash, KHQR, Card)
  const paymentBreakdown = useMemo(() => {
    const map: Record<'cash' | 'khqr' | 'card', { count: number; revenue: number }> = {
      cash: { count: 0, revenue: 0 },
      khqr: { count: 0, revenue: 0 },
      card: { count: 0, revenue: 0 },
    };
    dateFilteredReceipts.forEach((rec) => {
      const m = rec.paymentMethod === 'khqr' || rec.paymentMethod === 'card' ? rec.paymentMethod : 'cash';
      map[m].count += 1;
      map[m].revenue += rec.totalAmount;
    });
    const total = stats.totalRevenue || 0;
    return (['cash', 'khqr', 'card'] as const).map((method) => ({
      method,
      label: method === 'cash' ? 'សាច់ប្រាក់សុទ្ធ (Cash)' : method === 'khqr' ? 'ស្កេន KHQR' : 'កាតធនាគារ (Card)',
      count: map[method].count,
      revenue: map[method].revenue,
      percent: total > 0 ? Math.round((map[method].revenue / total) * 100) : 0,
    }));
  }, [dateFilteredReceipts, stats.totalRevenue]);

  // Category Breakdown (Profit & Revenue per category)
  const categoryStats = useMemo(() => {
    const map = new Map<string, { revenue: number; profit: number; count: number }>();

    dateFilteredReceipts.forEach((rec) => {
      rec.items.forEach((item) => {
        const cat = item.category || 'ផ្សេងៗ';
        const current = map.get(cat) || { revenue: 0, profit: 0, count: 0 };
        current.revenue += item.sellingPrice * item.quantity;
        current.profit += (item.sellingPrice - item.costPrice) * item.quantity;
        current.count += item.quantity;
        map.set(cat, current);
      });
    });

    return Array.from(map.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.profit - a.profit);
  }, [dateFilteredReceipts]);

  // Top Selling Dishes
  const topDishes = useMemo(() => {
    const map = new Map<
      string,
      { name: string; category: string; quantity: number; revenue: number; profit: number }
    >();

    dateFilteredReceipts.forEach((rec) => {
      rec.items.forEach((item) => {
        const current = map.get(item.itemId) || {
          name: item.name,
          category: item.category,
          quantity: 0,
          revenue: 0,
          profit: 0,
        };
        current.quantity += item.quantity;
        current.revenue += item.sellingPrice * item.quantity;
        current.profit += (item.sellingPrice - item.costPrice) * item.quantity;
        map.set(item.itemId, current);
      });
    });

    return Array.from(map.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);
  }, [dateFilteredReceipts]);

  // Daily Chart Aggregation (Last 7 Days)
  const dailyChartData = useMemo(() => {
    const daysMap = new Map<string, { label: string; revenue: number; profit: number }>();

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      const label = d.toLocaleDateString('km-KH', { weekday: 'short', day: 'numeric' });
      daysMap.set(key, { label, revenue: 0, profit: 0 });
    }

    salesReceipts.forEach((rec) => {
      const recDate = getLocalDateKey(rec.timestamp);
      if (daysMap.has(recDate)) {
        const entry = daysMap.get(recDate)!;
        entry.revenue += rec.totalAmount;
        entry.profit += rec.totalProfit;
      }
    });

    return Array.from(daysMap.values());
  }, [salesReceipts]);

  const maxChartVal = useMemo(() => {
    const max = Math.max(...dailyChartData.map((d) => d.revenue), 50000);
    return max * 1.15;
  }, [dailyChartData]);

  const handleViewReceipt = (receipt: SaleReceipt) => {
    setActiveReceipt(receipt);
    setIsReceiptModalOpen(true);
  };

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddExpense) return;
    const title = expTitle.trim();
    const amount = Math.round(parseFloat(expAmount) || 0);
    if (!title || amount <= 0) return;
    onAddExpense({
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      category: expCategory || EXPENSE_CATEGORIES[0],
      amount,
      expenseDate: expDate || getLocalDateKey(),
      ...(expNotes.trim() ? { notes: expNotes.trim() } : {}),
      createdAt: Date.now(),
    });
    setExpTitle('');
    setExpAmount('');
    setExpNotes('');
  };

  // Export Sales + Expenses to Excel-friendly UTF-8 BOM CSV
  const handleExportCsv = () => {
    const rows: unknown[][] = [
      ['របាយការណ៍លក់ អាហារដ្ឋាន ចឹកមី', branchLabel, `កាលបរិច្ឆេទនាំចេញ: ${getLocalDateKey()}`],
      [],
      ['សង្ខេប (Summary)'],
      ['ចំណូលសរុប (KHR)', stats.totalRevenue],
      ['បញ្ចុះតម្លៃសរុប (KHR)', stats.totalDiscount],
      ['ថ្លៃដើមម្ហូប (KHR)', stats.totalCost],
      ['ចំណេញដុល (KHR)', stats.grossProfit],
      ['ចំណាយប្រចាំថ្ងៃ (KHR)', stats.totalExpenses],
      ['ចំណេញសុទ្ធពិត (KHR)', stats.trueNetProfit],
      ['ចំនួនបុង', stats.orderCount],
      [],
      ['វិក្កយបត្រលក់ (Sales Receipts)'],
      [
        'លេខបុង',
        'កាលបរិច្ឆេទ',
        'តុ',
        'ចំនួនមុខ',
        'មុនបញ្ចុះតម្លៃ (KHR)',
        'បញ្ចុះតម្លៃ (KHR)',
        'សរុបបុង (KHR)',
        'ថ្លៃដើម (KHR)',
        'ចំណេញ (KHR)',
        'វិធីទូទាត់',
        'មុខម្ហូប',
      ],
      ...filteredReceipts.map((rec) => [
        rec.invoiceNo,
        new Date(rec.timestamp).toLocaleString('en-CA', { hour12: false }),
        rec.tableNo,
        rec.items.reduce((s, it) => s + it.quantity, 0),
        rec.subtotalAmount ?? rec.totalAmount + (rec.discountAmount || 0),
        rec.discountAmount || 0,
        rec.totalAmount,
        rec.totalCost,
        rec.totalProfit,
        rec.paymentMethod.toUpperCase(),
        rec.items.map((it) => `${it.name} x${it.quantity}`).join('; '),
      ]),
    ];

    if (filteredExpenses.length > 0) {
      rows.push([]);
      rows.push(['ចំណាយប្រចាំថ្ងៃ (Daily Expenses)']);
      rows.push(['ថ្ងៃខែ', 'បរិយាយ', 'ប្រភេទ', 'ទឹកប្រាក់ (KHR)', 'កំណត់ចំណាំ']);
      filteredExpenses.forEach((ex) => {
        rows.push([ex.expenseDate, ex.title, ex.category, ex.amount, ex.notes || '']);
      });
    }

    const csvContent =
      '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-report-${selectedRange}-${getLocalDateKey()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header, Date Range Tabs & Export CSV */}
      <div className="bg-neutral-850 border border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-neutral-100 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-amber-500" />
              <span>របាយការណ៍លក់ & ចំណេញសុទ្ធពិត</span>
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              វិភាគការលក់ វិធីទូទាត់ ចំណាយប្រចាំថ្ងៃ ស្វែងរកបុង និងនាំចេញ Excel (CSV)
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Date Filter Tabs */}
            <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-700 rounded-xl overflow-x-auto">
              {[
                { id: 'today', label: 'ថ្ងៃនេះ' },
                { id: 'yesterday', label: 'ម្សិលមិញ' },
                { id: 'week', label: '៧ថ្ងៃ' },
                { id: 'month', label: 'ខែនេះ' },
                { id: 'custom', label: 'កំណត់ថ្ងៃ' },
                { id: 'all', label: 'ទាំងអស់' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedRange(tab.id as DateRange)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedRange === tab.id
                      ? 'bg-amber-500 text-neutral-950 font-bold shadow-sm'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Custom Date Range Picker */}
        {selectedRange === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-800 text-xs">
            <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-neutral-400">ពីថ្ងៃ:</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
            />
            <span className="text-neutral-400">ដល់ថ្ងៃ:</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        )}
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-neutral-850 border border-neutral-800 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span>ចំណូលសរុប</span>
            <DollarSign className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-neutral-100 tabular-nums">
            {formatKHR(stats.totalRevenue)}
          </div>
          <div className="text-[11px] text-neutral-400 tabular-nums">
            {formatUSD(stats.totalRevenue)}
            {stats.totalDiscount > 0 ? ` · បញ្ចុះ -${formatKHR(stats.totalDiscount)}` : ''}
          </div>
        </div>

        <div className="bg-neutral-850 border border-neutral-800 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span>ចំណេញដុល (Gross)</span>
            <TrendingUp className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-lg font-bold text-cyan-400 tabular-nums">
            +{formatKHR(stats.grossProfit)}
          </div>
          <div className="text-[11px] text-neutral-400 tabular-nums">
            {formatUSD(stats.grossProfit)} · {stats.profitMargin}%
          </div>
        </div>

        <div className="bg-neutral-850 border border-neutral-800 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span>ចំណាយប្រចាំថ្ងៃ</span>
            <Wallet className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-lg font-bold text-red-400 tabular-nums">
            -{formatKHR(stats.totalExpenses)}
          </div>
          <div className="text-[11px] text-neutral-400 tabular-nums">
            {filteredExpenses.length} មុខ · {formatUSD(stats.totalExpenses)}
          </div>
        </div>

        <div className="bg-neutral-850 border border-emerald-500/40 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-neutral-300 text-xs font-semibold">
            <span>ចំណេញសុទ្ធពិត</span>
            <Percent className="w-4 h-4 text-emerald-400" />
          </div>
          <div
            className={`text-lg font-bold tabular-nums ${
              stats.trueNetProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {stats.trueNetProfit >= 0 ? '+' : ''}
            {formatKHR(stats.trueNetProfit)}
          </div>
          <div className="text-[11px] text-neutral-400 tabular-nums">
            {formatUSD(stats.trueNetProfit)} · {stats.netMargin}%
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-neutral-850 border border-neutral-800 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-neutral-400 text-xs">
            <span>វិក្កយបត្រ / ចាន</span>
            <Receipt className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-lg font-bold text-neutral-100 tabular-nums">
            {stats.orderCount} <span className="text-xs font-normal text-neutral-400">បុង</span>
          </div>
          <div className="text-[11px] text-neutral-400 tabular-nums">
            {stats.totalItemsSold} ចាន · មធ្យម {formatKHR(stats.averageOrderValue)}
          </div>
        </div>
      </div>

      {/* Payment Method Breakdown + Daily Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Payment Method Breakdown */}
        <div className="lg:col-span-5 bg-neutral-850 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="border-b border-neutral-800 pb-2.5">
            <h3 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-amber-500" />
              <span>បែងចែកតាមវិធីទូទាត់ (Cash / KHQR / Card)</span>
            </h3>
            <p className="text-[11px] text-neutral-400">សរុបចំណូល និងចំនួនបុងតាមប្រភេទទូទាត់</p>
          </div>

          <div className="space-y-3">
            {paymentBreakdown.map((item) => {
              const Icon =
                item.method === 'khqr' ? QrCode : item.method === 'card' ? CreditCard : DollarSign;
              const barColor =
                item.method === 'khqr'
                  ? '#ef4444'
                  : item.method === 'card'
                  ? '#38bdf8'
                  : chartPalette.revenueBar;
              return (
                <div key={item.method} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-neutral-200">
                      <Icon className="w-3.5 h-3.5" style={{ color: barColor }} />
                      {item.label}
                      <span className="text-[10px] text-neutral-400">({item.count} បុង)</span>
                    </span>
                    <span className="font-bold text-neutral-100 tabular-nums text-right">
                      {formatKHR(item.revenue)}{' '}
                      <span className="text-[10px] text-neutral-400">({item.percent}%)</span>
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full overflow-hidden"
                    style={{ backgroundColor: chartPalette.gridStroke }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(item.percent, item.revenue > 0 ? 3 : 0)}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                  <div className="text-[10px] text-neutral-400 text-right tabular-nums">
                    {formatUSD(item.revenue)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Daily Expenses Manager */}
        <div className="lg:col-span-7 bg-neutral-850 border border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-red-400" />
                <span>កត់ត្រាចំណាយប្រចាំថ្ងៃ ({filteredExpenses.length})</span>
              </h3>
              <p className="text-[11px] text-neutral-400">
                ដកចេញពីចំណេញដុល ដើម្បីគណនាចំណេញសុទ្ធពិតប្រាកដ
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold text-red-400 tabular-nums">
                -{formatKHR(stats.totalExpenses)}
              </div>
              <div className="text-[10px] text-neutral-400 tabular-nums">
                {formatUSD(stats.totalExpenses)}
              </div>
            </div>
          </div>

          {onAddExpense && (
            <form onSubmit={handleSubmitExpense} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="បរិយាយ (ឧ. ទិញបន្លែ, ទឹកកក)"
                className="sm:col-span-4 bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              />
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="sm:col-span-3 bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min="1"
                step="500"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="ទឹកប្រាក់ (៛)"
                className="sm:col-span-2 bg-neutral-900 border border-neutral-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-neutral-100 focus:outline-none focus:border-amber-500 tabular-nums"
              />
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="sm:col-span-2 bg-neutral-900 border border-neutral-700 rounded-xl px-2 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="sm:col-span-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs transition-colors"
                title="បន្ថែមចំណាយ"
              >
                <Plus className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={expNotes}
                onChange={(e) => setExpNotes(e.target.value)}
                placeholder="កំណត់ចំណាំ (បន្ថែម បើមាន)..."
                className="sm:col-span-12 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1 text-[11px] text-neutral-300 focus:outline-none focus:border-amber-500"
              />
            </form>
          )}

          {/* Filtered Expenses List */}
          <div className="max-h-48 overflow-y-auto scrollbar-thin divide-y divide-neutral-800 border-t border-neutral-800">
            {filteredExpenses.length === 0 ? (
              <div className="py-5 text-center text-xs text-neutral-500">
                មិនទាន់មានកំណត់ត្រាចំណាយក្នុងចន្លោះពេលនេះទេ។
              </div>
            ) : (
              filteredExpenses.map((ex) => (
                <div key={ex.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-neutral-100 truncate">{ex.title}</div>
                    <div className="text-[10px] text-neutral-400">
                      {ex.expenseDate} · {ex.category}
                      {ex.notes ? ` · ${ex.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-red-400 tabular-nums">
                      -{formatKHR(ex.amount)}
                    </span>
                    {onDeleteExpense && (
                      <button
                        type="button"
                        onClick={() => setExpenseToDelete(ex)}
                        className="p-1 rounded-lg text-neutral-500 hover:text-red-400 hover:bg-neutral-800 transition-colors"
                        title="លុបចំណាយ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Visual Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-neutral-850 border border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-500" />
                <span>ក្រាហ្វប្រៀបធៀបចំណូល និងប្រាក់ចំណេញ ៧ថ្ងៃចុងក្រោយ</span>
              </h3>
              <p className="text-xs text-neutral-400">
                បង្ហាញចំណូល (Revenue) និងប្រាក់ចំណេញដុល (Gross Profit) ប្រចាំថ្ងៃ
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: chartPalette.revenueBar }} />
                <span className="text-neutral-300">ចំណូលសរុប</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: chartPalette.profitBar }} />
                <span className="text-neutral-300">ប្រាក់ចំណេញ</span>
              </div>
            </div>
          </div>

          <div className="h-64 w-full pt-4">
            <div
              className="relative h-48 flex items-end justify-between gap-2 sm:gap-4 pb-1 px-2 border-b"
              style={{ borderColor: chartPalette.gridStroke }}
            >
              <div
                className="absolute inset-x-0 top-0 border-t border-dashed pointer-events-none"
                style={{ borderColor: chartPalette.gridStroke }}
              />
              <div
                className="absolute inset-x-0 top-1/3 border-t border-dashed pointer-events-none"
                style={{ borderColor: chartPalette.gridStroke }}
              />
              <div
                className="absolute inset-x-0 top-2/3 border-t border-dashed pointer-events-none"
                style={{ borderColor: chartPalette.gridStroke }}
              />

              {dailyChartData.map((d, idx) => {
                const revHeightPercent = Math.min(100, Math.round((d.revenue / maxChartVal) * 100));
                const profHeightPercent = Math.min(100, Math.round((d.profit / maxChartVal) * 100));

                return (
                  <div
                    key={idx}
                    className="flex-1 flex flex-col items-center justify-end h-full group relative z-10"
                  >
                    <div
                      className="absolute -top-16 opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity z-20 rounded-lg p-2 text-[10px] shadow-xl whitespace-nowrap border"
                      style={{
                        backgroundColor: chartPalette.tooltipBg,
                        borderColor: chartPalette.tooltipBorder,
                        color: chartPalette.tooltipText,
                      }}
                    >
                      <div className="font-bold">{d.label}</div>
                      <div style={{ color: chartPalette.revenueBar }}>
                        ចំណូល: {formatKHR(d.revenue)}
                      </div>
                      <div style={{ color: chartPalette.profitBar }}>
                        ចំណេញ: {formatKHR(d.profit)}
                      </div>
                    </div>

                    <div className="w-full h-full flex items-end justify-center gap-1">
                      <div
                        style={{
                          height: `${Math.max(revHeightPercent, 4)}%`,
                          backgroundColor: chartPalette.revenueBar,
                        }}
                        className="w-1/2 max-w-[22px] rounded-t transition-all duration-300 group-hover:brightness-110"
                      />
                      <div
                        style={{
                          height: `${Math.max(profHeightPercent, 2)}%`,
                          backgroundColor: chartPalette.profitBar,
                        }}
                        className="w-1/2 max-w-[22px] rounded-t transition-all duration-300 group-hover:brightness-110"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              className="flex justify-between px-2 pt-2 text-[11px]"
              style={{ color: chartPalette.axisTick }}
            >
              {dailyChartData.map((d, idx) => (
                <div key={idx} className="flex-1 text-center truncate font-medium">
                  {d.label}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Profit by Category Breakdown */}
        <div className="lg:col-span-4 bg-neutral-850 border border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="border-b border-neutral-800 pb-3">
            <h3 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-emerald-400" />
              <span>ចំណេញតាមប្រភេទមុខម្ហូប</span>
            </h3>
            <p className="text-xs text-neutral-400">ការចូលរួមចំណេញតាមប្រភេទ</p>
          </div>

          <div className="space-y-3 pt-1">
            {categoryStats.length === 0 ? (
              <div className="text-xs text-neutral-500 text-center py-8">មិនមានទិន្នន័យ</div>
            ) : (
              categoryStats.map((cat, idx) => {
                const percent =
                  stats.grossProfit > 0 ? Math.round((cat.profit / stats.grossProfit) * 100) : 0;
                const seriesColor =
                  chartPalette.seriesColors[idx % chartPalette.seriesColors.length];

                return (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-neutral-200 flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: seriesColor }}
                        />
                        {cat.name}
                      </span>
                      <span
                        className="font-bold tabular-nums"
                        style={{ color: chartPalette.profitBar }}
                      >
                        {formatKHR(cat.profit)} ({percent}%)
                      </span>
                    </div>
                    <div
                      className="h-2 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: chartPalette.gridStroke }}
                    >
                      <div
                        style={{
                          width: `${Math.max(percent, 2)}%`,
                          backgroundColor: seriesColor,
                        }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Top Selling Dishes Leaderboard */}
      <div className="bg-neutral-850 border border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="border-b border-neutral-800 pb-3">
          <h3 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-500" />
            <span>មុខម្ហូបលក់ដាច់បំផុត (Top Best Sellers)</span>
          </h3>
          <p className="text-xs text-neutral-400">
            ចំណាត់ថ្នាក់មុខម្ហូបតាមចំនួនលក់ និងប្រាក់ចំណេញទទួលបាន
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {topDishes.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-neutral-500">
              មិនទាន់មានទិន្នន័យមុខម្ហូបលក់ដាច់ក្នុងចន្លោះពេលនេះទេ។
            </div>
          ) : (
            topDishes.map((dish, idx) => (
              <div
                key={dish.name}
                className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl space-y-2 relative"
              >
                <div className="flex items-center justify-between">
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-neutral-950 text-[10px] font-bold flex items-center justify-center">
                    #{idx + 1}
                  </span>
                  <span className="text-[11px] text-neutral-400">{dish.category}</span>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-neutral-100 truncate">{dish.name}</h4>
                  <div className="text-xs text-neutral-300 font-bold tabular-nums">
                    លក់បាន: {dish.quantity} ចាន
                  </div>
                </div>
                <div className="border-t border-neutral-800 pt-1 text-[11px] flex justify-between text-neutral-400">
                  <span>ចំណេញ:</span>
                  <span className="text-emerald-400 font-semibold tabular-nums">
                    +{formatKHR(dish.profit)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Sales Invoices Table with Search */}
      <div className="bg-neutral-850 border border-neutral-800 rounded-2xl overflow-hidden shadow-sm space-y-3 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-neutral-100 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-amber-500" />
              <span>ប្រវត្តិវិក្កយបត្រលក់ ({filteredReceipts.length})</span>
            </h3>
            <p className="text-xs text-neutral-400">
              ចុចមើលវិក្កយបត្រលម្អិត ឬបោះពុម្ពបុងឡើងវិញ (Reprint)
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={receiptSearch}
              onChange={(e) => setReceiptSearch(e.target.value)}
              placeholder="ស្វែងរកលេខបុង, តុ, ឈ្មោះម្ហូប..."
              className="w-full bg-neutral-900 border border-neutral-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-neutral-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-800 text-neutral-400 bg-neutral-900/60 text-[11px] uppercase">
                <th className="py-3 px-3 font-semibold">លេខបុង & កាលបរិច្ឆេទ</th>
                <th className="py-3 px-3 font-semibold">តុ / ទីតាំង</th>
                <th className="py-3 px-3 font-semibold text-center">ចំនួនមុខ</th>
                <th className="py-3 px-3 font-semibold text-right">សរុបបុង</th>
                <th className="py-3 px-3 font-semibold text-right">ចំណេញ</th>
                <th className="py-3 px-3 font-semibold text-center">វិធីទូទាត់</th>
                <th className="py-3 px-3 font-semibold text-center">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-neutral-500 text-xs">
                    មិនមានវិក្កយបត្រត្រូវនឹងលក្ខខណ្ឌស្វែងរកនេះទេ។
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((rec) => (
                  <tr key={rec.id} className="hover:bg-neutral-800/40 transition-colors">
                    <td className="py-3 px-3">
                      <span className="font-bold text-neutral-200 block">{rec.invoiceNo}</span>
                      <span className="text-[10px] text-neutral-500">
                        {new Date(rec.timestamp).toLocaleDateString('km-KH', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-neutral-300 font-medium">
                      {rec.tableNo || 'តុទូទៅ'}
                    </td>

                    <td className="py-3 px-3 text-center tabular-nums text-neutral-300">
                      {rec.items.length} មុខ ({rec.items.reduce((a, b) => a + b.quantity, 0)} ចាន)
                    </td>

                    <td className="py-3 px-3 text-right font-bold text-neutral-100 tabular-nums">
                      <div>{formatKHR(rec.totalAmount)}</div>
                      {(rec.discountAmount || 0) > 0 && (
                        <div className="text-[10px] text-amber-400 font-normal">
                          បញ្ចុះ -{formatKHR(rec.discountAmount || 0)}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-semibold text-emerald-400 tabular-nums">
                      +{formatKHR(rec.totalProfit)}
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span className="text-[10px] uppercase font-semibold text-neutral-400">
                        {rec.paymentMethod === 'khqr'
                          ? 'KHQR'
                          : rec.paymentMethod === 'card'
                          ? 'CARD'
                          : 'CASH'}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleViewReceipt(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-700 hover:border-amber-500/50 hover:bg-neutral-800 text-neutral-300 hover:text-amber-400 text-xs transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>មើលបុង</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View & Print Receipt Modal */}
      <ReceiptModal
        receipt={activeReceipt}
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
      />

      {/* Delete Expense Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(expenseToDelete)}
        title="បញ្ជាក់ការលុបចំណាយ"
        message={
          expenseToDelete
            ? `តើលោកអ្នកចង់លុបចំណាយ "${expenseToDelete.title}" (${formatKHR(expenseToDelete.amount)}) មែនទេ?`
            : ''
        }
        confirmLabel="លុបចំណាយ"
        cancelLabel="បោះបង់"
        variant="danger"
        onConfirm={() => {
          if (expenseToDelete && onDeleteExpense) {
            onDeleteExpense(expenseToDelete.id);
          }
          setExpenseToDelete(null);
        }}
        onCancel={() => setExpenseToDelete(null)}
      />
    </div>
  );
}
