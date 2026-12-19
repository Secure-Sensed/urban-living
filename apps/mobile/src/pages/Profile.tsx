import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Profile as P } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import { PERMS, permState, requestPerm, type PermKey, type PermState } from "../lib/permissions.js";
import Icon, { IconTile, type IconName } from "../design/Icon.js";
import { getThemePref, setThemePref, type ThemePref } from "../lib/theme.js";
import { replayTour } from "../lib/tourStore.js";

const PERM_ICON: Record<PermKey, IconName> = { location: "pin", camera: "camera", notifications: "bell" };
const LABEL: Record<PermState, string> = { granted: "On", denied: "Blocked", prompt: "Not asked yet", unsupported: "Not available" };

export default function Profile({ profile }: { profile: P }) {
  const [state, setState] = useState<Partial<Record<PermKey, PermState>>>({});
  const [busy, setBusy] = useState<PermKey | null>(null);
  const [theme, setTheme] = useState<ThemePref>(getThemePref());

  useEffect(() => { PERMS.forEach(async (p) => { const s = await permState(p.key); setState((o) => ({ ...o, [p.key]: s })); }); }, []);

  async function allow(k: PermKey) {
    setBusy(k);
    const s = await requestPerm(k);
    setState((o) => ({ ...o, [k]: s }));
    setBusy(null);
  }

  const role = profile.role === "logistics" ? "Carrier" : profile.role.charAt(0).toUpperCase() + profile.role.slice(1);
  const initial = (profile.full_name ?? "?").trim().charAt(0).toUpperCase();

  return (
    <main className="page">
      <div className="who rise">
        <div className="avatar" aria-hidden="true">{initial}</div>
        <div>
          <strong>{profile.full_name ?? "Your account"}</strong>
          <div className="muted">{role}{profile.state ? ` · ${profile.state}` : ""}</div>
          {profile.phone && <div className="muted">+{profile.phone.replace(/^\+/, "")}</div>}
        </div>
      </div>

      <h2 className="sec">Appearance</h2>
      <div className="seg" role="radiogroup" aria-label="Theme">
        {([["light", "Light", "sun"], ["dark", "Dark", "moon"], ["system", "Auto", "phone"]] as const).map(([v, l, ic]) => (
          <button key={v} type="button" role="radio" aria-checked={theme === v} className={theme === v ? "on" : ""} onClick={() => { setTheme(v); setThemePref(v); }}>
            <Icon name={ic} size={18} />{l}
          </button>
        ))}
      </div>
      {theme === "system" && <p className="muted" style={{ margin: "6px 2px 0" }}>Follows your phone's light or dark setting.</p>}

      <h2 className="sec">Help</h2>
      <button className="card row-btn" onClick={() => replayTour(profile.id)}>
        <IconTile name="life" tone="blue" /><span className="grow"><strong>Replay the quick guide</strong><span className="muted" style={{ display: "block" }}>See the tour and tips again</span></span><Icon name="chevron" size={20} />
      </button>

      <h2 className="sec">Phone permissions</h2>
      <p className="muted" style={{ marginTop: 0 }}>We only ask when you tap Allow. The app keeps working if you say no.</p>
      {PERMS.map((p) => {
        const s = state[p.key] ?? "prompt";
        return (
          <div key={p.key} className="card perm">
            <IconTile name={PERM_ICON[p.key]} tone={s === "granted" ? "green" : s === "denied" ? "rose" : "slate"} />
            <div style={{ flex: 1 }}>
              <strong>{p.title}</strong> <span className={`chip perm-${s}`}>{LABEL[s]}</span>
              <div className="muted">{p.why}</div>
              {s === "denied" && <div className="muted" style={{ marginTop: 4 }}>Turn it on in Android Settings → Apps → Sulezeen → Permissions.</div>}
            </div>
            {s === "prompt" && (
              <button className="btn" style={{ width: "auto", padding: "8px 16px" }} disabled={busy === p.key} onClick={() => void allow(p.key)}>{busy === p.key ? "…" : "Allow"}</button>
            )}
          </div>
        );
      })}

      {profile.role === "farmer" && (<><h2 className="sec">Money</h2><Link to="/bank" className="card row-btn" style={{ textDecoration: "none", color: "inherit" }}><IconTile name="bank" tone="gold" /><span className="grow"><strong>Payout bank account</strong></span><Icon name="chevron" size={20} /></Link></>)}

      <button className="btn btn-ghost" style={{ marginTop: 20 }} onClick={() => supabase.auth.signOut()}><Icon name="logout" size={18} /> Sign out</button>
    </main>
  );
}
