import { describe, expect, it } from "vitest";
import { matchWarehouse, type WarehouseCandidate } from "./matchWarehouse.js";

const MAIZE = "commodity-maize";
const SORGHUM = "commodity-sorghum";
const FARMER = { lat: 7.7333, lng: 8.5333 }; // Makurdi

function warehouse(overrides: Partial<WarehouseCandidate>): WarehouseCandidate {
  return {
    id: "w1",
    name: "Test Warehouse",
    state: "Benue",
    lga: "Makurdi",
    lat: 7.7333,
    lng: 8.5333,
    capacity_mt: 100,
    used_capacity_mt: 0,
    commodities: [MAIZE],
    status: "active",
    sec_accreditation_id: "SEC-001",
    accreditation_expiry: "2099-01-01",
    ...overrides,
  };
}

describe("matchWarehouse", () => {
  it("excludes warehouses that do not accept the commodity", () => {
    const results = matchWarehouse(FARMER, SORGHUM, 5, [warehouse({ commodities: [MAIZE] })]);
    expect(results).toHaveLength(0);
  });

  it("excludes warehouses with expired accreditation", () => {
    const results = matchWarehouse(FARMER, MAIZE, 5, [
      warehouse({ accreditation_expiry: "2020-01-01" }),
    ]);
    expect(results).toHaveLength(0);
  });

  it("excludes warehouses without enough remaining capacity", () => {
    const results = matchWarehouse(FARMER, MAIZE, 50, [
      warehouse({ capacity_mt: 100, used_capacity_mt: 60 }),
    ]);
    expect(results).toHaveLength(0);
  });

  it("ranks eligible warehouses nearest-first and caps at 3 results", () => {
    const near = warehouse({ id: "near", lat: 7.7333, lng: 8.5333 });
    const mid = warehouse({ id: "mid", lat: 8.5, lng: 8.6 });
    const far = warehouse({ id: "far", lat: 10.5222, lng: 7.4383 });
    const farthest = warehouse({ id: "farthest", lat: 12.0, lng: 8.5 });

    const results = matchWarehouse(FARMER, MAIZE, 5, [far, near, farthest, mid]);

    expect(results).toHaveLength(3);
    expect(results.map((r) => r.warehouse.id)).toEqual(["near", "mid", "far"]);
    expect(results[0].distanceKm).toBeLessThanOrEqual(results[1].distanceKm);
    expect(results[1].distanceKm).toBeLessThanOrEqual(results[2].distanceKm);
  });

  it("gives the top match and alternatives distinct, explainable reasons", () => {
    const a = warehouse({ id: "a", lat: 7.7333, lng: 8.5333 });
    const b = warehouse({ id: "b", lat: 8.0, lng: 8.6 });
    const results = matchWarehouse(FARMER, MAIZE, 5, [a, b]);

    expect(results[0].reason).toMatch(/Nearest accredited warehouse/);
    expect(results[1].reason).toMatch(/^Alternative:/);
  });

  it("respects an injected `now` for accreditation validity", () => {
    const w = warehouse({ accreditation_expiry: "2026-06-01" });
    expect(matchWarehouse(FARMER, MAIZE, 5, [w], { now: new Date("2026-01-01") })).toHaveLength(1);
    expect(matchWarehouse(FARMER, MAIZE, 5, [w], { now: new Date("2026-12-01") })).toHaveLength(0);
  });
});
