import { useEffect, useState } from "react";
import { calculateCommission, formatNaira, type CommissionableReceipt } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";
import { AdminNav } from "../../components/AdminNav.js";

interface AgentRow {
  id: string;
  profile_id: string;
  territory_id: string | null;
  commission_rate: number;
  farmers_onboarded: number;
  status: string;
  profile: { full_name: string | null; phone: string | null } | null;
  territory: { name: string } | null;
  accrued: number | null;
}

export default function Agents() {
  const [agents, setAgents] = useState<AgentRow[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase
      .from("agents")
      .select("id, profile_id, territory_id, commission_rate, farmers_onboarded, status, profile:profile_id(full_name, phone), territory:territory_id(name)");
    const rows = (data as unknown as AgentRow[]) ?? [];

    // Accrued commission per agent -- same formula as the agent's own
    // commission-ledger screen (packages/core so both surfaces stay in
    // sync instead of duplicating the math).
    const withAccrual = await Promise.all(
      rows.map(async (a) => {
        const { data: farmerIds } = await supabase.from("profiles").select("id").eq("agent_id", a.id);
        const ids = (farmerIds ?? []).map((f) => f.id);
        if (ids.length === 0) return { ...a, accrued: 0 };
        const { data: receipts } = await supabase
          .from("warehouse_receipts")
          .select("net_weight_kg, commodities:commodity_id(reference_price_ngn_per_kg)")
          .in("farmer_id", ids);
        const commissionable: CommissionableReceipt[] = ((receipts as unknown as { net_weight_kg: number; commodities: { reference_price_ngn_per_kg: number } | null }[]) ?? [])
          .filter((r) => r.commodities)
          .map((r) => ({ net_weight_kg: r.net_weight_kg, reference_price_ngn_per_kg: r.commodities!.reference_price_ngn_per_kg }));
        return { ...a, accrued: calculateCommission(commissionable, a.commission_rate) };
      }),
    );
    setAgents(withAccrual);
  }

  useEffect(() => {
    load();
  }, []);

  async function setStatus(agentId: string, status: string) {
    setBusyId(agentId);
    await supabase.from("agents").update({ status }).eq("id", agentId);
    await load();
    setBusyId(null);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />

      <h1 className="mb-2 text-xl font-semibold">Agent network</h1>
      <p className="mb-6 text-sm text-slate-400">
        Commission shown here is accrued value, not a payout -- real disbursement lands in a later phase.
      </p>

      {agents === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : agents.length === 0 ? (
        <p className="text-slate-400">No agents yet.</p>
      ) : (
        <div className="space-y-3">
          {agents.map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <div>
                <strong>{a.profile?.full_name ?? "Unnamed agent"}</strong>
                <p className="mt-1 text-slate-400">
                  {a.territory?.name ?? "No territory"} · {a.farmers_onboarded} farmers · {(a.commission_rate * 100).toFixed(1)}% rate
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-medium text-amber-400">{a.accrued != null ? formatNaira(a.accrued) : "…"}</span>
                <span className="rounded bg-slate-800 px-2 py-1 text-xs">{a.status}</span>
                {a.status === "active" ? (
                  <button disabled={busyId === a.id} onClick={() => setStatus(a.id, "suspended")}
                    className="rounded border border-red-900 px-3 py-1 text-xs text-red-300 disabled:opacity-60">
                    Suspend
                  </button>
                ) : (
                  <button disabled={busyId === a.id} onClick={() => setStatus(a.id, "active")}
                    className="rounded border border-emerald-900 px-3 py-1 text-xs text-emerald-300 disabled:opacity-60">
                    Reactivate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
