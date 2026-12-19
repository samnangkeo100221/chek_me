import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { getSupabaseServerClient } from './supabase-server';
import type { AccountId, AccountRole, BranchId, PublicAccount } from './auth-types';

export interface StoredAccountRecord {
  id: AccountId;
  role: AccountRole;
  branch_id: BranchId | null;
  display_name: string;
  username: string;
  password_hash: string;
  session_version: number;
  updated_at: string;
}

interface TokenPayload {
  sub: AccountId;
  role: AccountRole;
  branchId: BranchId | null;
  username: string;
  ver: number;
  iat: number;
  exp: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const LOGIN_WINDOW_MS = 1000 * 60 * 10; // 10 minutes
const MAX_FAILED_ATTEMPTS = 8;

const VALID_ACCOUNT_IDS = new Set<AccountId>(['owner', 'shop2', 'shop3']);
const VALID_BRANCH_IDS = new Set<BranchId>(['shop2', 'shop3']);

const g = globalThis as typeof globalThis & {
  __chakMeySessionSecret?: string;
  __chakMeyMemoryAccounts?: Map<AccountId, StoredAccountRecord>;
  __chakMeyLoginAttempts?: Map<string, number[]>;
};

function getSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  if (!g.__chakMeySessionSecret) {
    g.__chakMeySessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return g.__chakMeySessionSecret;
}

function getMemoryAccounts(): Map<AccountId, StoredAccountRecord> {
  if (!g.__chakMeyMemoryAccounts) {
    g.__chakMeyMemoryAccounts = new Map<AccountId, StoredAccountRecord>();
  }
  return g.__chakMeyMemoryAccounts;
}

function getLoginAttemptStore(): Map<string, number[]> {
  if (!g.__chakMeyLoginAttempts) {
    g.__chakMeyLoginAttempts = new Map<string, number[]>();
  }
  return g.__chakMeyLoginAttempts;
}

export function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().slice(0, 60);
}

export function sanitizeDisplayName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 80);
  return cleaned || fallback;
}

export function isValidPassword(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 4 && raw.length <= 128;
}

export function isValidUsername(raw: string): boolean {
  return raw.length >= 2 && raw.length <= 60 && !/\s/.test(raw);
}

export function isValidAccountId(raw: unknown): raw is AccountId {
  return typeof raw === 'string' && VALID_ACCOUNT_IDS.has(raw as AccountId);
}

export function isValidBranchId(raw: unknown): raw is BranchId {
  return typeof raw === 'string' && VALID_BRANCH_IDS.has(raw as BranchId);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hexHash] = parts;
    if (!salt || !hexHash) return false;
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signSessionToken(account: StoredAccountRecord): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const payload: TokenPayload = {
    sub: account.id,
    role: account.role,
    branchId: account.branch_id,
    username: account.username,
    ver: account.session_version,
    iat: now,
    exp: expiresAt,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAt };
}

function verifyTokenSignature(token: string): TokenPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedPayload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encodedPayload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as TokenPayload;
    if (!parsed || !isValidAccountId(parsed.sub)) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    if (typeof parsed.ver !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicAccount(row: StoredAccountRecord): PublicAccount {
  return {
    id: row.id,
    role: row.role,
    branchId: row.branch_id,
    displayName: row.display_name,
    username: row.username,
  };
}

export function checkRateLimit(key: string): boolean {
  const store = getLoginAttemptStore();
  const now = Date.now();
  const list = (store.get(key) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  store.set(key, list);
  return list.length < MAX_FAILED_ATTEMPTS;
}

export function recordFailedLogin(key: string): void {
  const store = getLoginAttemptStore();
  const now = Date.now();
  const list = (store.get(key) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  list.push(now);
  store.set(key, list);
}

export function clearFailedLogins(key: string): void {
  getLoginAttemptStore().delete(key);
}

export function getClientRateKey(req: NextRequest, username: string): string {
  const fwd = req.headers.get('x-forwarded-for') || '';
  const ip = fwd.split(',')[0]?.trim() || 'local';
  return `${ip}::${username || '_'}`;
}

function isMissingTableErr(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('could not find the table');
}

export async function loadAccountsFromStore(): Promise<{
  accounts: StoredAccountRecord[];
  persistence: 'supabase' | 'memory';
  schemaMissing: boolean;
}> {
  const supabase = getSupabaseServerClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('pos_accounts')
      .select('id, role, branch_id, display_name, username, password_hash, session_version, updated_at')
      .order('id', { ascending: true });

    if (!error) {
      const rows = (data || []) as StoredAccountRecord[];
      return { accounts: rows, persistence: 'supabase', schemaMissing: false };
    }
    if (isMissingTableErr(error)) {
      const mem = Array.from(getMemoryAccounts().values());
      return { accounts: mem, persistence: 'memory', schemaMissing: true };
    }
  }
  const mem = Array.from(getMemoryAccounts().values());
  return { accounts: mem, persistence: 'memory', schemaMissing: false };
}

export async function saveAccountsToStore(
  records: StoredAccountRecord[]
): Promise<{ ok: boolean; persistence: 'supabase' | 'memory'; error?: string }> {
  const supabase = getSupabaseServerClient();
  if (supabase) {
    const { error } = await supabase.from('pos_accounts').upsert(records, { onConflict: 'id' });
    if (!error) {
      return { ok: true, persistence: 'supabase' };
    }
    if (!isMissingTableErr(error)) {
      return { ok: false, persistence: 'supabase', error: error.message };
    }
  }
  const mem = getMemoryAccounts();
  records.forEach((r) => mem.set(r.id, r));
  return { ok: true, persistence: 'memory' };
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export interface AuthContext {
  account: StoredAccountRecord;
  allAccounts: StoredAccountRecord[];
  persistence: 'supabase' | 'memory';
  schemaMissing: boolean;
}

export async function requireRequestAuth(req: NextRequest): Promise<AuthContext | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  const payload = verifyTokenSignature(token);
  if (!payload) return null;

  const { accounts, persistence, schemaMissing } = await loadAccountsFromStore();
  const match = accounts.find((a) => a.id === payload.sub);
  if (!match) return null;
  if (match.session_version !== payload.ver) return null;

  return {
    account: match,
    allAccounts: accounts,
    persistence,
    schemaMissing,
  };
}

/**
 * Enforces strict multi-tenant branch isolation on the server:
 * - Branch accounts ('shop2', 'shop3') can NEVER read or mutate another branch.
 * - Owner account ('owner') can access 'shop2' or 'shop3' explicitly.
 */
export function resolveAuthorizedBranch(
  auth: AuthContext,
  requestedBranch: unknown
): BranchId | null {
  if (auth.account.role === 'branch') {
    return auth.account.branch_id;
  }
  if (isValidBranchId(requestedBranch)) {
    return requestedBranch;
  }
  return 'shop2';
}
