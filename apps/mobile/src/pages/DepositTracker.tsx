import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { DepositStatus, IntakeRecord, WarehouseReceipt } from "@urban-living/core";
import { Link } from "react-router-dom";
import { shipmentIsLive, type ShipmentView } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import { myShipments, naira } from "../lib/shipments.js";
import { IconTile } from "../design/Icon.js";

const STEPS: { status: DepositStatus; label: string }[] = [
  { status: "submitted", label: "Submitted" },
  { status: "matched", label: "Matched to warehouse" },
  { status: "in_transit", label: "In transit" },
  { status: "arrived", label: "Arrived at warehouse" },
  { status: "graded", label: "Intake & graded" },
  { status: "signed", label: "Signed" },
  { status: "receipt_issued", label: "e-WR issued" },
  { status: "disbursed", label: "Advance disbursed" },
];

interface DepositRow {
  id: string;
  status: DepositStatus;
  estimated_qty: number;
  unit: string;
  matched_warehouse_id: string | null;
  commodities: { name: string } | null;
}

export default function DepositTracker() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [deposit, setDeposit] = useState<DepositRow | null>(null);
  const [warehouseName, setWarehouseName] = useState<string | null>(null);
  const [intake, setIntake] = useState<IntakeRecord | null>(null);
  const [receipt, setReceipt] = useState<WarehouseReceipt | null>(null);
  const [ship, setShip] = useState<ShipmentView | null | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    myShipments().then((l) => setShip(l.find((x) => x.deposit_id === id && shipmentIsLive(x.status)) ?? l.find((x) => x.deposit_id === id) ?? null)).catch(() => setShip(null));
  }, [id, deposit?.status]);

  useEffect(() => {
    if (!id) return;

    function loadDeposit() {
      supabase
        .from("deposits")
        .select("id, status, estimated_qty, unit, matched_warehouse_id, commodities:commodity_id(name)")
        .eq("id", id!)
        .single()
        .then(({ data }) => {
          const d = data as unknown as DepositRow;
          setDeposit(d);
          if (d.status === "submitted") navigate(`/deposits/${id}/match`, { replace: true });
          // Farmers can only read the operator-only `warehouses` table via the
          // PII-stripped `warehouses_public` view, so this can't be embedded
          // on the deposits query above.
          if (d.matched_warehouse_id) {
            supabase
              .from("warehouses_public")
              .select("name")
              .eq("id", d.matched_warehouse_id)
              .maybeSingle()
              .then(({ data }) => setWarehouseName(data?.name ?? null));
          }
        });
    }
    function loadIntake() {
      supabase.from("intake_records").select("*").eq("deposit_id", id!).maybeSingle().then(({ data }) => setIntake(data as IntakeRecord | null));
    }
    function loadReceipt() {
      supabase.from("warehouse_receipts").select("*").eq("deposit_id", id!).maybeSingle().then(({ data }) => setReceipt(data as WarehouseReceipt | null));
    }

    loadDeposit();
    loadIntake();
    loadReceipt();

    // Realtime: the spec calls for the farmer's tracker to reflect an
    // operator's grading/signing/issuance action without a manual refresh.
    const channel = supabase
      .channel(`deposit-tracker-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "deposits", filter: `id=eq.${id}` }, loadDeposit)
      .on("postgres_changes", { event: "*", schema: "public", table: "intake_records", filter: `deposit_id=eq.${id}` }, loadIntake)
      .on("postgres_changes", { event: "*", schema: "public", table: "warehouse_receipts", filter: `deposit_id=eq.${id}` }, loadReceipt)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, navigate]);

  if (!deposit) return <main className="page"><p className="muted">Loading…</p></main>;

  if (deposit.status === "rejected") {
    return (
      <main className="page">
        <h1>{deposit.commodities?.name}</h1>
        <div className="card" style={{ borderColor: "var(--danger)" }}>
          <p>This deposit was rejected by the warehouse operator.</p>
        </div>
      </main>
    );
  }

  const currentIndex = STEPS.findIndex((s) => s.status === deposit.status);

  return (
    <main className="page">
      <h1>{deposit.commodities?.name ?? "Deposit"}</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        {deposit.estimated_qty} {deposit.unit}{warehouseName ? ` · ${warehouseName}` : ""}
      </p>

      {STEPS.map((s, i) => (
        <div key={s.status} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, opacity: i <= currentIndex ? 1 : 0.4 }}>
          <div style={{
            width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
            background: i <= currentIndex ? "var(--g700)" : "transparent",
            border: i <= currentIndex ? "none" : "1px solid var(--line)",
          }} />
          <span>{s.label}</span>
        </div>
      ))}

      {deposit.status === "matched" && ship === null && (
        <div className="card rise" style={{ marginTop: 18 }}>
          <div className="row"><IconTile name="truck" /><div className="grow"><strong>Need it collected?</strong><div className="muted">Book a bike, tricycle, van or truck near you. Or deliver it to the warehouse yourself.</div></div></div>
          <Link to={`/deposits/${deposit.id}/carrier`} className="btn" style={{ marginTop: 12, textDecoration: "none" }}>Book a carrier</Link>
        </div>
      )}
      {ship && (
        <Link to={`/shipments/${ship.id}`} className="card rise row" style={{ marginTop: 18, textDecoration: "none", color: "inherit" }}>
          <IconTile name={ship.carrier.vehicle_type} /><div className="grow"><strong>{ship.carrier.name ?? "Carrier"}</strong><div className="muted">{ship.status.replace("_", " ")} · {naira(ship.fare_ngn)}</div></div><span className="chip">{ship.status === "requested" ? "Waiting" : ship.status.replace("_", " ")}</span>
        </Link>
      )}

      {intake && (
        <div className="card" style={{ marginTop: 20 }}>
          <strong>Intake</strong>
          <p className="muted">{intake.actual_weight_kg} kg · {intake.moisture_pct}% moisture · {intake.grade}</p>
        </div>
      )}

      {receipt && (
        <div className="card" style={{ borderColor: "var(--g300)" }}>
          <strong>e-WR {receipt.receipt_number}</strong>
          <p className="muted">{intake?.signature ? "Signed by the warehouse operator" : "Awaiting operator signature"}</p>
        </div>
      )}
    </main>
  );
}
