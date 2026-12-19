import { useEffect, useRef, useState } from "react";
import { compressImage } from "../lib/capture.js";

/** One camera photo slot: opens the phone camera, shows a preview, allows a retake. Reports a compressed JPEG. */
export default function PhotoCapture({
  id, label, hint, required = false, value, onChange,
}: { id: string; label: string; hint?: string; required?: boolean; value: Blob | null; onChange: (photo: Blob | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!value) { setPreview(null); return; }
    const url = URL.createObjectURL(value);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await compressImage(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}{required ? "" : " (optional)"}</label>
      {hint && <span className="muted">{hint}</span>}
      <input ref={inputRef} id={id} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void handleFile(e.target.files?.[0])} />
      {preview && <img src={preview} alt={`${label} preview`} style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }} />}
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? "Processing…" : value ? "Retake photo" : "Take photo"}
      </button>
      {value && <button type="button" className="btn-link" onClick={() => onChange(null)}>Remove</button>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
