import { sha256Hex } from "../signing/encoding.js";
import type { LedgerEntry } from "../../types/index.js";

export interface ChainBreak {
  entryId: number;
  reason: "prev_hash_mismatch" | "chain_hash_mismatch";
  expected: string;
  actual: string;
}

export interface VerifyChainResult {
  ok: boolean;
  checkedCount: number;
  break: ChainBreak | null;
}

/**
 * Walks `entries` (must already be sorted ascending by `id`) and confirms
 * each row's `chain_hash` matches `sha256(prev_hash + payload_hash +
 * actor_id + action + entity_id + id)`, and that each row's `prev_hash`
 * equals the previous row's `chain_hash` -- reproducing exactly what
 * `append_ledger_entry` (supabase/migrations/0005 + 0013) computed at
 * insert time. Returns the first break found, or a clean bill.
 *
 * Deliberately does NOT recompute `payload_hash` from `payload` client-side:
 * that hash is `sha256(payload::text)` using Postgres's own jsonb-to-text
 * cast, which reorders keys and formats whitespace differently from
 * `JSON.stringify` -- reimplementing it byte-for-byte in JS would be
 * fragile and version-dependent. `payload_hash` is trusted as stored; the
 * actual tamper-evidence guarantee this function provides is the *chain
 * linkage* (each row's hash depends on everything before it), which this
 * does verify, using only fields (id, hex strings, uuids) that round-trip
 * identically between Postgres and JS.
 */
export async function verifyChain(entries: LedgerEntry[]): Promise<VerifyChainResult> {
  let prevChainHash: string | null = null;
  let checked = 0;

  for (const entry of entries) {
    const actualPrev = entry.prev_hash ?? null;
    if (actualPrev !== prevChainHash) {
      return {
        ok: false,
        checkedCount: checked,
        break: {
          entryId: entry.id,
          reason: "prev_hash_mismatch",
          expected: prevChainHash ?? "(none -- first row)",
          actual: actualPrev ?? "(none)",
        },
      };
    }

    const material =
      (prevChainHash ?? "") + entry.payload_hash + (entry.actor_id ?? "") + entry.action + (entry.entity_id ?? "") + String(entry.id);
    const recomputed = await sha256Hex(material);

    if (recomputed !== entry.chain_hash) {
      return {
        ok: false,
        checkedCount: checked,
        break: { entryId: entry.id, reason: "chain_hash_mismatch", expected: recomputed, actual: entry.chain_hash },
      };
    }

    prevChainHash = entry.chain_hash;
    checked += 1;
  }

  return { ok: true, checkedCount: checked, break: null };
}
