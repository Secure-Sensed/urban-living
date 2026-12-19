import { useEffect, useState } from "react";
import type { LedgerEntry } from "@urban-living/core";
import { verifyChain, type VerifyChainResult } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonBar } from "../../components/motion.js";
import { AdminNav } from "../../components/AdminNav.js";

interface EntryRow extends LedgerEntry {
  actor: { full_name: string | null } | null;
}

const PAGE_SIZE = 50;

export default function LedgerExplorer() {
  const [rows, setRows] = useState<EntryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerifyChainResult | "checking" | null>(null);

  async function loadPage(afterId: number | null) {
    setLoading(true);
    let query = supabase
      .from("ledger_entries")
      .select("*, actor:profiles!ledger_entries_actor_id_fkey(full_name)")
      .order("id", { ascending: false })
      .limit(PAGE_SIZE);
    if (afterId !== null) query = query.lt("id", afterId);
    const { data } = await query;
    const page = (data as unknown as EntryRow[]) ?? [];
    setRows((prev) => (afterId === null ? page : [...prev, ...page]));
    setHasMore(page.length === PAGE_SIZE);
    setLoading(false);
  }

  useEffect(() => {
    loadPage(null);
  }, []);

  async function runVerifyChain() {
    setVerifyResult("checking");
    // Full verification needs every row, not just the currently paginated
    // page -- fetch the whole chain ascending by id (its natural order).
    const { data, error } = await supabase.from("ledger_entries").select("*").order("id", { ascending: true });
    if (error) {
      setVerifyResult({ ok: false, checkedCount: 0, break: { entryId: -1, reason: "chain_hash_mismatch", expected: "", actual: error.message } });
      return;
    }
    const result = await verifyChain((data as unknown as LedgerEntry[]) ?? []);
    setVerifyResult(result);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />

      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Ledger explorer</h1>
        <button
          onClick={runVerifyChain}
          disabled={verifyResult === "checking"}
          className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60"
        >
          {verifyResult === "checking" ? "Verifying…" : "Verify chain"}
        </button>
      </div>

      {verifyResult && verifyResult !== "checking" && (
        <div
          className={`mb-6 rounded border px-4 py-3 text-sm ${
            verifyResult.ok ? "border-emerald-800 bg-emerald-950/40 text-emerald-300" : "border-red-800 bg-red-950/40 text-red-300"
          }`}
        >
          {verifyResult.ok ? (
            <p>Chain intact — {verifyResult.checkedCount} entries verified, no breaks found.</p>
          ) : (
            <div>
              <p className="font-medium">
                Break detected at entry #{verifyResult.break!.entryId} ({verifyResult.break!.reason.replace(/_/g, " ")}) — {verifyResult.checkedCount} entries verified before it.
              </p>
              <p className="mt-1 break-all text-red-400">Expected: {verifyResult.break!.expected}</p>
              <p className="break-all text-red-400">Actual: {verifyResult.break!.actual}</p>
            </div>
          )}
        </div>
      )}

      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-800 text-slate-400">
          <tr>
            <th className="py-2 pr-3">#</th>
            <th className="py-2 pr-3">When</th>
            <th className="py-2 pr-3">Actor</th>
            <th className="py-2 pr-3">Action</th>
            <th className="py-2 pr-3">Entity</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <>
              <tr key={r.id} className="border-b border-slate-900">
                <td className="py-2 pr-3 text-slate-500">{r.id}</td>
                <td className="py-2 pr-3 text-slate-400">{new Date(r.created_at).toLocaleString()}</td>
                <td className="py-2 pr-3">{r.actor?.full_name ?? (r.actor_id ? r.actor_id.slice(0, 8) : "system")}</td>
                <td className="py-2 pr-3">{r.action}</td>
                <td className="py-2 pr-3 text-slate-400">
                  {r.entity}
                  {r.entity_id ? ` · ${r.entity_id.slice(0, 8)}` : ""}
                </td>
                <td className="py-2">
                  <button onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="text-amber-400 hover:underline">
                    {expanded === r.id ? "Hide" : "Payload"}
                  </button>
                </td>
              </tr>
              {expanded === r.id && (
                <tr key={`${r.id}-payload`} className="border-b border-slate-900 bg-slate-900/40">
                  <td colSpan={6} className="p-3">
                    <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs text-slate-400">
                      {JSON.stringify(r.payload, null, 2)}
                    </pre>
                    <p className="mt-2 break-all text-xs text-slate-600">chain_hash: {r.chain_hash}</p>
                  </td>
                </tr>
              )}
            </>
          ))}
        </tbody>
      </table>

      {loading && <SkeletonBar className="mt-4 h-6 w-40" />}
      {!loading && rows.length === 0 && <p className="mt-4 text-slate-400">No ledger entries yet.</p>}
      {!loading && hasMore && (
        <button onClick={() => loadPage(rows[rows.length - 1]?.id ?? null)} className="mt-4 text-sm text-amber-400 hover:underline">
          Load more
        </button>
      )}
    </main>
  );
}
