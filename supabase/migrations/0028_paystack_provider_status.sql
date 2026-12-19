-- Paystack integration, continued: two small SECURITY DEFINER functions for
-- recording the *external* payment rail's result against an already-
-- disbursed wallet_transactions row. Both are service_role-only (called by
-- the disburse-escrow and paystack-webhook Edge Functions using the service
-- role client, never directly by end users) -- by the time either of these
-- runs, disburse_escrow()'s own authorization check has already gated who
-- was allowed to trigger the disbursement in the first place; this is
-- purely recording what the payment rail did in response, not a fresh
-- authorization decision. `p_actor_id` is passed explicitly (resolved by
-- the Edge Function from the caller's own JWT before switching to the
-- service-role client) so the ledger entry still attributes to a real
-- person for record_provider_dispatch; record_provider_webhook_result has
-- no human actor (a server-to-server callback from Paystack, not a user
-- session) and passes NULL, which append_ledger_entry has supported since
-- the Phase 3 NULL-actor hash-chain fix.

create function public.record_provider_dispatch(
  p_wallet_transaction_id uuid,
  p_provider_ref text,
  p_provider_status text,
  p_actor_id uuid
)
returns public.wallet_transactions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.wallet_transactions;
begin
  update public.wallet_transactions
    set provider_ref = p_provider_ref, provider_status = p_provider_status
    where id = p_wallet_transaction_id
    returning * into v_row;

  if not found then raise exception 'wallet_transaction % not found', p_wallet_transaction_id; end if;

  perform public.append_ledger_entry(
    p_actor_id, 'escrow.provider_dispatched', 'wallet_transactions', v_row.id,
    jsonb_build_object('provider_ref', p_provider_ref, 'provider_status', p_provider_status)
  );

  return v_row;
end;
$$;

revoke all on function public.record_provider_dispatch(uuid, text, text, uuid) from public;
grant execute on function public.record_provider_dispatch(uuid, text, text, uuid) to service_role;

-- Called from the webhook. Idempotent against Paystack's own webhook
-- retries: only writes a ledger entry if the status actually changed from
-- what's already on file, so a redelivered "transfer.success" for the same
-- transfer doesn't spam the (permanent, undeletable) ledger.
create function public.record_provider_webhook_result(
  p_provider_ref text,
  p_provider_status text
)
returns public.wallet_transactions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.wallet_transactions;
  v_previous_status text;
begin
  select provider_status into v_previous_status
    from public.wallet_transactions where provider_ref = p_provider_ref;

  if not found then
    raise exception 'no wallet_transaction with provider_ref %', p_provider_ref;
  end if;

  update public.wallet_transactions
    set provider_status = p_provider_status
    where provider_ref = p_provider_ref
    returning * into v_row;

  if v_previous_status is distinct from p_provider_status then
    perform public.append_ledger_entry(
      null, 'escrow.provider_resolved', 'wallet_transactions', v_row.id,
      jsonb_build_object('provider_ref', p_provider_ref, 'previous_status', v_previous_status, 'new_status', p_provider_status)
    );
  end if;

  return v_row;
end;
$$;

revoke all on function public.record_provider_webhook_result(text, text) from public;
grant execute on function public.record_provider_webhook_result(text, text) to service_role;
