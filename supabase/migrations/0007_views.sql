-- Matching-relevant subset of `warehouses`, exposed to farmers/agents so they
-- can see match candidates without needing full operator/admin visibility
-- into the base table.
create view public.warehouses_public
with (security_invoker = true)
as
select
  id, name, state, lga, lat, lng, capacity_mt, used_capacity_mt, commodities, status
from public.warehouses
where status = 'active';

-- PII-stripped view of e-WRs for merchants: commodity/grade/tonnage/warehouse
-- only, never farmer_id -- merchants may only see receipts allocated against
-- one of their own offtake orders.
create view public.receipts_for_offtake
with (security_invoker = true)
as
select
  r.id, r.receipt_number, r.warehouse_id, r.commodity_id, r.net_weight_kg,
  r.grade, r.moisture_pct, r.issued_at, r.status,
  a.offtake_order_id, a.tonnage as allocated_tonnage
from public.warehouse_receipts r
join public.allocations a on a.receipt_id = r.id;

grant select on public.warehouses_public to authenticated;
grant select on public.receipts_for_offtake to authenticated;

-- Statistical inputs for the Phase 6 forecast() function: per commodity/state,
-- open deposit intent volume plus each farmer's historical fulfilment rate.
-- Aggregated only -- no farmer identity is exposed by this view.
create view public.forecast_inputs
with (security_invoker = true)
as
select
  d.commodity_id,
  f.state,
  date_trunc('month', d.harvest_date)::date as window_start,
  count(*) as intent_count,
  sum(d.estimated_qty) as intent_tonnage,
  avg(
    (select count(*)::numeric from public.deposits d2
      where d2.farmer_id = d.farmer_id and d2.status in ('receipt_issued','disbursed'))
    / nullif((select count(*) from public.deposits d3 where d3.farmer_id = d.farmer_id), 0)
  ) as avg_farmer_fulfilment_rate
from public.deposits d
join public.profiles f on f.id = d.farmer_id
group by d.commodity_id, f.state, date_trunc('month', d.harvest_date);

grant select on public.forecast_inputs to authenticated;
