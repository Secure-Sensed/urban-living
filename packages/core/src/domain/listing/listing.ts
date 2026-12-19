// Produce listing: the details a farmer (or their agent) records when listing produce, and the rules that make those
// details trustworthy enough for aggregators to plan with. The same rules are re-checked in the database (migration 0034),
// so a modified or out-of-date app cannot store nonsense. Keep the two in step.

export const LISTING_UNITS = [
  { id: "kg", label: "Kilograms (kg)", kg: 1 },
  { id: "bag50", label: "Bags of 50 kg", kg: 50 },
  { id: "bag100", label: "Bags of 100 kg", kg: 100 },
  { id: "tonne", label: "Tonnes", kg: 1000 },
] as const;
export type ListingUnit = (typeof LISTING_UNITS)[number]["id"];

export const LISTING_GRADES = [
  { id: "A", label: "Grade A", help: "Clean and dry. No rot, insects or stones. Even size." },
  { id: "B", label: "Grade B", help: "Mostly clean. Some damaged, small or mixed pieces." },
  { id: "C", label: "Grade C", help: "Mixed or damp, with visible damage. Sold at a lower price." },
] as const;
export type ListingGrade = (typeof LISTING_GRADES)[number]["id"];

export const STORAGE_OPTIONS = [
  { id: "field", label: "Still in the field" },
  { id: "home_dry", label: "Dry, in sacks at home" },
  { id: "store", label: "In a store or shed" },
  { id: "cold", label: "Cold or cool storage" },
] as const;
export type StorageCondition = (typeof STORAGE_OPTIONS)[number]["id"];

export const LISTING_LIMITS = {
  minKg: 1,
  maxKg: 100_000,
  harvestPastDays: 90,
  harvestFutureDays: 14,
  priceMinFactor: 0.25,
  priceMaxFactor: 4,
  duplicateWindowMinutes: 10,
  /** Nigeria's bounding box. Anything outside is a bad GPS fix, not a farm. */
  lat: [4.0, 14.0] as const,
  lng: [2.6, 14.8] as const,
} as const;

export function toKg(qty: number, unit: ListingUnit): number {
  const u = LISTING_UNITS.find((x) => x.id === unit);
  return Math.round(qty * (u?.kg ?? 1) * 100) / 100;
}

export interface ListingInput {
  commodityId: string;
  qty: number | null;
  unit: ListingUnit;
  harvestDate: string | null; // YYYY-MM-DD
  grade: ListingGrade | null;
  storage: StorageCondition | null;
  askingPricePerKg: number | null;
  irrigated: boolean | null;
  hasPhoto: boolean;
  fix: { lat: number; lng: number } | null;
}

export type ListingErrors = Partial<Record<"commodity" | "qty" | "harvestDate" | "grade" | "storage" | "price" | "photo" | "location", string>>;

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Returns a message per problem field, in plain language. An empty object means the listing is valid. */
export function validateListing(i: ListingInput, referencePricePerKg: number | null, now: Date = new Date()): ListingErrors {
  const e: ListingErrors = {};
  if (!i.commodityId) e.commodity = "Choose the crop.";

  if (i.qty === null || !Number.isFinite(i.qty) || i.qty <= 0) e.qty = "Enter how much you have.";
  else {
    const kg = toKg(i.qty, i.unit);
    if (kg < LISTING_LIMITS.minKg) e.qty = "That is less than 1 kg. Check the amount.";
    else if (kg > LISTING_LIMITS.maxKg) e.qty = "That is more than 100 tonnes. Check the amount and unit.";
  }

  if (!i.harvestDate || !/^\d{4}-\d{2}-\d{2}$/.test(i.harvestDate)) e.harvestDate = "Choose the harvest date.";
  else {
    const earliest = ymd(new Date(now.getTime() - LISTING_LIMITS.harvestPastDays * DAY));
    const latest = ymd(new Date(now.getTime() + LISTING_LIMITS.harvestFutureDays * DAY));
    if (i.harvestDate < earliest) e.harvestDate = `Too long ago. Produce harvested more than ${LISTING_LIMITS.harvestPastDays} days ago cannot be listed.`;
    else if (i.harvestDate > latest) e.harvestDate = `Too far ahead. You can list produce that will be ready within ${LISTING_LIMITS.harvestFutureDays} days.`;
  }

  if (!i.grade) e.grade = "Choose the quality that best matches your produce.";
  if (!i.storage) e.storage = "Say where the produce is now.";

  if (i.askingPricePerKg !== null) {
    if (!Number.isFinite(i.askingPricePerKg) || i.askingPricePerKg <= 0) e.price = "Enter a price in naira per kg, or leave it empty.";
    else if (referencePricePerKg && referencePricePerKg > 0) {
      const lo = referencePricePerKg * LISTING_LIMITS.priceMinFactor, hi = referencePricePerKg * LISTING_LIMITS.priceMaxFactor;
      if (i.askingPricePerKg < lo || i.askingPricePerKg > hi) {
        e.price = `That price looks wrong. The market guide is about ₦${Math.round(referencePricePerKg)} per kg. Enter a price per kg between ₦${Math.ceil(lo)} and ₦${Math.floor(hi)}.`;
      }
    }
  }

  if (!i.hasPhoto) e.photo = "Take a photo of the produce.";

  if (i.fix) {
    const { lat, lng } = i.fix;
    if (lat < LISTING_LIMITS.lat[0] || lat > LISTING_LIMITS.lat[1] || lng < LISTING_LIMITS.lng[0] || lng > LISTING_LIMITS.lng[1]) {
      e.location = "That location is outside Nigeria. Try again outdoors.";
    }
  }
  return e;
}

export const listingIsValid = (e: ListingErrors) => Object.keys(e).length === 0;

/** Where the produce photo is stored: in the uploader's own folder, which is what the storage rule requires. */
export function producePhotoPath(uploaderId: string, listingId: string): string {
  return `${uploaderId}/${listingId}/produce.jpg`;
}
