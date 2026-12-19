import { koboToNaira, nairaToKobo } from "../../utils/money.js";

// Mirrors the SQL in disburse_escrow() (supabase/migrations/0019) exactly --
// this pure version exists so the formula and its idempotency/pool-cap
// behavior are unit-testable without a database. The actual atomic
// disbursement (advisory lock, pre-check, pool debit, wallet credit, ledger
// write in one transaction) happens server-side; this is not itself
// idempotent against concurrent callers on its own.

export interface ComputeAdvanceInput {
  netWeightKg: number;
  referencePriceNgnPerKg: number;
  /** Percentage, e.g. 70 means 70%. */
  advanceRatePct: number;
  poolAvailableNgn: number;
}

export interface ComputeAdvanceResult {
  amountNgn: number;
  cappedByPool: boolean;
  alreadyDisbursed: boolean;
}

function round2(naira: number): number {
  return koboToNaira(nairaToKobo(naira));
}

/**
 * The spec's exact formula: net_weight_kg x reference_price x advance_rate,
 * capped by pool balance. `existing` mirrors the server function's
 * idempotency check -- if an advance for this deposit already exists,
 * return it unchanged instead of recomputing (a retry must not double-count
 * or re-derive a different number if the reference price moved since).
 */
export function computeAdvance(input: ComputeAdvanceInput, existing?: { amountNgn: number }): ComputeAdvanceResult {
  if (existing) {
    return { amountNgn: existing.amountNgn, cappedByPool: false, alreadyDisbursed: true };
  }
  const raw = input.netWeightKg * input.referencePriceNgnPerKg * (input.advanceRatePct / 100);
  const amountNgn = round2(Math.min(raw, input.poolAvailableNgn));
  return { amountNgn, cappedByPool: amountNgn < round2(raw), alreadyDisbursed: false };
}
