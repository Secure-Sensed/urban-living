import { haversineDistanceKm, type LatLng } from "../../utils/geo.js";

// Matching-relevant subset of `warehouses_public` (see
// supabase/migrations/0009_phase2_matching_and_intake_storage.sql). Kept as
// a local interface rather than importing the generated Database type so
// this module stays a pure, dependency-free function that's easy to test.
export interface WarehouseCandidate {
  id: string;
  name: string;
  state: string;
  lga: string;
  lat: number;
  lng: number;
  capacity_mt: number;
  used_capacity_mt: number;
  commodities: string[]; // commodity ids
  status: string;
  sec_accreditation_id: string;
  accreditation_expiry: string; // ISO date
}

export interface MatchResult {
  warehouse: WarehouseCandidate;
  distanceKm: number;
  reason: string;
}

export interface MatchOptions {
  /** Defaults to `new Date()`; pass explicitly in tests for deterministic accreditation checks. */
  now?: Date;
}

/**
 * Ranks candidate warehouses for a produce deposit: must accept the
 * commodity, hold current (non-expired) SEC accreditation, and have enough
 * remaining capacity for the estimated tonnage -- then ranks by shortest
 * haversine distance from the farmer. Returns the top match plus up to two
 * alternatives, each with a plain-language reason it was ranked where it was.
 *
 * Deliberately simple and explainable (a readable scoring function, not an
 * optimisation engine) per the platform's matching-logic spec.
 */
export function matchWarehouse(
  farmerLocation: LatLng,
  commodityId: string,
  requestedTonnage: number,
  candidates: WarehouseCandidate[],
  options: MatchOptions = {},
): MatchResult[] {
  const now = options.now ?? new Date();

  const eligible = candidates.filter((w) => {
    if (w.status !== "active") return false;
    if (!w.commodities.includes(commodityId)) return false;
    if (new Date(w.accreditation_expiry) < now) return false;
    const remaining = w.capacity_mt - w.used_capacity_mt;
    if (remaining < requestedTonnage) return false;
    return true;
  });

  const ranked = eligible
    .map((w) => ({
      warehouse: w,
      distanceKm: haversineDistanceKm(farmerLocation, { lat: w.lat, lng: w.lng }),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  return ranked.slice(0, 3).map(({ warehouse, distanceKm }, index) => {
    const remaining = warehouse.capacity_mt - warehouse.used_capacity_mt;
    const reason =
      index === 0
        ? `Nearest accredited warehouse accepting this commodity, ${distanceKm.toFixed(1)} km away with ${remaining.toFixed(1)} MT free capacity.`
        : `Alternative: ${distanceKm.toFixed(1)} km away, accredited, with ${remaining.toFixed(1)} MT free capacity.`;
    return { warehouse, distanceKm, reason };
  });
}
