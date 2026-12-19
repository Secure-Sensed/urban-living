// Pure helpers for the onboarding capture flow (farmer/farm/ID photos and the farm's GPS fix). No device APIs here,
// so everything is unit-testable; the phone-specific parts live in apps/mobile/src/lib/capture.ts.

export const CAPTURE_CONSENT_VERSION = "2026-11-v1";

/** Shown to the farmer (read out by the agent) before anything is captured. Bump CAPTURE_CONSENT_VERSION when it changes. */
export const CAPTURE_CONSENT_TEXT =
  "I agree that Sulezeen may take my photo, a photo of my farm and, if I choose, a photo of my ID, and record the GPS " +
  "location of my farm, to verify my account and my produce. These are kept securely, shown only to authorised Sulezeen " +
  "staff, and I can ask for them to be deleted.";

export type CaptureKind = "farmer_photo" | "farm_photo" | "id_document" | "farm_location";
export const PHOTO_KINDS = ["farmer_photo", "farm_photo", "id_document"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

export interface GeoFix {
  latitude: number;
  longitude: number;
  /** Horizontal accuracy radius in metres, if the device reports it. */
  accuracyM: number | null;
}

// A generous box around Nigeria. It exists to catch garbage fixes (0,0 "null island", swapped lat/lng, a device
// still reporting a cached location from another country), not to enforce borders.
const NG_BOX = { latMin: 3.9, latMax: 14.2, lngMin: 2.5, lngMax: 15.0 };

export type GeoCheck = { ok: true; quality: "good" | "fair" | "poor" } | { ok: false; reason: string };

export function checkGeoFix(fix: GeoFix): GeoCheck {
  const { latitude: lat, longitude: lng, accuracyM } = fix;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { ok: false, reason: "The location reading was invalid. Please try again." };
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return { ok: false, reason: "The location reading was invalid. Please try again." };
  if (lat === 0 && lng === 0) return { ok: false, reason: "The phone returned an empty location. Please try again outdoors." };
  if (lat < NG_BOX.latMin || lat > NG_BOX.latMax || lng < NG_BOX.lngMin || lng > NG_BOX.lngMax) {
    return { ok: false, reason: "This location is outside Nigeria. Check the phone's location settings and try again." };
  }
  if (accuracyM !== null && (!Number.isFinite(accuracyM) || accuracyM < 0)) return { ok: false, reason: "The location reading was invalid. Please try again." };
  return { ok: true, quality: geoQuality(accuracyM) };
}

/** good: within 30 m, fair: within 150 m, poor: anything weaker or unknown. */
export function geoQuality(accuracyM: number | null): "good" | "fair" | "poor" {
  if (accuracyM === null || !Number.isFinite(accuracyM)) return "poor";
  if (accuracyM <= 30) return "good";
  if (accuracyM <= 150) return "fair";
  return "poor";
}

/** Scales (width, height) down so the longer side is at most `max`, keeping the aspect ratio. Never upscales. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0) || !(max > 0)) throw new Error("fitWithin needs positive dimensions");
  const longest = Math.max(width, height);
  if (longest <= max) return { width: Math.round(width), height: Math.round(height) };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Storage path for a captured photo: always inside the capturing agent's own folder (see migration 0016/0033). */
export function capturePhotoPath(agentId: string, outboxId: string, kind: PhotoKind): string {
  return `${agentId}/${outboxId}/${kind}.jpg`;
}

export interface PendingCapture {
  id: string;
  kind: CaptureKind;
  capturedAt: string;
  geo?: GeoFix;
}

export interface CaptureRow {
  id: string;
  farmer_id: string;
  captured_by: string;
  kind: CaptureKind;
  storage_path: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  captured_at: string;
  consent_at: string;
  consent_version: string;
}

/** Turns locally queued captures into onboarding_captures rows once the farmer's profile id is known. */
export function buildCaptureRows(args: {
  farmerId: string;
  agentId: string;
  outboxId: string;
  consentAt: string;
  consentVersion: string;
  captures: PendingCapture[];
}): CaptureRow[] {
  return args.captures.map((c) => {
    if (c.kind === "farm_location") {
      if (!c.geo) throw new Error("a farm_location capture needs a GPS fix");
      return {
        id: c.id, farmer_id: args.farmerId, captured_by: args.agentId, kind: c.kind, storage_path: null,
        latitude: c.geo.latitude, longitude: c.geo.longitude, accuracy_m: c.geo.accuracyM,
        captured_at: c.capturedAt, consent_at: args.consentAt, consent_version: args.consentVersion,
      };
    }
    return {
      id: c.id, farmer_id: args.farmerId, captured_by: args.agentId, kind: c.kind,
      storage_path: capturePhotoPath(args.agentId, args.outboxId, c.kind),
      latitude: null, longitude: null, accuracy_m: null,
      captured_at: c.capturedAt, consent_at: args.consentAt, consent_version: args.consentVersion,
    };
  });
}
