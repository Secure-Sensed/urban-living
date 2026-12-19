import { formatBytes, progressPercent } from "@urban-living/core";
import { canSelfUpdate } from "../lib/updater.js";
import { useAppUpdate } from "../lib/useAppUpdate.js";

// Text from the update manifest is rendered as plain React text (escaped), never as HTML.
export default function UpdateBanner() {
  const { state, install, dismiss } = useAppUpdate();
  if (!canSelfUpdate) return null;
  if (state.kind === "idle" || state.kind === "checking" || state.kind === "up_to_date") return null;

  const mandatory = "mandatory" in state && state.mandatory;
  const busy = state.kind === "downloading" || state.kind === "installing";

  const body = (
    <div role="status" aria-live="polite">
      {state.kind === "available" && (
        <>
          <strong>Update available: version {state.versionName}</strong>
          <div className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 10px" }}>
            {formatBytes(state.sizeBytes)}{state.notes ? ` · ${state.notes}` : ""}
            {mandatory ? " · This update is required to keep using the app." : ""}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" onClick={() => void install()}>Update now</button>
            {!mandatory && <button type="button" className="btn btn-ghost" onClick={dismiss}>Later</button>}
          </div>
        </>
      )}
      {state.kind === "downloading" && (
        <>
          <strong>Downloading update…</strong>
          <div style={{ background: "var(--line)", borderRadius: 4, height: 8, margin: "10px 0 4px" }}>
            <div style={{ width: `${progressPercent(state.done, state.total)}%`, background: "#0f5c3a", height: 8, borderRadius: 4 }} />
          </div>
          <div className="muted" style={{ fontSize: "0.8rem" }}>{progressPercent(state.done, state.total)}%</div>
        </>
      )}
      {state.kind === "needs_permission" && (
        <>
          <strong>One-time permission needed</strong>
          <div className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 10px" }}>
            Allow Sulezeen to install updates in the settings screen that just opened, then come back and tap Update again.
          </div>
          <button type="button" className="btn" onClick={() => void install()}>Update again</button>
        </>
      )}
      {state.kind === "installing" && (
        <>
          <strong>Ready to install</strong>
          <div className="muted" style={{ fontSize: "0.85rem", marginTop: 4 }}>Confirm on the next screen. The app will restart when it is done.</div>
        </>
      )}
      {state.kind === "error" && (
        <>
          <strong>Update not installed</strong>
          <div className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 10px" }}>{state.message}</div>
          <div style={{ display: "flex", gap: 8 }}>
            {state.retryable && <button type="button" className="btn" onClick={() => void install()}>Try again</button>}
            {!state.mandatory && <button type="button" className="btn btn-ghost" onClick={dismiss}>Close</button>}
          </div>
        </>
      )}
    </div>
  );

  if (mandatory && !busy) {
    // Blocking screen: the installed version is too old to keep using.
    return (
      <div style={{ position: "fixed", inset: 0, zIndex: 100, background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div className="card" style={{ maxWidth: 420, width: "100%" }}>{body}</div>
      </div>
    );
  }
  return (
    <div className="card" style={{ position: "fixed", left: 12, right: 12, bottom: 12, zIndex: 90, boxShadow: "0 4px 20px rgba(16,38,27,.18)" }}>{body}</div>
  );
}
