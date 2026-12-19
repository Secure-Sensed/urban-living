import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { calculateCommission, formatNaira, type CommissionableReceipt } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";

interface ReceiptRow {
  net_weight_kg: number;
  commodities: { reference_price_ngn_per_kg: number } | null;
}

export default function CommissionLedger({ agentUserId }: { agentUserId: string }) {
  const [rate, setRate] = useState<number | null>(null);
  const [farmersOnboarded, setFarmersOnboarded] = useState<number | null>(null);
  const [receiptCount, setReceiptCount] = useState<number | null>(null);
  const [accrued, setAccrued] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      const { data: agentRow } = await supabase
        .from("agents")
        .select("id, commission_rate, farmers_onboarded")
        .eq("profile_id", agentUserId)
        .single();
      if (!agentRow) return;
      setRate(agentRow.commission_rate);
      setFarmersOnboarded(agentRow.farmers_onboarded);

      // Every receipt issued to a farmer this agent onboarded -- accrual is
      // against real value delivered, see calculateCommission's doc comment
      // for why this formula was chosen over a flat per-signup amount.
      const { data: farmerIds } = await supabase.from("profiles").select("id").eq("agent_id", agentRow.id);
      const ids = (farmerIds ?? []).map((f) => f.id);
      if (ids.length === 0) {
        setReceiptCount(0);
        setAccrued(0);
        return;
      }

      const { data: receipts } = await supabase
        .from("warehouse_receipts")
        .select("net_weight_kg, commodities:commodity_id(reference_price_ngn_per_kg)")
        .in("farmer_id", ids);

      const rows = (receipts as unknown as ReceiptRow[]) ?? [];
      setReceiptCount(rows.length);
      const commissionable: CommissionableReceipt[] = rows
        .filter((r) => r.commodities)
        .map((r) => ({ net_weight_kg: r.net_weight_kg, reference_price_ngn_per_kg: r.commodities!.reference_price_ngn_per_kg }));
      setAccrued(calculateCommission(commissionable, agentRow.commission_rate));
    })();
  }, [agentUserId]);

  return (
    <main className="page">
      <div className="top-nav">
        <h1>Commission ledger</h1>
        <Link to="/agent" className="btn-link">Dashboard</Link>
      </div>

      {accrued === null ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="card">
            <strong style={{ fontSize: "1.6rem" }}>{formatNaira(accrued)}</strong>
            <p className="muted">Earned so far. Payouts to your bank account are not switched on yet; your balance is recorded here.</p>
          </div>
          <div className="card">
            <p className="muted">Commission rate: {((rate ?? 0) * 100).toFixed(1)}%</p>
            <p className="muted">Farmers onboarded: {farmersOnboarded}</p>
            <p className="muted">Signed e-WRs from your farmers: {receiptCount}</p>
          </div>
        </>
      )}
    </main>
  );
}
