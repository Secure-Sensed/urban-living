import { useMemo, useState } from "react";
import { VEHICLES, validateCarrier, vehicleSpec, type GeoFix, type VehicleType } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import Icon, { IconTile } from "../../design/Icon.js";
import StateLgaFields from "../../components/StateLgaFields.js";
import LocationCapture from "../../components/LocationCapture.js";

export interface CarrierRow {
  id: string; profile_id: string; vehicle_type: VehicleType; vehicle_label: string; plate_number: string | null; capacity_kg: number; max_value_ngn: number;
  base_state: string; base_lga: string; base_lat: number | null; base_lng: number | null; rate_per_km_ngn: number; min_fare_ngn: number; available: boolean; status: string;
}

type Writable = { from: (t: string) => { insert: (v: unknown) => Promise<{ error: { message: string } | null }>; update: (v: unknown) => { eq: (c: string, v: string) => Promise<{ error: { message: string } | null }> } } };

/** Vehicle details: set up once, editable later. A bike with a box and a truck use the same form. */
export default function CarrierSetup({ userId, existing, onSaved }: { userId: string; existing: CarrierRow | null; onSaved: () => void }) {
  const [type, setType] = useState<VehicleType | null>(existing?.vehicle_type ?? null);
  const [label, setLabel] = useState(existing?.vehicle_label ?? "");
  const [plate, setPlate] = useState(existing?.plate_number ?? "");
  const [cap, setCap] = useState(existing ? String(existing.capacity_kg) : "");
  const [val, setVal] = useState(existing ? String(existing.max_value_ngn) : "");
  const [state, setState] = useState(existing?.base_state ?? "");
  const [lga, setLga] = useState(existing?.base_lga ?? "");
  const [rate, setRate] = useState(existing ? String(existing.rate_per_km_ngn) : "");
  const [minFare, setMinFare] = useState(existing ? String(existing.min_fare_ngn) : "");
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const num = (s: string) => (s.trim() === "" ? null : Number(s));

  const errors = useMemo(() => validateCarrier({
    vehicleType: type, label, plate, capacityKg: num(cap), maxValueNgn: num(val), state, lga, ratePerKm: num(rate), minFare: num(minFare),
    fix: fix ? { lat: fix.latitude, lng: fix.longitude } : null,
  }), [type, label, plate, cap, val, state, lga, rate, minFare, fix]);
  const err = (k: keyof typeof errors) => (touched && errors[k] ? <p className="error" role="alert">{errors[k]}</p> : null);

  function choose(t: VehicleType) {
    setType(t);
    const v = vehicleSpec(t);
    // Start from sensible numbers for the vehicle, but never overwrite what the rider already typed.
    if (!cap) setCap(String(v.defaultKg));
    if (!val) setVal(String(v.defaultValueNgn));
    if (!rate) setRate(String(v.defaultRatePerKm));
    if (!minFare) setMinFare(String(v.defaultMinFare));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0) return;
    setBusy(true); setError(null);
    const row = {
      vehicle_type: type, vehicle_label: label.trim(), plate_number: plate.trim() || null, capacity_kg: Number(cap), max_value_ngn: Number(val),
      base_state: state, base_lga: lga, rate_per_km_ngn: Number(rate), min_fare_ngn: Number(minFare),
      ...(fix ? { base_lat: fix.latitude, base_lng: fix.longitude } : {}),
    };
    const db = supabase as unknown as Writable;
    const { error: e1 } = existing ? await db.from("carriers").update(row).eq("profile_id", userId) : await db.from("carriers").insert({ ...row, profile_id: userId });
    setBusy(false);
    if (e1) setError(e1.message); else onSaved();
  }

  const spec = type ? vehicleSpec(type) : null;
  return (
    <main className="page">
      <h1 style={{ marginBottom: 4 }}>{existing ? "Your vehicle" : "Set up your vehicle"}</h1>
      <p className="muted" style={{ marginTop: 0 }}>Farmers only see you for loads that fit. You choose your own price.</p>
      <form onSubmit={save} noValidate>
        <div className="field">
          <label>What do you drive?</label>
          <div className="vgrid">
            {VEHICLES.map((v) => (
              <button type="button" key={v.id} className={`choice${type === v.id ? " on" : ""}`} aria-pressed={type === v.id} onClick={() => choose(v.id)}>
                <Icon name={v.id} size={30} /><strong>{v.label}</strong><span className="muted">{v.hint}</span>
              </button>
            ))}
          </div>
          {err("vehicleType")}
        </div>
        {type && (<>
          <div className="field"><label htmlFor="vl">Describe it</label><input id="vl" maxLength={60} placeholder="e.g. Honda CG125 with box" value={label} onChange={(e) => setLabel(e.target.value)} />{err("label")}</div>
          <div className="field"><label htmlFor="vp">Plate number (optional)</label><input id="vp" maxLength={15} autoCapitalize="characters" value={plate} onChange={(e) => setPlate(e.target.value)} />{err("plate")}</div>
          <div className="field"><label htmlFor="vc">How many kg can you carry?</label><input id="vc" inputMode="numeric" type="number" min="1" max={spec?.maxKg} value={cap} onChange={(e) => setCap(e.target.value)} /><span className="muted">Up to {spec?.maxKg.toLocaleString()} kg for this vehicle.</span>{err("capacity")}</div>
          <div className="field"><label htmlFor="vv">Most produce value you will carry in one trip (₦)</label><input id="vv" inputMode="numeric" type="number" min="1" max={spec?.maxValueNgn} value={val} onChange={(e) => setVal(e.target.value)} /><span className="muted">Up to ₦{spec?.maxValueNgn.toLocaleString()}. Farmers with more valuable loads will not see you.</span>{err("value")}</div>
          <StateLgaFields state={state} lga={lga} onChange={(s, l) => { setState(s); setLga(l); }} required={false} />
          {err("area")}
          <LocationCapture value={fix} onChange={setFix} />
          {err("location")}
          <div className="field"><label htmlFor="vr">Your price per km (₦)</label><input id="vr" inputMode="numeric" type="number" min="20" max="2000" value={rate} onChange={(e) => setRate(e.target.value)} />{err("rate")}</div>
          <div className="field"><label htmlFor="vm">Your lowest price for any trip (₦)</label><input id="vm" inputMode="numeric" type="number" min="200" value={minFare} onChange={(e) => setMinFare(e.target.value)} />{err("minFare")}</div>
        </>)}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" type="submit" disabled={busy}>{busy ? <><span className="spin" /> Saving…</> : "Save vehicle"}</button>
      </form>
      <div style={{ display: "none" }}><IconTile name="truck" /></div>
    </main>
  );
}
