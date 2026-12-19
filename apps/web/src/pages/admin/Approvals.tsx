import { useCallback, useEffect, useState } from "react";
import type { Profile } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

// New aggregator and logistics accounts start as kyc_status = 'pending' and can do nothing until an
// admin verifies them here. Farmers are verified by their agent, so they are not listed.
const REVIEWED_ROLES = ["aggregator", "logistics"] as const;
type Filter = "pending" | "verified" | "rejected";

export default function Approvals() {
  const [filter, setFilter] = useState<Filter>("pending");
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRows(null);
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .in("role", [...REVIEWED_ROLES])
      .eq("kyc_status", filter)
      .order("created_at", { ascending: true });
    if (error) setError(error.message);
    setRows((data as Profile[]) ?? []);
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  async function decide(p: Profile, decision: "verified" | "rejected") {
    const verb = decision === "verified" ? "Verify" : "Reject";
    if (!confirm(`${verb} ${p.full_name ?? "this account"} (${p.role})?`)) return;
    setBusyId(p.id);
    setError(null);
    const { error } = await supabase.from("profiles").update({ kyc_status: decision }).eq("id", p.id);
    if (error) setError(error.message);
    setBusyId(null);
    await load();
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-1 text-xl font-semibold">Account approvals</h1>
      <p className="mb-4 max-w-2xl text-sm text-slate-400">
        Aggregator and logistics accounts can sign up themselves but stay locked until verified here. Check the
        person's details before approving. They are notified of your decision.
      </p>

      <div className="mb-4 flex gap-2 text-sm">
        {(["pending", "verified", "rejected"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1 capitalize ${filter === f ? "border-amber-500 text-amber-400" : "border-slate-700 text-slate-400 hover:text-slate-200"}`}
          >
            {f}
          </button>
        ))}
      </div>

      {error && <p className="mb-3 text-sm text-red-400">{error}</p>}

      {rows === null ? (
        <SkeletonRows rows={4} className="max-w-3xl" />
      ) : rows.length === 0 ? (
        <p className="text-slate-400">No {filter} accounts.</p>
      ) : (
        <ul className="max-w-3xl space-y-3">
          {rows.map((p) => (
            <li key={p.id} className="rounded-lg border border-slate-800 bg-slate-900 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{p.full_name ?? "(no name)"}</div>
                  <div className="text-sm capitalize text-amber-400">{p.role}</div>
                  <div className="mt-1 text-sm text-slate-400">
                    {[p.cooperative_name, p.phone, [p.lga, p.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "No details given"}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">Signed up {new Date(p.created_at).toLocaleDateString("en-GB")}</div>
                </div>
                {filter !== "verified" && (
                  <div className="flex gap-2">
                    <button disabled={busyId === p.id} onClick={() => decide(p, "verified")} className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">Verify</button>
                    {filter === "pending" && (
                      <button disabled={busyId === p.id} onClick={() => decide(p, "rejected")} className="rounded border border-red-700 px-3 py-1.5 text-sm text-red-300 hover:bg-red-950 disabled:opacity-50">Reject</button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
