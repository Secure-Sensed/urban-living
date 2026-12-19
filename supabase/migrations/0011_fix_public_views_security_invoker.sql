-- Bug found during Phase 2 end-to-end testing: `warehouses_public` and
-- `receipts_for_offtake` were declared `security_invoker = true`, which
-- makes Postgres check the CALLING user's RLS against the *underlying*
-- table (`warehouses` / `warehouse_receipts`) when the view is queried --
-- not just the view's own grants. Since farmers/merchants have no RLS
-- access to those base tables (by design -- operators/admin only), this
-- silently returned zero rows for exactly the roles these views exist to
-- serve, defeating their entire purpose.
--
-- The fix is to drop `security_invoker` (defaulting to false/definer
-- semantics), so the view runs with its owner's privileges and is governed
-- purely by its own `grant select ... to authenticated` plus whatever
-- columns/rows it deliberately selects -- which is exactly how a
-- PII-stripped view is supposed to work.

drop view if exists public.warehouses_public;
create view public.warehouses_public
as
select
  id, name, state, lga, lat, lng, capacity_mt, used_capacity_mt, commodities, status,
  sec_accreditation_id, accreditation_expiry
from public.warehouses
where status = 'active';

grant select on public.warehouses_public to authenticated;

drop view if exists public.receipts_for_offtake;
create view public.receipts_for_offtake
as
select
  r.id, r.receipt_number, r.warehouse_id, r.commodity_id, r.net_weight_kg,
  r.grade, r.moisture_pct, r.issued_at, r.status,
  a.offtake_order_id, a.tonnage as allocated_tonnage
from public.warehouse_receipts r
join public.allocations a on a.receipt_id = r.id;

grant select on public.receipts_for_offtake to authenticated;
