import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { getSupabaseKeyRole, getSupabaseServerClient } from './supabase-server';
import type { AccountId, AccountRole, BranchId, PublicAccount } from './auth-types';

export interface StoredAccountRecord {
  id: AccountId;
  role: AccountRole;
  branch_id: BranchId | null;
  display_name: string;
  username: string;
  owner_email?: string | null;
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

const DEFAULT_OWNER_EMAIL = 'samnangkeo100221@gmail.com';
const DEFAULT_OWNER_INITIAL_PASSWORD = '5432426kEO*';

const DEFAULT_BRANCH_PINS: Record<BranchId, string> = {
  shop2: '2468',
  shop3: '1357',
};

const g = globalThis as typeof globalThis & {
  __chakMeySessionSecret?: string;
  __chakMeyMemoryAccounts?: Map<AccountId, StoredAccountRecord>;
  __chakMeyLoginAttempts?: Map<string, number[]>;
  __chakMeyDefaultBranchHashes?: Partial<Record<BranchId, string>>;
  __chakMeyDefaultOwnerHash?: string;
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
  return raw.trim().toLowerCase().slice(0, 120);
}

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().slice(0, 120);
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) && raw.length <= 120;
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

export function hasConfiguredPassword(storedHash: string): boolean {
  return typeof storedHash === 'string' && storedHash.startsWith('scrypt$');
}

function getDefaultBranchPasswordHash(branchId: BranchId): string {
  if (!g.__chakMeyDefaultBranchHashes) {
    g.__chakMeyDefaultBranchHashes = {};
  }
  if (!g.__chakMeyDefaultBranchHashes[branchId]) {
    g.__chakMeyDefaultBranchHashes[branchId] = hashPassword(DEFAULT_BRANCH_PINS[branchId]);
  }
  return g.__chakMeyDefaultBranchHashes[branchId]!;
}

function getDefaultOwnerPasswordHash(): string {
  if (!g.__chakMeyDefaultOwnerHash) {
    g.__chakMeyDefaultOwnerHash = hashPassword(DEFAULT_OWNER_INITIAL_PASSWORD);
  }
  return g.__chakMeyDefaultOwnerHash;
}

function getInitialOwnerEmail(): string {
  const envEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  return envEmail && isValidEmail(envEmail) ? envEmail : DEFAULT_OWNER_EMAIL;
}

export function createDefaultOwnerRecord(nowIso: string): StoredAccountRecord {
  const initialEmail = getInitialOwnerEmail();
  return {
    id: 'owner',
    role: 'owner',
    branch_id: null,
    display_name: 'ម្ចាស់ហាង',
    username: initialEmail,
    owner_email: initialEmail,
    password_hash: getDefaultOwnerPasswordHash(),
    session_version: 1,
    updated_at: nowIso,
  };
}

/**
 * Ensures owner, shop2, and shop3 always exist and have usable scrypt password hashes:
 * uses the saved DB password hash if configured, otherwise falls back to the initial default hash.
 */
