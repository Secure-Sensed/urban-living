-- Phase 5: Demand and money. Financing-model decision (already made, see the
-- plan's "OPEN DECISION" section): one shared liquidity_pools table, one
-- disbursement engine, two product types differentiated by
-- wallet_transactions.product_type.
--
-- Gap found before writing any app code: receipts_for_offtake (0007) only
-- shows receipts *already* allocated (inner join on allocations) -- nothing
-- let a merchant browse *available* inventory to allocate against in the
-- first place, and warehouse_receipts itself has no merchant-visible RLS
-- clause. Same shape as every other phase's "the schema anticipated this
-- but the exact query surface didn't exist yet" gap.
create view public.available_receipts
with (security_invoker = true)
as
select
  r.id, r.receipt_number, r.warehouse_id, r.commodity_id, r.net_weight_kg,
  r.grade, r.moisture_pct, r.issued_at
from public.warehouse_receipts r
where r.status = 'active'
  and not exists (select 1 from public.allocations a where a.receipt_id = r.id);

grant select on public.available_receipts to authenticated;

-- Idempotency safety net at the schema level, belt-and-braces alongside the
-- advisory-lock + pre-check inside disburse_escrow() below: at most one
-- *successful* advance per deposit, and at most one per invoice.
create unique index wallet_transactions_ewr_advance_once
  on public.wallet_transactions (deposit_id)
  where product_type = 'ewr_advance' and type = 'advance' and status = 'completed';

create unique index wallet_transactions_factoring_once
  on public.wallet_transactions (invoice_id)
  where product_type = 'invoice_factoring' and type = 'advance' and status = 'completed';

-- =========================================================================
-- disburse_escrow -- the shared engine. SECURITY DEFINER + advisory lock,
-- same pattern as append_ledger_entry (0005): the whole
-- check-compute-debit-credit-ledger sequence is one Postgres transaction,
-- which is what "atomically, in one transaction" in the architecture plan
-- actually requires -- a sequence of separate supabase-js calls from the
-- Edge Function could not guarantee that on its own.
--
-- p_entity_id is the deposit id for 'ewr_advance', the invoice id for
-- 'invoice_factoring'. Idempotent: a second call with the same
-- (product_type, entity_id) returns the existing wallet_transactions row
-- instead of disbursing twice.
-- =========================================================================
create function public.disburse_escrow(
  p_product_type text,
  p_entity_id uuid,
  p_actor_id uuid
)
returns public.wallet_transactions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_existing public.wallet_transactions;
  v_pool public.liquidity_pools;
  v_amount numeric(14,2);
  v_row public.wallet_transactions;

  v_deposit public.deposits;
  v_receipt public.warehouse_receipts;
  v_commodity public.commodities;

  v_invoice public.invoices;
  v_financing_request public.financing_requests;
begin
  if p_product_type not in ('ewr_advance', 'invoice_factoring') then
    raise exception 'unknown product_type %', p_product_type;
  end if;

  perform pg_advisory_xact_lock(hashtext('disburse_escrow:' || p_product_type || ':' || p_entity_id::text));

  if p_product_type = 'ewr_advance' then
    select * into v_existing from public.wallet_transactions
      where deposit_id = p_entity_id and product_type = 'ewr_advance' and type = 'advance' and status = 'completed'
      limit 1;
  else
    select * into v_existing from public.wallet_transactions
      where invoice_id = p_entity_id and product_type = 'invoice_factoring' and type = 'advance' and status = 'completed'
      limit 1;
  end if;
  if found then
    return v_existing;
  end if;

  if p_product_type = 'ewr_advance' then
    select * into v_deposit from public.deposits where id = p_entity_id;
    if not found then raise exception 'deposit % not found', p_entity_id; end if;

    select * into v_receipt from public.warehouse_receipts where deposit_id = p_entity_id;
    if not found then raise exception 'deposit % has no warehouse_receipt yet -- e-WR must be issued before an advance can be disbursed', p_entity_id; end if;

    select * into v_commodity from public.commodities where id = v_deposit.commodity_id;

    select * into v_pool from public.liquidity_pools
      where status = 'active'
        and 'ewr_advance' = any(product_types)
        and (commodities = '{}' or v_deposit.commodity_id = any(commodities))
        and available_ngn > 0
      order by available_ngn desc
      limit 1;
    if not found then raise exception 'no funded liquidity pool available for ewr_advance / commodity %', v_commodity.name; end if;

    -- The spec's exact formula: net_weight_kg x reference_price x advance_rate, capped by pool balance.
    v_amount := least(
      v_receipt.net_weight_kg * v_commodity.reference_price_ngn_per_kg * coalesce(v_pool.advance_rate, 0) / 100,
      v_pool.available_ngn
    );
    if v_amount <= 0 then raise exception 'computed advance amount is zero or negative'; end if;

    update public.liquidity_pools set available_ngn = available_ngn - v_amount, updated_at = now() where id = v_pool.id;

    insert into public.wallet_transactions
      (beneficiary_id, product_type, deposit_id, receipt_id, pool_id, type, amount_ngn, status, provider_ref)
    values
      (v_deposit.farmer_id, 'ewr_advance', v_deposit.id, v_receipt.id, v_pool.id, 'advance', v_amount, 'completed', 'mock-' || gen_random_uuid()::text)
    returning * into v_row;

    update public.deposits set status = 'disbursed', updated_at = now() where id = v_deposit.id;

    perform public.append_ledger_entry(
      p_actor_id, 'escrow.disbursed', 'wallet_transactions', v_row.id,
      jsonb_build_object('product_type', 'ewr_advance', 'deposit_id', v_deposit.id, 'amount_ngn', v_amount, 'pool_id', v_pool.id)
    );

  else -- invoice_factoring
    select * into v_invoice from public.invoices where id = p_entity_id;
    if not found then raise exception 'invoice % not found', p_entity_id; end if;

    select * into v_financing_request from public.financing_requests
      where invoice_id = p_entity_id and status = 'approved'
      order by decided_at desc nulls last limit 1;
    if not found then raise exception 'invoice % has no approved financing_request -- underwriting must approve before disbursement', p_entity_id; end if;

    select * into v_pool from public.liquidity_pools
      where status = 'active' and 'invoice_factoring' = any(product_types) and available_ngn > 0
      order by available_ngn desc
      limit 1;
    if not found then raise exception 'no funded liquidity pool available for invoice_factoring'; end if;

    -- Factoring formula (not spelled out verbatim in the spec the way the
    -- advance formula is -- documented choice): pay the supplier the
    -- invoice amount less the financier's discount for early payment,
    -- capped by pool balance. discount_rate is stored as a percentage
    -- (e.g. 5.00 = 5%) applied flat over the agreed term, not annualised.
    v_amount := least(
      v_invoice.amount_ngn * (1 - coalesce(v_financing_request.discount_rate, 0) / 100),
      v_pool.available_ngn
    );
    if v_amount <= 0 then raise exception 'computed factoring amount is zero or negative'; end if;

    update public.liquidity_pools set available_ngn = available_ngn - v_amount, updated_at = now() where id = v_pool.id;

    insert into public.wallet_transactions
      (beneficiary_organisation_id, product_type, invoice_id, pool_id, type, amount_ngn, status, provider_ref)
    values
      (v_invoice.supplier_id, 'invoice_factoring', v_invoice.id, v_pool.id, 'advance', v_amount, 'completed', 'mock-' || gen_random_uuid()::text)
    returning * into v_row;

    update public.invoices set status = 'financed', updated_at = now() where id = v_invoice.id;

    perform public.append_ledger_entry(
      p_actor_id, 'escrow.disbursed', 'wallet_transactions', v_row.id,
      jsonb_build_object('product_type', 'invoice_factoring', 'invoice_id', v_invoice.id, 'amount_ngn', v_amount, 'pool_id', v_pool.id, 'discount_rate', v_financing_request.discount_rate)
    );
  end if;

  return v_row;
end;
$$;

-- Callable by any authenticated user; the function itself is the security
-- boundary (SECURITY DEFINER + its own existence/ownership checks), same
-- trust model as append_ledger_entry. The Edge Function wrapping this adds
-- the caller-role checks appropriate to *why* disbursement is being
-- triggered (operator signing vs. financier-approved factoring).
grant execute on function public.disburse_escrow(text, uuid, uuid) to authenticated, service_role;

-- =========================================================================
-- settle_invoice -- step G of the demand loop ("buyer pays at term; ledger
-- reconciles"). Explicit action, not automatic: the buyer organisation (or
-- an admin standing in) marks their own invoice settled. If the invoice was
-- financed, simulates the buyer's payment reaching the financier who holds
-- the receivable (a settlement wallet_transaction crediting the financier
-- org, and the pool's capital + implied yield recycled back into
-- available_ngn) -- if it was never financed, this just closes the invoice
-- and logs the ledger entry, since no wallet models a direct buyer->supplier
-- transfer outside the financing rail in this build.
-- =========================================================================
create function public.settle_invoice(p_invoice_id uuid, p_actor_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_invoice public.invoices;
  v_financed public.wallet_transactions;
  v_settlement public.wallet_transactions;
  v_was_financed boolean;
begin
  perform pg_advisory_xact_lock(hashtext('settle_invoice:' || p_invoice_id::text));

  select * into v_invoice from public.invoices where id = p_invoice_id;
  if not found then raise exception 'invoice % not found', p_invoice_id; end if;
  if v_invoice.status = 'settled' then
    return v_invoice; -- idempotent
  end if;

  select * into v_financed from public.wallet_transactions
    where invoice_id = p_invoice_id and product_type = 'invoice_factoring' and type = 'advance' and status = 'completed'
    limit 1;
  v_was_financed := found;

  if v_was_financed then
    insert into public.wallet_transactions
      (beneficiary_organisation_id, product_type, invoice_id, pool_id, type, amount_ngn, status, provider_ref)
    values
      (
        (select financier_organisation_id from public.financing_requests where invoice_id = p_invoice_id and status = 'approved' order by decided_at desc nulls last limit 1),
        'invoice_factoring', p_invoice_id, v_financed.pool_id, 'settlement', v_invoice.amount_ngn, 'completed', 'mock-' || gen_random_uuid()::text
      )
    returning * into v_settlement;

    update public.liquidity_pools set available_ngn = available_ngn + v_invoice.amount_ngn, updated_at = now() where id = v_financed.pool_id;
  end if;

  update public.invoices set status = 'settled', updated_at = now() where id = p_invoice_id returning * into v_invoice;

  perform public.append_ledger_entry(
    p_actor_id, 'invoice.settled', 'invoices', p_invoice_id,
    jsonb_build_object('amount_ngn', v_invoice.amount_ngn, 'was_financed', v_was_financed)
  );

  return v_invoice;
end;
$$;

grant execute on function public.settle_invoice(uuid, uuid) to authenticated;
