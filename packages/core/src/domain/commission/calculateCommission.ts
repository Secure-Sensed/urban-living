import { addKobo, multiplyKobo, nairaToKobo, koboToNaira } from "../../utils/money.js";

/** Minimal shape of a warehouse_receipts row joined to its commodity's reference price -- deliberately not the full generated Row type, so this stays a pure, easily testable function. */
export interface CommissionableReceipt {
  net_weight_kg: number;
  reference_price_ngn_per_kg: number;
}

/**
 * Phase 4 scope note: this is an *accrual* view only -- what an agent has
 * earned so far -- not a real payout. Real disbursement (a wallet_transactions
 * row, actual money) is Phase 5's job. No formula for this was pinned down
 * by the spec, so the choice made here: commission accrues against the real
 * value of produce an agent's farmers have actually gotten a signed e-WR
 * for (net_weight_kg x reference_price_ngn_per_kg, summed), times the
 * agent's commission_rate -- tied to verified value delivered, not just a
 * flat per-farmer-onboarded headcount, which would pay out on a signup with
 * zero actual production.
 */
export function calculateCommission(receipts: CommissionableReceipt[], commissionRate: number): number {
  const totalValueKobo = addKobo(
    ...receipts.map((r) => nairaToKobo(r.net_weight_kg * r.reference_price_ngn_per_kg)),
  );
  return koboToNaira(multiplyKobo(totalValueKobo, commissionRate));
}
