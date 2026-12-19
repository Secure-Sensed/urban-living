-- Same bug as 0011, reintroduced in 0019: available_receipts was declared
-- `security_invoker = true`, which makes Postgres check the CALLING user's
-- RLS against the underlying warehouse_receipts table -- merchants have no
-- RLS access to that base table at all (by design), so the view silently
-- returned zero rows for exactly the role it exists to serve. Found live,
-- end-to-end, testing the merchant allocation flow. Same fix as 0011: drop
-- security_invoker so the view runs with its owner's privileges, governed
-- purely by its own grant + the columns/rows it deliberately exposes.
drop view if exists public.available_receipts;
create view public.available_receipts
as
select
  r.id, r.receipt_number, r.warehouse_id, r.commodity_id, r.net_weight_kg,
  r.grade, r.moisture_pct, r.issued_at
from public.warehouse_receipts r
where r.status = 'active'
  and not exists (select 1 from public.allocations a where a.receipt_id = r.id);

grant select on public.available_receipts to authenticated;
