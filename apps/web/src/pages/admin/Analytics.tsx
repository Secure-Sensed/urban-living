import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { formatNaira } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AnimatedCounter, SkeletonPanels, SkeletonToContent } from "../../components/motion.js";
import { AdminNav } from "../../components/AdminNav.js";

interface Analytics {
  depositsByStatus: { status: string; count: number }[];
  tonnageByCommodity: { commodity: string; tonnageKg: number }[];
  warehouseUtilisation: { name: string; usedMt: number; capacityMt: number }[];
  poolDrawDown: { name: string; totalNgn: number; availableNgn: number }[];
  financingExposure: { financierOrg: string; outstandingNgn: number }[];
}

export default function AdminAnalytics() {
  const [data, setData] = useState<Analytics | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateMsg, setGenerateMsg] = useState<string | null>(null);

  async function load() {
    const [{ data: deposits }, { data: receipts }, { data: warehouses }, { data: pools }, { data: financing }] = await Promise.all([
      supabase.from("deposits").select("status"),
      supabase.from("warehouse_receipts").select("net_weight_kg, commodities:commodity_id(name)"),
      supabase.from("warehouses").select("name, capacity_mt, used_capacity_mt"),
      supabase.from("liquidity_pools").select("name, total_ngn, available_ngn"),
      supabase
        .from("wallet_transactions")
        .select("amount_ngn, pool:pool_id(name, funder:funder_organisation_id(name))")
        .eq("product_type", "invoice_factoring"),
    ]);

    const depositsByStatus = Object.entries(
      (deposits ?? []).reduce<Record<string, number>>((acc, d) => {
        acc[d.status] = (acc[d.status] ?? 0) + 1;
        return acc;
      }, {}),
    ).map(([status, count]) => ({ status, count }));

    const tonnageByCommodity = Object.entries(
      ((receipts ?? []) as unknown as { net_weight_kg: number; commodities: { name: string } | null }[]).reduce<Record<string, number>>(
        (acc, r) => {
          const name = r.commodities?.name ?? "Unknown";
          acc[name] = (acc[name] ?? 0) + Number(r.net_weight_kg);
          return acc;
        },
        {},
      ),
    ).map(([commodity, tonnageKg]) => ({ commodity, tonnageKg }));

    const warehouseUtilisation = (warehouses ?? []).map((w) => ({
      name: w.name,
      usedMt: Number(w.used_capacity_mt),
      capacityMt: Number(w.capacity_mt),
    }));

    const poolDrawDown = (pools ?? []).map((p) => ({
      name: p.name,
      totalNgn: Number(p.total_ngn),
      availableNgn: Number(p.available_ngn),
    }));

    const financingExposure = Object.entries(
      ((financing ?? []) as unknown as { amount_ngn: number; pool: { name: string; funder: { name: string } | null } | null }[]).reduce<
        Record<string, number>
      >((acc, f) => {
        const org = f.pool?.funder?.name ?? "Unknown";
        acc[org] = (acc[org] ?? 0) + Number(f.amount_ngn);
        return acc;
      }, {}),
    ).map(([financierOrg, outstandingNgn]) => ({ financierOrg, outstandingNgn }));

    setData({ depositsByStatus, tonnageByCommodity, warehouseUtilisation, poolDrawDown, financingExposure });
  }

  useEffect(() => {
    load();

    // Realtime: the spec calls for the admin dashboard to reflect an
    // operator's grading/issuance action, and financing/pool activity,
    // without a manual refresh. Subscribe to the tables each panel above
    // is derived from and reload on any change.
    const channel = supabase
      .channel("admin-analytics")
      .on("postgres_changes", { event: "*", schema: "public", table: "deposits" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "warehouse_receipts" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "warehouses" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "liquidity_pools" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "wallet_transactions" }, () => load())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function generateForecast() {
    setGenerating(true);
    setGenerateMsg(null);
    const { data: result, error } = await supabase.functions.invoke("generate-forecast-snapshot", { method: "POST" });
    setGenerateMsg(error ? `Failed: ${error.message}` : `Generated ${result?.count ?? 0} forecast snapshot(s).`);
    setGenerating(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />

      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">System analytics</h1>
        <button
          onClick={generateForecast}
          disabled={generating}
          className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60"
        >
          {generating ? "Generating…" : "Generate forecast snapshot"}
        </button>
      </div>
      {generateMsg && <p className="mb-6 text-sm text-slate-400">{generateMsg}</p>}

      <SkeletonToContent loading={data === null} skeleton={<SkeletonPanels count={5} />}>
        {data && (
          <div className="grid gap-6 md:grid-cols-2">
            <Panel title="Deposits by status">
              {data.depositsByStatus.length === 0 ? (
                <Empty />
              ) : (
                data.depositsByStatus.map((d) => (
                  <Row key={d.status} label={d.status} value={<AnimatedCounter value={d.count} />} />
                ))
              )}
            </Panel>

            <Panel title="Tonnage by commodity (signed receipts)">
              {data.tonnageByCommodity.length === 0 ? (
                <Empty />
              ) : (
                data.tonnageByCommodity.map((t) => (
                  <Row
                    key={t.commodity}
                    label={t.commodity}
                    value={<AnimatedCounter value={t.tonnageKg} format={(n) => `${Math.round(n).toLocaleString()} kg`} />}
                  />
                ))
              )}
            </Panel>

            <Panel title="Warehouse utilisation">
              {data.warehouseUtilisation.length === 0 ? (
                <Empty />
              ) : (
                data.warehouseUtilisation.map((w) => {
                  const pct = w.capacityMt > 0 ? (w.usedMt / w.capacityMt) * 100 : 0;
                  return (
                    <div key={w.name} className="mb-2 text-sm">
                      <div className="flex justify-between text-slate-300">
                        <span>{w.name}</span>
                        <span className="text-slate-500">
                          {w.usedMt}/{w.capacityMt} mt (<AnimatedCounter value={pct} format={(n) => `${Math.round(n)}%`} />)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-800">
                        <motion.div
                          className="h-full bg-amber-500"
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, pct)}%` }}
                          transition={{ duration: 0.6, ease: "easeOut" }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </Panel>

            <Panel title="Liquidity pool draw-down">
              {data.poolDrawDown.length === 0 ? (
                <Empty />
              ) : (
                data.poolDrawDown.map((p) => {
                  const drawnPct = p.totalNgn > 0 ? ((p.totalNgn - p.availableNgn) / p.totalNgn) * 100 : 0;
                  return (
                    <div key={p.name} className="mb-2 text-sm">
                      <div className="flex justify-between text-slate-300">
                        <span>{p.name}</span>
                        <span className="text-slate-500">
                          <AnimatedCounter value={p.availableNgn} format={(n) => formatNaira(Math.round(n))} /> of {formatNaira(p.totalNgn)} available
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-800">
                        <motion.div
                          className="h-full bg-emerald-500"
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, drawnPct)}%` }}
                          transition={{ duration: 0.6, ease: "easeOut" }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </Panel>

            <Panel title="Financing exposure by institution">
              {data.financingExposure.length === 0 ? (
                <Empty />
              ) : (
                data.financingExposure.map((f) => (
                  <Row
                    key={f.financierOrg}
                    label={f.financierOrg}
                    value={<AnimatedCounter value={f.outstandingNgn} format={(n) => formatNaira(Math.round(n))} />}
                  />
                ))
              )}
            </Panel>
          </div>
        )}
      </SkeletonToContent>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900 p-4">
      <h2 className="mb-3 text-sm font-medium text-slate-300">{title}</h2>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between border-b border-slate-800/60 py-1.5 text-sm last:border-0">
      <span className="capitalize text-slate-400">{label}</span>
      <span className="text-slate-100">{value}</span>
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-slate-500">No data yet.</p>;
}
