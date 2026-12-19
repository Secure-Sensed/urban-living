import { useState } from "react";
import { checkGeoFix, type GeoFix } from "@urban-living/core";
import { getCurrentFix } from "../lib/capture.js";

const QUALITY_TEXT = { good: "Good accuracy", fair: "Fair accuracy", poor: "Weak signal, try outdoors" } as const;

/** Captures the farm's GPS point when the agent taps the button -- never in the background. */
export default function LocationCapture({ value, onChange }: { value: GeoFix | null; onChange: (fix: GeoFix | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = value ? checkGeoFix(value) : null;

  async function capture() {
    setBusy(true);
    setError(null);
    try {
      const fix = await getCurrentFix();
      const verdict = checkGeoFix(fix);
      if (!verdict.ok) { setError(verdict.reason); onChange(null); return; }
      onChange(fix);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field">
      <label>Farm location</label>
      <span className="muted">Stand at the farm. The phone will ask permission to use its location.</span>
      {value && check?.ok && (
        <div className="card" style={{ marginBottom: 0 }}>
          <strong>{value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}</strong>
          <div className="muted">{QUALITY_TEXT[check.quality]}{value.accuracyM !== null ? ` (±${Math.round(value.accuracyM)} m)` : ""}</div>
        </div>
      )}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void capture()}>
        {busy ? "Finding location…" : value ? "Update location" : "Capture farm location"}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
