import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appendLedgerEntry, type LiquidityPool, type ProductType } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AnimatedCounter, SkeletonRows, SkeletonToContent } from "../../components/motion.js";

interface CommodityOption {
  id: string;
  name: string;
}

export default function FundPool({ userId, organisationId }: { userId: string; organisationId: string }) {
  const [pools, setPools] = useState<LiquidityPool[] | null>(null);
  const [commodities, setCommodities] = useState<CommodityOption[]>([]);
  const [name, setName] = useState("");
  const [totalNgn, setTotalNgn] = useState("");
  const [productTypes, setProductTypes] = useState<ProductType[]>(["ewr_advance"]);
  const [advanceRate, setAdvanceRate] = useState("70");
  const [commodityIds, setCommodityIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase.from("liquidity_pools").select("*").eq("funder_organisation_id", organisationId).order("created_at", { ascending: false });
    setPools((data as LiquidityPool[]) ?? []);
  }

  useEffect(() => {
    load();
    supabase.from("commodities").select("id, name").order("name").then(({ data }) => setCommodities((data as CommodityOption[]) ?? []));

    const channel = supabase
      .channel("financier-fund-pool")
      .on("postgres_changes", { event: "*", schema: "public", table: "liquidity_pools", filter: `funder_organisation_id=eq.${organisationId}` }, () => load())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleProductType(pt: ProductType) {
    setProductTypes((prev) => (prev.includes(pt) ? prev.filter((p) => p !== pt) : [...prev, pt]));
  }
  function toggleCommodity(id: string) {
    setCommodityIds((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const total = Number(totalNgn);
    const { data: pool, error: insertError } = await supabase
      .from("liquidity_pools")
      .insert({
        name,
        funder_organisation_id: organisationId,
        total_ngn: total,
        available_ngn: total,
        product_types: productTypes,
        advance_rate: productTypes.includes("ewr_advance") ? Number(advanceRate) : null,
        commodities: commodityIds,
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
        payload: { name, total_ngn: total, product_types: productTypes },
      });
      setName("");
      setTotalNgn("");
      await load();
    }
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/financier/queue" className="hover:text-slate-200">Financing queue</Link>
        <Link to="/financier/portfolio" className="hover:text-slate-200">Portfolio</Link>
        <Link to="/financier/pools" className="text-slate-200">Fund a pool</Link>
        <Link to="/financier/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-6 text-xl font-semibold">Liquidity pools</h1>

      <form onSubmit={create} className="mb-8 max-w-md space-y-3 rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="font-medium">Fund a new pool</h2>
        <input required placeholder="Pool name" value={name} onChange={(e) => setName(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input required type="number" min="0" step="0.01" placeholder="Total ₦" value={totalNgn}
          onChange={(e) => setTotalNgn(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <div className="flex gap-4 text-sm text-slate-300">
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={productTypes.includes("ewr_advance")} onChange={() => toggleProductType("ewr_advance")} />
            e-WR advances
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={productTypes.includes("invoice_factoring")} onChange={() => toggleProductType("invoice_factoring")} />
            Invoice factoring
          </label>
        </div>
        {productTypes.includes("ewr_advance") && (
          <input required type="number" min="0" max="100" placeholder="Advance rate %" value={advanceRate}
            onChange={(e) => setAdvanceRate(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        )}
        <div>
          <p className="mb-1 text-xs text-slate-500">Commodities (none selected = all)</p>
          <div className="flex flex-wrap gap-2">
            {commodities.map((c) => (
              <label key={c.id} className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-xs">
                <input type="checkbox" checked={commodityIds.includes(c.id)} onChange={() => toggleCommodity(c.id)} />
                {c.name}
              </label>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={busy || productTypes.length === 0} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
          {busy ? "Funding…" : "Fund pool"}
        </button>
      </form>

      <SkeletonToContent loading={pools === null} skeleton={<SkeletonRows rows={3} className="max-w-xl" />}>
        {pools && pools.length === 0 ? (
          <p className="text-slate-500">No pools funded yet.</p>
        ) : (
          <div className="space-y-3">
            {(pools ?? []).map((p) => (
              <div key={p.id} className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
                <strong>{p.name}</strong> — ₦<AnimatedCounter value={p.available_ngn} /> / ₦{p.total_ngn.toLocaleString("en-NG")} available
                <p className="mt-1 text-slate-400">{p.product_types.join(", ")}{p.advance_rate ? ` · ${p.advance_rate}% advance rate` : ""}</p>
              </div>
            ))}
          </div>
        )}
      </SkeletonToContent>
    </main>
  );
}
