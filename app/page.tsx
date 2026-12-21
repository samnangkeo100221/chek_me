'use client';

import React, { useState, useEffect, useSyncExternalStore, useMemo, useCallback, useRef } from 'react';
import { ExpenseItem, FoodItem, OrderItem, SaleReceipt, ThemeMode, ViewMode } from '@/lib/types';
import { THEME_STORAGE_KEY, applyThemeToDocument, getSavedThemeMode } from '@/lib/theme';
import type {
  AuthSession,
  BranchId,
  BranchOption,
  BranchSummary,
  OwnerBranchView,
  PublicAccount,
} from '@/lib/auth-types';
import Navbar from '@/components/Navbar';
import BottomNav from '@/components/BottomNav';
import POSView from '@/components/POSView';
import FoodManagementView from '@/components/FoodManagementView';
import ReportsView from '@/components/ReportsView';
import ReceiptModal from '@/components/ReceiptModal';
import SettingsModal from '@/components/SettingsModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import LoginScreen from '@/components/LoginScreen';
import OwnerOverview from '@/components/OwnerOverview';
import {
  cloudAddTable,
  cloudDeleteExpense,
  cloudDeleteFood,
  cloudDeleteTable,
  cloudPushSnapshot,
  cloudSaveExpense,
  cloudSaveFood,
  cloudSaveReceipt,
  cloudSaveTableOrder,
  cloudTransferOrder,
  fetchAuthStatus,
  fetchCloudState,
  fetchOwnerOverview,
  setClientAuthToken,
  type CloudSyncStatus,
} from '@/lib/pos-api';
import {
  clearOfflineQueue,
  enqueueOfflineOp,
  flushOfflineQueue,
  getOfflineQueueCount,
} from '@/lib/offline-queue';
import OfflineIndicator from '@/components/OfflineIndicator';
import { signOutOwnerGoogle } from '@/lib/firebase-client';
import {
  sanitizeExpense,
  sanitizeFoodItem,
  sanitizeOrderItems,
  sanitizeReceipt,
  sanitizeTableName,
} from '@/lib/pos-validation';
import { CheckCircle2, LayoutDashboard, Loader2, Power, Store } from 'lucide-react';

interface BackupPayload {
  tablesList: string[];
  foodItems: FoodItem[];
  ordersByTable: Record<string, OrderItem[]>;
  salesReceipts: SaleReceipt[];
  expenses?: ExpenseItem[];
  exportedAt?: string;
}

type PendingAppAction =
  | { type: 'close-app' }
  | { type: 'push-mirror' }
  | { type: 'pull-mirror' }
  | { type: 'restore-backup'; backup: BackupPayload };

function branchStorageKeys(branchId: BranchId) {
  return {
    tables: `chak_mey_pos_${branchId}_tables_v4`,
    foods: `chak_mey_pos_${branchId}_foods_v4`,
    orders: `chak_mey_pos_${branchId}_orders_v4`,
    receipts: `chak_mey_pos_${branchId}_receipts_v4`,
    expenses: `chak_mey_pos_${branchId}_expenses_v1`,
  };
}

function loadBranchLocalData(branchId: BranchId): {
  tablesList: string[];
  foodItems: FoodItem[];
  ordersByTable: Record<string, OrderItem[]>;
  salesReceipts: SaleReceipt[];
  expenses: ExpenseItem[];
} {
  if (typeof window === 'undefined') {
    return { tablesList: [], foodItems: [], ordersByTable: {}, salesReceipts: [], expenses: [] };
  }
  const keys = branchStorageKeys(branchId);
  let tablesList: string[] = [];
  let foodItems: FoodItem[] = [];
  let ordersByTable: Record<string, OrderItem[]> = {};
  let salesReceipts: SaleReceipt[] = [];
  let expenses: ExpenseItem[] = [];

  try {
    const raw = localStorage.getItem(keys.tables);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        tablesList = parsed.filter((t): t is string => typeof t === 'string' && t.trim().length > 0);
      }
    }
  } catch {}
  try {
    const raw = localStorage.getItem(keys.foods);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) foodItems = parsed;
    }
  } catch {}
  try {
    const raw = localStorage.getItem(keys.orders);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        ordersByTable = parsed;
      }
    }
  } catch {}
  try {
    const raw = localStorage.getItem(keys.receipts);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) salesReceipts = parsed;
    }
  } catch {}
  try {
    const raw = localStorage.getItem(keys.expenses);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) expenses = parsed;
    }
  } catch {}

  return { tablesList, foodItems, ordersByTable, salesReceipts, expenses };
}

const emptySubscribe = () => () => {};

