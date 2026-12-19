import { describe, expect, it } from "vitest";
import { distanceDecay, forecast, forecastAll, type ForecastInputRow } from "./forecast.js";

function row(overrides: Partial<ForecastInputRow> = {}): ForecastInputRow {
  return {
    commodityId: "commodity-maize",
    state: "Benue",
    windowStart: "2026-09-01",
    intentCount: 10,
    intentTonnage: 500,
    avgFarmerFulfilmentRate: 0.8,
    fulfilmentRateStddev: 0.1,
    ...overrides,
  };
}

const ASOF = new Date("2026-09-01T00:00:00Z"); // same month -> no distance decay

describe("forecast", () => {
  it("weights expected tonnage by fulfilment rate", () => {
    const reliable = forecast(row({ avgFarmerFulfilmentRate: 1 }), ASOF);
    const unreliable = forecast(row({ avgFarmerFulfilmentRate: 0.2 }), ASOF);
    expect(reliable.expectedTonnage).toBeGreaterThan(unreliable.expectedTonnage);
    expect(reliable.expectedTonnage).toBeCloseTo(500, 2);
    expect(unreliable.expectedTonnage).toBeCloseTo(100, 2);
  });

  it("falls back to a neutral 0.5 prior when there is no fulfilment history", () => {
    const result = forecast(row({ avgFarmerFulfilmentRate: null }), ASOF);
    expect(result.inputs.avgFarmerFulfilmentRate).toBe(0.5);
    expect(result.expectedTonnage).toBeCloseTo(250, 2);
  });

  it("decays expected tonnage the further the window is from now", () => {
    const near = forecast(row({ windowStart: "2026-09-01" }), new Date("2026-09-01T00:00:00Z"));
    const far = forecast(row({ windowStart: "2027-09-01" }), new Date("2026-09-01T00:00:00Z"));
    expect(far.inputs.distanceDecay).toBeLessThan(near.inputs.distanceDecay);
    expect(far.expectedTonnage).toBeLessThan(near.expectedTonnage);
  });

  it("distanceDecay is 1 at zero months out and roughly halves every 6 months", () => {
    const start = new Date("2027-03-01T00:00:00Z");
    expect(distanceDecay(start, new Date("2027-03-01T00:00:00Z"))).toBe(1);
    expect(distanceDecay(start, new Date("2026-09-01T00:00:00Z"))).toBeCloseTo(0.5, 5);
    expect(distanceDecay(start, new Date("2026-03-01T00:00:00Z"))).toBeCloseTo(0.25, 5);
  });

  it("distanceDecay never looks backward (a window already in the past is not penalised further)", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    expect(distanceDecay(start, new Date("2026-06-01T00:00:00Z"))).toBe(1);
  });

  it("confidence rises with sample size, saturating at the full-confidence threshold", () => {
    const small = forecast(row({ intentCount: 2, fulfilmentRateStddev: 0 }), ASOF);
    const large = forecast(row({ intentCount: 20, fulfilmentRateStddev: 0 }), ASOF);
    const overFull = forecast(row({ intentCount: 100, fulfilmentRateStddev: 0 }), ASOF);
    expect(small.confidence).toBeLessThan(large.confidence);
    expect(large.confidence).toBeCloseTo(overFull.confidence, 4);
    expect(large.confidence).toBeLessThanOrEqual(1);
  });

  it("confidence falls as fulfilment-rate variance rises", () => {
    const consistent = forecast(row({ intentCount: 20, fulfilmentRateStddev: 0 }), ASOF);
    const volatile = forecast(row({ intentCount: 20, fulfilmentRateStddev: 0.4 }), ASOF);
    expect(volatile.confidence).toBeLessThan(consistent.confidence);
    expect(volatile.confidence).toBeGreaterThanOrEqual(0);
  });

  it("confidence is clamped to [0, 1] even for out-of-range stddev", () => {
    const result = forecast(row({ intentCount: 1000, fulfilmentRateStddev: 5 }), ASOF);
    expect(result.confidence).toBe(0);
  });

  it("every output number is traceable to a field on inputs", () => {
    const result = forecast(row(), ASOF);
    expect(result.expectedTonnage).toBeCloseTo(
      result.inputs.intentTonnage *
        result.inputs.avgFarmerFulfilmentRate *
        result.inputs.seasonalityFactor *
        result.inputs.distanceDecay,
      2,
    );
  });

  it("computes windowEnd as the last day of the window's month", () => {
    expect(forecast(row({ windowStart: "2026-02-01" }), ASOF).windowEnd).toBe("2026-02-28");
    expect(forecast(row({ windowStart: "2028-02-01" }), ASOF).windowEnd).toBe("2028-02-29"); // leap year
    expect(forecast(row({ windowStart: "2026-12-01" }), ASOF).windowEnd).toBe("2026-12-31");
  });

  it("forecastAll maps over every input row independently", () => {
    const results = forecastAll([row({ commodityId: "a" }), row({ commodityId: "b" })], ASOF);
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.commodityId)).toEqual(["a", "b"]);
  });
});
