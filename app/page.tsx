'use client';

import React, { useState, useEffect, useSyncExternalStore, useMemo } from 'react';
import { FoodItem, OrderItem, SaleReceipt, ThemeMode, ViewMode } from '@/lib/types';
import { THEME_STORAGE_KEY, applyThemeToDocument, getSavedThemeMode } from '@/lib/theme';
import Navbar from '@/components/Navbar';
import BottomNav from '@/components/BottomNav';
import POSView from '@/components/POSView';
import FoodManagementView from '@/components/FoodManagementView';
import ReportsView from '@/components/ReportsView';
import ReceiptModal from '@/components/ReceiptModal';
import SettingsModal from '@/components/SettingsModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import {
  cloudAddTable,
  cloudDeleteFood,
  cloudDeleteTable,
  cloudPushSnapshot,
  cloudSaveFood,
  cloudSaveReceipt,
  cloudSaveTableOrder,
  cloudTransferOrder,
  fetchCloudState,
  type CloudSyncStatus,
} from '@/lib/pos-api';
import {
  sanitizeFoodItem,
  sanitizeOrderItems,
  sanitizeReceipt,
  sanitizeTableName,
} from '@/lib/pos-validation';
import { CheckCircle2, Power } from 'lucide-react';

interface BackupPayload {
  tablesList: string[];
  foodItems: FoodItem[];
  ordersByTable: Record<string, OrderItem[]>;
  salesReceipts: SaleReceipt[];
  exportedAt?: string;
}

type PendingAppAction =
  | { type: 'close-app' }
  | { type: 'push-mirror' }
  | { type: 'pull-mirror' }
  | { type: 'restore-backup'; backup: BackupPayload };

const FOOD_STORAGE_KEY = 'chak_mey_pos_foods_v3';
const RECEIPT_STORAGE_KEY = 'chak_mey_pos_receipts_v3';
const TABLE_ORDERS_STORAGE_KEY = 'chak_mey_pos_table_orders_v3';
const TABLES_LIST_STORAGE_KEY = 'chak_mey_pos_tables_v3';

const emptySubscribe = () => () => {};