export default function HomePage() {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    typeof window !== 'undefined' ? getSavedThemeMode() : 'dark'
  );

  // Auth state (Bearer token kept strictly in JS memory inside pos-api.ts)
  const [authChecking, setAuthChecking] = useState(true);
  const [ownerLinked, setOwnerLinked] = useState(false);
  const [authPersistence, setAuthPersistence] = useState<'supabase' | 'memory'>('memory');
  const [authSchemaMissing, setAuthSchemaMissing] = useState(false);
  const [authPermissionDenied, setAuthPermissionDenied] = useState(false);
  const [authKeyIssue, setAuthKeyIssue] = useState<'anon_key' | 'missing_grant' | null>(null);
  const [branchOptions, setBranchOptions] = useState<BranchOption[]>([
    { id: 'shop2', displayName: 'ហាងទី២' },
    { id: 'shop3', displayName: 'ហាងទី៣' },
  ]);
  const [currentAccount, setCurrentAccount] = useState<PublicAccount | null>(null);
  const [allAccounts, setAllAccounts] = useState<PublicAccount[]>([]);

  // Owner multi-branch view switcher ('overview' | 'shop2' | 'shop3')
  const [ownerView, setOwnerView] = useState<OwnerBranchView>('overview');
  const [overviewBranches, setOverviewBranches] = useState<BranchSummary[]>([]);
  const [isOverviewLoading, setIsOverviewLoading] = useState(false);

  // Currently active shop branch for POS / Food / Reports (null only when owner is on overview)
  const activeBranch: BranchId | null = useMemo(() => {
    if (!currentAccount) return null;
    if (currentAccount.role === 'branch') return currentAccount.branchId || 'shop2';
    return ownerView === 'overview' ? null : ownerView;
  }, [currentAccount, ownerView]);

  const activeBranchLabel = useMemo(() => {
    if (!activeBranch) return '';
    const acc = allAccounts.find((a) => a.id === activeBranch);
    return acc?.displayName || (activeBranch === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣');
  }, [activeBranch, allAccounts]);

  const shop2Account = allAccounts.find((a) => a.id === 'shop2');
  const shop3Account = allAccounts.find((a) => a.id === 'shop3');

  // Navigation & UI state
  const [currentView, setCurrentView] = useState<ViewMode>('pos');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('checking');
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [pendingAppAction, setPendingAppAction] = useState<PendingAppAction | null>(null);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const cloudConfiguredRef = useRef(false);
  const lastMutationAtRef = useRef(0);

  // Branch-isolated POS state
  const [tablesList, setTablesList] = useState<string[]>([]);
  const [activeTable, setActiveTable] = useState<string>('');
  const [foodItems, setFoodItems] = useState<FoodItem[]>([]);
  const [ordersByTable, setOrdersByTable] = useState<Record<string, OrderItem[]>>({});
  const [salesReceipts, setSalesReceipts] = useState<SaleReceipt[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isFlushingQueue, setIsFlushingQueue] = useState<boolean>(false);

  // Receipt preview modal
  const [completedReceipt, setCompletedReceipt] = useState<SaleReceipt | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  // Sync theme root classes on <html>
  useEffect(() => {
    applyThemeToDocument(themeMode);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {}
  }, [themeMode]);

  // Initial auth setup check
  useEffect(() => {
    if (!isClient) return;
    let cancelled = false;
    fetchAuthStatus()
      .then((status) => {
        if (cancelled) return;
        setOwnerLinked(status.ownerLinked);
        setAuthPersistence(status.persistence);
        setAuthSchemaMissing(Boolean(status.schemaMissing));
        setAuthPermissionDenied(Boolean(status.permissionDenied));
        setAuthKeyIssue(status.keyIssue || null);
        if (Array.isArray(status.branches) && status.branches.length > 0) {
          setBranchOptions(status.branches);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOwnerLinked(false);
          setAuthPersistence('memory');
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isClient]);

  // Hydrate isolated localStorage directly on login or branch switch (zero extra effect render)
  const hydrateBranchLocal = useCallback((branchId: BranchId) => {
    const local = loadBranchLocalData(branchId);
    setTablesList(local.tablesList);
    setActiveTable(local.tablesList[0] || '');
    setFoodItems(local.foodItems);
    setOrdersByTable(local.ordersByTable);
    setSalesReceipts(local.salesReceipts);
    setExpenses(local.expenses);
    setPendingSyncCount(getOfflineQueueCount(branchId));
    setCompletedReceipt(null);
    setIsReceiptModalOpen(false);
    setSyncFeedback(null);
    setBackupFeedback(null);
  }, []);

  const handleSelectOwnerView = useCallback(
    (nextView: OwnerBranchView) => {
      setOwnerView(nextView);
      if (nextView !== 'overview') {
        hydrateBranchLocal(nextView);
      }
    },
    [hydrateBranchLocal]
  );

  const applyCloudSnapshot = useCallback(
    (
      branchId: BranchId,
      snapshot: Awaited<ReturnType<typeof fetchCloudState>>,
      ignoreStaleCheck = false
    ) => {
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

      if (!ignoreStaleCheck && Date.now() - lastMutationAtRef.current < 2500) {
        return;
      }
      // Protect unsynced offline changes from being overwritten before queue flushes
      if (!ignoreStaleCheck && getOfflineQueueCount(branchId) > 0) {
        return;
      }

      const keys = branchStorageKeys(branchId);
      if (Array.isArray(snapshot.tablesList)) {
        setTablesList(snapshot.tablesList);
        try {
          localStorage.setItem(keys.tables, JSON.stringify(snapshot.tablesList));
        } catch {}
        setActiveTable((prev) =>
          snapshot.tablesList!.includes(prev) ? prev : snapshot.tablesList![0] || ''
        );
      }
      if (Array.isArray(snapshot.foodItems)) {
        setFoodItems(snapshot.foodItems);
        try {
          localStorage.setItem(keys.foods, JSON.stringify(snapshot.foodItems));
        } catch {}
      }
      if (snapshot.ordersByTable && typeof snapshot.ordersByTable === 'object') {
        setOrdersByTable(snapshot.ordersByTable);
        try {
          localStorage.setItem(keys.orders, JSON.stringify(snapshot.ordersByTable));
        } catch {}
      }
      if (Array.isArray(snapshot.salesReceipts)) {
        setSalesReceipts(snapshot.salesReceipts);
        try {
          localStorage.setItem(keys.receipts, JSON.stringify(snapshot.salesReceipts));
        } catch {}
      }
      if (Array.isArray(snapshot.expenses)) {
        setExpenses(snapshot.expenses);
        try {
          localStorage.setItem(keys.expenses, JSON.stringify(snapshot.expenses));
        } catch {}
      }
      setLastSyncedAt(snapshot.syncedAt || Date.now());
    },
    []
  );

  // Sync Owner Overview across both shops
  const refreshOwnerOverview = useCallback(async () => {
    if (!currentAccount || currentAccount.role !== 'owner') return;
    setIsOverviewLoading(true);
    try {
      const res = await fetchOwnerOverview();
      setOverviewBranches(res.branches);
      setCloudStatus(res.status);
      cloudConfiguredRef.current = res.configured && res.status === 'connected';
      if (res.syncedAt) setLastSyncedAt(res.syncedAt);
    } catch {
      setCloudStatus('db_error');
    } finally {
      setIsOverviewLoading(false);
    }
  }, [currentAccount]);

  useEffect(() => {
    if (!isClient || !currentAccount || currentAccount.role !== 'owner' || ownerView !== 'overview') {
      return;
    }
    let cancelled = false;
    const loadOverview = async () => {
      try {
        const res = await fetchOwnerOverview();
        if (cancelled) return;
        setOverviewBranches(res.branches);
        setCloudStatus(res.status);
        cloudConfiguredRef.current = res.configured && res.status === 'connected';
        if (res.syncedAt) setLastSyncedAt(res.syncedAt);
      } catch {
        if (!cancelled) setCloudStatus('db_error');
      }
    };
    void loadOverview();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadOverview();
      }
    }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isClient, currentAccount, ownerView]);

  const flushBranchQueue = useCallback(async (branchId: BranchId) => {
    if (!cloudConfiguredRef.current && typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    const countBefore = getOfflineQueueCount(branchId);
    if (countBefore === 0) return;

    setIsFlushingQueue(true);
    try {
      const result = await flushOfflineQueue(branchId, {
        addTable: cloudAddTable,
        deleteTable: cloudDeleteTable,
        saveFood: cloudSaveFood,
        deleteFood: cloudDeleteFood,
        saveOrder: cloudSaveTableOrder,
        transferOrder: async (bId, src, dst) => (await cloudTransferOrder(bId, src, dst)) !== null,
        saveReceipt: cloudSaveReceipt,
        saveExpense: cloudSaveExpense,
        deleteExpense: cloudDeleteExpense,
      });
      setPendingSyncCount(result.remaining);
      if (result.synced > 0) {
        setLastSyncedAt(Date.now());
      }
    } finally {
      setIsFlushingQueue(false);
    }
  }, []);

  // Branch cloud polling (6s) + auto-flush offline queue on online/focus/15s
  useEffect(() => {
    if (!isClient || !currentAccount || !activeBranch) return;
    let cancelled = false;
    const branchId = activeBranch;

    const pull = async (force = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      try {
        if (getOfflineQueueCount(branchId) > 0) {
          await flushBranchQueue(branchId);
        }
        const snapshot = await fetchCloudState(branchId);
        if (!cancelled) applyCloudSnapshot(branchId, snapshot, force);
      } catch {
        if (!cancelled && cloudConfiguredRef.current === false) {
          setCloudStatus('local');
        }
      }
    };

    void pull(true);

    const intervalId = window.setInterval(() => {
      if (cloudConfiguredRef.current || getOfflineQueueCount(branchId) > 0) {
        void pull(false);
      }
    }, 6000);

    const queueIntervalId = window.setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        getOfflineQueueCount(branchId) > 0
      ) {
        void flushBranchQueue(branchId);
      }
    }, 15000);

    const handleFocus = () => {
      if (getOfflineQueueCount(branchId) > 0) void flushBranchQueue(branchId);
      if (cloudConfiguredRef.current) void pull(false);
    };
    const handleOnline = () => {
      void flushBranchQueue(branchId).then(() => pull(true));
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.clearInterval(queueIntervalId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [isClient, currentAccount, activeBranch, applyCloudSnapshot, flushBranchQueue]);

  const handleAuthenticated = (session: AuthSession) => {
    setClientAuthToken(session.token);
    setCurrentAccount(session.account);
    setAllAccounts(session.accounts);
    setAuthPersistence(session.persistence);
    setOwnerLinked(true);
    setCurrentView('pos');
    const initialView: OwnerBranchView =
      session.account.role === 'owner' ? 'overview' : session.account.branchId || 'shop2';
    setOwnerView(initialView);
    if (initialView !== 'overview') {
      hydrateBranchLocal(initialView);
    }
  };

  const handleLogout = () => {
    void signOutOwnerGoogle();
    setClientAuthToken(null);
    setCurrentAccount(null);
    setAllAccounts([]);
    setOverviewBranches([]);
    setTablesList([]);
    setActiveTable('');
    setFoodItems([]);
    setOrdersByTable({});
    setSalesReceipts([]);
    setExpenses([]);
    setPendingSyncCount(0);
    setCompletedReceipt(null);
    setIsReceiptModalOpen(false);
    setIsSettingsOpen(false);
    setSyncFeedback(null);
    setBackupFeedback(null);
    setPendingAppAction(null);
    setClosedMessage(null);
  };

  const executePullMirror = async () => {
    if (!activeBranch) {
      await refreshOwnerOverview();
      return;
    }
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const snapshot = await fetchCloudState(activeBranch);
      applyCloudSnapshot(activeBranch, snapshot, true);
      if (snapshot.configured && (!snapshot.status || snapshot.status === 'connected')) {
        if (
          Array.isArray(snapshot.tablesList) &&
          !snapshot.tablesList.includes(activeTable)
        ) {
          setActiveTable(snapshot.tablesList[0] || '');
        }
        setSyncFeedback(
          `បានទាញយក និងធ្វើសមកាលកម្ម Supabase → ${activeBranchLabel} រួចរាល់ (គ្មានស្ទួន)!`
        );
      } else {
        setSyncFeedback(
          !snapshot.configured
            ? 'មិនទាន់ភ្ជាប់ Supabase Credentials នៅលើ Server ទេ'
            : snapshot.status === 'schema_missing'
            ? 'ភ្ជាប់ Supabase បានហើយ! សូមចម្លង SQL ថ្មីទៅ Run ក្នុង SQL Editor។'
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
    if (!activeBranch) {
      return { ok: true, summary: 'ទិន្នន័យត្រូវបានរក្សាទុករួចរាល់។' };
    }
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await cloudPushSnapshot(
        activeBranch,
        {
          tablesList,
          foodItems,
          ordersByTable,
          salesReceipts,
          expenses,
        },
        'mirror'
      );
      if (res.ok) {
        clearOfflineQueue(activeBranch);
        setPendingSyncCount(0);
        setLastSyncedAt(res.syncedAt || Date.now());
        const totalDeleted =
          (res.deleted?.tables || 0) +
          (res.deleted?.foods || 0) +
          (res.deleted?.orders || 0) +
          (res.deleted?.receipts || 0) +
          (res.deleted?.expenses || 0);
        const summary =
          totalDeleted > 0
            ? `បានរក្សាទុក ${activeBranchLabel} → Supabase រួចរាល់ (គ្មានស្ទួន, បានលុបចាស់ ${totalDeleted} ជួរ)!`
            : `បានរក្សាទុក ${activeBranchLabel} → Supabase រួចរាល់ (គ្មានស្ទួន)!`;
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
    if (!activeBranch) {
      setBackupFeedback('សូមចូលទៅហាងទី២ ឬហាងទី៣ ជាមុនសិន ដើម្បីទាញយក Backup របស់ហាងនោះ។');
      return;
    }
    try {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(
        now.getHours()
      )}${pad(now.getMinutes())}`;
      const payload = {
        app: 'chak-mey-pos',
        version: 2,
        branchId: activeBranch,
        branchName: activeBranchLabel,
        exportedAt: now.toISOString(),
        tablesList,
        foodItems,
        ordersByTable,
        salesReceipts,
        expenses,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chak-mey-pos-${activeBranch}-backup-${stamp}.json`;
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
    if (!activeBranch) {
      setBackupFeedback('សូមចូលទៅហាងទី២ ឬហាងទី៣ ជាមុនសិន ដើម្បីស្ដារ Backup។');
      return;
    }
    setBackupFeedback(null);
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setBackupFeedback('ឯកសារ Backup មិនត្រឹមត្រូវទេ។');
        return;
      }
      if (
        typeof raw.branchId === 'string' &&
        (raw.branchId === 'shop2' || raw.branchId === 'shop3') &&
        raw.branchId !== activeBranch
      ) {
        setBackupFeedback(
          `ឯកសារ Backup នេះជារបស់គណនី "${raw.branchId}" មិនអាចស្ដារចូល "${activeBranch}" បានទេ (ការពារច្រឡំទិន្នន័យ)។`
        );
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

      const expensesRaw = (Array.isArray(raw.expenses) ? raw.expenses : [])
        .map((ex) => sanitizeExpense(ex))
        .filter((ex): ex is ExpenseItem => ex !== null);
      const uniqueExpenses = Array.from(new Map(expensesRaw.map((ex) => [ex.id, ex])).values());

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
          expenses: uniqueExpenses,
          exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : undefined,
        },
      });
    } catch {
      setBackupFeedback('មិនអាចអានឯកសារ Backup (.json) បានទេ។ សូមជ្រើសរើសឯកសារត្រឹមត្រូវ។');
    }
  };

  const handleRestoreBackup = async (backup: BackupPayload, nowTs: number) => {
    if (!activeBranch) return;
    const keys = branchStorageKeys(activeBranch);
    const restoredExpenses = backup.expenses || [];
    saveTablesList(backup.tablesList);
    handleUpdateFoodItems(backup.foodItems);
    setOrdersByTable(backup.ordersByTable);
    setSalesReceipts(backup.salesReceipts);
    setExpenses(restoredExpenses);
    try {
      localStorage.setItem(keys.orders, JSON.stringify(backup.ordersByTable));
      localStorage.setItem(keys.receipts, JSON.stringify(backup.salesReceipts));
      localStorage.setItem(keys.expenses, JSON.stringify(restoredExpenses));
    } catch {}
    if (!backup.tablesList.includes(activeTable)) {
      setActiveTable(backup.tablesList[0] || '');
    }
    lastMutationAtRef.current = nowTs;

    if (cloudConfiguredRef.current) {
      setIsSyncing(true);
      try {
        const res = await cloudPushSnapshot(
          activeBranch,
          {
            tablesList: backup.tablesList,
            foodItems: backup.foodItems,
            ordersByTable: backup.ordersByTable,
            salesReceipts: backup.salesReceipts,
            expenses: restoredExpenses,
          },
          'mirror'
        );
        if (res.ok) {
          setLastSyncedAt(res.syncedAt || nowTs);
          setBackupFeedback(`បានស្ដារ Backup និងធ្វើសមកាលកម្មទៅ Supabase (${activeBranchLabel}) រួចរាល់!`);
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
      let msg = 'ទិន្នន័យត្រូវបានរក្សាទុកក្នុងឧបករណ៍រួចរាល់។ អ្នកអាចបិទកម្មវិធីបានដោយសុវត្ថិភាព។';
      if (activeBranch) {
        const keys = branchStorageKeys(activeBranch);
        try {
          localStorage.setItem(keys.tables, JSON.stringify(tablesList));
          localStorage.setItem(keys.foods, JSON.stringify(foodItems));
          localStorage.setItem(keys.orders, JSON.stringify(ordersByTable));
          localStorage.setItem(keys.receipts, JSON.stringify(salesReceipts));
        } catch {}

        if (cloudConfiguredRef.current) {
          const result = await executePushMirror();
          msg = result.ok
            ? `ទិន្នន័យ ${activeBranchLabel} ត្រូវបានរក្សាទុកទៅ Supabase (គ្មានស្ទួន, លុប/អាប់ដេតតាម ID) រួចរាល់! អ្នកអាចបិទកម្មវិធីបានដោយសុវត្ថិភាព។`
            : 'មិនអាចភ្ជាប់ទៅ Supabase បានទេ ប៉ុន្តែទិន្នន័យត្រូវបានរក្សាទុកក្នុងឧបករណ៍រួចរាល់។';
        }
      }
      setIsSettingsOpen(false);
      setClosedMessage(msg);
      try {
        window.close();
      } catch {}
    }
  };

  // Number of currently occupied tables
  const occupiedTableCount = useMemo(() => {
    return Object.values(ordersByTable).filter((items) => items && items.length > 0).length;
  }, [ordersByTable]);

  // Persist branch-scoped tables list
  const saveTablesList = (next: string[]) => {
    setTablesList(next);
    if (!activeBranch) return;
    try {
      localStorage.setItem(branchStorageKeys(activeBranch).tables, JSON.stringify(next));
    } catch {}
  };

  const handleAddTable = (tableName: string) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    if (!tablesList.includes(tableName)) {
      const next = [...tablesList, tableName];
      saveTablesList(next);
      lastMutationAtRef.current = Date.now();
      const sortOrder = next.length - 1;
      if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
        void cloudAddTable(branchId, tableName, sortOrder).then((ok) => {
          if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'add-table', name: tableName, sortOrder }));
        });
      } else {
        setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'add-table', name: tableName, sortOrder }));
      }
    }
  };

  const handleDeleteTable = (tableName: string) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const keys = branchStorageKeys(branchId);
    const nextTables = tablesList.filter((t) => t !== tableName);
    saveTablesList(nextTables);

    setOrdersByTable((prev) => {
      const next = { ...prev };
      delete next[tableName];
      try {
        localStorage.setItem(keys.orders, JSON.stringify(next));
      } catch {}
      return next;
    });

    if (activeTable === tableName) {
      setActiveTable(nextTables[0] || '');
    }
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudDeleteTable(branchId, tableName).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'delete-table', name: tableName }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'delete-table', name: tableName }));
    }
  };

  const handleUpdateFoodItems = (items: FoodItem[]) => {
    setFoodItems(items);
    if (!activeBranch) return;
    try {
      localStorage.setItem(branchStorageKeys(activeBranch).foods, JSON.stringify(items));
    } catch {}
  };

  const handleAddFood = (newItem: FoodItem) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const updated = [newItem, ...foodItems];
    handleUpdateFoodItems(updated);
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudSaveFood(branchId, newItem).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-food', item: newItem }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-food', item: newItem }));
    }
  };

  const handleUpdateFood = (updatedItem: FoodItem) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const updated = foodItems.map((f) => (f.id === updatedItem.id ? updatedItem : f));
    handleUpdateFoodItems(updated);
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudSaveFood(branchId, updatedItem).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-food', item: updatedItem }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-food', item: updatedItem }));
    }
  };

  const handleDeleteFood = (id: string) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const keys = branchStorageKeys(branchId);
    const updated = foodItems.filter((f) => f.id !== id);
    handleUpdateFoodItems(updated);
    setOrdersByTable((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((tbl) => {
        next[tbl] = next[tbl].filter((it) => it.itemId !== id);
      });
      try {
        localStorage.setItem(keys.orders, JSON.stringify(next));
      } catch {}
      return next;
    });
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudDeleteFood(branchId, id).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'delete-food', foodId: id }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'delete-food', foodId: id }));
    }
  };

  const handleUpdateTableOrder = (table: string, newItems: OrderItem[]) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const keys = branchStorageKeys(branchId);
    setOrdersByTable((prev) => {
      const next = { ...prev, [table]: newItems };
      try {
        localStorage.setItem(keys.orders, JSON.stringify(next));
      } catch {}
      return next;
    });
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudSaveTableOrder(branchId, table, newItems).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-order', tableName: table, items: newItems }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-order', tableName: table, items: newItems }));
    }
  };

  const handleTransferTableOrder = (sourceTable: string, targetTable: string) => {
    if (!activeBranch || sourceTable === targetTable) return;
    const branchId = activeBranch;
    const keys = branchStorageKeys(branchId);
    const sourceItems = ordersByTable[sourceTable] || [];
    if (sourceItems.length === 0) return;

    setOrdersByTable((prev) => {
      const targetItems = prev[targetTable] || [];
      const merged: OrderItem[] = [...targetItems];

      sourceItems.forEach((sItem) => {
        const existingIdx = merged.findIndex(
          (tItem) =>
            tItem.itemId === sItem.itemId &&
            (tItem.note || '') === (sItem.note || '') &&
            tItem.sellingPrice === sItem.sellingPrice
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
        localStorage.setItem(keys.orders, JSON.stringify(next));
      } catch {}
      return next;
    });

    if (!tablesList.includes(targetTable)) {
      saveTablesList([...tablesList, targetTable]);
    }
    setActiveTable(targetTable);
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudTransferOrder(branchId, sourceTable, targetTable).then((res) => {
        if (res === null) {
          setPendingSyncCount(
            enqueueOfflineOp(branchId, { type: 'transfer-order', sourceTable, targetTable })
          );
        }
      });
    } else {
      setPendingSyncCount(
        enqueueOfflineOp(branchId, { type: 'transfer-order', sourceTable, targetTable })
      );
    }
  };

  const handleCompleteSale = (receipt: SaleReceipt) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const keys = branchStorageKeys(branchId);
    const updatedReceipts = [receipt, ...salesReceipts];
    setSalesReceipts(updatedReceipts);
    try {
      localStorage.setItem(keys.receipts, JSON.stringify(updatedReceipts));
    } catch {}

    setOrdersByTable((prev) => {
      const next = { ...prev, [receipt.tableNo]: [] };
      try {
        localStorage.setItem(keys.orders, JSON.stringify(next));
      } catch {}
      return next;
    });

    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudSaveReceipt(branchId, receipt).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-receipt', receipt }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-receipt', receipt }));
    }

    setCompletedReceipt(receipt);
    setIsReceiptModalOpen(true);
  };

  const handleAddExpense = (expense: ExpenseItem) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const next = [expense, ...expenses];
    setExpenses(next);
    try {
      localStorage.setItem(branchStorageKeys(branchId).expenses, JSON.stringify(next));
    } catch {}
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudSaveExpense(branchId, expense).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-expense', expense }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'save-expense', expense }));
    }
  };

  const handleDeleteExpense = (id: string) => {
    if (!activeBranch) return;
    const branchId = activeBranch;
    const next = expenses.filter((ex) => ex.id !== id);
    setExpenses(next);
    try {
      localStorage.setItem(branchStorageKeys(branchId).expenses, JSON.stringify(next));
    } catch {}
    lastMutationAtRef.current = Date.now();
    if (cloudConfiguredRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
      void cloudDeleteExpense(branchId, id).then((ok) => {
        if (!ok) setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'delete-expense', expenseId: id }));
      });
    } else {
      setPendingSyncCount(enqueueOfflineOp(branchId, { type: 'delete-expense', expenseId: id }));
    }
  };

  // Loading state before checking auth status
  if (!isClient || authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center font-['Kantumruy_Pro',sans-serif]">
        <div
          className="flex flex-col items-center gap-3 p-6 rounded-2xl border theme-card"
          style={{
            backgroundColor: 'var(--t-surface-card)',
            borderColor: 'var(--t-border-card)',
          }}
        >
          <Loader2 className="w-7 h-7 animate-spin" style={{ color: 'var(--t-accent)' }} />
          <p className="text-xs font-semibold" style={{ color: 'var(--t-text-muted)' }}>
            កំពុងផ្ទុក អាហារដ្ឋាន ចឹកមី...
          </p>
        </div>
      </div>
    );
  }

  // Unauthenticated gate: Owner Gmail Sign-In & Branch username/password login (no setup screen)
  if (!currentAccount) {
    return (
      <LoginScreen
        ownerLinked={ownerLinked}
        persistence={authPersistence}
        branches={branchOptions}
        schemaMissing={authSchemaMissing}
        permissionDenied={authPermissionDenied}
        keyIssue={authKeyIssue}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col font-['Kantumruy_Pro',sans-serif]">
      {/* Top Header */}
      <Navbar
        currentView={currentView}
        activeTable={activeTable}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onRequestCloseApp={() => setPendingAppAction({ type: 'close-app' })}
        accountName={currentAccount.username}
        accountRole={currentAccount.role}
        activeShopName={
          currentAccount.role === 'owner'
            ? ownerView === 'overview'
              ? `${currentAccount.displayName} (មើលទាំង ២ ហាង)`
              : `${currentAccount.displayName} · ${activeBranchLabel}`
            : currentAccount.displayName
        }
        onLogout={handleLogout}
      />

      {/* Owner-Only Branch Switcher (Hidden completely from Shop 2 and Shop 3!) */}
      {currentAccount.role === 'owner' && (
        <div
          className="no-print border-b px-3 sm:px-6 py-2"
          style={{
            backgroundColor: 'var(--t-surface-nested)',
            borderColor: 'var(--t-border)',
          }}
        >
          <div className="max-w-7xl mx-auto flex items-center gap-1.5 overflow-x-auto scrollbar-thin">
            <button
              type="button"
              onClick={() => handleSelectOwnerView('overview')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                ownerView === 'overview' ? 'theme-cta border-transparent' : ''
              }`}
              style={
                ownerView === 'overview'
                  ? undefined
                  : {
                      backgroundColor: 'var(--t-surface-card)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-secondary)',
                    }
              }
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>សរុបម្ចាស់ (២ ហាង)</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectOwnerView('shop2')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                ownerView === 'shop2' ? 'theme-cta border-transparent' : ''
              }`}
              style={
                ownerView === 'shop2'
                  ? undefined
                  : {
                      backgroundColor: 'var(--t-surface-card)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-secondary)',
                    }
              }
            >
              <Store className="w-3.5 h-3.5" />
              <span>{shop2Account?.displayName || 'ហាងទី២'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectOwnerView('shop3')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                ownerView === 'shop3' ? 'theme-cta border-transparent' : ''
              }`}
              style={
                ownerView === 'shop3'
                  ? undefined
                  : {
                      backgroundColor: 'var(--t-surface-card)',
                      borderColor: 'var(--t-border-strong)',
                      color: 'var(--t-text-secondary)',
                    }
              }
            >
              <Store className="w-3.5 h-3.5" />
              <span>{shop3Account?.displayName || 'ហាងទី៣'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main View Area */}
      <main className="flex-1 pb-24">
        {currentAccount.role === 'owner' && ownerView === 'overview' ? (
          <OwnerOverview
            branches={overviewBranches}
            cloudStatus={cloudStatus}
            isLoading={isOverviewLoading}
            onRefresh={() => void refreshOwnerOverview()}
            onEnterBranch={(branchId) => {
              handleSelectOwnerView(branchId);
              setCurrentView('pos');
            }}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        ) : (
          <>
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
              <ReportsView
                salesReceipts={salesReceipts}
                expenses={expenses}
                onAddExpense={handleAddExpense}
                onDeleteExpense={handleDeleteExpense}
                branchLabel={activeBranchLabel || activeBranch || 'chak-mey'}
                themeMode={themeMode}
              />
            )}
          </>
        )}
      </main>

      {/* Bottom Navigation Bar (shown when inside a shop) */}
      {activeBranch && (
        <BottomNav
          currentView={currentView}
          onViewChange={(v) => setCurrentView(v)}
          occupiedTableCount={occupiedTableCount}
        />
      )}

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        themeMode={themeMode}
        onChangeTheme={setThemeMode}
        cloudStatus={cloudStatus}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncPull={activeBranch ? () => setPendingAppAction({ type: 'pull-mirror' }) : () => void refreshOwnerOverview()}
        onSyncPush={activeBranch ? () => setPendingAppAction({ type: 'push-mirror' }) : undefined}
        onExportBackup={activeBranch ? handleExportBackup : undefined}
        onImportBackupFile={activeBranch ? handleImportBackupFile : undefined}
        backupFeedback={backupFeedback}
        syncFeedback={syncFeedback}
        currentAccount={currentAccount}
        accounts={allAccounts}
        onAccountsUpdated={(nextCurr, nextAll) => {
          setCurrentAccount(nextCurr);
          setAllAccounts(nextAll);
          const updatedBranches: BranchOption[] = (['shop2', 'shop3'] as const).map((branchId) => {
            const found = nextAll.find((a) => a.id === branchId);
            return {
              id: branchId,
              displayName: found?.displayName || (branchId === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣'),
            };
          });
          setBranchOptions(updatedBranches);
        }}
        onLogout={handleLogout}
        activeBranchLabel={activeBranchLabel || currentAccount.displayName}
        activeBranchId={activeBranch}
        pendingSyncCount={pendingSyncCount}
        isFlushingQueue={isFlushingQueue}
        onRetryQueue={activeBranch ? () => void flushBranchQueue(activeBranch) : undefined}
      />

      {/* Offline / Pending Sync Queue Indicator (shown when activeBranch has queued ops) */}
      {activeBranch && pendingSyncCount > 0 && (
        <OfflineIndicator
          pendingCount={pendingSyncCount}
          isFlushing={isFlushingQueue}
          onRetrySync={() => void flushBranchQueue(activeBranch)}
        />
      )}

      {/* Checkout Receipt Modal */}
      <ReceiptModal
        receipt={completedReceipt}
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
      />

      {/* Close App / Sync Mirror / Backup Restore Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(pendingAppAction)}
        title={
          pendingAppAction?.type === 'close-app'
            ? 'បញ្ជាក់ការបិទកម្មវិធី'
            : pendingAppAction?.type === 'push-mirror'
            ? `បញ្ជាក់ Local → Supabase (${activeBranchLabel})`
            : pendingAppAction?.type === 'pull-mirror'
            ? `បញ្ជាក់ Supabase → Local (${activeBranchLabel})`
            : `បញ្ជាក់ការស្ដារ Backup (${activeBranchLabel})`
        }
        message={
          pendingAppAction?.type === 'close-app'
            ? `តើលោកអ្នកពិតជាចង់បិទកម្មវិធី ហើយរក្សាទុកទិន្នន័យចុងក្រោយរបស់ "${activeBranchLabel || currentAccount.displayName}" ទៅ Supabase មែនទេ?`
            : pendingAppAction?.type === 'push-mirror'
            ? `តើលោកអ្នកចង់រក្សាទុកទិន្នន័យ Local របស់ "${activeBranchLabel}" ទៅ Supabase មែនទេ?`
            : pendingAppAction?.type === 'pull-mirror'
            ? `តើលោកអ្នកចង់ទាញយកទិន្នន័យពី Supabase មកជំនួសទិន្នន័យ Local របស់ "${activeBranchLabel}" មែនទេ?`
            : pendingAppAction?.type === 'restore-backup'
            ? `រកឃើញ៖ តុ ${pendingAppAction.backup.tablesList.length}, មុខម្ហូប ${pendingAppAction.backup.foodItems.length}, វិក្កយបត្រ ${pendingAppAction.backup.salesReceipts.length}។ តើលោកអ្នកចង់ស្ដារទិន្នន័យនេះចូល "${activeBranchLabel}" មែនទេ?`
            : ''
        }
        warningText={
          pendingAppAction?.type === 'close-app' || pendingAppAction?.type === 'push-mirror'
            ? 'មិនស្ទួនទិន្នន័យ៖ ID ដូចគ្នានឹងត្រូវអាប់ដេត ហើយទិន្នន័យដែលបានលុបនៅ Local នឹងត្រូវលុបចេញពី Supabase ដូចគ្នា (មិនប៉ះពាល់ហាងផ្សេង)។'
            : pendingAppAction?.type === 'pull-mirror'
            ? 'មិនស្ទួនទិន្នន័យ៖ ទិន្នន័យក្នុង Local របស់ហាងនេះនឹងត្រូវអាប់ដេត និងលុបឲ្យដូច Supabase ទាំងស្រុង។'
            : 'ទិន្នន័យបច្ចុប្បន្នរបស់ហាងនេះ (និង Supabase បើបានភ្ជាប់) នឹងត្រូវជំនួសដោយឯកសារ Backup នេះ។'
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

      {/* Safe Exit Saved Overlay */}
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
            <button
              type="button"
              onClick={() => setClosedMessage(null)}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold theme-cta"
            >
              <Power className="w-3.5 h-3.5" />
              <span>បើកកម្មវិធីបន្ត</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
