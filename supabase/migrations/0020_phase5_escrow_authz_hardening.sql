-- 0019 granted execute on disburse_escrow/settle_invoice to `authenticated`
-- while trusting a client-supplied p_actor_id and doing no ownership check
-- of its own -- caught before any app code called it, but worth fixing
-- properly rather than papering over with "only the Edge Function calls
-- this": any authenticated user could otherwise have called the RPC
-- directly (Postgres grants aren't enforced by "well, only our frontend
-- calls it"), triggering disbursement for deposits/invoices they have no
-- legitimate connection to, or forging the ledger's actor attribution.
-- Fix: derive the actor from auth.uid() internally (drop the parameter
-- entirely -- nothing forgeable to pass), and check the caller actually
-- owns the relevant warehouse/financing relationship before disbursing.

drop function if exists public.disburse_escrow(text, uuid, uuid);

create function public.disburse_escrow(
  p_product_type text,
  p_entity_id uuid
)
returns public.wallet_transactions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor_id uuid := auth.uid();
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
  if v_actor_id is null then
    raise exception 'no authenticated caller';
  end if;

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

    -- Caller must be the operator at the receipt's own warehouse, or admin.
    if not (public.is_admin() or public.current_warehouse_id() = v_deposit.matched_warehouse_id) then
      raise exception 'not authorized to disburse an advance for this deposit';
    end if;

    select * into v_commodity from public.commodities where id = v_deposit.commodity_id;

    select * into v_pool from public.liquidity_pools
      where status = 'active'
        and 'ewr_advance' = any(product_types)
        and (commodities = '{}' or v_deposit.commodity_id = any(commodities))
        and available_ngn > 0
      order by available_ngn desc
      limit 1;
    if not found then raise exception 'no funded liquidity pool available for ewr_advance / commodity %', v_commodity.name; end if;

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
      v_actor_id, 'escrow.disbursed', 'wallet_transactions', v_row.id,
      jsonb_build_object('product_type', 'ewr_advance', 'deposit_id', v_deposit.id, 'amount_ngn', v_amount, 'pool_id', v_pool.id)
    );

  else -- invoice_factoring
    select * into v_invoice from public.invoices where id = p_entity_id;
    if not found then raise exception 'invoice % not found', p_entity_id; end if;

    select * into v_financing_request from public.financing_requests
      where invoice_id = p_entity_id and status = 'approved'
      order by decided_at desc nulls last limit 1;
    if not found then raise exception 'invoice % has no approved financing_request -- underwriting must approve before disbursement', p_entity_id; end if;

    -- Caller must be the financier that approved this request, or admin.
    if not (public.is_admin() or public.current_organisation_id() = v_financing_request.financier_organisation_id) then
      raise exception 'not authorized to disburse financing for this invoice';
    end if;

    select * into v_pool from public.liquidity_pools
      where status = 'active' and 'invoice_factoring' = any(product_types) and available_ngn > 0
      order by available_ngn desc
      limit 1;
    if not found then raise exception 'no funded liquidity pool available for invoice_factoring'; end if;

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
      v_actor_id, 'escrow.disbursed', 'wallet_transactions', v_row.id,
      jsonb_build_object('product_type', 'invoice_factoring', 'invoice_id', v_invoice.id, 'amount_ngn', v_amount, 'pool_id', v_pool.id, 'discount_rate', v_financing_request.discount_rate)
    );
  end if;

  return v_row;
end;
$$;

grant execute on function public.disburse_escrow(text, uuid) to authenticated;

drop function if exists public.settle_invoice(uuid, uuid);

create function public.settle_invoice(p_invoice_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor_id uuid := auth.uid();
  v_invoice public.invoices;
  v_financed public.wallet_transactions;
  v_settlement public.wallet_transactions;
  v_was_financed boolean;
begin
  if v_actor_id is null then
    raise exception 'no authenticated caller';
  end if;

  perform pg_advisory_xact_lock(hashtext('settle_invoice:' || p_invoice_id::text));

  select * into v_invoice from public.invoices where id = p_invoice_id;
  if not found then raise exception 'invoice % not found', p_invoice_id; end if;

  if not (public.is_admin() or public.current_organisation_id() = v_invoice.buyer_organisation_id) then
    raise exception 'not authorized to settle this invoice';
  end if;

  if v_invoice.status = 'settled' then
    return v_invoice;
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
    v_actor_id, 'invoice.settled', 'invoices', p_invoice_id,
    jsonb_build_object('amount_ngn', v_invoice.amount_ngn, 'was_financed', v_was_financed)
  );

  return v_invoice;
end;
$$;

grant execute on function public.settle_invoice(uuid) to authenticated;
