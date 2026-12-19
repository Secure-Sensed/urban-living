import { describe, expect, it } from "vitest";
import { haversineDistanceKm } from "./geo.js";

describe("haversineDistanceKm", () => {
  it("is zero for identical points", () => {
    expect(haversineDistanceKm({ lat: 7.7333, lng: 8.5333 }, { lat: 7.7333, lng: 8.5333 })).toBe(0);
  });

  it("approximates the Makurdi-to-Kaduna distance", () => {
    const makurdi = { lat: 7.7333, lng: 8.5333 };
    const kaduna = { lat: 10.5222, lng: 7.4383 };
    const km = haversineDistanceKm(makurdi, kaduna);
    expect(km).toBeGreaterThan(300);
    expect(km).toBeLessThan(360);
  });
});
