import { describe, expect, it } from "vitest";
import { VEHICLES, validateCarrier, estimateFare, explainShipmentError, shipmentStepIndex, shipmentIsLive, vehicleSpec, type CarrierInput } from "./carrier.js";

const good: CarrierInput = { vehicleType: "bike", label: "Honda CG125 with box", plate: "ABC 123", capacityKg: 50, maxValueNgn: 30000, state: "Kaduna", lga: "Zaria", ratePerKm: 60, minFare: 500, fix: { lat: 10.5, lng: 7.4 } };
const v = (o: Partial<CarrierInput>) => validateCarrier({ ...good, ...o });

describe("vehicles", () => {
  it("has four kinds with sensible, increasing limits", () => {
    expect(VEHICLES.map((x) => x.id)).toEqual(["bike", "tricycle", "van", "truck"]);
    for (let i = 1; i < VEHICLES.length; i++) { expect(VEHICLES[i].maxKg).toBeGreaterThan(VEHICLES[i - 1].maxKg); expect(VEHICLES[i].maxValueNgn).toBeGreaterThan(VEHICLES[i - 1].maxValueNgn); }
    for (const x of VEHICLES) { expect(x.defaultKg).toBeLessThanOrEqual(x.maxKg); expect(x.defaultValueNgn).toBeLessThanOrEqual(x.maxValueNgn); }
  });
  it("the bike default matches the ₦30,000 example", () => expect(vehicleSpec("bike").defaultValueNgn).toBe(30000));
});

describe("validateCarrier", () => {
  it("accepts a complete bike rider", () => expect(v({})).toEqual({}));
  it("a bike cannot claim a truck's capacity or value", () => {
    expect(v({ capacityKg: 500 }).capacity).toMatch(/up to 100 kg/);
    expect(v({ maxValueNgn: 5_000_000 }).value).toMatch(/limit/);
    expect(v({ vehicleType: "truck", capacityKg: 20_000, maxValueNgn: 50_000_000, ratePerKm: 300, minFare: 8000 })).toEqual({});
  });
  it("needs a vehicle, a description, an area, a price", () => {
    expect(Object.keys(v({ vehicleType: null, label: "", state: "", lga: "", ratePerKm: null, minFare: null })).sort()).toEqual(["area", "label", "minFare", "rate", "vehicleType"]);
  });
  it("state and LGA must belong together", () => expect(v({ state: "Kaduna", lga: "Ikeja" }).area).toBeDefined());
  it("plate is optional but must look like a plate", () => {
    expect(v({ plate: "" }).plate).toBeUndefined();
    expect(v({ plate: "A" }).plate).toBeDefined();
    expect(v({ plate: "AB<script>" }).plate).toBeDefined();
  });
  it("per-km rate and minimum fare are kept sane", () => {
    expect(v({ ratePerKm: 5 }).rate).toBeDefined(); expect(v({ ratePerKm: 5000 }).rate).toBeDefined();
    expect(v({ minFare: 50 }).minFare).toBeDefined(); expect(v({ minFare: 1_000_000 }).minFare).toBeDefined();
  });
  it("location, if given, must be inside Nigeria", () => { expect(v({ fix: { lat: 51, lng: 0 } }).location).toBeDefined(); expect(v({ fix: null }).location).toBeUndefined(); });
});

describe("fare", () => {
  it("is the larger of the minimum and the per-km price, rounded up to ₦50", () => {
    expect(estimateFare(60, 500, 3)).toBe(500);
    expect(estimateFare(60, 500, 20)).toBe(1200);
    expect(estimateFare(120, 1500, 17.3)).toBe(2100);
  });
});

describe("shipment helpers", () => {
  it("orders the steps and knows what is live", () => {
    expect(shipmentStepIndex("requested")).toBe(0); expect(shipmentStepIndex("delivered")).toBe(3); expect(shipmentStepIndex("cancelled")).toBe(-1);
    expect(shipmentIsLive("accepted")).toBe(true); expect(shipmentIsLive("delivered")).toBe(false); expect(shipmentIsLive("declined")).toBe(false);
  });
  it("explains booking errors in plain words", () => {
    expect(explainShipmentError("a carrier is already booked for this deposit")).toMatch(/already booked/);
    expect(explainShipmentError("you are too far from the pickup point")).toMatch(/Go to the farm/);
    expect(explainShipmentError("something odd")).toBe("something odd");
  });
});

import { AVG_SPEED_KMH, distanceKm, etaMinutes, formatEta, positionFreshness } from "./carrier.js";
describe("live tracking helpers", () => {
  it("distance between Kaduna warehouse and Zaria store is about 62 km", () => {
    const d = distanceKm({ lat: 10.5222, lng: 7.4383 }, { lat: 11.0667, lng: 7.7 });
    expect(d).toBeGreaterThan(60); expect(d).toBeLessThan(70);
  });
  it("distance is zero for the same point", () => expect(distanceKm({ lat: 10, lng: 7 }, { lat: 10, lng: 7 })).toBe(0));
  it("eta is never below 1 minute", () => expect(etaMinutes({ lat: 10, lng: 7 }, { lat: 10, lng: 7 }, "bike")).toBe(1));
  it("a truck is slower than a van over the same road", () => {
    const a = { lat: 10.5, lng: 7.4 }, b = { lat: 11, lng: 7.7 };
    expect(etaMinutes(a, b, "truck")).toBeGreaterThan(etaMinutes(a, b, "van"));
    expect(AVG_SPEED_KMH.bike).toBeGreaterThan(0);
  });
  it("formats minutes and hours", () => {
    expect(formatEta(7)).toBe("about 7 min"); expect(formatEta(120)).toBe("about 2 hr"); expect(formatEta(95)).toBe("about 1 hr 35 min");
  });
  it("freshness thresholds", () => {
    expect(positionFreshness(10)).toBe("live"); expect(positionFreshness(59)).toBe("live");
    expect(positionFreshness(60)).toBe("delayed"); expect(positionFreshness(299)).toBe("delayed"); expect(positionFreshness(300)).toBe("lost");
  });
});
