import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appendLedgerEntry, type FinancingRequest, type Invoice } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";

type QueueRow = FinancingRequest & { invoices: Invoice | null };

export default function FinancingQueue({ userId, organisationId }: { userId: string; organisationId: string }) {
  const [pending, setPending] = useState<QueueRow[] | null>(null);
  const [terms, setTerms] = useState<Record<string, { rate: string; days: string; reason: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase
      .from("financing_requests")
      .select("*, invoices:invoice_id(*)")
      .in("status", ["pending"])
      .order("created_at", { ascending: false });
    setPending((data as QueueRow[]) ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  function termFor(id: string) {
    return terms[id] ?? { rate: "5", days: "30", reason: "" };
  }

  async function approve(row: QueueRow) {
    const t = termFor(row.id);
    setBusyId(row.id);
    setError(null);
    const { error: updateError } = await supabase
      .from("financing_requests")
      .update({
        financier_organisation_id: organisationId,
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
        payload: { discount_rate: Number(t.rate), term_days: Number(t.days) },
      });
      await load();
    }
    setBusyId(null);
  }

  async function decline(row: QueueRow) {
    const t = termFor(row.id);
    setBusyId(row.id);
    setError(null);
    const { error: updateError } = await supabase
      .from("financing_requests")
      .update({
        financier_organisation_id: organisationId,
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
        payload: { decline_reason: t.reason || "Not disclosed" },
      });
      await load();
    }
    setBusyId(null);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/financier/queue" className="text-slate-200">Financing queue</Link>
        <Link to="/financier/portfolio" className="hover:text-slate-200">Portfolio</Link>
        <Link to="/financier/pools" className="hover:text-slate-200">Fund a pool</Link>
        <Link to="/financier/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-6 text-xl font-semibold">Financing request queue</h1>
      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

      {pending === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : pending.length === 0 ? (
        <p className="text-slate-500">No pending requests.</p>
      ) : (
        <div className="space-y-4">
          {pending.map((row) => (
            <div key={row.id} className="max-w-xl rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <p>Invoice ₦{row.invoices?.amount_ngn.toLocaleString("en-NG")} · requested ₦{row.requested_amount.toLocaleString("en-NG")}</p>
              <p className="text-slate-500">Due {row.invoices ? new Date(row.invoices.due_date).toLocaleDateString("en-NG") : "—"}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input type="number" placeholder="Discount rate %" value={termFor(row.id).rate}
                  onChange={(e) => setTerms((prev) => ({ ...prev, [row.id]: { ...termFor(row.id), rate: e.target.value } }))}
                  className="w-32 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                <input type="number" placeholder="Term days" value={termFor(row.id).days}
                  onChange={(e) => setTerms((prev) => ({ ...prev, [row.id]: { ...termFor(row.id), days: e.target.value } }))}
                  className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                <button onClick={() => approve(row)} disabled={busyId === row.id}
                  className="rounded bg-amber-500 px-3 py-1 text-xs font-medium text-slate-950 disabled:opacity-60">
                  Approve
                </button>
                <input placeholder="Decline reason" value={termFor(row.id).reason}
                  onChange={(e) => setTerms((prev) => ({ ...prev, [row.id]: { ...termFor(row.id), reason: e.target.value } }))}
                  className="w-40 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                <button onClick={() => decline(row)} disabled={busyId === row.id}
                  className="rounded bg-red-800 px-3 py-1 text-xs font-medium disabled:opacity-60">
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
