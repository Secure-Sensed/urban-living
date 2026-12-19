import type { ShipmentView } from "@urban-living/core";
import { supabase } from "./supabase.js";

// Thin wrappers over the database functions in migration 0035. The database re-checks who is asking and what state
// the shipment is in, so these only move data; they decide nothing.
type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase as unknown as Rpc).rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export interface EligibleCarrier {
  carrier_id: string; name: string | null; vehicle_type: "bike" | "tricycle" | "van" | "truck"; vehicle_label: string; capacity_kg: number;
  to_pickup_km: number | null; distance_km: number; fare_ngn: number; weight_kg: number; cargo_value_ngn: number;
}

export const listEligibleCarriers = (depositId: string) => call<EligibleCarrier[]>("list_eligible_carriers", { p_deposit_id: depositId });
export const requestShipment = (depositId: string, carrierId: string, note: string) => call<string>("request_shipment", { p_deposit_id: depositId, p_carrier_id: carrierId, p_note: note || null });
export const respondShipment = (id: string, accept: boolean, reason?: string) => call<ShipmentView>("respond_shipment", { p_shipment_id: id, p_accept: accept, p_reason: reason ?? null });
export const cancelShipment = (id: string, reason?: string) => call<ShipmentView>("cancel_shipment", { p_shipment_id: id, p_reason: reason ?? null });
export const myPickupCode = (id: string) => call<string | null>("my_pickup_code", { p_shipment_id: id });
export const shipmentView = (id: string) => call<ShipmentView | null>("shipment_view", { p_shipment_id: id });
export const myShipments = () => call<ShipmentView[]>("my_shipments");
export const confirmPickup = (id: string, code: string, lat: number, lng: number, photoPath: string) =>
  call<{ ok: boolean; error?: string; attempts_left?: number }>("confirm_pickup", { p_shipment_id: id, p_code: code, p_lat: lat, p_lng: lng, p_photo_path: photoPath });
export const confirmDelivery = (id: string, lat: number, lng: number, photoPath: string) =>
  call<{ ok: boolean }>("confirm_delivery", { p_shipment_id: id, p_lat: lat, p_lng: lng, p_photo_path: photoPath });

/** Proof photos go in the carrier's own folder (the storage rule requires it). */
export async function uploadProof(userId: string, shipmentId: string, kind: "pickup" | "delivery", blob: Blob): Promise<string> {
  const path = `${userId}/${shipmentId}/${kind}.jpg`;
  const { error } = await supabase.storage.from("shipment-photos").upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" });
  if (error) throw new Error(error.message);
  return path;
}

export const mapsDirections = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
export const telHref = (phone: string | null | undefined) => (phone ? `tel:+${phone.replace(/^\+/, "").replace(/\s/g, "")}` : undefined);
export const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

// ---- live tracking (migration 0036) ----
import type { CarrierPosition } from "@urban-living/core";
export const pushLocation = (id: string, lat: number, lng: number, accuracy?: number | null, heading?: number | null, speedKmh?: number | null) =>
  call<boolean>("push_location", { p_shipment_id: id, p_lat: lat, p_lng: lng, p_accuracy: accuracy ?? null, p_heading: heading ?? null, p_speed_kmh: speedKmh ?? null });
export const shipmentLocation = (id: string) => call<CarrierPosition | null>("shipment_location", { p_shipment_id: id });
