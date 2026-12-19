import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { etaMinutes, explainShipmentError, formatEta, positionFreshness, shipmentIsLive, type CarrierPosition, type ShipmentView } from "@urban-living/core";
import { cancelShipment, mapsDirections, myPickupCode, naira, shipmentLocation, shipmentView, telHref } from "../lib/shipments.js";
import Icon, { IconTile } from "../design/Icon.js";
import ShipmentSteps from "../components/ShipmentSteps.js";
import LiveMap from "../components/LiveMap.js";

const fetchedAt = (p: CarrierPosition) => Date.parse(p.recorded_at) + p.age_s * 1000;

/** The farmer's (or agent's) view of a booked pickup: progress, the pickup code, and who is coming. */
export default function ShipmentTracker() {
  const { id } = useParams<{ id: string }>();
  const [s, setS] = useState<ShipmentView | null | undefined>(undefined);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<CarrierPosition | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!id) return;
    let live = true;
    const load = () => shipmentView(id).then((v) => { if (live) setS(v); }).catch((e: Error) => { if (live) { setS(null); setError(explainShipmentError(e.message)); } });
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 8000);
    return () => { live = false; clearInterval(t); };
  }, [id]);

  useEffect(() => {
    if (!id || !s) return;
    if (s.status === "requested" || s.status === "accepted") myPickupCode(id).then(setCode).catch(() => setCode(null)); else setCode(null);
  }, [id, s?.status]);

  // where is the carrier right now (only while the job is live)
  const live = s?.status === "accepted" || s?.status === "picked_up";
  useEffect(() => {
    if (!id || !live) { setPos(null); return; }
    let on = true;
    const get = () => shipmentLocation(id).then((p) => { if (on) { setPos(p); setNow(Date.now()); } }).catch(() => undefined);
    void get();
    const t = setInterval(() => { if (!document.hidden) void get(); }, 8000);
    const tick = setInterval(() => setNow(Date.now()), 5000);
    return () => { on = false; clearInterval(t); clearInterval(tick); };
  }, [id, live]);

  async function cancel() {
    if (!id) return;
    setBusy(true); setError(null);
    try { setS(await cancelShipment(id, "Cancelled by the farmer")); setConfirm(false); } catch (e) { setError(explainShipmentError((e as Error).message)); } finally { setBusy(false); }
  }

  if (s === undefined) return <main className="page"><div className="skeleton" style={{ height: 120 }} /></main>;
  if (s === null) return <main className="page"><p className="error">{error ?? "This pickup could not be found."}</p><Link to="/" className="btn-link">Back home</Link></main>;

  const open = s.status === "accepted" || s.status === "picked_up" || s.status === "delivered";
  const tel = telHref(s.carrier.phone);
  const headline = { requested: "Waiting for the carrier", accepted: "Carrier is on the way", picked_up: "On its way to the warehouse", delivered: "Delivered", declined: "The carrier could not take it", cancelled: "Pickup cancelled" }[s.status];

  return (
    <main className="page">
      <div className="top-nav"><h1>Your pickup</h1><Link to={`/deposits/${s.deposit_id}`} className="btn-link">Deposit</Link></div>
      <div className="card rise">
        <div className="row"><IconTile name={s.status === "delivered" ? "check" : s.status === "picked_up" ? "truck" : s.status === "declined" || s.status === "cancelled" ? "alert" : "clock"} tone={s.status === "declined" || s.status === "cancelled" ? "rose" : "green"} />
          <div className="grow"><strong>{headline}</strong><div className="muted">{s.weight_kg.toLocaleString()} kg of {s.crop ?? "produce"} to {s.warehouse.name}</div></div></div>
      </div>

      {live && s.warehouse.lat !== null && (() => {
        const age = pos ? pos.age_s + Math.max(0, Math.round((now - fetchedAt(pos)) / 1000)) : null;
        const fresh = age === null ? null : positionFreshness(age);
        const target = s.status === "picked_up" ? { lat: s.warehouse.lat as number, lng: s.warehouse.lng as number } : s.pickup;
        const eta = pos && target && fresh !== "lost" ? etaMinutes(pos, target, s.carrier.vehicle_type) : null;
        return (
          <section aria-label="Live map" className="rise" style={{ ["--i" as string]: 1 }}>
            <LiveMap farm={s.pickup} warehouse={{ lat: s.warehouse.lat as number, lng: s.warehouse.lng as number, name: s.warehouse.name }} carrier={pos && fresh !== "lost" ? pos : null} vehicle={s.carrier.vehicle_type} heading={s.status === "picked_up" ? "warehouse" : "farm"} stale={fresh === "delayed"} />
            <div className="row" style={{ marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
              {fresh === null && <span className="live-badge lost"><i />Waiting for the carrier's location</span>}
              {fresh === "live" && <span className="live-badge live"><i />Live</span>}
              {fresh === "delayed" && <span className="live-badge delayed"><i />Last seen {Math.max(1, Math.round((age as number) / 60))} min ago</span>}
              {fresh === "lost" && <span className="live-badge lost"><i />Location not updating</span>}
              {eta !== null && <span className="muted"><Icon name="clock" size={14} /> {s.status === "picked_up" ? "At the warehouse in" : "Arrives at your farm in"} {formatEta(eta)}</span>}
            </div>
          </section>
        );
      })()}

      {code && (
        <div className="card code-card rise" style={{ ["--i" as string]: 1 }}>
          <div className="muted"><Icon name="lock" size={14} /> Pickup code</div>
          <div className="code" aria-label={`Pickup code ${code.split("").join(" ")}`}>{code.split("").map((d, i) => <span key={i}>{d}</span>)}</div>
          <p className="muted" style={{ margin: 0 }}>Give this code to the carrier only when they are at your farm and ready to load. Never send it by message.</p>
          {s.attempts_left < 5 && <p className="error" role="alert" style={{ margin: "6px 0 0" }}>{s.attempts_left === 0 ? "The code is locked after too many wrong tries. Cancel and book another carrier." : `Someone entered a wrong code. ${s.attempts_left} tries left.`}</p>}
        </div>
      )}

      <div className="card rise" style={{ ["--i" as string]: 2 }}><ShipmentSteps s={s} /></div>

      <div className="card rise row" style={{ ["--i" as string]: 3 }}>
        <IconTile name={s.carrier.vehicle_type} />
        <div className="grow">
          <strong>{s.carrier.name ?? "Carrier"}</strong>
          <div className="muted">{s.carrier.vehicle_label}{open && s.carrier.plate ? ` · ${s.carrier.plate}` : ""}</div>
          <div className="muted">Fare {naira(s.fare_ngn)} · {s.distance_km} km. Pay the carrier directly.</div>
        </div>
        {open && tel && <a className="btn" href={tel} style={{ width: "auto", padding: "10px 14px" }} aria-label="Call the carrier"><Icon name="call" size={18} /></a>}
      </div>

      {s.pickup && s.warehouse.lat !== null && (s.status === "accepted" || s.status === "picked_up") && (
        <a className="btn btn-ghost" style={{ marginBottom: 12, textDecoration: "none" }} href={mapsDirections(s.warehouse.lat, s.warehouse.lng as number)} target="_blank" rel="noopener noreferrer"><Icon name="nav" size={18} /> Warehouse directions</a>
      )}

      {s.status === "delivered" && <div className="card" style={{ borderColor: "var(--g300)" }}><strong>Delivered</strong><p className="muted" style={{ margin: "4px 0 0" }}>The warehouse will weigh and grade your produce next. You will get a notification.</p></div>}
      {(s.status === "declined" || s.status === "cancelled") && <Link to={`/deposits/${s.deposit_id}/carrier`} className="btn" style={{ textDecoration: "none" }}>Choose another carrier</Link>}

      {error && <p className="error" role="alert">{error}</p>}
      {shipmentIsLive(s.status) && s.status !== "picked_up" && (
        confirm ? (
          <div className="card"><strong>Cancel this pickup?</strong>
            <div className="lf-actions"><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Keep it</button><button className="btn" disabled={busy} onClick={() => void cancel()} style={{ background: "var(--danger)" }}>{busy ? "Cancelling…" : "Yes, cancel"}</button></div></div>
        ) : <button className="btn btn-ghost" onClick={() => setConfirm(true)}><Icon name="x" size={18} /> Cancel pickup</button>
      )}
    </main>
  );
}
