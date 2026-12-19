import { describe, expect, it } from "vitest";
import { buildCaptureRows, capturePhotoPath, checkGeoFix, fitWithin, geoQuality } from "./capture.js";

const lagos = { latitude: 6.5244, longitude: 3.3792, accuracyM: 12 };

describe("checkGeoFix", () => {
  it("accepts a real Nigerian fix and grades its quality", () => {
    expect(checkGeoFix(lagos)).toEqual({ ok: true, quality: "good" });
    expect(checkGeoFix({ ...lagos, accuracyM: 90 })).toEqual({ ok: true, quality: "fair" });
    expect(checkGeoFix({ ...lagos, accuracyM: 400 })).toEqual({ ok: true, quality: "poor" });
    expect(checkGeoFix({ ...lagos, accuracyM: null })).toEqual({ ok: true, quality: "poor" });
  });
  it("accepts the far corners of Nigeria", () => {
    expect(checkGeoFix({ latitude: 4.3, longitude: 6.1, accuracyM: 10 }).ok).toBe(true); // Niger Delta coast
    expect(checkGeoFix({ latitude: 13.7, longitude: 13.6, accuracyM: 10 }).ok).toBe(true); // Borno
  });
  it("rejects null island, other countries and swapped coordinates", () => {
    expect(checkGeoFix({ latitude: 0, longitude: 0, accuracyM: 5 }).ok).toBe(false);
    expect(checkGeoFix({ latitude: 51.5, longitude: -0.12, accuracyM: 5 }).ok).toBe(false); // London
    expect(checkGeoFix({ latitude: 3.3792, longitude: 6.5244 + 20, accuracyM: 5 }).ok).toBe(false);
    expect(checkGeoFix({ latitude: 3.3792, longitude: 6.5244, accuracyM: 5 }).ok).toBe(false); // lat 3.38 is south of Nigeria
  });
  it("rejects non-finite, out-of-range and negative-accuracy readings", () => {
    expect(checkGeoFix({ latitude: NaN, longitude: 3, accuracyM: 5 }).ok).toBe(false);
    expect(checkGeoFix({ latitude: 91, longitude: 3, accuracyM: 5 }).ok).toBe(false);
    expect(checkGeoFix({ latitude: 6.5, longitude: 181, accuracyM: 5 }).ok).toBe(false);
    expect(checkGeoFix({ ...lagos, accuracyM: -1 }).ok).toBe(false);
    expect(checkGeoFix({ ...lagos, accuracyM: Infinity }).ok).toBe(false);
  });
});

describe("geoQuality", () => {
  it("has exact thresholds at 30 m and 150 m", () => {
    expect(geoQuality(30)).toBe("good");
    expect(geoQuality(30.1)).toBe("fair");
    expect(geoQuality(150)).toBe("fair");
    expect(geoQuality(150.1)).toBe("poor");
  });
});

describe("fitWithin", () => {
  it("scales the longer side down and keeps the aspect ratio", () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 });
  });
  it("never upscales", () => {
    expect(fitWithin(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1280, 1280, 1280)).toEqual({ width: 1280, height: 1280 });
  });
  it("rejects zero or negative sizes", () => {
    expect(() => fitWithin(0, 100, 1280)).toThrow();
    expect(() => fitWithin(100, 100, 0)).toThrow();
  });
});

describe("buildCaptureRows", () => {
  const base = { farmerId: "f1", agentId: "a1", outboxId: "o1", consentAt: "2026-11-06T10:00:00Z", consentVersion: "v1" };
  it("keeps every photo path inside the agent's own folder", () => {
    expect(capturePhotoPath("a1", "o1", "farmer_photo")).toBe("a1/o1/farmer_photo.jpg");
    const rows = buildCaptureRows({ ...base, captures: [{ id: "c1", kind: "id_document", capturedAt: "t" }] });
    expect(rows[0].storage_path).toBe("a1/o1/id_document.jpg");
    expect(rows[0].storage_path!.split("/")[0]).toBe(rows[0].captured_by);
    expect(rows[0].latitude).toBeNull();
  });
  it("stores coordinates only on the location row and no file path", () => {
    const rows = buildCaptureRows({ ...base, captures: [{ id: "c2", kind: "farm_location", capturedAt: "t", geo: lagos }] });
    expect(rows[0]).toMatchObject({ storage_path: null, latitude: 6.5244, longitude: 3.3792, accuracy_m: 12, consent_version: "v1" });
  });
  it("refuses a location capture without a fix", () => {
    expect(() => buildCaptureRows({ ...base, captures: [{ id: "c3", kind: "farm_location", capturedAt: "t" }] })).toThrow();
  });
});
