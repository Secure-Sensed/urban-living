import { useCallback, useEffect, useState } from "react";
import { appendLedgerEntry, type KycStatus } from "@urban-living/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

// The generated Database type does not list onboarding_captures yet, so this page uses an untyped client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as SupabaseClient<any, any, any>;

type Kind = "farmer_photo" | "farm_photo" | "id_document" | "farm_location";
interface Capture {
  id: string;
  farmer_id: string;
  captured_by: string;
  kind: Kind;
  storage_path: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  captured_at: string;
  consent_at: string;
  consent_version: string;
}
interface FarmerRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  state: string | null;
  lga: string | null;
  kyc_status: KycStatus;
  created_at: string;
}
interface Group { farmer: FarmerRow; captures: Capture[]; }

const KIND_LABEL: Record<Kind, string> = {
  farmer_photo: "Farmer photo", farm_photo: "Farm photo", id_document: "ID document", farm_location: "Farm location",
};

function mapEmbedUrl(lat: number, lng: number): string {
  const d = 0.004;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`;
}
const mapLink = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

function PhotoSlot({ capture, farmerId, adminId }: { capture: Capture; farmerId: string; adminId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sensitive = capture.kind === "id_document";

  async function show() {
    if (!capture.storage_path) return;
    setBusy(true);
    setError(null);
    try {
      // ID documents are the most sensitive item: every time one is opened it is written to the audit ledger.
      if (sensitive) {
        await appendLedgerEntry(supabase, {
          actorId: adminId, action: "admin.viewed_id_document", entity: "onboarding_captures", entityId: capture.id,
          payload: { farmer_id: farmerId },
        });
      }
      const { data, error: e } = await supabase.storage.from("kyc-photos").createSignedUrl(capture.storage_path, 60);
      if (e || !data) throw e ?? new Error("Could not open the file");
      setUrl(data.signedUrl);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded border border-slate-800 bg-slate-950 p-3">
      <div className="mb-2 text-xs text-slate-400">{KIND_LABEL[capture.kind]} · {new Date(capture.captured_at).toLocaleString("en-GB")}</div>
      {url ? (
        <img src={url} alt={KIND_LABEL[capture.kind]} className="max-h-72 w-full rounded object-contain" onError={() => { setUrl(null); setError("The link expired. Open it again."); }} />
      ) : (
        <button disabled={busy} onClick={show} className="rounded border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50">
          {busy ? "Opening…" : sensitive ? "Show ID document (logged)" : "Show photo"}
        </button>
      )}
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}

export default function Verification() {
  const [filter, setFilter] = useState<KycStatus>("pending");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [adminId, setAdminId] = useState<string>("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setGroups(null);
    setError(null);
    const { data: u } = await supabase.auth.getUser();
    setAdminId(u.user?.id ?? "");
    const { data, error: e } = await db
      .from("onboarding_captures")
      .select("*, farmer:farmer_id(id, full_name, phone, state, lga, kyc_status, created_at)")
      .order("captured_at", { ascending: false })
      .limit(500);
    if (e) { setError(e.message); setGroups([]); return; }
    const byFarmer = new Map<string, Group>();
    for (const row of (data ?? []) as (Capture & { farmer: FarmerRow | null })[]) {
      if (!row.farmer) continue;
      const g = byFarmer.get(row.farmer_id) ?? { farmer: row.farmer, captures: [] };
      g.captures.push(row);
      byFarmer.set(row.farmer_id, g);
    }
    setGroups([...byFarmer.values()].filter((g) => g.farmer.kyc_status === filter));
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  async function decide(g: Group, decision: "verified" | "rejected") {
    if (!confirm(`${decision === "verified" ? "Verify" : "Reject"} ${g.farmer.full_name ?? "this farmer"}?`)) return;
    setBusyId(g.farmer.id);
    setError(null);
    const { error: e } = await supabase.from("profiles").update({ kyc_status: decision }).eq("id", g.farmer.id);
    if (e) setError(e.message);
    else {
      try { await appendLedgerEntry(supabase, { actorId: adminId, action: `admin.kyc_${decision}`, entity: "profiles", entityId: g.farmer.id, payload: {} }); } catch { /* the decision itself succeeded */ }
    }
    setBusyId(null);
    await load();
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-1 text-xl font-semibold">Onboarding verification</h1>
      <p className="mb-4 max-w-2xl text-sm text-slate-400">
        Photos and the farm location captured by agents, with the consent the farmer gave. Photo links expire after a minute,
        and opening an ID document is recorded in the audit ledger.
      </p>

      <div className="mb-4 flex gap-2 text-sm">
        {(["pending", "verified", "rejected"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1 capitalize ${filter === f ? "border-amber-500 text-amber-400" : "border-slate-700 text-slate-400 hover:text-slate-200"}`}>
            {f}
          </button>
        ))}
      </div>

      {error && <p className="mb-3 text-sm text-red-400">{error}</p>}

      {groups === null ? (
        <SkeletonRows rows={4} className="max-w-3xl" />
      ) : groups.length === 0 ? (
        <p className="text-slate-400">No {filter} farmers with captured evidence.</p>
      ) : (
        <ul className="max-w-3xl space-y-3">
          {groups.map((g) => {
            const open = openId === g.farmer.id;
            const loc = g.captures.find((c) => c.kind === "farm_location");
            const consent = g.captures[0];
            return (
              <li key={g.farmer.id} className="rounded-lg border border-slate-800 bg-slate-900 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button className="text-left" onClick={() => setOpenId(open ? null : g.farmer.id)}>
                    <div className="font-medium">{g.farmer.full_name ?? "(no name)"}</div>
                    <div className="text-sm text-slate-400">{[g.farmer.phone, [g.farmer.lga, g.farmer.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</div>
                    <div className="mt-1 text-xs text-slate-500">{g.captures.length} item{g.captures.length === 1 ? "" : "s"} · {open ? "hide" : "review"}</div>
                  </button>
                  {filter !== "verified" && (
                    <div className="flex gap-2">
                      <button disabled={busyId === g.farmer.id} onClick={() => decide(g, "verified")} className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">Verify</button>
                      {filter === "pending" && (
                        <button disabled={busyId === g.farmer.id} onClick={() => decide(g, "rejected")} className="rounded border border-red-700 px-3 py-1.5 text-sm text-red-300 hover:bg-red-950 disabled:opacity-50">Reject</button>
                      )}
                    </div>
                  )}
                </div>

                {open && (
                  <div className="mt-4 space-y-3">
                    <p className="text-xs text-slate-500">
                      Consent given {new Date(consent.consent_at).toLocaleString("en-GB")} (statement {consent.consent_version}).
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {g.captures.filter((c) => c.kind !== "farm_location").map((c) => (
                        <PhotoSlot key={c.id} capture={c} farmerId={g.farmer.id} adminId={adminId} />
                      ))}
                    </div>
                    {loc && loc.latitude !== null && loc.longitude !== null && (
                      <div className="rounded border border-slate-800 bg-slate-950 p-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                          <span>
                            Farm location · {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                            {loc.accuracy_m !== null && ` · ±${Math.round(loc.accuracy_m)} m`}
                          </span>
                          <a className="text-amber-400 hover:underline" href={mapLink(loc.latitude, loc.longitude)} target="_blank" rel="noopener noreferrer">Open larger map</a>
                        </div>
                        <iframe title={`Farm location of ${g.farmer.full_name ?? "farmer"}`} src={mapEmbedUrl(loc.latitude, loc.longitude)}
                          className="h-64 w-full rounded border border-slate-800" loading="lazy" referrerPolicy="no-referrer" />
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
