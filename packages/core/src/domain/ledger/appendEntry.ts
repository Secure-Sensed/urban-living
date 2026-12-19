import type { SupabaseClient } from "@supabase/supabase-js";
import type { LedgerEntry } from "../../types/index.js";

export interface AppendLedgerEntryInput {
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  payload: unknown;
}

/** Thin wrapper around the `append_ledger_entry` SECURITY DEFINER RPC (supabase/migrations/0005 + 0013) -- no client role has direct INSERT on ledger_entries, this is the only write path. */
export async function appendLedgerEntry(client: SupabaseClient, input: AppendLedgerEntryInput): Promise<LedgerEntry> {
  const { data, error } = await client.rpc("append_ledger_entry", {
    p_actor_id: input.actorId,
    p_action: input.action,
    p_entity: input.entity,
    p_entity_id: input.entityId,
    p_payload: input.payload as object,
  });
  if (error) throw error;
  return data as LedgerEntry;
}
