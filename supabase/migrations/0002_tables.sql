-- =========================================================================
-- Core reference / identity tables
-- =========================================================================

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type organisation_type not null,
  rc_number text,
  contact text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.territories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  states text[] not null default '{}',
  lgas text[] not null default '{}',
  supervisor_id uuid, -- FK to profiles added after profiles exists
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  operator_name text,
  sec_accreditation_id text not null unique,
  accreditation_expiry date not null,
  state text not null,
  lga text not null,
  lat numeric(9,6) not null,
  lng numeric(9,6) not null,
  capacity_mt numeric(12,2) not null,
  used_capacity_mt numeric(12,2) not null default 0,
  commodities uuid[] not null default '{}', -- commodities.id values; no native array FK
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.commodities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null default 'kg',
  max_moisture_pct numeric(5,2),
  grade_bands jsonb not null default '[]',
  reference_price_ngn_per_kg numeric(10,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique, -- FK to profiles added after profiles exists
  territory_id uuid references public.territories(id),
  commission_rate numeric(5,2) not null default 0,
  farmers_onboarded integer not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role user_role not null,
  state text,
  lga text,
  cooperative_name text,
  kyc_status kyc_status_type not null default 'pending',
  assigned_warehouse_id uuid references public.warehouses(id),
  agent_id uuid references public.agents(id),
  organisation_id uuid references public.organisations(id),
  signing_public_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.territories
  add constraint territories_supervisor_id_fkey foreign key (supervisor_id) references public.profiles(id);
alter table public.agents
  add constraint agents_profile_id_fkey foreign key (profile_id) references public.profiles(id) on delete cascade;

-- =========================================================================
-- Supply loop
-- =========================================================================

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  farmer_id uuid not null references public.profiles(id),
  agent_id uuid references public.profiles(id),
  commodity_id uuid not null references public.commodities(id),
  estimated_qty numeric(12,2) not null,
  unit text not null default 'kg',
  harvest_date date,
  matched_warehouse_id uuid references public.warehouses(id),
  status deposit_status not null default 'submitted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.intake_records (
  id uuid primary key default gen_random_uuid(),
  deposit_id uuid not null unique references public.deposits(id),
  operator_id uuid not null references public.profiles(id),
  actual_weight_kg numeric(12,2) not null,
  moisture_pct numeric(5,2) not null,
  grade text not null,
  notes text,
  photos text[] not null default '{}',
  inspected_at timestamptz not null default now(),
  signature text,
  signing_key_id text,
  payload_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.warehouse_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  deposit_id uuid not null unique references public.deposits(id),
  farmer_id uuid not null references public.profiles(id),
  warehouse_id uuid not null references public.warehouses(id),
  commodity_id uuid not null references public.commodities(id),
  net_weight_kg numeric(12,2) not null,
  grade text not null,
  moisture_pct numeric(5,2) not null,
  issued_at timestamptz,
  issued_by uuid references public.profiles(id),
  status receipt_status not null default 'active',
  verification_hash text,
  qr_payload text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =========================================================================
-- Demand loop
-- =========================================================================

create table public.offtake_orders (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id),
  commodity_id uuid not null references public.commodities(id),
  target_tonnage numeric(12,2) not null,
  grade_required text,
  window_start date,
  window_end date,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.allocations (
  id uuid primary key default gen_random_uuid(),
  offtake_order_id uuid not null references public.offtake_orders(id),
  receipt_id uuid not null references public.warehouse_receipts(id),
  tonnage numeric(12,2) not null,
  allocated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.organisations(id),
  buyer_organisation_id uuid not null references public.organisations(id),
  offtake_order_id uuid references public.offtake_orders(id),
  amount_ngn numeric(14,2) not null,
  issue_date date not null default current_date,
  due_date date not null,
  status invoice_status not null default 'draft',
  document_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.financing_requests (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id),
  requested_by uuid not null references public.organisations(id),
  financier_organisation_id uuid references public.organisations(id),
  requested_amount numeric(14,2) not null,
  discount_rate numeric(5,2),
  term_days integer,
  status text not null default 'pending',
  decided_at timestamptz,
  decided_by uuid references public.profiles(id),
  decline_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =========================================================================
-- Money rails
-- =========================================================================

create table public.liquidity_pools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  funder_organisation_id uuid not null references public.organisations(id),
  total_ngn numeric(16,2) not null,
  available_ngn numeric(16,2) not null,
  product_types text[] not null default '{}', -- 'ewr_advance' | 'invoice_factoring'
  advance_rate numeric(5,2),
  commodities uuid[] not null default '{}',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- beneficiary_id (a farmer/operator profile) OR beneficiary_organisation_id (a supplier org
-- being paid via invoice factoring) is set, never neither -- factoring payouts go to an
-- organisation, e-WR advances go to a farmer's own profile, so one column can't cover both.
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid references public.profiles(id),
  beneficiary_organisation_id uuid references public.organisations(id),
  product_type text not null check (product_type in ('ewr_advance','invoice_factoring')),
  deposit_id uuid references public.deposits(id),
  receipt_id uuid references public.warehouse_receipts(id),
  invoice_id uuid references public.invoices(id),
  pool_id uuid references public.liquidity_pools(id),
  type text not null check (type in ('advance','settlement','reversal','commission')),
  amount_ngn numeric(14,2) not null,
  status text not null default 'pending',
  provider_ref text,
  created_at timestamptz not null default now(),
  constraint wallet_transactions_beneficiary_check check (
    beneficiary_id is not null or beneficiary_organisation_id is not null
  )
);

-- =========================================================================
-- Forecasting
-- =========================================================================

create table public.forecast_snapshots (
  id uuid primary key default gen_random_uuid(),
  commodity_id uuid not null references public.commodities(id),
  state text,
  window_start date not null,
  window_end date not null,
  expected_tonnage numeric(12,2) not null,
  confidence numeric(5,4) not null,
  inputs jsonb not null default '{}',
  generated_at timestamptz not null default now()
);

-- =========================================================================
-- Audit ledger (append-only, hash-chained -- see 0005_ledger.sql)
-- =========================================================================

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  entity text not null,
  entity_id uuid,
  payload jsonb not null,
  payload_hash text not null,
  prev_hash text,
  chain_hash text not null,
  created_at timestamptz not null default now()
);

