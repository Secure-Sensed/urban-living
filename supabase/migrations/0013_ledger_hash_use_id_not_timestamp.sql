-- Phase 3 fix, caught before any real ledger data existed (Phase 2 built the
-- ledger table/function but deliberately didn't wire any writes to it yet):
--
-- The original append_ledger_entry hashed `v_created_at::text` into
-- chain_hash. That's Postgres's own timestamptz-to-text cast format at
-- INSERT time (e.g. "2026-08-25 19:30:00.123456+00"). But when a client
-- reads the row back through PostgREST, `created_at` comes back as JSON,
-- serialized in ISO-8601 ("2026-08-25T19:30:00.123456+00:00") -- a
-- genuinely different string for the same instant. A client-side
-- verifyChain() trying to recompute chain_hash from the value it read back
-- would never match, and would falsely report every legitimate row as
-- tampered.
--
-- Fixed by hashing the row's own `id` instead. It's an identity column --
-- deterministic, assigned once, and round-trips as plain digits with no
-- locale/format ambiguity between SQL and JS. `created_at` stays on the
-- table for display; it's just no longer part of the hash material.
--
-- Also fixed here, found by the same end-to-end test: `set search_path =
-- public` alone made every call fail with "function digest(bytea, unknown)
-- does not exist" -- on this self-hosted Supabase Postgres image, pgcrypto
-- (and its `digest()` function) installs into a dedicated `extensions`
-- schema, not `public`. `extensions` is now included in the pinned
-- search_path alongside `public`.
--
-- One more, same test run: `id` is `generated always as identity`, and
-- Postgres rejects any explicit value for an ALWAYS identity column unless
-- the INSERT says so -- `overriding system value` below is that opt-in,
-- needed because this function must know `v_id` before the INSERT (it's
-- part of what gets hashed).
create or replace function public.append_ledger_entry(
  p_actor_id uuid,
  p_action text,
  p_entity text,
  p_entity_id uuid,
  p_payload jsonb
)
returns public.ledger_entries
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id bigint;
  v_payload_hash text;
  v_prev_hash text;
  v_chain_hash text;
  v_created_at timestamptz := now();
  v_row public.ledger_entries;
begin
  perform pg_advisory_xact_lock(hashtext('ledger_entries_chain'));

  v_id := nextval(pg_get_serial_sequence('public.ledger_entries', 'id'));

  v_payload_hash := encode(digest(convert_to(p_payload::text, 'UTF8'), 'sha256'), 'hex');

  select chain_hash into v_prev_hash
  from public.ledger_entries
  order by id desc
  limit 1;

  v_chain_hash := encode(
    digest(
      convert_to(
        coalesce(v_prev_hash, '') || v_payload_hash || coalesce(p_actor_id::text, '') || p_action || coalesce(p_entity_id::text, '') || v_id::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  insert into public.ledger_entries (id, actor_id, action, entity, entity_id, payload, payload_hash, prev_hash, chain_hash, created_at)
  overriding system value
  values (v_id, p_actor_id, p_action, p_entity, p_entity_id, p_payload, v_payload_hash, v_prev_hash, v_chain_hash, v_created_at)
  returning * into v_row;

  return v_row;
end;
$$;
