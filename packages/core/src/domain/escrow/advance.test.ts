import { describe, expect, it } from "vitest";
import { computeAdvance } from "./advance.js";

describe("computeAdvance", () => {
  it("applies net_weight_kg x reference_price x advance_rate", () => {
    const result = computeAdvance({
      netWeightKg: 500,
      referencePriceNgnPerKg: 250,
      advanceRatePct: 70,
      poolAvailableNgn: 1_000_000,
    });
    // 500 * 250 * 0.70 = 87,500
    expect(result.amountNgn).toBe(87_500);
    expect(result.cappedByPool).toBe(false);
    expect(result.alreadyDisbursed).toBe(false);
  });

  it("caps at the pool balance when the formula exceeds it", () => {
    const result = computeAdvance({
      netWeightKg: 500,
      referencePriceNgnPerKg: 250,
      advanceRatePct: 70,
      poolAvailableNgn: 10_000,
    });
    expect(result.amountNgn).toBe(10_000);
    expect(result.cappedByPool).toBe(true);
  });

  it("is idempotent: returns the existing amount instead of recomputing", () => {
    const result = computeAdvance(
      { netWeightKg: 500, referencePriceNgnPerKg: 250, advanceRatePct: 70, poolAvailableNgn: 1_000_000 },
      { amountNgn: 42_000 },
    );
    expect(result.amountNgn).toBe(42_000);
    expect(result.alreadyDisbursed).toBe(true);
    expect(result.cappedByPool).toBe(false);
  });

  it("rounds to 2 decimal places (kobo precision)", () => {
    const result = computeAdvance({
      netWeightKg: 333.33,
      referencePriceNgnPerKg: 127.77,
      advanceRatePct: 65,
      poolAvailableNgn: 1_000_000,
    });
    expect(result.amountNgn.toString()).toMatch(/^\d+(\.\d{1,2})?$/);
  });
});
