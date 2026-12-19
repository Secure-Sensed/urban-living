alter table public.organisations enable row level security;
alter table public.territories enable row level security;
alter table public.warehouses enable row level security;
alter table public.commodities enable row level security;
alter table public.agents enable row level security;
alter table public.profiles enable row level security;
alter table public.deposits enable row level security;
alter table public.intake_records enable row level security;
alter table public.warehouse_receipts enable row level security;
alter table public.offtake_orders enable row level security;
alter table public.allocations enable row level security;
alter table public.invoices enable row level security;
alter table public.financing_requests enable row level security;
alter table public.liquidity_pools enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.forecast_snapshots enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.demo_requests enable row level security;

grant usage on schema public to anon, authenticated;

-- =========================================================================
-- profiles
-- =========================================================================

grant select, insert, update on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.is_admin()
  or (public.current_role() = 'agent' and agent_id = public.current_agent_id())
);

create policy profiles_insert_self on public.profiles for insert to authenticated
with check (id = auth.uid());

create policy profiles_update on public.profiles for update to authenticated
using (
  id = auth.uid()
  or public.is_admin()
  or (public.current_role() = 'agent' and agent_id = public.current_agent_id())
)
with check (
  id = auth.uid()
  or public.is_admin()
  or (public.current_role() = 'agent' and agent_id = public.current_agent_id())
);

