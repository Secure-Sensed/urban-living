import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as SupabaseClient<any, any, any>;
const ROLES = ["farmer", "agent", "operator", "merchant", "financier", "aggregator", "logistics", "admin"] as const;

async function count(table: string, filters: Record<string, string> = {}): Promise<number> {
  let q = db.from(table).select("id", { count: "exact", head: true });
  for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
  const { count: c, error } = await q;
  if (error) throw error;
  return c ?? 0;
}

interface Stats {
  roles: Record<string, number>;
  pendingApprovals: number;
  pendingFarmerReviews: number;
  deposits: number;
  receipts: number;
  warehouses: number;
}

function Tile({ label, value, to, accent }: { label: string; value: number; to?: string; accent?: boolean }) {
  const body = (
    <div className={`rounded-lg border p-4 ${accent && value > 0 ? "border-amber-500 bg-amber-950" : "border-slate-800 bg-slate-900"}`}>
      <div className="text-2xl font-semibold">{value}</div>
      <div className="text-sm text-slate-400">{label}</div>
    </div>
  );
  return to ? <Link to={to} className="block hover:opacity-90">{body}</Link> : body;
}

export default function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const roleCounts = await Promise.all(ROLES.map((r) => count("profiles", { role: r })));
        const [pa, pf, deposits, receipts, warehouses] = await Promise.all([
          Promise.all([count("profiles", { role: "aggregator", kyc_status: "pending" }), count("profiles", { role: "logistics", kyc_status: "pending" })]).then(([a, b]) => a + b),
          count("profiles", { role: "farmer", kyc_status: "pending" }),
          count("deposits"),
          count("warehouse_receipts"),
          count("warehouses"),
        ]);
        setStats({ roles: Object.fromEntries(ROLES.map((r, i) => [r, roleCounts[i]])), pendingApprovals: pa, pendingFarmerReviews: pf, deposits, receipts, warehouses });
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-1 text-xl font-semibold">Overview</h1>
      <p className="mb-6 text-sm text-slate-400">What needs your attention, and the size of the platform.</p>
      {error && <p className="mb-3 text-sm text-red-400">{error}</p>}
      {!stats ? (
        <SkeletonRows rows={4} className="max-w-3xl" />
      ) : (
        <div className="max-w-4xl space-y-8">
          <section>
            <h2 className="mb-3 text-sm font-medium text-slate-300">Needs attention</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Tile label="Account approvals waiting" value={stats.pendingApprovals} to="/admin/approvals" accent />
              <Tile label="Farmers awaiting verification" value={stats.pendingFarmerReviews} to="/admin/verification" accent />
            </div>
          </section>
          <section>
            <h2 className="mb-3 text-sm font-medium text-slate-300">People</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ROLES.map((r) => <Tile key={r} label={`${r}${stats.roles[r] === 1 ? "" : "s"}`} value={stats.roles[r]} to="/admin/users" />)}
            </div>
          </section>
          <section>
            <h2 className="mb-3 text-sm font-medium text-slate-300">Activity</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Tile label="Deposits" value={stats.deposits} to="/admin/operations" />
              <Tile label="Warehouse receipts" value={stats.receipts} to="/admin/ledger" />
              <Tile label="Warehouses" value={stats.warehouses} to="/admin/operations" />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
