import { describe, expect, it } from "vitest";
import { computeFactoring } from "./factoring.js";

describe("computeFactoring", () => {
  it("pays invoice amount less the financier's discount", () => {
    const result = computeFactoring({
      invoiceAmountNgn: 1_000_000,
      discountRatePct: 5,
      poolAvailableNgn: 10_000_000,
    });
    expect(result.amountNgn).toBe(950_000);
    expect(result.cappedByPool).toBe(false);
  });

  it("caps at the pool balance", () => {
    const result = computeFactoring({
      invoiceAmountNgn: 1_000_000,
      discountRatePct: 5,
      poolAvailableNgn: 500_000,
    });
    expect(result.amountNgn).toBe(500_000);
    expect(result.cappedByPool).toBe(true);
  });

  it("is idempotent: returns the existing amount instead of recomputing", () => {
    const result = computeFactoring(
      { invoiceAmountNgn: 1_000_000, discountRatePct: 5, poolAvailableNgn: 10_000_000 },
      { amountNgn: 123_456 },
    );
    expect(result.amountNgn).toBe(123_456);
    expect(result.alreadyDisbursed).toBe(true);
  });

  it("a zero discount rate pays the full invoice amount", () => {
    const result = computeFactoring({
      invoiceAmountNgn: 250_000,
      discountRatePct: 0,
      poolAvailableNgn: 1_000_000,
    });
    expect(result.amountNgn).toBe(250_000);
  });
});