export default function HomePage() {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const [currentView, setCurrentView] = useState<ViewMode>('pos');

  // 4-Theme State persisted in localStorage
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getSavedThemeMode());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Supabase Cloud Sync state
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('checking');
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [pendingAppAction, setPendingAppAction] = useState<PendingAppAction | null>(null);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const cloudConfiguredRef = React.useRef(false);
  const lastMutationAtRef = React.useRef(0);

  // Sync theme root classes on <html> whenever themeMode changes
  useEffect(() => {
    applyThemeToDocument(themeMode);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch (e) {
      console.warn('Failed to save theme mode:', e);
    }
  }, [themeMode]);

  // Persistent tables list (starts empty — shows only user-added data)
  const [tablesList, setTablesList] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(TABLES_LIST_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            return parsed.filter((t): t is string => typeof t === 'string' && t.trim().length > 0);
          }
        }
      } catch (e) {
        console.warn('Failed to load tables list:', e);
      }
    }
    return [];
  });

  // Active selected table for ordering
  const [activeTable, setActiveTable] = useState<string>('');

  const [foodItems, setFoodItems] = useState<FoodItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(FOOD_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {
        console.warn('Failed to load foods:', e);
      }
    }
    return [];
  });

  // Table-by-table active orders
  const [ordersByTable, setOrdersByTable] = useState<Record<string, OrderItem[]>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(TABLE_ORDERS_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed;
          }
        }
      } catch (e) {
        console.warn('Failed to load table orders:', e);
      }
    }
    return {};
  });

  const [salesReceipts, setSalesReceipts] = useState<SaleReceipt[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(RECEIPT_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {
        console.warn('Failed to load receipts:', e);
      }
    }
    return [];
  });

  // Newly completed sale for receipt preview
  const [completedReceipt, setCompletedReceipt] = useState<SaleReceipt | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  // Apply cloud snapshot safely to state + localStorage mirror
  const applyCloudSnapshot = React.useCallback(
    (snapshot: Awaited<ReturnType<typeof fetchCloudState>>, ignoreStaleCheck = false) => {
      if (!snapshot.configured) {
        cloudConfiguredRef.current = false;
        setCloudStatus('local');
        return;
      }

      if (snapshot.status && snapshot.status !== 'connected') {
        cloudConfiguredRef.current = false;
        setCloudStatus(snapshot.status);
        return;
      }

      cloudConfiguredRef.current = true;
      setCloudStatus('connected');

      // Avoid overwriting brand-new optimistic edits while their POST/PUT is in flight
      if (!ignoreStaleCheck && Date.now() - lastMutationAtRef.current < 2500) {
        return;
      }

      if (Array.isArray(snapshot.tablesList)) {
        setTablesList(snapshot.tablesList);
        try {
          localStorage.setItem(TABLES_LIST_STORAGE_KEY, JSON.stringify(snapshot.tablesList));
        } catch {}
        setActiveTable((prev) =>
          snapshot.tablesList!.includes(prev) ? prev : snapshot.tablesList![0] || ''
        );
      }
      if (Array.isArray(snapshot.foodItems)) {
        setFoodItems(snapshot.foodItems);
        try {
          localStorage.setItem(FOOD_STORAGE_KEY, JSON.stringify(snapshot.foodItems));
        } catch {}
      }
      if (snapshot.ordersByTable && typeof snapshot.ordersByTable === 'object') {
        setOrdersByTable(snapshot.ordersByTable);
        try {
          localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(snapshot.ordersByTable));
        } catch {}
      }
      if (Array.isArray(snapshot.salesReceipts)) {
        setSalesReceipts(snapshot.salesReceipts);
        try {
          localStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(snapshot.salesReceipts));
        } catch {}
      }
      setLastSyncedAt(snapshot.syncedAt || Date.now());
    },
    []
  );

  // Initial Supabase load + lightweight visibility-aware polling (6s) for multi-device sync
  useEffect(() => {
    if (!isClient) return;
    let cancelled = false;

    const pull = async (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      try {
        const snapshot = await fetchCloudState();
        if (!cancelled) applyCloudSnapshot(snapshot, force);
      } catch {
        if (!cancelled && cloudConfiguredRef.current === false) {
          setCloudStatus('local');
        }
      }
    };

    void pull(true);

    const intervalId = window.setInterval(() => {
      if (cloudConfiguredRef.current) {
        void pull(false);
      }
    }, 6000);

    const handleFocus = () => {
      if (cloudConfiguredRef.current) {
        void pull(false);
      }
    };
    const handleOnline = () => {
      void pull(true);
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [isClient, applyCloudSnapshot]);

  const executePullMirror = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const snapshot = await fetchCloudState();
      applyCloudSnapshot(snapshot, true);
      if (snapshot.configured && (!snapshot.status || snapshot.status === 'connected')) {
        // Ensure activeTable stays valid after mirroring deleted tables
        if (
          Array.isArray(snapshot.tablesList) &&
          snapshot.tablesList.length > 0 &&
          !snapshot.tablesList.includes(activeTable)
        ) {
          setActiveTable(snapshot.tablesList[0]);
        }
        setSyncFeedback(
          'បានទាញយក និងធ្វើសមកាលកម្ម Supabase → Local រួចរាល់ (គ្មានទិន្នន័យស្ទួន)!'
        );
      } else {
        setSyncFeedback(
          !snapshot.configured
            ? 'មិនទាន់ភ្ជាប់ Supabase Credentials នៅលើ Server ទេ'
            : snapshot.status === 'schema_missing'
            ? 'ភ្ជាប់ Supabase បានហើយ! សូមចម្លង SQL ទៅ Run ក្នុង SQL Editor ដើម្បីបង្កើតតារាង។'
            : snapshot.status === 'auth_error'
            ? 'កូនសោ SUPABASE_SERVICE_ROLE_KEY មិនត្រឹមត្រូវ ឬគ្មានសិទ្ធិ។'
            : 'មានបញ្ហាក្នុងការទាក់ទង Supabase។ សូមសាកល្បងម្ដងទៀត។'
        );
      }
    } catch {
      setSyncFeedback('មិនអាចទាញទិន្នន័យពី Cloud បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត។');
    } finally {
      setIsSyncing(false);
    }
  };

  const executePushMirror = async (): Promise<{ ok: boolean; summary: string }> => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await cloudPushSnapshot(
        {
          tablesList,
          foodItems,
          ordersByTable,
          salesReceipts,
        },
        'mirror'
      );
      if (res.ok) {
        setLastSyncedAt(res.syncedAt || Date.now());
        const totalDeleted =
          (res.deleted?.tables || 0) +
          (res.deleted?.foods || 0) +
          (res.deleted?.orders || 0) +
          (res.deleted?.receipts || 0);
        const summary =
          totalDeleted > 0
            ? `បានរក្សាទុក Local → Supabase រួចរាល់ (គ្មានស្ទួន, បានលុបទិន្នន័យចាស់ ${totalDeleted} ជួរ)!`
            : 'បានរក្សាទុក Local → Supabase រួចរាល់ (គ្មានទិន្នន័យស្ទួន)!';
        setSyncFeedback(summary);
        return { ok: true, summary };
      }
      const errMsg = res.error || 'បញ្ជូនទិន្នន័យទៅ Supabase មិនជោគជ័យទេ។';
      setSyncFeedback(errMsg);
      return { ok: false, summary: errMsg };
    } catch {
      const errMsg = 'មានបញ្ហាពេលភ្ជាប់ទៅ Supabase។';
      setSyncFeedback(errMsg);
      return { ok: false, summary: errMsg };
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportBackup = () => {
    try {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(
        now.getHours()
      )}${pad(now.getMinutes())}`;
      const payload = {
        app: 'chak-mey-pos',
        version: 1,
        exportedAt: now.toISOString(),
        tablesList,
        foodItems,
        ordersByTable,
        salesReceipts,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chak-mey-pos-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupFeedback(`បានទាញយក Backup (${a.download}) រួចរាល់!`);
    } catch {
      setBackupFeedback('មិនអាចទាញយកឯកសារ Backup បានទេ។');
    }
  };

  const handleImportBackupFile = async (file: File) => {
    setBackupFeedback(null);
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setBackupFeedback('ឯកសារ Backup មិនត្រឹមត្រូវទេ។');
        return;
      }

      if (!Array.isArray(raw.tablesList)) {
        setBackupFeedback('ឯកសារ Backup មិនមានបញ្ជីតុត្រឹមត្រូវទេ។');
        return;
      }
      const cleanTables = Array.from(
        new Set(
          raw.tablesList
            .map((t) => sanitizeTableName(t))
            .filter((t): t is string => t !== null)
        )
      );

      const foodsRaw = (Array.isArray(raw.foodItems) ? raw.foodItems : [])
        .map((f) => sanitizeFoodItem(f))
        .filter((f): f is FoodItem => f !== null);
      const uniqueFoods = Array.from(new Map(foodsRaw.map((f) => [f.id, f])).values());

      const receiptsRaw = (Array.isArray(raw.salesReceipts) ? raw.salesReceipts : [])
        .map((r) => sanitizeReceipt(r))
        .filter((r): r is SaleReceipt => r !== null);
      const uniqueReceipts = Array.from(new Map(receiptsRaw.map((r) => [r.id, r])).values());

      const cleanOrders: Record<string, OrderItem[]> = {};
      if (raw.ordersByTable && typeof raw.ordersByTable === 'object' && !Array.isArray(raw.ordersByTable)) {
        Object.entries(raw.ordersByTable as Record<string, unknown>).forEach(([tbl, items]) => {
          const cleanName = sanitizeTableName(tbl);
          if (cleanName) {
            cleanOrders[cleanName] = sanitizeOrderItems(items);
          }
        });
      }

      setPendingAppAction({
        type: 'restore-backup',
        backup: {
          tablesList: cleanTables,
          foodItems: uniqueFoods,
          ordersByTable: cleanOrders,
          salesReceipts: uniqueReceipts,
          exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : undefined,
        },
      });
    } catch {
      setBackupFeedback('មិនអាចអានឯកសារ Backup (.json) បានទេ។ សូមជ្រើសរើសឯកសារត្រឹមត្រូវ។');
    }
  };

  const handleRestoreBackup = async (backup: BackupPayload, nowTs: number) => {
    saveTablesList(backup.tablesList);
    handleUpdateFoodItems(backup.foodItems);
    setOrdersByTable(backup.ordersByTable);
    setSalesReceipts(backup.salesReceipts);
    try {
      localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(backup.ordersByTable));
      localStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(backup.salesReceipts));
    } catch {}
    if (!backup.tablesList.includes(activeTable)) {
      setActiveTable(backup.tablesList[0] || '');
    }
    lastMutationAtRef.current = nowTs;

    if (cloudConfiguredRef.current) {
      setIsSyncing(true);
      try {
        const res = await cloudPushSnapshot(
          {
            tablesList: backup.tablesList,
            foodItems: backup.foodItems,
            ordersByTable: backup.ordersByTable,
            salesReceipts: backup.salesReceipts,
          },
          'mirror'
        );
        if (res.ok) {
          setLastSyncedAt(res.syncedAt || nowTs);
          setBackupFeedback('បានស្ដារ Backup និងធ្វើសមកាលកម្មទៅ Supabase រួចរាល់!');
        } else {
          setBackupFeedback('បានស្ដារ Backup ក្នុងឧបករណ៍រួចរាល់ (បញ្ជូនទៅ Supabase មិនជោគជ័យ)។');
        }
      } catch {
        setBackupFeedback('បានស្ដារ Backup ក្នុងឧបករណ៍រួចរាល់ (គ្មានអ៊ីនធឺណិត)។');
      } finally {
        setIsSyncing(false);
      }
    } else {
      setBackupFeedback('បានស្ដារ Backup ក្នុងឧបករណ៍រួចរាល់!');
    }
  };

  const handleConfirmedAppAction = async (nowTs: number) => {
    if (!pendingAppAction) return;
    const action = pendingAppAction;
    setPendingAppAction(null);

    if (action.type === 'push-mirror') {
      await executePushMirror();
      return;
    }

    if (action.type === 'pull-mirror') {
      await executePullMirror();
      return;
    }

    if (action.type === 'restore-backup') {
      await handleRestoreBackup(action.backup, nowTs);
      return;
    }

    if (action.type === 'close-app') {
      // Save latest localStorage mirror first
      try {
        localStorage.setItem(TABLES_LIST_STORAGE_KEY, JSON.stringify(tablesList));
        localStorage.setItem(FOOD_STORAGE_KEY, JSON.stringify(foodItems));
        localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(ordersByTable));
        localStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(salesReceipts));
      } catch {}

      let msg = 'ទិន្នន័យត្រូវបានរក្សាទុកក្នុងឧបករណ៍រួចរាល់។ អ្នកអាចបិទកម្មវិធីបានដោយសុវត្ថិភាព។';
      if (cloudConfiguredRef.current) {
        const result = await executePushMirror();
        msg = result.ok
          ? 'ទិន្នន័យទាំងអស់ត្រូវបានរក្សាទុកទៅ Supabase (គ្មានស្ទួន, លុប/អាប់ដេតតាម ID) រួចរាល់! អ្នកអាចបិទកម្មវិធីបានដោយសុវត្ថិភាព។'
          : 'មិនអាចភ្ជាប់ទៅ Supabase បានទេ ប៉ុន្តែទិន្នន័យត្រូវបានរក្សាទុកក្នុងឧបករណ៍រួចរាល់។';
      }
      setIsSettingsOpen(false);
      setClosedMessage(msg);
      try {
        window.close();
      } catch {
        // Browser may block script-initiated tab closing; overlay confirms safe exit
      }
    }
  };

  // Number of currently occupied tables
  const occupiedTableCount = useMemo(() => {
    return Object.values(ordersByTable).filter((items) => items && items.length > 0).length;
  }, [ordersByTable]);

  // Persist tables list
  const saveTablesList = (next: string[]) => {
    setTablesList(next);
    try {
      localStorage.setItem(TABLES_LIST_STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.warn('Failed to save tables list:', e);
    }
  };

  const handleAddTable = (tableName: string) => {
    if (!tablesList.includes(tableName)) {
      const next = [...tablesList, tableName];
      saveTablesList(next);
      lastMutationAtRef.current = Date.now();
      if (cloudConfiguredRef.current) {
        void cloudAddTable(tableName, next.length - 1);
      }
    }
  };

  const handleDeleteTable = (tableName: string) => {
    const nextTables = tablesList.filter((t) => t !== tableName);
    saveTablesList(nextTables);

    setOrdersByTable((prev) => {
      const next = { ...prev };
      delete next[tableName];
      try {
        localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

    if (activeTable === tableName) {
      setActiveTable(nextTables[0] || '');
    }
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudDeleteTable(tableName);
    }
  };

  // Save food items to localStorage
  const handleUpdateFoodItems = (items: FoodItem[]) => {
    setFoodItems(items);
    try {
      localStorage.setItem(FOOD_STORAGE_KEY, JSON.stringify(items));
    } catch (e) {
      console.warn('Failed to save foods to localStorage:', e);
    }
  };

  const handleAddFood = (newItem: FoodItem) => {
    const updated = [newItem, ...foodItems];
    handleUpdateFoodItems(updated);
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudSaveFood(newItem);
    }
  };

  const handleUpdateFood = (updatedItem: FoodItem) => {
    const updated = foodItems.map((f) => (f.id === updatedItem.id ? updatedItem : f));
    handleUpdateFoodItems(updated);
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudSaveFood(updatedItem);
    }
  };

  const handleDeleteFood = (id: string) => {
    const updated = foodItems.filter((f) => f.id !== id);
    handleUpdateFoodItems(updated);
    // Remove from all active table orders if present
    setOrdersByTable((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((tbl) => {
        next[tbl] = next[tbl].filter((it) => it.itemId !== id);
      });
      try {
        localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudDeleteFood(id);
    }
  };

  // Update order items for a specific table
  const handleUpdateTableOrder = (table: string, newItems: OrderItem[]) => {
    setOrdersByTable((prev) => {
      const next = { ...prev, [table]: newItems };
      try {
        localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.warn('Failed to save table order:', e);
      }
      return next;
    });
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudSaveTableOrder(table, newItems);
    }
  };

  // Transfer all orders from one table to another (move / merge to larger table)
  const handleTransferTableOrder = (sourceTable: string, targetTable: string) => {
    if (!sourceTable || !targetTable || sourceTable === targetTable) return;
    setOrdersByTable((prev) => {
      const sourceItems = prev[sourceTable] || [];
      if (sourceItems.length === 0) return prev;
      const targetItems = prev[targetTable] || [];

      // Merge items: combine quantities for matching itemId, note, and sellingPrice
      const merged: OrderItem[] = [...targetItems];
      sourceItems.forEach((sItem) => {
        const existingIdx = merged.findIndex(
          (t) =>
            t.itemId === sItem.itemId &&
            (t.note || '') === (sItem.note || '') &&
            t.sellingPrice === sItem.sellingPrice
        );
        if (existingIdx >= 0) {
          merged[existingIdx] = {
            ...merged[existingIdx],
            quantity: merged[existingIdx].quantity + sItem.quantity,
          };
        } else {
          merged.push({ ...sItem });
        }
      });

      const next = {
        ...prev,
        [sourceTable]: [],
        [targetTable]: merged,
      };

      try {
        localStorage.setItem(TABLE_ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.warn('Failed to save transferred orders:', e);
      }
      return next;
    });

    // Auto-switch to the target table so the cashier immediately sees the transferred orders
    setActiveTable(targetTable);
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudTransferOrder(sourceTable, targetTable);
    }
  };

  // Complete Sale for a table
  const handleCompleteSale = (receipt: SaleReceipt) => {
    const updatedReceipts = [receipt, ...salesReceipts];
    setSalesReceipts(updatedReceipts);
    try {
      localStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(updatedReceipts));
    } catch (e) {
      console.warn('Failed to save sale receipt to localStorage:', e);
    }
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current) {
      void cloudSaveReceipt(receipt);
    }
    // Show thermal receipt modal immediately
    setCompletedReceipt(receipt);
    setIsReceiptModalOpen(true);
  };

  if (!isClient) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-sm font-['Kantumruy_Pro',sans-serif]"
        style={{ color: 'var(--t-text-muted)' }}
      >
        កំពុងដំណើរការកម្មវិធី អាហារដ្ឋាន ចឹកមី...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col font-['Kantumruy_Pro',sans-serif]">
      {/* Top Header with 4-Theme Segmented Switcher, Close App & Gear Menu */}
      <Navbar
        currentView={currentView}
        activeTable={activeTable}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onRequestCloseApp={() => setPendingAppAction({ type: 'close-app' })}
      />

      {/* Main View Area (with padding-bottom for BottomNav) */}
      <main className="flex-1 pb-24">
        {currentView === 'pos' && (
          <POSView
            foodItems={foodItems}
            ordersByTable={ordersByTable}
            tablesList={tablesList}
            activeTable={activeTable}
            onSelectTable={setActiveTable}
            onAddTable={handleAddTable}
            onDeleteTable={handleDeleteTable}
            onUpdateTableOrder={handleUpdateTableOrder}
            onTransferTableOrder={handleTransferTableOrder}
            onCompleteSale={handleCompleteSale}
          />
        )}

        {currentView === 'food' && (
          <FoodManagementView
            foodItems={foodItems}
            onAddFood={handleAddFood}
            onUpdateFood={handleUpdateFood}
            onDeleteFood={handleDeleteFood}
          />
        )}

        {currentView === 'reports' && (
          <ReportsView salesReceipts={salesReceipts} themeMode={themeMode} />
        )}
      </main>

      {/* របាទំព័រទាំងបី ដាក់មកខាងក្រោម (Bottom Navigation Bar) */}
      <BottomNav
        currentView={currentView}
        onViewChange={(v) => {
          setCurrentView(v);
        }}
        occupiedTableCount={occupiedTableCount}
      />

      {/* Settings Modal (4-Theme Gallery, Backup & Cloud Sync) */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        cloudStatus={cloudStatus}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncPull={() => setPendingAppAction({ type: 'pull-mirror' })}
        onSyncPush={() => setPendingAppAction({ type: 'push-mirror' })}
        onExportBackup={handleExportBackup}
        onImportBackupFile={handleImportBackupFile}
        backupFeedback={backupFeedback}
        syncFeedback={syncFeedback}
      />

      {/* Checkout Receipt Modal */}
      <ReceiptModal
        receipt={completedReceipt}
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
      />

      {/* App Close / Supabase Mirror Sync / Backup Restore Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(pendingAppAction)}
        title={
          pendingAppAction?.type === 'close-app'
            ? 'បញ្ជាក់ការបិទកម្មវិធី'
            : pendingAppAction?.type === 'push-mirror'
            ? 'បញ្ជាក់ Local → Supabase'
            : pendingAppAction?.type === 'pull-mirror'
            ? 'បញ្ជាក់ Supabase → Local'
            : 'បញ្ជាក់ការស្ដារ Backup'
        }
        message={
          pendingAppAction?.type === 'close-app'
            ? 'តើលោកអ្នកពិតជាចង់បិទកម្មវិធី ហើយរក្សាទុកទិន្នន័យចុងក្រោយទៅ Supabase មែនទេ?'
            : pendingAppAction?.type === 'push-mirror'
            ? 'តើលោកអ្នកចង់រក្សាទុកទិន្នន័យពីឧបករណ៍នេះ (Local) ទៅ Supabase មែនទេ?'
            : pendingAppAction?.type === 'pull-mirror'
            ? 'តើលោកអ្នកចង់ទាញយកទិន្នន័យពី Supabase មកជំនួសទិន្នន័យក្នុងឧបករណ៍នេះ (Local) មែនទេ?'
            : pendingAppAction?.type === 'restore-backup'
            ? `រកឃើញ៖ តុ ${pendingAppAction.backup.tablesList.length}, មុខម្ហូប ${pendingAppAction.backup.foodItems.length}, វិក្កយបត្រ ${pendingAppAction.backup.salesReceipts.length}។ តើលោកអ្នកចង់ស្ដារទិន្នន័យនេះមែនទេ?`
            : ''
        }
        warningText={
          pendingAppAction?.type === 'close-app' || pendingAppAction?.type === 'push-mirror'
            ? 'មិនស្ទួនទិន្នន័យ៖ ID ដូចគ្នានឹងត្រូវអាប់ដេត ហើយទិន្នន័យដែលបានលុបនៅ Local នឹងត្រូវលុបចេញពី Supabase ដូចគ្នា។'
            : pendingAppAction?.type === 'pull-mirror'
            ? 'មិនស្ទួនទិន្នន័យ៖ ទិន្នន័យក្នុង Local នឹងត្រូវអាប់ដេត និងលុបឲ្យដូច Supabase ទាំងស្រុង។'
            : 'ទិន្នន័យបច្ចុប្បន្នក្នុងឧបករណ៍ (និង Supabase បើបានភ្ជាប់) នឹងត្រូវជំនួសដោយឯកសារ Backup នេះ។'
        }
        confirmLabel={
          pendingAppAction?.type === 'close-app'
            ? 'រក្សាទុក & បិទកម្មវិធី'
            : pendingAppAction?.type === 'push-mirror'
            ? 'យល់ព្រម រក្សាទុកទៅ Cloud'
            : pendingAppAction?.type === 'pull-mirror'
            ? 'យល់ព្រម ទាញយកមក Local'
            : 'យល់ព្រម ស្ដារទិន្នន័យ'
        }
        cancelLabel="បោះបង់"
        variant={pendingAppAction?.type === 'close-app' ? 'danger' : 'warning'}
        onConfirm={() => void handleConfirmedAppAction(Date.now())}
        onCancel={() => setPendingAppAction(null)}
      />

      {/* Safe Exit Saved Overlay (when browser blocks window.close()) */}
      {closedMessage && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 backdrop-blur-md"
          style={{ backgroundColor: 'var(--t-modal-backdrop)' }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-6 shadow-2xl text-center space-y-4 theme-card"
            style={{
              backgroundColor: 'var(--t-surface-card)',
              borderColor: 'var(--t-border-card)',
            }}
          >
            <div
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border"
              style={{
                backgroundColor: 'var(--t-emerald-soft)',
                borderColor: 'var(--t-emerald-border)',
                color: 'var(--t-emerald-text)',
              }}
            >
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold" style={{ color: 'var(--t-text-primary)' }}>
                បានរក្សាទុករួចរាល់!
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--t-text-muted)' }}>
                {closedMessage}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setClosedMessage(null)}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold theme-cta"
              >
                <Power className="w-3.5 h-3.5" />
                <span>បើកកម្មវិធីបន្ត</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
