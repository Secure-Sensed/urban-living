import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { appendLedgerEntry, type FinancingRequest, type Invoice, type LiquidityPool, type Organisation, type ProductType } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../../lib/useAuth.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

type QueueRow = FinancingRequest & { invoices: Invoice | null };

// Same reasoning as Merchants.tsx: reads are explicit-filtered rather than
// reusing financier/Portfolio|FundPool|FinancingQueue's own load() calls,
// but the write actions below DO reuse those components' exact
// insert/update/ledger shape -- approve/decline and pool creation already
// take organisationId/userId as explicit props, so they're safe to drive
// on an admin-picked org's behalf. The pending queue is a genuine global
// marketplace list (see financier/FinancingQueue.tsx), not org-scoped.
export default function Financiers() {
  const { orgId } = useParams();
  const navigate = useNavigate();
  const { userId } = useAuth();
  const [orgs, setOrgs] = useState<Organisation[] | null>(null);
  const [pools, setPools] = useState<LiquidityPool[] | null>(null);
  const [decided, setDecided] = useState<QueueRow[] | null>(null);
  const [pending, setPending] = useState<QueueRow[] | null>(null);

  const [terms, setTerms] = useState<Record<string, { rate: string; days: string; reason: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [poolName, setPoolName] = useState("");
  const [poolTotal, setPoolTotal] = useState("");
  const [poolProductTypes, setPoolProductTypes] = useState<ProductType[]>(["ewr_advance"]);
  const [poolAdvanceRate, setPoolAdvanceRate] = useState("70");
  const [poolBusy, setPoolBusy] = useState(false);

  async function loadPending() {
    const { data } = await supabase.from("financing_requests").select("*, invoices:invoice_id(*)").eq("status", "pending").order("created_at", { ascending: false });
    setPending((data as QueueRow[]) ?? []);
  }

  useEffect(() => {
    supabase.from("organisations").select("*").eq("type", "financier").order("name")
      .then(({ data }) => setOrgs((data as Organisation[]) ?? []));
    loadPending();
  }, []);

  async function loadOrgData() {
    if (!orgId) return;
    supabase.from("liquidity_pools").select("*").eq("funder_organisation_id", orgId).order("created_at", { ascending: false })
      .then(({ data }) => setPools((data as LiquidityPool[]) ?? []));
    supabase.from("financing_requests").select("*, invoices:invoice_id(*)").eq("financier_organisation_id", orgId).order("updated_at", { ascending: false })
      .then(({ data }) => setDecided((data as QueueRow[]) ?? []));
  }

  useEffect(() => {
    if (!orgId) {
      setPools(null);
      setDecided(null);
      return;
    }
    loadOrgData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  function termFor(id: string) {
    return terms[id] ?? { rate: "5", days: "30", reason: "" };
  }

  async function approve(row: QueueRow) {
    if (!orgId || !userId) return;
    const t = termFor(row.id);
    setBusyId(row.id);
    setError(null);
    const { error: updateError } = await supabase
      .from("financing_requests")
      .update({
        financier_organisation_id: orgId,
        status: "approved",
        discount_rate: Number(t.rate),
        term_days: Number(t.days),
        decided_at: new Date().toISOString(),
        decided_by: userId,
      })
      .eq("id", row.id);
    if (updateError) {
      setError(updateError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "financing_request.approved",
        entity: "financing_requests",
        entityId: row.id,
        payload: { discount_rate: Number(t.rate), term_days: Number(t.days), decided_by_admin: true },
      });
      await loadPending();
      await loadOrgData();
    }
    setBusyId(null);
  }

  async function decline(row: QueueRow) {
    if (!orgId || !userId) return;
    const t = termFor(row.id);
    setBusyId(row.id);
    setError(null);
    const { error: updateError } = await supabase
      .from("financing_requests")
      .update({
        financier_organisation_id: orgId,
        status: "declined",
        decline_reason: t.reason || "Not disclosed",
        decided_at: new Date().toISOString(),
        decided_by: userId,
      })
      .eq("id", row.id);
    if (updateError) {
      setError(updateError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "financing_request.declined",
        entity: "financing_requests",
        entityId: row.id,
        payload: { decline_reason: t.reason || "Not disclosed", decided_by_admin: true },
      });
      await loadPending();
      await loadOrgData();
    }
    setBusyId(null);
  }

  function toggleProductType(pt: ProductType) {
    setPoolProductTypes((prev) => (prev.includes(pt) ? prev.filter((p) => p !== pt) : [...prev, pt]));
  }

  async function createPool(e: React.FormEvent) {
    e.preventDefault();
    if (!orgId || !userId) return;
    setPoolBusy(true);
    setError(null);
    const total = Number(poolTotal);
    const { data: pool, error: insertError } = await supabase
      .from("liquidity_pools")
      .insert({
        name: poolName,
        funder_organisation_id: orgId,
        total_ngn: total,
        available_ngn: total,
        product_types: poolProductTypes,
        advance_rate: poolProductTypes.includes("ewr_advance") ? Number(poolAdvanceRate) : null,
        commodities: [],
      })
      .select("id")
      .single();
    if (insertError) {
      setError(insertError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "liquidity_pool.funded",
        entity: "liquidity_pools",
        entityId: pool!.id,
        payload: { name: poolName, total_ngn: total, product_types: poolProductTypes, funded_by_admin: true },
      });
      setPoolName("");
      setPoolTotal("");
      await loadOrgData();
    }
    setPoolBusy(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-6 text-xl font-semibold">Financiers</h1>

      <div className="mb-6 max-w-xs">
        <select
          value={orgId ?? ""}
          onChange={(e) => navigate(e.target.value ? `/admin/financiers/${e.target.value}` : "/admin/financiers")}
          className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="">Select a financier…</option>
          {orgs?.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

      <div className="max-w-3xl space-y-6">
        <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
          <h2 className="mb-3 font-medium">Pending financing queue (all financiers)</h2>
          {pending === null ? <SkeletonRows rows={2} /> : pending.length === 0 ? (
            <p className="text-slate-500">Nothing pending.</p>
          ) : (
            <ul className="space-y-3 text-slate-300">
              {pending.map((r) => (
                <li key={r.id} className="border-t border-slate-800 pt-3 first:border-0 first:pt-0">
                  <p>₦{r.requested_amount.toLocaleString()} requested · invoice ₦{r.invoices?.amount_ngn.toLocaleString() ?? "—"}</p>
                  {!orgId ? (
                    <p className="mt-1 text-xs text-slate-500">Select a financier above to decide this request.</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input type="number" placeholder="Rate %" value={termFor(r.id).rate}
                        onChange={(e) => setTerms((t) => ({ ...t, [r.id]: { ...termFor(r.id), rate: e.target.value } }))}
                        className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                      <input type="number" placeholder="Days" value={termFor(r.id).days}
                        onChange={(e) => setTerms((t) => ({ ...t, [r.id]: { ...termFor(r.id), days: e.target.value } }))}
                        className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                      <button onClick={() => approve(r)} disabled={busyId === r.id}
                        className="rounded bg-amber-500 px-3 py-1 text-xs font-medium text-slate-950 disabled:opacity-60">Approve</button>
                      <input placeholder="Decline reason" value={termFor(r.id).reason}
                        onChange={(e) => setTerms((t) => ({ ...t, [r.id]: { ...termFor(r.id), reason: e.target.value } }))}
                        className="w-32 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                      <button onClick={() => decline(r)} disabled={busyId === r.id}
                        className="rounded border border-slate-700 px-3 py-1 text-xs disabled:opacity-60">Decline</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {orgId && (
          <>
            <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <h2 className="mb-3 font-medium">Liquidity pools</h2>
              {pools === null ? <SkeletonRows rows={2} /> : pools.length === 0 ? (
                <p className="mb-3 text-slate-500">None yet.</p>
              ) : (
                <ul className="mb-3 space-y-1 text-slate-300">
                  {pools.map((p) => (
                    <li key={p.id}>{p.name} · ₦{p.available_ngn.toLocaleString()} / ₦{p.total_ngn.toLocaleString()} available</li>
                  ))}
                </ul>
              )}
              <form onSubmit={createPool} className="flex flex-wrap items-center gap-2">
                <input required placeholder="Pool name" value={poolName} onChange={(e) => setPoolName(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                <input required type="number" min="0" step="0.01" placeholder="Total (₦)" value={poolTotal}
                  onChange={(e) => setPoolTotal(e.target.value)}
                  className="w-40 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                <label className="flex items-center gap-1 text-xs text-slate-400">
                  <input type="checkbox" checked={poolProductTypes.includes("ewr_advance")} onChange={() => toggleProductType("ewr_advance")} />
                  e-WR advance
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-400">
                  <input type="checkbox" checked={poolProductTypes.includes("invoice_factoring")} onChange={() => toggleProductType("invoice_factoring")} />
                  Invoice factoring
                </label>
                {poolProductTypes.includes("ewr_advance") && (
                  <input type="number" min="0" max="100" placeholder="Advance rate %" value={poolAdvanceRate}
                    onChange={(e) => setPoolAdvanceRate(e.target.value)}
                    className="w-32 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                )}
                <button type="submit" disabled={poolBusy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
                  {poolBusy ? "Funding…" : "Fund pool"}
                </button>
              </form>
            </section>

            <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <h2 className="mb-3 font-medium">Decided requests</h2>
              {decided === null ? <SkeletonRows rows={2} /> : decided.length === 0 ? (
                <p className="text-slate-500">None yet.</p>
              ) : (
                <ul className="space-y-1 text-slate-300">
                  {decided.map((r) => (
                    <li key={r.id}>₦{r.requested_amount.toLocaleString()} · <span className="capitalize">{r.status}</span></li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
