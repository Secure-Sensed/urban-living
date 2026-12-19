import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { explainShipmentError, type ShipmentView } from "@urban-living/core";
import { cancelShipment, confirmDelivery, confirmPickup, mapsDirections, naira, respondShipment, shipmentView, telHref, uploadProof } from "../../lib/shipments.js";
import { getCurrentFix } from "../../lib/capture.js";
import Icon, { IconTile } from "../../design/Icon.js";
import Success from "../../design/Success.js";
import PhotoCapture from "../../components/PhotoCapture.js";
import ShipmentSteps from "../../components/ShipmentSteps.js";
import LiveMap from "../../components/LiveMap.js";
import { useShareLocation } from "../../lib/useShareLocation.js";
import { etaMinutes, formatEta } from "@urban-living/core";

/** One job, from the carrier's side: accept, collect with the farmer's code, deliver to the warehouse gate. */
export default function JobDetail({ userId }: { userId: string }) {
  const { id } = useParams<{ id: string }>();
  const [s, setS] = useState<ShipmentView | null | undefined>(undefined);
  const [code, setCode] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const share = useShareLocation(id, s?.status === "accepted" || s?.status === "picked_up");

  useEffect(() => {
    if (!id) return;
    let live = true;
    const load = () => shipmentView(id).then((v) => { if (live) setS(v); }).catch(() => { if (live) setS(null); });
    void load();
    const t = setInterval(() => { if (!document.hidden && !busy) void load(); }, 10000);
    return () => { live = false; clearInterval(t); };
  }, [id, busy]);

  if (s === undefined) return <main className="page"><div className="skeleton" style={{ height: 120 }} /></main>;
  if (s === null || !id) return <main className="page"><p className="error">This job could not be found.</p><Link to="/" className="btn-link">Back</Link></main>;

  async function run(fn: () => Promise<void>) { setBusy(true); setError(null); try { await fn(); } catch (e) { setError(explainShipmentError((e as Error).message)); } finally { setBusy(false); } }
  const refresh = async () => setS(await shipmentView(id!));

  // The position we are already sharing is the best fix we have; only ask the GPS again if it is old.
  const freshFix = async () => (share.me && Date.now() - share.me.at < 15_000 ? { latitude: share.me.lat, longitude: share.me.lng } : getCurrentFix(12000));
  const answer = (accept: boolean) => run(async () => { setS(await respondShipment(id!, accept, accept ? undefined : "Not available")); });
  const pickup = () => run(async () => {
    if (!photo) throw new Error("Take a photo of the loaded produce first.");
    if (!/^\d{4}$/.test(code)) throw new Error("Enter the 4-digit code from the farmer.");
    const fix = await freshFix();
    const path = await uploadProof(userId, id!, "pickup", photo);
    const r = await confirmPickup(id!, code, fix.latitude, fix.longitude, path);
    if (!r.ok) { setError(r.error === "locked" ? "Too many wrong codes. This pickup is locked. Ask the farmer to cancel and book again." : `Wrong code. ${r.attempts_left} ${r.attempts_left === 1 ? "try" : "tries"} left.`); await refresh(); return; }
    setDone("Picked up! Now take it to the warehouse."); setPhoto(null); setCode(""); await refresh();
    setTimeout(() => setDone(null), 1900);
  });
  const deliver = () => run(async () => {
    if (!photo) throw new Error("Take a photo at the warehouse gate first.");
    const fix = await freshFix();
    const path = await uploadProof(userId, id!, "delivery", photo);
    await confirmDelivery(id!, fix.latitude, fix.longitude, path);
    setDone("Delivered! Well done."); setPhoto(null); await refresh();
    setTimeout(() => setDone(null), 1900);
  });
  const cancel = () => run(async () => { setS(await cancelShipment(id!, "Cancelled by the carrier")); setCancelling(false); });

  const open = s.status === "accepted" || s.status === "picked_up";
  const tel = telHref(s.farmer?.phone);
  const dest = s.status === "picked_up" ? (s.warehouse.lat !== null ? { lat: s.warehouse.lat, lng: s.warehouse.lng as number } : null) : s.pickup;

  return (
    <main className="page">
      {done && <Success label={done} />}
      <div className="top-nav"><h1>Job</h1><Link to="/" className="btn-link">All jobs</Link></div>
      <div className="card rise row"><IconTile name="box" tone="gold" /><div className="grow"><strong>{s.weight_kg.toLocaleString()} kg of {s.crop ?? "produce"}</strong><div className="muted">Worth about {naira(s.cargo_value_ngn)} · {s.distance_km} km</div></div><b className="fare-b">{naira(s.fare_ngn)}</b></div>

      <div className="card rise" style={{ ["--i" as string]: 1 }}><ShipmentSteps s={s} forCarrier /></div>

      {open && s.warehouse.lat !== null && (
        <section aria-label="Map" className="rise" style={{ ["--i" as string]: 2 }}>
          <LiveMap farm={s.pickup} warehouse={{ lat: s.warehouse.lat as number, lng: s.warehouse.lng as number, name: s.warehouse.name }} carrier={share.me} vehicle={s.carrier.vehicle_type} heading={s.status === "picked_up" ? "warehouse" : "farm"} />
          <div className="row" style={{ marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
            {share.state === "sharing" && <span className="live-badge live"><i />Sharing your location</span>}
            {share.state === "starting" && <span className="live-badge delayed"><i />Finding your location…</span>}
            {(share.state === "denied" || share.state === "unavailable") && <span className="live-badge lost"><i />{share.state === "denied" ? "Location is off. Turn it on so the farmer can see you." : "Location is not available on this phone."}</span>}
            {share.me && dest && <span className="muted"><Icon name="clock" size={14} /> {formatEta(etaMinutes(share.me, dest, s.carrier.vehicle_type))} to {s.status === "picked_up" ? "the warehouse" : "the farm"}</span>}
          </div>
          {share.state === "sharing" && <p className="muted" style={{ marginTop: -6 }}>Keep this screen open while you drive so the farmer can follow you.</p>}
        </section>
      )}

      <div className="card rise" style={{ ["--i" as string]: 2 }}>
        <div className="row"><IconTile name="pin" /><div className="grow"><strong>Pickup</strong><div className="muted">{s.pickup_area.lga}, {s.pickup_area.state}{s.pickup_note ? ` · "${s.pickup_note}"` : ""}</div>
          {s.status === "requested" && <div className="muted">The exact farm location and the farmer's phone appear once you accept.</div>}</div></div>
        <div className="row" style={{ marginTop: 10 }}><IconTile name="warehouse" tone="blue" /><div className="grow"><strong>Deliver to</strong><div className="muted">{s.warehouse.name} · {s.warehouse.lga}, {s.warehouse.state}</div></div></div>
        {open && (
          <div className="lf-actions" style={{ marginTop: 12 }}>
            {dest ? <a className="btn btn-ghost" style={{ textDecoration: "none" }} href={mapsDirections(dest.lat, dest.lng)} target="_blank" rel="noopener noreferrer"><Icon name="nav" size={18} /> Directions</a> : <span />}
            {tel ? <a className="btn btn-ghost" style={{ textDecoration: "none" }} href={tel}><Icon name="call" size={18} /> Call {s.farmer?.name?.split(" ")[0] ?? "farmer"}</a> : <span />}
          </div>
        )}
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {s.status === "requested" && (
        <div className="lf-actions"><button className="btn btn-ghost" disabled={busy} onClick={() => void answer(false)}>Decline</button><button className="btn" disabled={busy} onClick={() => void answer(true)}>{busy ? <span className="spin" /> : "Accept"}</button></div>
      )}

      {s.status === "accepted" && (
        <div className="card rise">
          <strong>Collect the produce</strong>
          <p className="muted" style={{ marginTop: 4 }}>At the farm, ask the farmer for their 4-digit pickup code, load up, then photograph the loaded produce.</p>
          <div className="field"><label htmlFor="pc">Pickup code from the farmer</label><input id="pc" className="code-in" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="0000" /></div>
          <PhotoCapture id="pickup-photo" label="Photo of the loaded produce" required value={photo} onChange={setPhoto} />
          <button className="btn" disabled={busy || !photo || code.length !== 4} onClick={() => void pickup()}>{busy ? <><span className="spin" /> Confirming…</> : <><Icon name="check" size={18} /> Confirm pickup</>}</button>
          <p className="muted" style={{ margin: "8px 0 0" }}>We check you are at the farm using your phone's location.</p>
        </div>
      )}

      {s.status === "picked_up" && (
        <div className="card rise">
          <strong>Deliver to the warehouse</strong>
          <p className="muted" style={{ marginTop: 4 }}>At the warehouse gate, photograph the produce, then confirm.</p>
          <PhotoCapture id="delivery-photo" label="Photo at the warehouse" required value={photo} onChange={setPhoto} />
          <button className="btn" disabled={busy || !photo} onClick={() => void deliver()}>{busy ? <><span className="spin" /> Confirming…</> : <><Icon name="check" size={18} /> Confirm delivery</>}</button>
          <p className="muted" style={{ margin: "8px 0 0" }}>We check you are within 500 m of the warehouse.</p>
        </div>
      )}

      {s.status === "delivered" && <div className="card" style={{ borderColor: "var(--g300)" }}><strong>Job complete</strong><p className="muted" style={{ margin: "4px 0 0" }}>You earned {naira(s.fare_ngn)}. The farmer pays you directly.</p></div>}

      {s.status === "accepted" && (cancelling ? (
        <div className="card"><strong>Cancel this job?</strong><div className="lf-actions"><button className="btn btn-ghost" onClick={() => setCancelling(false)}>Keep it</button><button className="btn" style={{ background: "var(--danger)" }} disabled={busy} onClick={() => void cancel()}>Yes, cancel</button></div></div>
      ) : <button className="btn-link" style={{ marginTop: 12 }} onClick={() => setCancelling(true)}>Cancel this job</button>)}
    </main>
  );
}
