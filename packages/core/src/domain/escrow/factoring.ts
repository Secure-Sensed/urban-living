import { koboToNaira, nairaToKobo } from "../../utils/money.js";

// Mirrors disburse_escrow()'s invoice_factoring branch (supabase/migrations/0019).
// The spec doesn't spell out an exact factoring formula the way it does for
// the advance (documented choice, see the migration's comment): pay the
// supplier the invoice amount less the financier's flat discount for early
// payment over the agreed term, capped by pool balance.

export interface ComputeFactoringInput {
  invoiceAmountNgn: number;
  /** Percentage, e.g. 5 means 5%. Set by the financier at underwriting. */
  discountRatePct: number;
  poolAvailableNgn: number;
}

export interface ComputeFactoringResult {
  amountNgn: number;
  cappedByPool: boolean;
  alreadyDisbursed: boolean;
}

function round2(naira: number): number {
  return koboToNaira(nairaToKobo(naira));
}

export function computeFactoring(input: ComputeFactoringInput, existing?: { amountNgn: number }): ComputeFactoringResult {
  if (existing) {
    return { amountNgn: existing.amountNgn, cappedByPool: false, alreadyDisbursed: true };
  }
  const raw = input.invoiceAmountNgn * (1 - input.discountRatePct / 100);
  const amountNgn = round2(Math.min(raw, input.poolAvailableNgn));
  return { amountNgn, cappedByPool: amountNgn < round2(raw), alreadyDisbursed: false };
}
