import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatNaira } from "@urban-living/core";
import type { FinancingRequest, Invoice } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AnimatedCounter, SkeletonRows, SkeletonToContent } from "../../components/motion.js";

type PortfolioRow = FinancingRequest & { invoices: Invoice | null };

export default function Portfolio({ organisationId }: { organisationId: string }) {
  const [rows, setRows] = useState<PortfolioRow[] | null>(null);
  const [exposureNgn, setExposureNgn] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase
      .from("financing_requests")
      .select("*, invoices:invoice_id(*)")
      .eq("financier_organisation_id", organisationId)
      .order("decided_at", { ascending: false });
    setRows((data as PortfolioRow[]) ?? []);

    const { data: exposureRows } = await supabase
      .from("wallet_transactions")
      .select("amount_ngn, type, pool_id, liquidity_pools:pool_id(funder_organisation_id)")
      .eq("product_type", "invoice_factoring");
    const mine = (exposureRows as unknown as { amount_ngn: number; type: string; liquidity_pools: { funder_organisation_id: string } | null }[] | null)?.filter(
      (r) => r.liquidity_pools?.funder_organisation_id === organisationId,
    ) ?? [];
    const outstanding = mine.filter((r) => r.type === "advance").reduce((s, r) => s + r.amount_ngn, 0)
      - mine.filter((r) => r.type === "settlement").reduce((s, r) => s + r.amount_ngn, 0);
    setExposureNgn(outstanding);
  }

  useEffect(() => {
    load();

    const channel = supabase
      .channel("financier-portfolio")
      .on("postgres_changes", { event: "*", schema: "public", table: "financing_requests" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "wallet_transactions" }, () => load())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function disburse(row: PortfolioRow) {
    if (!row.invoices) return;
    setBusyId(row.id);
    setError(null);
    const { error: invokeError } = await supabase.functions.invoke("disburse-escrow", {
      body: { product_type: "invoice_factoring", entity_id: row.invoices.id },
    });
    if (invokeError) setError(invokeError.message);
    await load();
    setBusyId(null);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/financier/queue" className="hover:text-slate-200">Financing queue</Link>
        <Link to="/financier/portfolio" className="text-slate-200">Portfolio</Link>
        <Link to="/financier/pools" className="hover:text-slate-200">Fund a pool</Link>
        <Link to="/financier/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-2 text-xl font-semibold">Portfolio</h1>
      <p className="mb-6 text-sm text-slate-400">
        Outstanding exposure:{" "}
        <span className="font-medium text-amber-300">
          <AnimatedCounter value={exposureNgn} format={(n) => formatNaira(Math.round(n))} />
        </span>
      </p>
      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}

      <SkeletonToContent loading={rows === null} skeleton={<SkeletonRows rows={3} className="max-w-xl" />}>
        {rows && rows.length === 0 ? (
          <p className="text-slate-500">No decided requests yet.</p>
        ) : (
          <div className="space-y-3">
          {(rows ?? []).map((row) => (
            <div key={row.id} className="max-w-xl rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span>₦{row.invoices?.amount_ngn.toLocaleString("en-NG")} · {row.discount_rate ?? "—"}% / {row.term_days ?? "—"}d</span>
                <span className="capitalize text-slate-400">{row.status}{row.invoices ? ` → invoice ${row.invoices.status}` : ""}</span>
              </div>
              {row.status === "approved" && row.invoices?.status === "financing_requested" && (
                <button onClick={() => disburse(row)} disabled={busyId === row.id}
                  className="mt-3 rounded bg-amber-500 px-3 py-1 text-xs font-medium text-slate-950 disabled:opacity-60">
                  {busyId === row.id ? "Disbursing…" : "Disburse"}
                </button>
              )}
            </div>
          ))}
          </div>
        )}
      </SkeletonToContent>
    </main>
  );
}
