import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Profile, ShipmentView } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { myShipments, naira, respondShipment } from "../../lib/shipments.js";
import Icon, { IconTile } from "../../design/Icon.js";
import CountUp from "../../design/CountUp.js";
import CoachTip from "../../components/CoachTip.js";
import CarrierSetup, { type CarrierRow } from "./CarrierSetup.js";

type Db = { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: unknown }> } }; update: (v: unknown) => { eq: (c: string, v: string) => Promise<{ error: { message: string } | null }> } } };

export default function CarrierHome({ profile }: { profile: Profile }) {
  const [carrier, setCarrier] = useState<CarrierRow | null | undefined>(undefined);
  const [jobs, setJobs] = useState<ShipmentView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const loadCarrier = useCallback(() => (supabase as unknown as Db).from("carriers").select("*").eq("profile_id", profile.id).maybeSingle().then(({ data }) => setCarrier((data as CarrierRow | null) ?? null)), [profile.id]);
  const loadJobs = useCallback(() => myShipments().then(setJobs).catch(() => setJobs((j) => j ?? [])), []);
  useEffect(() => { void loadCarrier(); }, [loadCarrier]);
  useEffect(() => {
    if (!carrier) return;
    void loadJobs();
    const t = setInterval(() => { if (!document.hidden) void loadJobs(); }, 10000);
    return () => clearInterval(t);
  }, [carrier, loadJobs]);

  if (carrier === undefined) return <main className="page"><div className="skeleton" style={{ height: 120 }} /></main>;
  if (carrier === null || editing) return <CarrierSetup userId={profile.id} existing={carrier} onSaved={() => { setEditing(false); void loadCarrier(); }} />;

  async function toggle() {
    if (!carrier) return;
    setError(null);
    const next = !carrier.available;
    setCarrier({ ...carrier, available: next });
    const { error: e } = await (supabase as unknown as Db).from("carriers").update({ available: next }).eq("profile_id", profile.id);
    if (e) { setCarrier({ ...carrier }); setError(e.message); }
  }
  async function answer(id: string, accept: boolean) {
    setBusy(id); setError(null);
    try { await respondShipment(id, accept, accept ? undefined : "Not available"); await loadJobs(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  const requests = (jobs ?? []).filter((j) => j.status === "requested");
  const active = (jobs ?? []).filter((j) => j.status === "accepted" || j.status === "picked_up");
  const done = (jobs ?? []).filter((j) => j.status === "delivered");
  const earned = done.reduce((n, j) => n + Number(j.fare_ngn), 0);

  return (
    <main className="page">
      <p className="greet rise">Hello, {(profile.full_name ?? "driver").split(" ")[0]} 👋</p>
      <CoachTip id="carrier-home" text="Switch Online to get pickup requests. Accept one, drive to the farm, collect with the farmer's code, then deliver to the warehouse." />

      <button className={`online-switch rise${carrier.available ? " on" : ""}`} role="switch" aria-checked={carrier.available} onClick={() => void toggle()} style={{ ["--i" as string]: 1 }}>
        <IconTile name={carrier.vehicle_type} size={24} />
        <span className="grow"><strong>{carrier.available ? "You are online" : "You are offline"}</strong><span className="muted" style={{ display: "block" }}>{carrier.available ? "Farmers can book you now" : "Switch on to receive requests"}</span></span>
        <span className="knob" aria-hidden="true"><i /></span>
      </button>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="tiles" style={{ marginTop: 14 }}>
        <div className="tile" style={{ ["--i" as string]: 2 }}><IconTile name="bolt" tone="gold" /><strong><CountUp to={requests.length + active.length} /></strong><span className="sub">Open jobs</span></div>
        <div className="tile" style={{ ["--i" as string]: 3 }}><IconTile name="coin" /><strong>{naira(earned)}</strong><span className="sub">Earned ({done.length} done)</span></div>
      </div>

      {jobs === null ? <div className="skeleton" style={{ height: 90 }} /> : (<>
        {requests.length > 0 && <h2 className="sec">New requests</h2>}
        {requests.map((j) => (
          <div key={j.id} className="card rise">
            <Link to={`/jobs/${j.id}`} className="row" style={{ textDecoration: "none", color: "inherit" }}>
              <IconTile name="box" tone="gold" />
              <div className="grow"><strong>{j.weight_kg.toLocaleString()} kg of {j.crop ?? "produce"}</strong><div className="muted">{j.pickup_area.lga}, {j.pickup_area.state} to {j.warehouse.name}</div><div className="muted">{j.distance_km} km</div></div>
              <b className="fare-b">{naira(j.fare_ngn)}</b>
            </Link>
            <div className="lf-actions"><button className="btn btn-ghost" disabled={busy === j.id} onClick={() => void answer(j.id, false)}>Decline</button><button className="btn" disabled={busy === j.id} onClick={() => void answer(j.id, true)}>{busy === j.id ? <span className="spin" /> : "Accept"}</button></div>
          </div>
        ))}
        {active.length > 0 && <h2 className="sec">In progress</h2>}
        {active.map((j) => (
          <Link key={j.id} to={`/jobs/${j.id}`} className="card rise row" style={{ textDecoration: "none", color: "inherit" }}>
            <IconTile name={j.status === "picked_up" ? "truck" : "pin"} />
            <div className="grow"><strong>{j.weight_kg.toLocaleString()} kg of {j.crop ?? "produce"}</strong><div className="muted">{j.status === "picked_up" ? "Deliver to " + j.warehouse.name : "Collect from " + (j.farmer?.name ?? "the farmer")}</div></div>
            <Icon name="chevron" size={20} />
          </Link>
        ))}
        {requests.length + active.length === 0 && (
          <div className="rise" style={{ textAlign: "center", padding: "22px 0" }}>
            <IconTile name={carrier.available ? "clock" : "bolt"} tone="slate" size={28} />
            <p className="muted">{carrier.available ? "No requests yet. Stay online and we will notify you." : "You are offline. Switch on to receive pickup requests."}</p>
          </div>
        )}
        {done.length > 0 && <h2 className="sec">Completed</h2>}
        {done.slice(0, 5).map((j) => (
          <div key={j.id} className="card row"><IconTile name="check" tone="green" /><div className="grow"><strong>{j.weight_kg.toLocaleString()} kg of {j.crop ?? "produce"}</strong><div className="muted">{j.warehouse.name}</div></div><b className="fare-b">{naira(j.fare_ngn)}</b></div>
        ))}
      </>)}

      <button className="card row-btn" onClick={() => setEditing(true)} style={{ marginTop: 18 }}>
        <IconTile name={carrier.vehicle_type} tone="blue" /><span className="grow"><strong>{carrier.vehicle_label}</strong><span className="muted" style={{ display: "block" }}>Up to {carrier.capacity_kg.toLocaleString()} kg · {naira(carrier.rate_per_km_ngn)}/km · Edit</span></span><Icon name="chevron" size={20} />
      </button>
    </main>
  );
}
