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
  totalRevenue: number;
  totalProfit: number;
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

export interface AuthStatusResponse {
  setupRequired: boolean;
  persistence: 'supabase' | 'memory';
  schemaMissing?: boolean;
}