function ensureDefaultBranchAccounts(accounts: StoredAccountRecord[]): StoredAccountRecord[] {
  const nowIso = new Date().toISOString();
  const next = accounts.map((acc) => {
    if (acc.role === 'owner') {
      const email =
        acc.owner_email && acc.owner_email.includes('@')
          ? acc.owner_email.trim().toLowerCase()
          : acc.username && acc.username.includes('@')
          ? acc.username.trim().toLowerCase()
          : getInitialOwnerEmail();
      return {
        ...acc,
        owner_email: email,
        username: acc.username && acc.username.includes('@') ? acc.username.trim().toLowerCase() : email,
        password_hash: hasConfiguredPassword(acc.password_hash)
          ? acc.password_hash
          : getDefaultOwnerPasswordHash(),
      };
    }
    if (
      acc.role === 'branch' &&
      acc.branch_id &&
      !hasConfiguredPassword(acc.password_hash)
    ) {
      return {
        ...acc,
        password_hash: getDefaultBranchPasswordHash(acc.branch_id),
      };
    }
    return acc;
  });

  if (!next.some((a) => a.id === 'owner')) {
    next.unshift(createDefaultOwnerRecord(nowIso));
  }

  (['shop2', 'shop3'] as const).forEach((branchId) => {
    if (!next.some((a) => a.id === branchId)) {
      next.push(createPlaceholderBranchRecord(branchId, nowIso));
    }
  });

  return next;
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

export function getLinkedOwnerEmail(owner: StoredAccountRecord | undefined): string | null {
  if (owner?.owner_email && owner.owner_email.includes('@')) {
    return owner.owner_email.trim().toLowerCase();
  }
  if (owner?.username && owner.username.includes('@')) {
    return owner.username.trim().toLowerCase();
  }
  const envEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  if (envEmail && envEmail.includes('@')) return envEmail;
  return null;
}

export function toPublicAccount(row: StoredAccountRecord): PublicAccount {
  const linkedEmail =
    row.role === 'owner' ? getLinkedOwnerEmail(row) : null;
  return {
    id: row.id,
    role: row.role,
    branchId: row.branch_id,
    displayName: row.display_name,
    username: row.username,
    ...(row.role === 'owner' ? { email: linkedEmail } : {}),
    hasPassword: hasConfiguredPassword(row.password_hash),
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
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    (msg.includes('pos_accounts') && msg.includes('schema cache'))
  );
}

function isMissingColumnErr(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42703' || err.code === 'PGRST204') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('owner_email') && (msg.includes('column') || msg.includes('schema cache'));
}

function isPermissionDeniedErr(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42501' || err.code === 'PGRST301') return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('permission denied') || msg.includes('row-level security');
}

function detectKeyIssue(): 'anon_key' | 'missing_grant' {
  return getSupabaseKeyRole() === 'anon' ? 'anon_key' : 'missing_grant';
}

function toUniformAccountRow(r: StoredAccountRecord, includeOwnerEmail: boolean) {
  const base = {
    id: r.id,
    role: r.role,
    branch_id: r.branch_id ?? null,
    display_name: r.display_name,
    username: r.username,
    password_hash: r.password_hash,
    session_version: r.session_version,
    updated_at: r.updated_at,
  };
  if (includeOwnerEmail) {
    return {
      ...base,
      owner_email: r.owner_email ?? null,
    };
  }
  return base;
}

export async function loadAccountsFromStore(): Promise<{
  accounts: StoredAccountRecord[];
  persistence: 'supabase' | 'memory';
  schemaMissing: boolean;
  permissionDenied: boolean;
  keyIssue: 'anon_key' | 'missing_grant' | null;
}> {
  const supabase = getSupabaseServerClient();
  if (supabase) {
    const withEmail = await supabase
      .from('pos_accounts')
      .select(
        'id, role, branch_id, display_name, username, owner_email, password_hash, session_version, updated_at'
      )
      .order('id', { ascending: true });

    if (!withEmail.error) {
      const rows = (withEmail.data || []) as StoredAccountRecord[];
      return {
        accounts: ensureDefaultBranchAccounts(rows),
        persistence: 'supabase',
        schemaMissing: false,
        permissionDenied: false,
        keyIssue: null,
      };
    }

    if (isPermissionDeniedErr(withEmail.error)) {
      const mem = Array.from(getMemoryAccounts().values());
      return {
        accounts: ensureDefaultBranchAccounts(mem),
        persistence: 'memory',
        schemaMissing: false,
        permissionDenied: true,
        keyIssue: detectKeyIssue(),
      };
    }

    if (isMissingColumnErr(withEmail.error)) {
      const legacy = await supabase
        .from('pos_accounts')
        .select('id, role, branch_id, display_name, username, password_hash, session_version, updated_at')
        .order('id', { ascending: true });
      if (!legacy.error) {
        const rows = (legacy.data || []) as StoredAccountRecord[];
        return {
          accounts: ensureDefaultBranchAccounts(rows),
          persistence: 'supabase',
          schemaMissing: false,
          permissionDenied: false,
          keyIssue: null,
        };
      }
      if (isPermissionDeniedErr(legacy.error)) {
        const mem = Array.from(getMemoryAccounts().values());
        return {
          accounts: ensureDefaultBranchAccounts(mem),
          persistence: 'memory',
          schemaMissing: false,
          permissionDenied: true,
          keyIssue: detectKeyIssue(),
        };
      }
      if (isMissingTableErr(legacy.error)) {
        const mem = Array.from(getMemoryAccounts().values());
        return {
          accounts: ensureDefaultBranchAccounts(mem),
          persistence: 'memory',
          schemaMissing: true,
          permissionDenied: false,
          keyIssue: null,
        };
      }
    }

    if (isMissingTableErr(withEmail.error)) {
      const mem = Array.from(getMemoryAccounts().values());
      return {
        accounts: ensureDefaultBranchAccounts(mem),
        persistence: 'memory',
        schemaMissing: true,
        permissionDenied: false,
        keyIssue: null,
      };
    }
  }
  const mem = Array.from(getMemoryAccounts().values());
  return {
    accounts: ensureDefaultBranchAccounts(mem),
    persistence: 'memory',
    schemaMissing: false,
    permissionDenied: false,
    keyIssue: null,
  };
}

export async function saveAccountsToStore(
  records: StoredAccountRecord[]
): Promise<{
  ok: boolean;
  persistence: 'supabase' | 'memory';
  schemaMissing?: boolean;
  permissionDenied?: boolean;
  keyIssue?: 'anon_key' | 'missing_grant' | null;
  error?: string;
}> {
  const supabase = getSupabaseServerClient();
  if (supabase) {
    // PostgREST requires EVERY object in an upsert array to have the exact same keys
    const uniformWithEmail = records.map((r) => toUniformAccountRow(r, true));
    const withEmail = await supabase
      .from('pos_accounts')
      .upsert(uniformWithEmail, { onConflict: 'id' });
    if (!withEmail.error) {
      const mem = getMemoryAccounts();
      records.forEach((r) => mem.set(r.id, r));
      return { ok: true, persistence: 'supabase', schemaMissing: false, permissionDenied: false, keyIssue: null };
    }

    if (isPermissionDeniedErr(withEmail.error)) {
      const mem = getMemoryAccounts();
      records.forEach((r) => mem.set(r.id, r));
      return {
        ok: true,
        persistence: 'memory',
        schemaMissing: false,
        permissionDenied: true,
        keyIssue: detectKeyIssue(),
      };
    }

    if (isMissingTableErr(withEmail.error)) {
      const mem = getMemoryAccounts();
      records.forEach((r) => mem.set(r.id, r));
      return { ok: true, persistence: 'memory', schemaMissing: true, permissionDenied: false, keyIssue: null };
    }

    if (isMissingColumnErr(withEmail.error)) {
      const uniformLegacy = records.map((r) => toUniformAccountRow(r, false));
      const legacy = await supabase
        .from('pos_accounts')
        .upsert(uniformLegacy, { onConflict: 'id' });
      if (!legacy.error) {
        const mem = getMemoryAccounts();
        records.forEach((r) => mem.set(r.id, r));
        return { ok: true, persistence: 'supabase', schemaMissing: false, permissionDenied: false, keyIssue: null };
      }
      if (isPermissionDeniedErr(legacy.error)) {
        const mem = getMemoryAccounts();
        records.forEach((r) => mem.set(r.id, r));
        return {
          ok: true,
          persistence: 'memory',
          schemaMissing: false,
          permissionDenied: true,
          keyIssue: detectKeyIssue(),
        };
      }
      if (isMissingTableErr(legacy.error)) {
        const mem = getMemoryAccounts();
        records.forEach((r) => mem.set(r.id, r));
        return { ok: true, persistence: 'memory', schemaMissing: true, permissionDenied: false, keyIssue: null };
      }
      return { ok: false, persistence: 'supabase', error: `${legacy.error.code || 'DB'}: ${legacy.error.message}` };
    }

    return {
      ok: false,
      persistence: 'supabase',
      error: `${withEmail.error.code || 'DB'}: ${withEmail.error.message}`,
    };
  }
  const mem = getMemoryAccounts();
  records.forEach((r) => mem.set(r.id, r));
  return { ok: true, persistence: 'memory', schemaMissing: false, permissionDenied: false, keyIssue: null };
}

export function createPlaceholderBranchRecord(
  branchId: BranchId,
  nowIso: string
): StoredAccountRecord {
  return {
    id: branchId,
    role: 'branch',
    branch_id: branchId,
    display_name: branchId === 'shop2' ? 'ហាងទី២' : 'ហាងទី៣',
    username: branchId,
    owner_email: null,
    password_hash: getDefaultBranchPasswordHash(branchId),
    session_version: 1,
    updated_at: nowIso,
  };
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
