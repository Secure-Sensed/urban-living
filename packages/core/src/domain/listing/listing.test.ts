import { describe, expect, it } from "vitest";
import { LISTING_UNITS, toKg, validateListing, listingIsValid, producePhotoPath, type ListingInput } from "./listing.js";

const NOW = new Date("2026-11-08T10:00:00Z");
const good: ListingInput = { commodityId: "c1", qty: 20, unit: "bag100", harvestDate: "2026-11-01", grade: "A", storage: "home_dry", askingPricePerKg: 500, irrigated: false, hasPhoto: true, fix: { lat: 10.5, lng: 7.4 } };
const v = (o: Partial<ListingInput>, ref: number | null = 500) => validateListing({ ...good, ...o }, ref, NOW);

describe("units", () => {
  it("converts everything to kg", () => {
    expect(toKg(3, "kg")).toBe(3);
    expect(toKg(20, "bag100")).toBe(2000);
    expect(toKg(7, "bag50")).toBe(350);
    expect(toKg(1.5, "tonne")).toBe(1500);
    expect(LISTING_UNITS.map((u) => u.id)).toEqual(["kg", "bag50", "bag100", "tonne"]);
  });
});

describe("validateListing", () => {
  it("accepts a complete, sensible listing", () => expect(listingIsValid(v({}))).toBe(true));
  it("needs a crop, an amount, a grade, a storage place and a photo", () => {
    const e = v({ commodityId: "", qty: null, grade: null, storage: null, hasPhoto: false });
    expect(Object.keys(e).sort()).toEqual(["commodity", "grade", "photo", "qty", "storage"]);
  });
  it("rejects zero, negative, tiny and huge quantities in any unit", () => {
    expect(v({ qty: 0 }).qty).toBeDefined();
    expect(v({ qty: -5 }).qty).toBeDefined();
    expect(v({ qty: 0.5, unit: "kg" }).qty).toBeDefined();
    expect(v({ qty: 101, unit: "tonne" }).qty).toBeDefined();
    expect(v({ qty: 100, unit: "tonne" }).qty).toBeUndefined();
    expect(v({ qty: NaN }).qty).toBeDefined();
  });
  it("keeps the harvest date between 90 days ago and 14 days ahead", () => {
    expect(v({ harvestDate: "2026-08-10" }).harvestDate).toBeUndefined(); // 90 days
    expect(v({ harvestDate: "2026-08-01" }).harvestDate).toMatch(/Too long ago/);
    expect(v({ harvestDate: "2026-11-22" }).harvestDate).toBeUndefined(); // +14
    expect(v({ harvestDate: "2026-11-23" }).harvestDate).toMatch(/Too far ahead/);
    expect(v({ harvestDate: null }).harvestDate).toBeDefined();
    expect(v({ harvestDate: "tomorrow" }).harvestDate).toBeDefined();
  });
  it("price is optional but must be within 0.25x to 4x the market guide", () => {
    expect(v({ askingPricePerKg: null }).price).toBeUndefined();
    expect(v({ askingPricePerKg: 124 }).price).toBeDefined();
    expect(v({ askingPricePerKg: 125 }).price).toBeUndefined();
    expect(v({ askingPricePerKg: 2000 }).price).toBeUndefined();
    expect(v({ askingPricePerKg: 2001 }).price).toBeDefined();
    expect(v({ askingPricePerKg: 0 }).price).toBeDefined();
    expect(v({ askingPricePerKg: 99999 }, null).price).toBeUndefined(); // no guide available: only positive is checked
  });
  it("location is optional but must be inside Nigeria", () => {
    expect(v({ fix: null }).location).toBeUndefined();
    expect(v({ fix: { lat: 51.5, lng: -0.12 } }).location).toBeDefined(); // London
    expect(v({ fix: { lat: 0, lng: 0 } }).location).toBeDefined();
    expect(v({ fix: { lat: 6.45, lng: 3.39 } }).location).toBeUndefined(); // Lagos
  });
  it("photo goes in the uploader's own folder", () => expect(producePhotoPath("u1", "l1")).toBe("u1/l1/produce.jpg"));
});