-- Column-level guard RLS can't express: role/agent_id/assigned_warehouse_id/
-- organisation_id are admin-only; kyc_status may also move under the farmer's
-- assigned agent (that's the point of the agent KYC workflow).
create function public.guard_profiles_privileged_fields()
returns trigger
language plpgsql
as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
    or new.agent_id is distinct from old.agent_id
    or new.assigned_warehouse_id is distinct from old.assigned_warehouse_id
    or new.organisation_id is distinct from old.organisation_id
  then
    raise exception 'only an admin may change role, agent_id, assigned_warehouse_id or organisation_id';
  end if;

  if new.kyc_status is distinct from old.kyc_status
    and not (public.current_role() = 'agent' and old.agent_id = public.current_agent_id())
  then
    raise exception 'only an admin or the farmer''s assigned agent may change kyc_status';
  end if;

  return new;
end;
$$;

create trigger profiles_guard_privileged_fields
  before update on public.profiles
  for each row execute function public.guard_profiles_privileged_fields();

-- =========================================================================
-- organisations
-- =========================================================================

grant select, update, insert on public.organisations to authenticated;

create policy organisations_select on public.organisations for select to authenticated
using (id = public.current_organisation_id() or public.is_admin());

create policy organisations_update on public.organisations for update to authenticated
using (id = public.current_organisation_id() or public.is_admin())
with check (id = public.current_organisation_id() or public.is_admin());

create policy organisations_insert on public.organisations for insert to authenticated
with check (public.is_admin());

-- =========================================================================
-- territories
-- =========================================================================

grant select on public.territories to authenticated;

create policy territories_select on public.territories for select to authenticated
using (id = public.current_territory_id() or public.is_admin());

-- =========================================================================
-- agents
-- =========================================================================

grant select, update on public.agents to authenticated;

create policy agents_select on public.agents for select to authenticated
using (profile_id = auth.uid() or public.is_admin());

create policy agents_update on public.agents for update to authenticated
using (public.is_admin())
with check (public.is_admin());

-- =========================================================================
-- warehouses (base table: operator's own + admin; everyone else uses the
-- warehouses_public view from 0007_views.sql)
-- =========================================================================

grant select, update on public.warehouses to authenticated;

create policy warehouses_select on public.warehouses for select to authenticated
using (id = public.current_warehouse_id() or public.is_admin());

create policy warehouses_update on public.warehouses for update to authenticated
using (id = public.current_warehouse_id() or public.is_admin())
with check (id = public.current_warehouse_id() or public.is_admin());

-- =========================================================================
-- commodities (public reference data for every authenticated role)
-- =========================================================================

grant select on public.commodities to authenticated;

create policy commodities_select on public.commodities for select to authenticated
using (true);

-- =========================================================================
-- deposits
-- =========================================================================

grant select, insert, update on public.deposits to authenticated;

create policy deposits_select on public.deposits for select to authenticated
using (
  farmer_id = auth.uid()
  or agent_id = auth.uid()
  or matched_warehouse_id = public.current_warehouse_id()
  or public.is_admin()
);

create policy deposits_insert on public.deposits for insert to authenticated
with check (farmer_id = auth.uid() or agent_id = auth.uid() or public.is_admin());

create policy deposits_update on public.deposits for update to authenticated
using (
  farmer_id = auth.uid()
  or agent_id = auth.uid()
  or matched_warehouse_id = public.current_warehouse_id()
  or public.is_admin()
)
with check (
  farmer_id = auth.uid()
  or agent_id = auth.uid()
  or matched_warehouse_id = public.current_warehouse_id()
  or public.is_admin()
);

-- =========================================================================
-- intake_records
-- =========================================================================

grant select, insert, update on public.intake_records to authenticated;

create policy intake_records_select on public.intake_records for select to authenticated
using (
  public.is_admin()
  or exists (
    select 1 from public.deposits d
    where d.id = deposit_id
      and (d.farmer_id = auth.uid() or d.matched_warehouse_id = public.current_warehouse_id())
  )
);

create policy intake_records_insert on public.intake_records for insert to authenticated
with check (
  public.is_admin()
  or exists (select 1 from public.deposits d where d.id = deposit_id and d.matched_warehouse_id = public.current_warehouse_id())
);

create policy intake_records_update on public.intake_records for update to authenticated
using (
  public.is_admin()
  or exists (select 1 from public.deposits d where d.id = deposit_id and d.matched_warehouse_id = public.current_warehouse_id())
)
with check (
  public.is_admin()
  or exists (select 1 from public.deposits d where d.id = deposit_id and d.matched_warehouse_id = public.current_warehouse_id())
);

-- =========================================================================
-- warehouse_receipts (merchants read via receipts_for_offtake, not this table)
-- =========================================================================

grant select, insert, update on public.warehouse_receipts to authenticated;

create policy warehouse_receipts_select on public.warehouse_receipts for select to authenticated
using (farmer_id = auth.uid() or warehouse_id = public.current_warehouse_id() or public.is_admin());

create policy warehouse_receipts_insert on public.warehouse_receipts for insert to authenticated
with check (warehouse_id = public.current_warehouse_id() or public.is_admin());

create policy warehouse_receipts_update on public.warehouse_receipts for update to authenticated
using (warehouse_id = public.current_warehouse_id() or public.is_admin())
with check (warehouse_id = public.current_warehouse_id() or public.is_admin());

-- =========================================================================
-- offtake_orders
-- =========================================================================

grant select, insert, update on public.offtake_orders to authenticated;

create policy offtake_orders_select on public.offtake_orders for select to authenticated
using (organisation_id = public.current_organisation_id() or public.is_admin());

create policy offtake_orders_insert on public.offtake_orders for insert to authenticated
with check (organisation_id = public.current_organisation_id() or public.is_admin());

create policy offtake_orders_update on public.offtake_orders for update to authenticated
using (organisation_id = public.current_organisation_id() or public.is_admin())
with check (organisation_id = public.current_organisation_id() or public.is_admin());

-- =========================================================================
-- allocations
-- =========================================================================

grant select, insert on public.allocations to authenticated;

create policy allocations_select on public.allocations for select to authenticated
using (
  public.is_admin()
  or exists (select 1 from public.offtake_orders o where o.id = offtake_order_id and o.organisation_id = public.current_organisation_id())
  or exists (select 1 from public.warehouse_receipts r where r.id = receipt_id and r.warehouse_id = public.current_warehouse_id())
);

create policy allocations_insert on public.allocations for insert to authenticated
with check (
  public.is_admin()
  or exists (select 1 from public.offtake_orders o where o.id = offtake_order_id and o.organisation_id = public.current_organisation_id())
);

-- =========================================================================
-- invoices
-- =========================================================================

grant select, insert, update on public.invoices to authenticated;

create policy invoices_select on public.invoices for select to authenticated
using (
  supplier_id = public.current_organisation_id()
  or buyer_organisation_id = public.current_organisation_id()
  or public.is_admin()
  or exists (
    select 1 from public.financing_requests fr
    where fr.invoice_id = id and fr.financier_organisation_id = public.current_organisation_id()
  )
);

create policy invoices_insert on public.invoices for insert to authenticated
with check (supplier_id = public.current_organisation_id() or public.is_admin());

create policy invoices_update on public.invoices for update to authenticated
using (supplier_id = public.current_organisation_id() or buyer_organisation_id = public.current_organisation_id() or public.is_admin())
with check (supplier_id = public.current_organisation_id() or buyer_organisation_id = public.current_organisation_id() or public.is_admin());

-- =========================================================================
-- financing_requests
-- =========================================================================

grant select, insert, update on public.financing_requests to authenticated;

create policy financing_requests_select on public.financing_requests for select to authenticated
using (
  requested_by = public.current_organisation_id()
  or financier_organisation_id = public.current_organisation_id()
  or public.is_admin()
);

create policy financing_requests_insert on public.financing_requests for insert to authenticated
with check (requested_by = public.current_organisation_id() or public.is_admin());

-- NOTE (MVP simplification, flagged for hardening later): any party to the
-- request can UPDATE -- there's no column-level split preventing a requester
-- from setting fields that should only be financier-decided (decided_at,
-- decline_reason, discount_rate/term on approval). Fine for a demo where
-- both sides are trusted seed users; worth tightening before real underwriting.
create policy financing_requests_update on public.financing_requests for update to authenticated
using (
  requested_by = public.current_organisation_id()
  or financier_organisation_id = public.current_organisation_id()
  or public.is_admin()
)
with check (
  requested_by = public.current_organisation_id()
  or financier_organisation_id = public.current_organisation_id()
  or public.is_admin()
);

-- =========================================================================
-- liquidity_pools
-- =========================================================================

grant select, insert, update on public.liquidity_pools to authenticated;

create policy liquidity_pools_select on public.liquidity_pools for select to authenticated
using (funder_organisation_id = public.current_organisation_id() or public.is_admin());

create policy liquidity_pools_insert on public.liquidity_pools for insert to authenticated
with check (funder_organisation_id = public.current_organisation_id() or public.is_admin());

create policy liquidity_pools_update on public.liquidity_pools for update to authenticated
using (funder_organisation_id = public.current_organisation_id() or public.is_admin())
with check (funder_organisation_id = public.current_organisation_id() or public.is_admin());

-- =========================================================================
-- wallet_transactions (writes happen through the Phase 5 disbursement Edge
-- Function under the service role; these policies cover client-side reads)
-- =========================================================================

grant select on public.wallet_transactions to authenticated;

create policy wallet_transactions_select on public.wallet_transactions for select to authenticated
using (
  beneficiary_id = auth.uid()
  or beneficiary_organisation_id = public.current_organisation_id()
  or public.is_admin()
);

-- =========================================================================
-- forecast_snapshots
-- =========================================================================

grant select on public.forecast_snapshots to authenticated;

create policy forecast_snapshots_select on public.forecast_snapshots for select to authenticated
using (public.current_role() = 'merchant' or public.is_admin());

-- =========================================================================
-- ledger_entries -- no INSERT policy for any role; writes only through
-- append_ledger_entry() (SECURITY DEFINER, owned by the migration role,
-- which bypasses RLS by ownership rather than by grant).
-- =========================================================================

grant select on public.ledger_entries to authenticated;

create policy ledger_entries_select on public.ledger_entries for select to authenticated
using (public.is_admin());

-- =========================================================================
-- demo_requests -- public write, admin read
-- =========================================================================

grant insert on public.demo_requests to anon, authenticated;
grant select on public.demo_requests to authenticated;

create policy demo_requests_insert on public.demo_requests for insert to anon, authenticated
with check (true);

create policy demo_requests_select on public.demo_requests for select to authenticated
using (public.is_admin());
