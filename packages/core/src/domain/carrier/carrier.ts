import { isValidStateLga } from "../nigeria/nigeria.js";

// Carriers: anyone who can move produce, from a bike with a box to a truck. The database enforces the same limits
// (migration 0035); this is what the app uses to guide the form and to explain a problem in plain words.

export type VehicleType = "bike" | "tricycle" | "van" | "truck";

export interface VehicleSpec {
  id: VehicleType;
  label: string;
  hint: string;
  maxKg: number;
  defaultKg: number;
  maxValueNgn: number;
  defaultValueNgn: number;
  defaultRatePerKm: number;
  defaultMinFare: number;
}

export const VEHICLES: VehicleSpec[] = [
  { id: "bike", label: "Bike or motorcycle", hint: "With a carrier box or panniers", maxKg: 100, defaultKg: 50, maxValueNgn: 200_000, defaultValueNgn: 30_000, defaultRatePerKm: 60, defaultMinFare: 500 },
  { id: "tricycle", label: "Tricycle (Keke)", hint: "Cargo tricycle", maxKg: 1_000, defaultKg: 500, maxValueNgn: 1_500_000, defaultValueNgn: 500_000, defaultRatePerKm: 120, defaultMinFare: 1_500 },
  { id: "van", label: "Van or pickup", hint: "Hiace, pickup, small lorry", maxKg: 3_000, defaultKg: 1_500, maxValueNgn: 6_000_000, defaultValueNgn: 2_000_000, defaultRatePerKm: 180, defaultMinFare: 3_000 },
  { id: "truck", label: "Truck", hint: "Medium or large truck", maxKg: 30_000, defaultKg: 10_000, maxValueNgn: 60_000_000, defaultValueNgn: 20_000_000, defaultRatePerKm: 300, defaultMinFare: 8_000 },
];

export const vehicleSpec = (t: VehicleType): VehicleSpec => VEHICLES.find((v) => v.id === t)!;

export const CARRIER_LIMITS = { ratePerKm: [20, 2000] as const, minFare: [200, 100_000] as const } as const;

export interface CarrierInput {
  vehicleType: VehicleType | null;
  label: string;
  plate: string;
  capacityKg: number | null;
  maxValueNgn: number | null;
  state: string;
  lga: string;
  ratePerKm: number | null;
  minFare: number | null;
  fix: { lat: number; lng: number } | null;
}
export type CarrierErrors = Partial<Record<"vehicleType" | "label" | "plate" | "capacity" | "value" | "area" | "rate" | "minFare" | "location", string>>;

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

export function validateCarrier(i: CarrierInput): CarrierErrors {
  const e: CarrierErrors = {};
  if (!i.vehicleType) e.vehicleType = "Choose what you drive.";
  const spec = i.vehicleType ? vehicleSpec(i.vehicleType) : null;
  const label = i.label.trim();
  if (label.length < 2 || label.length > 60) e.label = "Describe your vehicle in a few words, for example \"Honda CG125 with box\".";
  const plate = i.plate.trim();
  if (plate && (plate.length < 3 || plate.length > 15 || !/^[A-Za-z0-9 -]+$/.test(plate))) e.plate = "Enter the plate number using letters and numbers only.";
  if (i.capacityKg === null || !Number.isFinite(i.capacityKg) || i.capacityKg <= 0) e.capacity = "Enter how many kg you can carry.";
  else if (spec && i.capacityKg > spec.maxKg) e.capacity = `A ${spec.label.toLowerCase()} can list up to ${spec.maxKg.toLocaleString()} kg.`;
  if (i.maxValueNgn === null || !Number.isFinite(i.maxValueNgn) || i.maxValueNgn <= 0) e.value = "Enter the most produce value you are happy to carry in one trip.";
  else if (spec && i.maxValueNgn > spec.maxValueNgn) e.value = `For a ${spec.label.toLowerCase()} the limit is ${naira(spec.maxValueNgn)}.`;
  if (!i.state || !i.lga || !isValidStateLga(i.state, i.lga)) e.area = "Choose your state and the LGA you work from.";
  const [r0, r1] = CARRIER_LIMITS.ratePerKm;
  if (i.ratePerKm === null || !Number.isFinite(i.ratePerKm) || i.ratePerKm < r0 || i.ratePerKm > r1) e.rate = `Enter your price per km, between ${naira(r0)} and ${naira(r1)}.`;
  const [m0, m1] = CARRIER_LIMITS.minFare;
  if (i.minFare === null || !Number.isFinite(i.minFare) || i.minFare < m0 || i.minFare > m1) e.minFare = `Enter your lowest price for any trip, between ${naira(m0)} and ${naira(m1)}.`;
  if (i.fix && (i.fix.lat < 4 || i.fix.lat > 14 || i.fix.lng < 2.6 || i.fix.lng > 14.8)) e.location = "That location is outside Nigeria. Try again outdoors.";
  return e;
}

