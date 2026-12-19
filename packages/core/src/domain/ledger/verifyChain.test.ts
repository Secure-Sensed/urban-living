import { describe, expect, it } from "vitest";
import { sha256Hex } from "../signing/encoding.js";
import { verifyChain } from "./verifyChain.js";
import type { LedgerEntry } from "../../types/index.js";

// Builds a chain the same way append_ledger_entry (supabase/migrations/0005
// + 0013) does, so these tests exercise verifyChain() against exactly the
// shape of data it'll see in production -- without touching the live
// ledger table, per the constraint that ledger_entries rows are permanent
// and unit tests must use in-memory/constructed data instead.
async function buildValidChain(
  rows: Array<{ id: number; actor_id: string | null; action: string; entity: string; entity_id: string | null; payload: unknown }>,
): Promise<LedgerEntry[]> {
  const entries: LedgerEntry[] = [];
  let prevChainHash: string | null = null;

  for (const row of rows) {
    const payload_hash = await sha256Hex(JSON.stringify(row.payload));
    const material = (prevChainHash ?? "") + payload_hash + (row.actor_id ?? "") + row.action + (row.entity_id ?? "") + String(row.id);
    const chain_hash = await sha256Hex(material);

    entries.push({
      id: row.id,
      actor_id: row.actor_id,
      action: row.action,
      entity: row.entity,
      entity_id: row.entity_id,
      payload: row.payload,
      payload_hash,
      prev_hash: prevChainHash,
      chain_hash,
      created_at: new Date(2026, 0, 1, 0, 0, row.id).toISOString(),
    });
    prevChainHash = chain_hash;
  }
  return entries;
}

describe("verifyChain", () => {
  it("reports a clean bill for a valid chain", async () => {
    const entries = await buildValidChain([
      { id: 1, actor_id: "op-1", action: "deposit.matched", entity: "deposits", entity_id: "d-1", payload: { warehouse_id: "w-1" } },
      { id: 2, actor_id: "op-1", action: "deposit.graded", entity: "intake_records", entity_id: "i-1", payload: { grade: "Grade A" } },
      { id: 3, actor_id: null, action: "system.note", entity: "deposits", entity_id: null, payload: { note: "no actor on system rows" } },
    ]);

    const result = await verifyChain(entries);
    expect(result).toEqual({ ok: true, checkedCount: 3, break: null });
  });

  it("detects a tampered chain_hash and reports the exact row", async () => {
    const entries = await buildValidChain([
      { id: 1, actor_id: "op-1", action: "deposit.matched", entity: "deposits", entity_id: "d-1", payload: { a: 1 } },
      { id: 2, actor_id: "op-1", action: "deposit.graded", entity: "intake_records", entity_id: "i-1", payload: { b: 2 } },
      { id: 3, actor_id: "op-1", action: "ewr.issued", entity: "warehouse_receipts", entity_id: "r-1", payload: { c: 3 } },
    ]);

    // Simulate a row edited outside append_ledger_entry: its stored
    // payload_hash no longer matches what it was chained with.
    entries[1] = { ...entries[1], payload_hash: "0".repeat(64) };

    const result = await verifyChain(entries);
    expect(result.ok).toBe(false);
    expect(result.checkedCount).toBe(1); // row 1 verified fine before the break
    expect(result.break?.entryId).toBe(2);
    expect(result.break?.reason).toBe("chain_hash_mismatch");
  });

  it("detects a deleted/reordered row via prev_hash mismatch", async () => {
    const entries = await buildValidChain([
      { id: 1, actor_id: "op-1", action: "a", entity: "x", entity_id: "1", payload: {} },
      { id: 2, actor_id: "op-1", action: "b", entity: "x", entity_id: "2", payload: {} },
      { id: 3, actor_id: "op-1", action: "c", entity: "x", entity_id: "3", payload: {} },
    ]);

    // Drop the middle row, as if it had been deleted (impossible in
    // production thanks to the trigger, but exactly what verifyChain
    // exists to catch if it ever happened).
    const withGap = [entries[0], entries[2]];

    const result = await verifyChain(withGap);
    expect(result.ok).toBe(false);
    expect(result.break?.entryId).toBe(3);
    expect(result.break?.reason).toBe("prev_hash_mismatch");
  });

  it("detects the very first row's prev_hash being non-null", async () => {
    const entries = await buildValidChain([{ id: 1, actor_id: "op-1", action: "a", entity: "x", entity_id: "1", payload: {} }]);
    entries[0] = { ...entries[0], prev_hash: "not-actually-null" };

    const result = await verifyChain(entries);
    expect(result.ok).toBe(false);
    expect(result.break?.reason).toBe("prev_hash_mismatch");
  });
});
