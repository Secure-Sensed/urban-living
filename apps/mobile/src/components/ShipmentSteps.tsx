import { SHIPMENT_STEPS, shipmentStepIndex, type ShipmentView } from "@urban-living/core";
import StatusStepper, { type Step } from "./StatusStepper.js";

/** The four booking steps, filled in as the shipment moves. Ended shipments say how they ended. */
export default function ShipmentSteps({ s, forCarrier = false }: { s: ShipmentView; forCarrier?: boolean }) {
  const at = shipmentStepIndex(s.status);
  const ended = s.status === "declined" || s.status === "cancelled";
  const sub: Record<string, string> = forCarrier
    ? { requested: "Waiting for you to accept", accepted: "Go to the farm and collect", picked_up: "Take it to the warehouse", delivered: "Job complete" }
    : { requested: "Waiting for the carrier to accept", accepted: "The carrier is on the way", picked_up: "On its way to the warehouse", delivered: "Reached the warehouse" };
  const steps: Step[] = SHIPMENT_STEPS.map((x, i) => ({
    title: x.label,
    sub: i === at && !ended ? sub[x.id] : undefined,
    state: ended ? (i === 0 ? "done" : "todo") : i < at || s.status === "delivered" ? "done" : i === at ? "current" : "todo",
  }));
  if (ended) steps.push({ title: s.status === "declined" ? "Declined by the carrier" : "Cancelled", sub: s.cancel_reason ?? undefined, state: "rejected" });
  return <StatusStepper steps={steps} label="Pickup progress" />;
}
