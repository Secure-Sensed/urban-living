import { IconTile } from "../design/Icon.js";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { WarehouseReceipt } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";

export default function Receipts({ farmerId }: { farmerId: string }) {
  const [receipts, setReceipts] = useState<WarehouseReceipt[] | null>(null);

  useEffect(() => {
    supabase
      .from("warehouse_receipts")
      .select("*")
      .eq("farmer_id", farmerId)
      .order("created_at", { ascending: false })
      .then(({ data }) => setReceipts((data as WarehouseReceipt[]) ?? []));
  }, [farmerId]);

  return (
    <main className="page">
      <div className="top-nav">
        <h1>My e-WRs</h1>
        <Link to="/" className="btn-link">← Home</Link>
      </div>

      {receipts === null ? (
        <p className="muted">Loading…</p>
      ) : receipts.length === 0 ? (
        <p className="muted">No electronic warehouse receipts yet.</p>
      ) : (
        receipts.map((r) => (
          <div key={r.id} className="card rise row">
            <IconTile name={r.verification_hash ? "shield" : "clock"} tone={r.verification_hash ? "green" : "gold"} />
            <div className="grow">
              <strong>{r.receipt_number}</strong>
              <p className="muted" style={{ margin: "2px 0" }}>{r.net_weight_kg} kg · {r.grade} · {r.status}</p>
              <p className="muted" style={{ margin: 0 }}>{r.verification_hash ? "Verified and signed by the warehouse" : "Waiting for the warehouse to sign this receipt"}</p>
            </div>
          </div>
        ))
      )}
    </main>
  );
}
