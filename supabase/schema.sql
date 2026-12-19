-- =====================================================================
-- អាហារដ្ឋាន ចឹកមី (Chak Mey Restaurant · POS) - Supabase Schema
-- Run this SQL once in: Supabase Dashboard -> SQL Editor -> New query
-- =====================================================================

-- 1. Tables list (តុ ១, តុ ២, ..., តុ VIP, ខ្ចប់)
create table if not exists public.pos_tables (
  name text primary key,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 2. Food menu items (មុខម្ហូប)
create table if not exists public.pos_foods (
  id text primary key,
  name text not null,
  category text not null default 'ផ្សេងៗ',
  initial_letter text not null default '',
  image text not null default '',
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  selling_price numeric(12, 2) not null default 0 check (selling_price >= 0),
  available boolean not null default true,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at timestamptz not null default now()
);

-- 3. Active table orders (កម្ម៉ង់កំពុងលក់តាមតុ)
create table if not exists public.pos_table_orders (
  table_name text primary key,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 4. Completed sales receipts (វិក្កយបត្រ & របាយការណ៍លក់)
create table if not exists public.pos_receipts (
  id text primary key,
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
  created_at timestamptz not null default now()
);

create index if not exists idx_pos_receipts_timestamp on public.pos_receipts ("timestamp" desc);
create index if not exists idx_pos_foods_created_at on public.pos_foods (created_at desc);
create index if not exists idx_pos_tables_sort_order on public.pos_tables (sort_order asc, created_at asc);

-- Enable Row Level Security (RLS) so direct anonymous browser access is blocked.
-- The Next.js backend API routes use server-side SUPABASE_SERVICE_ROLE_KEY,
-- which securely bypasses RLS while keeping credentials off the client.
alter table public.pos_tables enable row level security;
alter table public.pos_foods enable row level security;
alter table public.pos_table_orders enable row level security;
alter table public.pos_receipts enable row level security;
