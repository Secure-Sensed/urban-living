import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { explainShipmentError } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import { listEligibleCarriers, naira, requestShipment, type EligibleCarrier } from "../lib/shipments.js";
import Icon, { IconTile } from "../design/Icon.js";

const KIND: Record<string, string> = { bike: "Bike", tricycle: "Tricycle", van: "Van", truck: "Truck" };

/** Farmer or agent picks a carrier for a matched deposit. Only carriers whose load and value limits fit are shown. */
export default function BookCarrier() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [list, setList] = useState<EligibleCarrier[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [crop, setCrop] = useState<string>("");

  useEffect(() => {
    if (!id) return;
    listEligibleCarriers(id).then(setList).catch((e: Error) => { setError(explainShipmentError(e.message)); setList([]); });
    supabase.from("deposits").select("commodities:commodity_id(name)").eq("id", id).maybeSingle().then(({ data }) => setCrop(((data as unknown as { commodities: { name: string } | null })?.commodities?.name) ?? ""));
  }, [id]);

  const chosen = list?.find((c) => c.carrier_id === pick) ?? null;
  const first = list?.[0];

  async function book() {
    if (!id || !chosen) return;
    setBusy(true); setError(null);
    try { navigate(`/shipments/${await requestShipment(id, chosen.carrier_id, note.trim())}`, { replace: true }); }
    catch (e) { setError(explainShipmentError((e as Error).message)); setBusy(false); }
  }

  return (
    <main className="page" style={{ paddingBottom: 140 }}>
      <div className="top-nav"><h1>Book a carrier</h1><Link to={`/deposits/${id}`} className="btn-link">Back</Link></div>
      {first && (
        <div className="card rise row">
          <IconTile name="box" />
          <div className="grow"><strong>{first.weight_kg.toLocaleString()} kg of {crop || "produce"}</strong><div className="muted">About {naira(first.cargo_value_ngn)} · {first.distance_km} km to the warehouse</div></div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {list === null ? (
        <div><div className="skeleton" style={{ height: 96, marginBottom: 12 }} /><div className="skeleton" style={{ height: 96 }} /></div>
      ) : list.length === 0 ? (
        <div className="rise" style={{ textAlign: "center", padding: "24px 8px" }}>
          <IconTile name="truck" tone="slate" size={28} />
          <h2 style={{ marginBottom: 4 }}>No carriers available right now</h2>
          <p className="muted">No approved carrier near you can take this load at the moment. Try again later, or deliver the produce to the warehouse yourself.</p>
        </div>
      ) : (
        <>
          <h2 className="sec">Carriers that fit your load</h2>
          {list.map((c, i) => (
            <button key={c.carrier_id} type="button" className={`card carrier rise${pick === c.carrier_id ? " on" : ""}`} style={{ ["--i" as string]: Math.min(i, 6) }} aria-pressed={pick === c.carrier_id} onClick={() => setPick(c.carrier_id)}>
              <IconTile name={c.vehicle_type} tone={pick === c.carrier_id ? "green" : "slate"} size={24} />
              <div className="grow">
                <strong>{c.name ?? "Carrier"}</strong>
                <div className="muted">{KIND[c.vehicle_type]} · {c.vehicle_label}</div>
                <div className="muted"><Icon name="check" size={14} /> Fits your load · up to {c.capacity_kg.toLocaleString()} kg{c.to_pickup_km !== null ? ` · ${c.to_pickup_km} km from you` : ""}</div>
              </div>
              <div className="fare"><b>{naira(c.fare_ngn)}</b><span className="muted">fare</span></div>
            </button>
          ))}
          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="note">Where should the carrier look for you? (optional)</label>
            <input id="note" maxLength={200} placeholder="e.g. Behind the white gate, near the mosque" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </>
      )}
      {chosen && (
        <div className="sticky-act">
          <button className="btn" disabled={busy} onClick={() => void book()}>{busy ? <><span className="spin" /> Booking…</> : <>Book {chosen.name?.split(" ")[0] ?? "carrier"} · {naira(chosen.fare_ngn)}</>}</button>
        </div>
      )}
    </main>
  );
}
