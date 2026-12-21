export type AccountId = 'owner' | 'shop2' | 'shop3';
export type BranchId = 'shop2' | 'shop3';
export type AccountRole = 'owner' | 'branch';
export type OwnerBranchView = 'overview' | BranchId;

export interface PublicAccount {
  id: AccountId;
  role: AccountRole;
  branchId: BranchId | null;
  displayName: string;
  username: string;
  email?: string | null;
  hasPassword?: boolean;
}

export interface AuthSession {
  token: string;
  account: PublicAccount;
  accounts: PublicAccount[];
  persistence: 'supabase' | 'memory';
  expiresAt: number;
}

export interface BranchSummary {
  branchId: BranchId;
  displayName: string;
  username: string;
  tablesCount: number;
  occupiedTables: number;
  foodsCount: number;
  totalUnpaid: number;
  receiptsCount: number;
  todayReceiptsCount: number;
  todayRevenue: number;
  todayProfit: number;
  todayExpenses?: number;
  todayNetProfit?: number;
  totalRevenue: number;
  totalProfit: number;
  totalExpenses?: number;
  totalNetProfit?: number;
  recentReceipts: Array<{
    id: string;
    invoiceNo: string;
    timestamp: number;
    tableNo: string;
    totalAmount: number;
    totalProfit: number;
    paymentMethod: 'cash' | 'khqr' | 'card';
  }>;
}

export interface BranchOption {
  id: BranchId;
  displayName: string;
}

export interface AuthStatusResponse {
  ownerLinked: boolean;
  persistence: 'supabase' | 'memory';
  branches?: BranchOption[];
  schemaMissing?: boolean;
  permissionDenied?: boolean;
  keyIssue?: 'anon_key' | 'missing_grant' | null;
}
