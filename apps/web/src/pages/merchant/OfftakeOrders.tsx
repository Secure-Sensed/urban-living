import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appendLedgerEntry, type OfftakeOrder } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";

interface CommodityOption {
  id: string;
  name: string;
}

export default function OfftakeOrders({ userId }: { userId: string }) {
  const [orders, setOrders] = useState<(OfftakeOrder & { commodities: { name: string } | null })[] | null>(null);
  const [commodities, setCommodities] = useState<CommodityOption[]>([]);
  const [commodityId, setCommodityId] = useState("");
  const [targetTonnage, setTargetTonnage] = useState("");
  const [gradeRequired, setGradeRequired] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase
      .from("offtake_orders")
      .select("*, commodities:commodity_id(name)")
      .order("created_at", { ascending: false });
    setOrders((data as (OfftakeOrder & { commodities: { name: string } | null })[]) ?? []);
  }

  useEffect(() => {
    load();
    supabase.from("commodities").select("id, name").order("name").then(({ data }) => setCommodities((data as CommodityOption[]) ?? []));
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data: profile } = await supabase.from("profiles").select("organisation_id").eq("id", userId).single();
    const { data: order, error: insertError } = await supabase
      .from("offtake_orders")
      .insert({
        organisation_id: profile!.organisation_id,
        commodity_id: commodityId,
        target_tonnage: Number(targetTonnage),
        grade_required: gradeRequired || null,
      })
      .select("id")
      .single();
    if (insertError) {
      setError(insertError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "offtake_order.raised",
        entity: "offtake_orders",
        entityId: order!.id,
        payload: { commodity_id: commodityId, target_tonnage: Number(targetTonnage) },
      });
      setTargetTonnage("");
      setGradeRequired("");
      await load();
    }
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/merchant/orders" className="text-slate-200">Offtake orders</Link>
        <Link to="/merchant/allocations" className="hover:text-slate-200">Allocations</Link>
        <Link to="/merchant/invoices" className="hover:text-slate-200">Invoices</Link>
        <Link to="/merchant/forecast" className="hover:text-slate-200">Supply forecast</Link>
        <Link to="/merchant/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-6 text-xl font-semibold">Offtake orders</h1>

      <form onSubmit={create} className="mb-8 max-w-md space-y-3 rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="font-medium">Raise an offtake order</h2>
        <select required value={commodityId} onChange={(e) => setCommodityId(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
          <option value="" disabled>Commodity</option>
          {commodities.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <input required type="number" min="0" step="0.01" placeholder="Target tonnage (mt)" value={targetTonnage}
          onChange={(e) => setTargetTonnage(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input placeholder="Grade required (optional)" value={gradeRequired} onChange={(e) => setGradeRequired(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
          {busy ? "Raising…" : "Raise order"}
        </button>
      </form>

      {orders === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : orders.length === 0 ? (
        <p className="text-slate-500">No offtake orders yet.</p>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <strong>{o.commodities?.name ?? "—"}</strong> · {o.target_tonnage} mt
              {o.grade_required && <span className="text-slate-400"> · grade {o.grade_required}</span>}
              <p className="mt-1 text-slate-500 capitalize">{o.status}</p>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