-- =========================================================================
-- Marketing site capture
-- =========================================================================

create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  organisation text,
  email text not null,
  phone text,
  interest text,
  message text,
  created_at timestamptz not null default now()
);

-- =========================================================================
-- updated_at triggers
-- =========================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'organisations','territories','warehouses','commodities','agents','profiles',
    'deposits','intake_records','warehouse_receipts','offtake_orders','invoices',
    'financing_requests','liquidity_pools'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      t
    );
  end loop;
end $$;

-- =========================================================================
-- Indexes on common filter columns
-- =========================================================================

create index on public.profiles (role);
create index on public.profiles (agent_id);
create index on public.profiles (organisation_id);
create index on public.deposits (farmer_id);
create index on public.deposits (agent_id);
create index on public.deposits (matched_warehouse_id);
create index on public.deposits (status);
create index on public.warehouse_receipts (farmer_id);
create index on public.warehouse_receipts (warehouse_id);
create index on public.offtake_orders (organisation_id);
create index on public.allocations (offtake_order_id);
create index on public.allocations (receipt_id);
create index on public.invoices (supplier_id);
create index on public.invoices (buyer_organisation_id);
create index on public.financing_requests (requested_by);
create index on public.financing_requests (financier_organisation_id);
create index on public.wallet_transactions (beneficiary_id);
create index on public.wallet_transactions (beneficiary_organisation_id);
create index on public.ledger_entries (entity, entity_id);