/** The same fare rule as the database: the cheaper of nothing, the carrier's minimum or per-km rate, rounded up to ₦50. */
export function estimateFare(ratePerKm: number, minFare: number, km: number): number {
  return Math.max(minFare, Math.ceil((ratePerKm * km) / 50) * 50);
}

export type ShipmentStatus = "requested" | "accepted" | "declined" | "cancelled" | "picked_up" | "delivered";

export interface ShipmentView {
  id: string;
  status: ShipmentStatus;
  deposit_id: string;
  crop: string | null;
  weight_kg: number;
  cargo_value_ngn: number;
  fare_ngn: number;
  distance_km: number;
  pickup_note: string | null;
  attempts_left: number;
  requested_at: string;
  accepted_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  closed_at: string | null;
  cancel_reason: string | null;
  pickup_area: { state: string | null; lga: string | null };
  pickup: { lat: number; lng: number } | null;
  warehouse: { name: string; state: string; lga: string; lat: number | null; lng: number | null };
  farmer: { name: string | null; phone: string | null } | null;
  carrier: { name: string | null; vehicle_type: VehicleType; vehicle_label: string; capacity_kg: number; phone: string | null; plate: string | null };
}

export const SHIPMENT_STEPS: { id: ShipmentStatus; label: string }[] = [
  { id: "requested", label: "Requested" },
  { id: "accepted", label: "Accepted" },
  { id: "picked_up", label: "Picked up" },
  { id: "delivered", label: "Delivered" },
];

/** Index of the step a shipment is on, or -1 for ones that ended without delivery. */
export function shipmentStepIndex(s: ShipmentStatus): number {
  return SHIPMENT_STEPS.findIndex((x) => x.id === s);
}
export const shipmentIsLive = (s: ShipmentStatus) => s === "requested" || s === "accepted" || s === "picked_up";

/** Plain-language form of the database's booking errors. */
export function explainShipmentError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("already booked")) return "A carrier is already booked for this produce.";
  if (m.includes("cannot take this load")) return "That carrier can no longer take this load. Please choose another.";
  if (m.includes("farm location is needed")) return "We need the farm location to find carriers. Add it when you list your produce.";
  if (m.includes("not ready for a carrier")) return "Your produce must be matched to a warehouse before you can book a carrier.";
  if (m.includes("too far from the pickup")) return "You are too far from the pickup point. Go to the farm and try again.";
  if (m.includes("not at the warehouse")) return "You are not at the warehouse yet. Move closer to the gate and try again.";
  if (m.includes("photo")) return message;
  if (m.includes("no longer open")) return "This request is no longer open.";
  if (m.includes("too late to cancel")) return "It is too late to cancel: the produce has been collected.";
  if (m.includes("not been approved")) return "Your account has not been approved yet.";
  return message;
}

// ---- live tracking helpers ------------------------------------------------------------------------------------------

/** Rough average road speeds in Nigeria (km/h), used only for the "about N min" estimate. */
export const AVG_SPEED_KMH: Record<VehicleType, number> = { bike: 25, tricycle: 22, van: 35, truck: 30 };

/** Great-circle distance in km between two points. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Minutes left, from the straight line x1.3 (roads wind) at the vehicle's usual speed. Never less than 1. */
export function etaMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }, vehicle: VehicleType): number {
  const km = distanceKm(from, to) * 1.3;
  return Math.max(1, Math.round((km / AVG_SPEED_KMH[vehicle]) * 60));
}

export function formatEta(min: number): string {
  if (min < 60) return `about ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m === 0 ? `about ${h} hr` : `about ${h} hr ${m} min`;
}

export type FreshnessLevel = "live" | "delayed" | "lost";
/** How trustworthy the last position is: live under 60 s, delayed under 5 min, otherwise lost. */
export function positionFreshness(ageSeconds: number): FreshnessLevel {
  return ageSeconds < 60 ? "live" : ageSeconds < 300 ? "delayed" : "lost";
}

export interface CarrierPosition { lat: number; lng: number; accuracy_m: number | null; heading: number | null; speed_kmh: number | null; recorded_at: string; age_s: number }
