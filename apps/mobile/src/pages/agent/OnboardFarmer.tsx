import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CAPTURE_CONSENT_TEXT, CAPTURE_CONSENT_VERSION, PHOTO_KINDS, appendLedgerEntry, checkGeoFix, type GeoFix, type PendingCapture, type PhotoKind } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { outboxDb, newLocalId } from "../../offline/db.js";
import { drainOutbox } from "../../offline/sync.js";
import PhoneField from "../../components/PhoneField.js";
import StateLgaFields from "../../components/StateLgaFields.js";
import PhotoCapture from "../../components/PhotoCapture.js";
import LocationCapture from "../../components/LocationCapture.js";

export default function OnboardFarmer({ agentUserId }: { agentUserId: string }) {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setStateField] = useState("");
  const [lga, setLga] = useState("");
  const [cooperativeName, setCooperativeName] = useState("");
  const [photos, setPhotos] = useState<Record<PhotoKind, Blob | null>>({ farmer_photo: null, farm_photo: null, id_document: null });
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [consent, setConsent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [queued, setQueued] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!consent) { setFormError("The farmer must agree to the consent statement first."); return; }
    if (!photos.farmer_photo) { setFormError("Take a photo of the farmer."); return; }
    if (!fix || !checkGeoFix(fix).ok) { setFormError("Capture the farm location."); return; }
    setFormError(null);
    setSubmitting(true);
    const localId = newLocalId();
    const now = new Date().toISOString();
    const captures: PendingCapture[] = [
      ...PHOTO_KINDS.filter((k) => photos[k]).map((k) => ({ id: newLocalId(), kind: k, capturedAt: now })),
      { id: newLocalId(), kind: "farm_location" as const, capturedAt: now, geo: fix },
    ];

    await outboxDb.outbox.add({
      localId,
      kind: "farmer_onboarding",
      payload: { full_name: fullName, phone, state, lga, cooperative_name: cooperativeName || null },
      status: "pending",
      error: null,
      createdAt: new Date().toISOString(),
      syncedAt: null,
      serverId: null,
      captures,
      consent: { at: now, version: CAPTURE_CONSENT_VERSION },
    });

    for (const kind of PHOTO_KINDS) {
      const blob = photos[kind];
      if (!blob) continue;
      await outboxDb.photos.add({ id: newLocalId(), outboxLocalId: localId, fileName: `${kind}.jpg`, blob, uploaded: false, kind });
    }

    setQueued(true);
    setSubmitting(false);

    if (navigator.onLine) {
      // Attempt an immediate sync so the common case (online) doesn't feel
      // like it's stuck in a queue -- drainOutbox is safe to call whether
      // or not this succeeds; the record stays queryable in the outbox
      // either way and the pending-sync screen reflects the real status.
      await drainOutbox(supabase);
      const synced = await outboxDb.outbox.get(localId);
      if (synced?.status === "synced" && synced.serverId) {
        try {
          await appendLedgerEntry(supabase, {
            actorId: agentUserId,
            action: "agent.onboarded_farmer",
            entity: "profiles",
            entityId: synced.serverId,
            payload: { full_name: fullName, state, lga, already_existed: false },
          });
        } catch {
          // Onboarding itself succeeded; a failed ledger write shouldn't
          // block the agent from moving on, same tradeoff DepositDetail
          // and MatchResult already made in Phase 2/3.
        }
      }
    }
  }

  if (queued) {
    return (
      <main className="page">
        <h1 style={{ marginBottom: 12 }}>Farmer queued</h1>
        <p className="muted">
          {navigator.onLine
            ? "Syncing now -- check the pending sync screen for status."
            : "You're offline -- this will sync automatically once you're back online."}
        </p>
        <button className="btn" style={{ marginTop: 20 }} onClick={() => navigate("/agent/farmers")}>
          View my farmers
        </button>
        <button className="btn-ghost btn" style={{ marginTop: 10 }} onClick={() => navigate("/agent")}>
          Back to dashboard
        </button>
      </main>
    );
  }

  return (
    <main className="page">
      <h1 style={{ marginBottom: 20 }}>Onboard a farmer</h1>
      <p className="muted" style={{ marginBottom: 16 }}>Works offline -- queued locally and synced when you have signal.</p>
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input id="fullName" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <PhoneField value={phone} onChange={setPhone} />
        <StateLgaFields state={state} lga={lga} onChange={(st, l) => { setStateField(st); setLga(l); }} />
        <div className="field">
          <label htmlFor="coop">Cooperative (optional)</label>
          <input id="coop" value={cooperativeName} onChange={(e) => setCooperativeName(e.target.value)} />
        </div>
        <h2 style={{ fontSize: "1rem", margin: "22px 0 8px" }}>Verification</h2>
        <div className="card">
          <p style={{ margin: "0 0 10px", fontSize: "0.9rem" }}>{CAPTURE_CONSENT_TEXT}</p>
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: "0.9rem" }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 3 }} />
            <span>The farmer has heard this and agrees.</span>
          </label>
        </div>
        <PhotoCapture id="farmerPhoto" label="Photo of the farmer" required value={photos.farmer_photo} onChange={(b) => setPhotos((p) => ({ ...p, farmer_photo: b }))} />
        <PhotoCapture id="farmPhoto" label="Photo of the farm" value={photos.farm_photo} onChange={(b) => setPhotos((p) => ({ ...p, farm_photo: b }))} />
        <PhotoCapture id="idPhoto" label="Photo of ID document" hint="Only if the farmer chooses to share one." value={photos.id_document} onChange={(b) => setPhotos((p) => ({ ...p, id_document: b }))} />
        <LocationCapture value={fix} onChange={setFix} />
        {formError && <p className="error" role="alert">{formError}</p>}
        <button type="submit" disabled={submitting} className="btn">
          {submitting ? "Queuing…" : "Queue farmer"}
        </button>
      </form>
    </main>
  );
}
