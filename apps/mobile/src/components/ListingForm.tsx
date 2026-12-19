import { useEffect, useMemo, useState } from "react";
import {
  LISTING_GRADES, LISTING_UNITS, STORAGE_OPTIONS, producePhotoPath, toKg, validateListing, listingIsValid,
  type Commodity, type GeoFix, type ListingErrors, type ListingGrade, type ListingUnit, type StorageCondition,
} from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import { getCurrentFix } from "../lib/capture.js";
import { outboxDb, newLocalId } from "../offline/db.js";
import { drainOutbox } from "../offline/sync.js";
import Icon, { type IconName } from "../design/Icon.js";
import Success from "../design/Success.js";
import PhotoCapture from "./PhotoCapture.js";
import LocationCapture from "./LocationCapture.js";

const STEPS = ["Produce", "Quality", "Photo"];
const STORAGE_ICON: Record<string, IconName> = { field: "leaf", home_dry: "home", store: "store", cold: "snow" };
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Guided produce listing, 3 short steps with checks on each. Used by the farmer (listing their own produce) and by an
 * agent (listing on a farmer's behalf). Saved on the phone first, so it works with no signal.
 */
export default function ListingForm({ actorId, farmerId, onDone }: { actorId: string; farmerId: string; onDone: (localId: string, synced: boolean) => void }) {
  const isAgent = actorId !== farmerId;
  const [crops, setCrops] = useState<Commodity[]>([]);
  const [step, setStep] = useState(0);
  const [commodityId, setCommodityId] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState<ListingUnit>("bag100");
  const [harvest, setHarvest] = useState(today());
  const [grade, setGrade] = useState<ListingGrade | null>(null);
  const [storage, setStorage] = useState<StorageCondition | null>(null);
  const [irrigated, setIrrigated] = useState<boolean | null>(null);
  const [price, setPrice] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    supabase.from("commodities").select("*").order("name").then(({ data }) => {
      const list = (data as Commodity[]) ?? [];
      setCrops(list);
      if (list[0]) setCommodityId((c) => c || list[0].id);
    });
  }, []);

  const crop = crops.find((c) => c.id === commodityId);
  const ref = crop ? Number(crop.reference_price_ngn_per_kg) : null;
  const qtyNum = qty.trim() === "" ? null : Number(qty);
  const kg = qtyNum && qtyNum > 0 ? toKg(qtyNum, unit) : null;
  const errors: ListingErrors = useMemo(
    () => validateListing({
      commodityId, qty: qtyNum, unit, harvestDate: harvest || null, grade, storage, irrigated,
      askingPricePerKg: price.trim() === "" ? null : Number(price), hasPhoto: !!photo,
      fix: fix ? { lat: fix.latitude, lng: fix.longitude } : null,
    }, ref),
    [commodityId, qtyNum, unit, harvest, grade, storage, irrigated, price, photo, fix, ref],
  );
  const stepFields: (keyof ListingErrors)[][] = [["commodity", "qty", "harvestDate"], ["grade", "storage", "price"], ["photo", "location"]];
  const stepOk = (n: number) => stepFields[n].every((k) => !errors[k]);
  const show = (k: keyof ListingErrors) => (touched && errors[k] ? <p className="error" role="alert">{errors[k]}</p> : null);

  function next() {
    setTouched(true);
    if (!stepOk(step)) return;
    setTouched(false);
    setStep(step + 1);
  }

  async function submit() {
    setTouched(true);
    if (!listingIsValid(errors) || !photo) return;
    setBusy(true);
    setError(null);
    try {
      let lat: number | null = fix?.latitude ?? null, lng: number | null = fix?.longitude ?? null;
      if (lat === null) {
        try { const f = await getCurrentFix(8000); lat = f.latitude; lng = f.longitude; } catch { /* matching explains it needs a location */ }
      }
      const localId = newLocalId();
      await outboxDb.photos.add({ id: newLocalId(), outboxLocalId: localId, fileName: "produce.jpg", blob: photo, uploaded: false });
      await outboxDb.outbox.add({
        localId,
        kind: "deposit_intent",
        payload: {
          farmer_id: farmerId,
          ...(isAgent ? { agent_id: actorId } : {}),
          commodity_id: commodityId,
          estimated_qty: toKg(qtyNum as number, unit),
          unit: "kg",
          entered_qty: qtyNum,
          entered_unit: unit,
          harvest_date: harvest,
          grade_declared: grade,
          storage_condition: storage,
          asking_price_ngn_per_kg: price.trim() === "" ? null : Number(price),
          irrigated,
          produce_photo_path: producePhotoPath(actorId, localId),
          lat, lng,
        },
        status: "pending", error: null, createdAt: new Date().toISOString(), syncedAt: null, serverId: null,
      });
      let synced = false;
      if (navigator.onLine) {
        await drainOutbox(supabase);
        synced = (await outboxDb.outbox.get(localId))?.status === "synced";
      }
      setSaved(true);
      await new Promise((r) => setTimeout(r, 1100));
      onDone(localId, synced);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {saved && <Success label={isAgent ? "Listing saved" : "Listed! Finding a warehouse…"} />}
      <ol className="lf-steps" aria-label="Listing steps">
        {STEPS.map((s, i) => <li key={s} className={i < step ? "done" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}><span>{i < step ? <Icon name="check" size={13} /> : i + 1}</span>{s}</li>)}
      </ol>

      {step === 0 && (
        <section className="rise">
          <div className="field">
            <label htmlFor="crop">What are you selling?</label>
            <select id="crop" value={commodityId} onChange={(e) => setCommodityId(e.target.value)}>
              {crops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {show("commodity")}
          </div>
          <div className="field">
            <label htmlFor="qty">How much do you have?</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="qty" inputMode="decimal" type="number" min="0" step="any" placeholder="e.g. 20" style={{ flex: 1, minWidth: 0 }} value={qty} onChange={(e) => setQty(e.target.value)} />
              <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as ListingUnit)}>
                {LISTING_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
            {kg !== null && <span className="muted">That is about {kg.toLocaleString()} kg.</span>}
            {show("qty")}
          </div>
          <div className="field">
            <label htmlFor="harvest">When was it harvested?</label>
            <input id="harvest" type="date" value={harvest} max={new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)} onChange={(e) => setHarvest(e.target.value)} />
            <span className="muted">If it is not ready yet, choose the day it will be (within 14 days).</span>
            {show("harvestDate")}
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="rise">
          <div className="field">
            <label>How good is it?</label>
            {LISTING_GRADES.map((g) => (
              <button type="button" key={g.id} className={`choice${grade === g.id ? " on" : ""}`} aria-pressed={grade === g.id} onClick={() => setGrade(g.id)}>
                <span className="row" style={{ gap: 6 }}>{Array.from({ length: g.id === "A" ? 3 : g.id === "B" ? 2 : 1 }, (_, k) => <Icon key={k} name="star" size={16} />)}<strong>{g.label}</strong></span><span className="muted">{g.help}</span>
              </button>
            ))}
            <span className="muted">The warehouse checks and confirms the real grade when it arrives.</span>
            {show("grade")}
          </div>
          <div className="field">
            <label>Where is it now?</label>
            <div className="choice-row">
              {STORAGE_OPTIONS.map((s) => <button type="button" key={s.id} className={`choice${storage === s.id ? " on" : ""}`} aria-pressed={storage === s.id} onClick={() => setStorage(s.id)}><Icon name={STORAGE_ICON[s.id]} size={22} />{s.label}</button>)}
            </div>
            {show("storage")}
          </div>
          <div className="field">
            <label>Was it irrigated? (optional)</label>
            <div className="choice-row">
              {([[true, "Yes", "droplet"], [false, "No (rain only)", "sun"]] as const).map(([v, l, ic]) => <button type="button" key={l} className={`choice${irrigated === v ? " on" : ""}`} aria-pressed={irrigated === v} onClick={() => setIrrigated(irrigated === v ? null : v)}><Icon name={ic} size={22} />{l}</button>)}
            </div>
          </div>
          <div className="field">
            <label htmlFor="price">Your price per kg in naira (optional)</label>
            <input id="price" inputMode="decimal" type="number" min="0" step="any" placeholder={ref ? `Market guide: about ₦${Math.round(ref)}` : "e.g. 450"} value={price} onChange={(e) => setPrice(e.target.value)} />
            {show("price")}
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="rise">
          <PhotoCapture id="produce-photo" label="Photo of the produce" hint="Take it in daylight, close enough to see the quality." required value={photo} onChange={setPhoto} />
          {show("photo")}
          <LocationCapture value={fix} onChange={setFix} />
          {show("location")}
          <div className="card" style={{ marginTop: 6 }}>
            <strong>Check your listing</strong>
            <div className="muted">{crop?.name} · {qty} {LISTING_UNITS.find((u) => u.id === unit)?.label.toLowerCase()}{kg !== null ? ` (${kg.toLocaleString()} kg)` : ""}</div>
            <div className="muted">Harvested {harvest} · Grade {grade} · {STORAGE_OPTIONS.find((s) => s.id === storage)?.label}</div>
            {price && <div className="muted">Your price: ₦{Number(price).toLocaleString()} per kg</div>}
          </div>
        </section>
      )}

      {error && <p className="error">{error}</p>}
      <div className="lf-actions">
        {step > 0 ? <button type="button" className="btn btn-ghost" onClick={() => { setTouched(false); setStep(step - 1); }}>Back</button> : <span />}
        {step < STEPS.length - 1
          ? <button type="button" className="btn" disabled={crops.length === 0} onClick={next}>Next</button>
          : <button type="button" className="btn" disabled={busy} onClick={() => void submit()}>{busy ? <><span className="spin" /> Saving…</> : isAgent ? "Save listing" : <>Find a warehouse <Icon name="chevron" size={18} /></>}</button>}
      </div>
    </div>
  );
}
