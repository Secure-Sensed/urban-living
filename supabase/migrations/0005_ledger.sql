-- Append-only, hash-chained audit log. Every consequential action in the
-- system writes here through this function -- no role has a direct INSERT
-- grant on ledger_entries (see 0004_rls_policies.sql), and UPDATE/DELETE are
-- rejected outright below. This makes the chain tamper-evident: any row
-- edited outside this function breaks the hash link to the row after it,
-- and verifyChain() (packages/core) will report the first break. It is not
-- tamper-proof -- a privileged actor with direct table access could rewrite
-- the whole chain consistently; real anchoring/external notarization would
-- be needed to close that gap, and is out of scope for this build.

create function public.append_ledger_entry(
  p_actor_id uuid,
  p_action text,
  p_entity text,
  p_entity_id uuid,
  p_payload jsonb
)
returns public.ledger_entries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payload_hash text;
  v_prev_hash text;
  v_chain_hash text;
  v_created_at timestamptz := now();
  v_row public.ledger_entries;
begin
  -- Serialize read-prev/compute/insert so two concurrent callers can't both
  -- read the same prev_hash and produce sibling rows with an identical
  -- parent -- the standard race in any hash-chain-over-a-table design.
  perform pg_advisory_xact_lock(hashtext('ledger_entries_chain'));

  v_payload_hash := encode(digest(convert_to(p_payload::text, 'UTF8'), 'sha256'), 'hex');

  select chain_hash into v_prev_hash
  from public.ledger_entries
  order by id desc
  limit 1;

  -- Every operand must be coalesced: `||` returns NULL if *any* side is
  -- NULL, and actor_id/entity_id are legitimately NULL for some system
  -- entries -- an uncaught NULL here would silently break the whole chain
  -- from that row forward (chain_hash is NOT NULL, so it would instead
  -- fail loudly on insert, but only after already computing a broken value).
  v_chain_hash := encode(
    digest(
      convert_to(
        coalesce(v_prev_hash, '') || v_payload_hash || coalesce(p_actor_id::text, '') || p_action || coalesce(p_entity_id::text, '') || v_created_at::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  insert into public.ledger_entries (actor_id, action, entity, entity_id, payload, payload_hash, prev_hash, chain_hash, created_at)
  values (p_actor_id, p_action, p_entity, p_entity_id, p_payload, v_payload_hash, v_prev_hash, v_chain_hash, v_created_at)
  returning * into v_row;

  return v_row;
end;
$$;

create function public.reject_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'ledger_entries is append-only: % is not permitted', tg_op;
end;
$$;

create trigger ledger_entries_no_update
  before update on public.ledger_entries
  for each row execute function public.reject_ledger_mutation();

create trigger ledger_entries_no_delete
  before delete on public.ledger_entries
  for each row execute function public.reject_ledger_mutation();
