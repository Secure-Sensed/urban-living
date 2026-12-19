-- Phase 6: predictive supply engine.
--
-- (1) forecast_inputs had the same bug already found and fixed twice this
-- build (0011 receipts_for_offtake, 0023 available_receipts):
-- security_invoker = true made the view re-enforce the *base tables'*
-- (deposits, profiles) row-level RLS against whoever queried it -- so a
-- merchant, whose role has no direct SELECT policy on deposits/profiles,
-- would silently get zero rows from an aggregated, already-anonymised view
-- that exists specifically so they don't need direct table access. Dropping
-- security_invoker makes the view run as its owner, same fix as before.
-- Also adds fulfilment_rate_stddev, which forecast()'s confidence
-- calculation needs (spec: "confidence from sample size and historical
-- variance") and the Phase 1 version of this view never computed.

drop view if exists public.forecast_inputs;

create view public.forecast_inputs
as
select
  d.commodity_id,
  f.state,
  date_trunc('month', d.harvest_date)::date as window_start,
  count(*) as intent_count,
  sum(d.estimated_qty) as intent_tonnage,
  avg(rates.fulfilment_rate) as avg_farmer_fulfilment_rate,
  coalesce(stddev_pop(rates.fulfilment_rate), 0) as fulfilment_rate_stddev
from public.deposits d
join public.profiles f on f.id = d.farmer_id
join lateral (
  select
    (select count(*)::numeric from public.deposits d2
      where d2.farmer_id = d.farmer_id and d2.status in ('receipt_issued', 'disbursed'))
    / nullif((select count(*) from public.deposits d3 where d3.farmer_id = d.farmer_id), 0)
    as fulfilment_rate
) rates on true
group by d.commodity_id, f.state, date_trunc('month', d.harvest_date);

grant select on public.forecast_inputs to authenticated;

-- (2) generate_forecast_snapshots() re-runs the same weighting/decay/
-- confidence math as packages/core's forecast() (kept in sync by hand, same
-- split as advance()/factoring() -- the pure TS version is what's
-- unit-tested; this SQL version is what actually writes forecast_snapshots,
-- since Edge Functions here can't import the local monorepo package). No
-- LLM call, no trained model -- arithmetic only, matching the spec's hard
-- constraint. SECURITY DEFINER + its own admin check, called by the
-- generate-forecast-snapshot Edge Function which forwards the caller's own
-- token, same auth-forwarding pattern as disburse-escrow.

create or replace function public.generate_forecast_snapshots()
returns setof public.forecast_snapshots
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_confidence_sample_size constant numeric := 20;
  v_row record;
  v_fulfilment numeric;
  v_months_out numeric;
  v_decay numeric;
  v_expected_tonnage numeric;
  v_sample_term numeric;
  v_variance_term numeric;
  v_confidence numeric;
  v_window_end date;
  v_out public.forecast_snapshots;
begin
  if not public.is_admin() then
    raise exception 'not authorized: admin only';
  end if;

  for v_row in select * from public.forecast_inputs loop
    v_fulfilment := coalesce(v_row.avg_farmer_fulfilment_rate, 0.5);

    v_months_out := greatest(
      0,
      (extract(year from v_row.window_start) - extract(year from current_date)) * 12
        + (extract(month from v_row.window_start) - extract(month from current_date))
    );
    v_decay := power(0.5::numeric, v_months_out / 6);

    v_expected_tonnage := round(v_row.intent_tonnage * v_fulfilment * 1 /* seasonalityFactor: flat, see forecast.ts */ * v_decay, 2);

    v_sample_term := least(1, v_row.intent_count / v_full_confidence_sample_size);
    v_variance_term := greatest(0, 1 - v_row.fulfilment_rate_stddev * 2);
    v_confidence := greatest(0, least(1, round(v_sample_term * v_variance_term, 4)));

    v_window_end := (v_row.window_start + interval '1 month' - interval '1 day')::date;

    insert into public.forecast_snapshots (commodity_id, state, window_start, window_end, expected_tonnage, confidence, inputs)
    values (
      v_row.commodity_id,
      v_row.state,
      v_row.window_start,
      v_window_end,
      v_expected_tonnage,
      v_confidence,
      jsonb_build_object(
        'intent_count', v_row.intent_count,
        'intent_tonnage', v_row.intent_tonnage,
        'avg_farmer_fulfilment_rate', v_fulfilment,
        'fulfilment_rate_stddev', v_row.fulfilment_rate_stddev,
        'seasonality_factor', 1,
        'distance_decay', v_decay
      )
    )
    on conflict (commodity_id, coalesce(state, ''), window_start)
    do update set
      window_end = excluded.window_end,
      expected_tonnage = excluded.expected_tonnage,
      confidence = excluded.confidence,
      inputs = excluded.inputs,
      generated_at = now()
    returning * into v_out;

    return next v_out;
  end loop;
end;
$$;

-- Upsert target for the loop above -- state can be null (deposits with no
-- farmer state on file), so this is a nullable-safe unique index rather
-- than a plain unique constraint (Postgres treats distinct NULLs as
-- non-equal in a unique constraint, which would defeat the upsert for that
-- group specifically).
-- A plain UNIQUE table constraint can't be built on an expression index, so
-- this is a standalone unique index -- Postgres's ON CONFLICT can target an
-- expression-based unique index directly without a named constraint.
create unique index forecast_snapshots_commodity_state_window_key
  on public.forecast_snapshots (commodity_id, coalesce(state, ''), window_start);

grant execute on function public.generate_forecast_snapshots() to authenticated;
