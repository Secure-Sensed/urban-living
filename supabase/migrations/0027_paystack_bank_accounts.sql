-- Paystack (test mode) disbursement integration: real payout needs a real
-- Nigerian bank account to send a transfer to. Nothing in the schema before
-- now captured this -- disburse_escrow() only ever recorded a mock
-- provider_ref. This migration is additive only: it does not change
-- disburse_escrow()'s existing atomic accounting (pool debit / wallet
-- credit / ledger write, status='completed' immediately) at all, since
-- that's the internal-accounting source of truth and other code
-- (deposits.status='disbursed', invoices.status='financed') already keys
-- off it. A *separate* provider_status column tracks the external payment
-- rail's own lifecycle (pending -> success/failed/reversed via webhook)
-- without touching that existing idempotency contract.

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  organisation_id uuid references public.organisations(id) on delete cascade,
  account_number text not null,
  bank_code text not null,
  bank_name text,
  account_name text,
  paystack_recipient_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bank_accounts_owner_check check (
    (profile_id is not null and organisation_id is null)
    or (profile_id is null and organisation_id is not null)
  ),
  constraint bank_accounts_one_per_profile unique (profile_id),
  constraint bank_accounts_one_per_org unique (organisation_id)
);

create trigger bank_accounts_set_updated_at
  before update on public.bank_accounts
  for each row execute function public.set_updated_at();

alter table public.bank_accounts enable row level security;

grant select, insert, update on public.bank_accounts to authenticated;
grant select on public.bank_accounts to service_role;

-- A farmer manages their own; an org member manages their own org's;
-- admin sees all (needed for support/ops, matches the pattern elsewhere).
-- Nobody sees anyone else's bank details -- these are sensitive.
create policy bank_accounts_select on public.bank_accounts for select to authenticated
using (
  profile_id = auth.uid()
  or organisation_id = public.current_organisation_id()
  or public.is_admin()
);

create policy bank_accounts_insert on public.bank_accounts for insert to authenticated
with check (
  profile_id = auth.uid()
  or organisation_id = public.current_organisation_id()
);

create policy bank_accounts_update on public.bank_accounts for update to authenticated
using (
  profile_id = auth.uid()
  or organisation_id = public.current_organisation_id()
)
with check (
  profile_id = auth.uid()
  or organisation_id = public.current_organisation_id()
);

-- The external payment rail's own status, distinct from
-- wallet_transactions.status (which means "our internal ledger/pool
-- accounting is done" and stays untouched by this integration).
-- No CHECK constraint, matching the existing status column's own style --
-- values in practice: 'awaiting_bank_details', 'pending', 'success',
-- 'failed', 'reversed'.
alter table public.wallet_transactions add column provider_status text;

-- Read-only for normal callers -- only the Edge Functions (disburse-escrow
-- follow-up, paystack-webhook), which use the service role, ever write
-- provider_ref/provider_status after the initial disburse_escrow() insert.
-- No new RLS policy needed: the existing wallet_transactions_select policy
-- (0004 + 0022) already covers reading the new column, and there is no
-- update policy on this table for ordinary authenticated users -- writes to
-- provider_status only ever happen via the service-role client inside the
-- Edge Functions, which bypasses RLS entirely by design (same trust model
-- as append_ledger_entry).
