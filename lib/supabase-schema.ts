export const SUPABASE_SCHEMA_SQL = `create table if not exists public.pos_accounts (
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
create table if not exists public.pos_tables (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (branch_id, name)
);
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
create table if not exists public.pos_table_orders (
  branch_id text not null default 'shop2' check (branch_id in ('shop2', 'shop3')),
  table_name text not null,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (branch_id, table_name)
);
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
do $$
declare pk_name text; pk_cols text[];
begin
  select c.conname, array_agg(a.attname::text order by k.ord) into pk_name, pk_cols
  from pg_constraint c join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_tables'::regclass and c.contype = 'p' group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'name'] then
    execute format('alter table public.pos_tables drop constraint %I', pk_name);
    alter table public.pos_tables add primary key (branch_id, name);
  end if;
  pk_name := null; pk_cols := null;
  select c.conname, array_agg(a.attname::text order by k.ord) into pk_name, pk_cols
  from pg_constraint c join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_foods'::regclass and c.contype = 'p' group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'id'] then
    execute format('alter table public.pos_foods drop constraint %I', pk_name);
    alter table public.pos_foods add primary key (branch_id, id);
  end if;
  pk_name := null; pk_cols := null;
  select c.conname, array_agg(a.attname::text order by k.ord) into pk_name, pk_cols
  from pg_constraint c join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_table_orders'::regclass and c.contype = 'p' group by c.conname;
  if pk_name is not null and pk_cols <> array['branch_id', 'table_name'] then
    execute format('alter table public.pos_table_orders drop constraint %I', pk_name);
    alter table public.pos_table_orders add primary key (branch_id, table_name);
  end if;
  pk_name := null; pk_cols := null;
  select c.conname, array_agg(a.attname::text order by k.ord) into pk_name, pk_cols
  from pg_constraint c join unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = 'public.pos_receipts'::regclass and c.contype = 'p' group by c.conname;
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
alter table public.pos_accounts enable row level security;
alter table public.pos_tables enable row level security;
alter table public.pos_foods enable row level security;
alter table public.pos_table_orders enable row level security;
alter table public.pos_receipts enable row level security;
alter table public.pos_expenses enable row level security;
grant usage on schema public to service_role;
grant all on table
  public.pos_accounts,
  public.pos_tables,
  public.pos_foods,
  public.pos_table_orders,
  public.pos_receipts,
  public.pos_expenses
to service_role;`;
