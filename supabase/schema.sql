-- =====================================================================
-- អាហារដ្ឋាន ចឹកមី (Chak Mey Restaurant · POS) - Multi-Account Supabase Schema
-- Run this SQL in: Supabase Dashboard -> SQL Editor -> New query
-- Supports 3 accounts: owner (full access to both shops), shop2, shop3.
-- Shop 2 and Shop 3 are completely isolated via branch_id.
-- Safe to re-run on both fresh and existing databases!
-- =====================================================================

-- 1. Accounts table (Owner linked to Gmail; Shop 2 & Shop 3 use username + scrypt password hash managed only by owner)
create table if not exists public.pos_accounts (
  id text primary key check (id in ('owner', 'shop2', 'shop3')),
  role text not null check (role in ('owner', 'branch')),
  branch_id text check (branch_id is null or branch_id in ('shop2', 'shop3')),
  display_name text not null,
  username text not null unique,
  owner_email text,
  password_hash text not null,
  session_version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.pos_accounts add column if not exists owner_email text;

-- 2. Tables list (isolated per branch_id: 'shop2' | 'shop3')
create table if not exists public.pos_tables (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (branch_id, name)
);

-- 3. Food menu items (isolated per branch_id)
create table if not exists public.pos_foods (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  id text not null,
  name text not null,
  category text not null default 'ផ្សេងៗ',
  initial_letter text not null default '',
  image text not null default '',
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  selling_price numeric(12, 2) not null default 0 check (selling_price >= 0),
  available boolean not null default true,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at timestamptz not null default now(),
  primary key (branch_id, id)
);

-- 4. Active table orders (isolated per branch_id)
create table if not exists public.pos_table_orders (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  table_name text not null,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (branch_id, table_name)
);

-- 5. Completed sales receipts (isolated per branch_id)
create table if not exists public.pos_receipts (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  id text not null,
  invoice_no text not null,
  "timestamp" bigint not null,
  table_no text not null,
  items jsonb not null default '[]'::jsonb,
  total_amount numeric(14, 2) not null default 0 check (total_amount >= 0),
  total_cost numeric(14, 2) not null default 0 check (total_cost >= 0),
  total_profit numeric(14, 2) not null default 0,
  cash_received numeric(14, 2) not null default 0 check (cash_received >= 0),
  change_amount numeric(14, 2) not null default 0 check (change_amount >= 0),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'khqr', 'card')),
  notes text,
  created_at timestamptz not null default now(),
  primary key (branch_id, id)
);

-- 6. Daily expenses (isolated per branch_id) for true net profit
create table if not exists public.pos_expenses (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  id text not null,
  title text not null,
  category text not null default 'ផ្សេងៗ',
  amount numeric(14, 2) not null default 0 check (amount >= 0),
  expense_date text not null,
  notes text,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at timestamptz not null default now(),
  primary key (branch_id, id)
);

-- Non-destructive migration for existing single-branch tables
alter table public.pos_tables add column if not exists branch_id text not null default 'shop2';
alter table public.pos_foods add column if not exists branch_id text not null default 'shop2';
alter table public.pos_table_orders add column if not exists branch_id text not null default 'shop2';
alter table public.pos_receipts add column if not exists branch_id text not null default 'shop2';
alter table public.pos_receipts add column if not exists subtotal_amount numeric(14, 2);
alter table public.pos_receipts add column if not exists discount_type text;
alter table public.pos_receipts add column if not exists discount_value numeric(14, 2);
alter table public.pos_receipts add column if not exists discount_amount numeric(14, 2) default 0;
alter table public.pos_receipts add column if not exists cash_received_usd numeric(14, 2) default 0;
alter table public.pos_receipts add column if not exists cash_received_khr numeric(14, 2) default 0;

do $$
declare
  pk_name text;
  pk_cols text[];
begin
  -- pos_tables PK -> (branch_id, name)
  select c.conname, array_agg(a.attname::text order by k.ord)
    into pk_name, pk_cols
  from pg_constraint c
  join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_tables'::regclass and c.contype = 'p'
  group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'name'] then
    execute format('alter table public.pos_tables drop constraint %I', pk_name);
    alter table public.pos_tables add primary key (branch_id, name);
  end if;

  -- pos_foods PK -> (branch_id, id)
  pk_name := null; pk_cols := null;
  select c.conname, array_agg(a.attname::text order by k.ord)
    into pk_name, pk_cols
  from pg_constraint c
  join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_foods'::regclass and c.contype = 'p'
  group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'id'] then
    execute format('alter table public.pos_foods drop constraint %I', pk_name);
    alter table public.pos_foods add primary key (branch_id, id);
  end if;

  -- pos_table_orders PK -> (branch_id, table_name)
  pk_name := null; pk_cols := null;
  select c.conname, array_agg(a.attname::text order by k.ord)
    into pk_name, pk_cols
  from pg_constraint c
  join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_table_orders'::regclass and c.contype = 'p'
  group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'table_name'] then
    execute format('alter table public.pos_table_orders drop constraint %I', pk_name);
    alter table public.pos_table_orders add primary key (branch_id, table_name);
  end if;

  -- pos_receipts PK -> (branch_id, id)
  pk_name := null; pk_cols := null;
  select c.conname, array_agg(a.attname::text order by k.ord)
    into pk_name, pk_cols
  from pg_constraint c
  join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_receipts'::regclass and c.contype = 'p'
  group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'id'] then
    execute format('alter table public.pos_receipts drop constraint %I', pk_name);
    alter table public.pos_receipts add primary key (branch_id, id);
  end if;
end $$;

create index if not exists idx_pos_receipts_branch_ts on public.pos_receipts (branch_id, "timestamp" desc);
create index if not exists idx_pos_expenses_branch_date on public.pos_expenses (branch_id, expense_date desc);
create index if not exists idx_pos_foods_branch_created on public.pos_foods (branch_id, created_at desc);
create index if not exists idx_pos_tables_branch_sort on public.pos_tables (branch_id, sort_order asc, created_at asc);
create index if not exists idx_pos_accounts_username on public.pos_accounts (lower(username));

-- Enable Row Level Security (RLS) so direct anonymous browser access is blocked.
-- All reads/writes go through authenticated Next.js server routes using SUPABASE_SERVICE_ROLE_KEY.
alter table public.pos_accounts enable row level security;
alter table public.pos_tables enable row level security;
alter table public.pos_foods enable row level security;
alter table public.pos_table_orders enable row level security;
alter table public.pos_receipts enable row level security;
alter table public.pos_expenses enable row level security;

-- Ensure server-side service_role always has full privileges on all POS tables
grant usage on schema public to service_role;
grant all on table
  public.pos_accounts,
  public.pos_tables,
  public.pos_foods,
  public.pos_table_orders,
  public.pos_receipts,
  public.pos_expenses
to service_role;
