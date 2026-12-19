import { describe, expect, it } from "vitest";
import { calculateCommission } from "./calculateCommission.js";

describe("calculateCommission", () => {
  it("returns 0 for an agent with no signed receipts yet", () => {
    expect(calculateCommission([], 0.02)).toBe(0);
  });

  it("sums receipt value across multiple farmers and applies the commission rate", () => {
    const receipts = [
      { net_weight_kg: 1000, reference_price_ngn_per_kg: 250 }, // 250,000
      { net_weight_kg: 500, reference_price_ngn_per_kg: 400 }, // 200,000
    ];
    // total value 450,000 * 2% = 9,000
    expect(calculateCommission(receipts, 0.02)).toBe(9000);
  });

  it("avoids float drift across many small receipts", () => {
    const receipts = Array.from({ length: 10 }, () => ({ net_weight_kg: 10, reference_price_ngn_per_kg: 10.1 }));
    // each receipt: 101 naira, 10 of them = 1010, * 5% = 50.5
    expect(calculateCommission(receipts, 0.05)).toBeCloseTo(50.5, 2);
  });
});
