import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appendLedgerEntry, type KycStatus } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";

interface FarmerRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  state: string | null;
  lga: string | null;
  kyc_status: KycStatus;
}

export default function MyFarmers({ agentUserId }: { agentUserId: string }) {
  const [farmers, setFarmers] = useState<FarmerRow[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const { data: agentRow } = await supabase.from("agents").select("id").eq("profile_id", agentUserId).single();
    if (!agentRow) return;
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, phone, state, lga, kyc_status")
      .eq("agent_id", agentRow.id)
      .order("full_name");
    setFarmers((data as FarmerRow[]) ?? []);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentUserId]);

  async function approveKyc(farmerId: string) {
    setBusyId(farmerId);
    const { error } = await supabase.from("profiles").update({ kyc_status: "verified" }).eq("id", farmerId);
    if (!error) {
      await appendLedgerEntry(supabase, {
        actorId: agentUserId,
        action: "kyc.approved",
        entity: "profiles",
        entityId: farmerId,
        payload: {},
      }).catch(() => {});
      await load();
    }
    setBusyId(null);
  }

  return (
    <main className="page">
      <div className="top-nav">
        <h1>My farmers</h1>
        <Link to="/agent" className="btn-link">Dashboard</Link>
      </div>

      <Link to="/agent/onboard" className="btn" style={{ marginBottom: 20, textDecoration: "none" }}>
        + Onboard a farmer
      </Link>

      {farmers === null ? (
        <p className="muted">Loading…</p>
      ) : farmers.length === 0 ? (
        <p className="muted">No farmers onboarded yet.</p>
      ) : (
        farmers.map((f) => (
          <div key={f.id} className="card">
            <strong>{f.full_name ?? "Unnamed"}</strong>
            <p className="muted">{f.phone} · {f.state}, {f.lga}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
              <span className="status-pill">{f.kyc_status}</span>
              {f.kyc_status !== "verified" && (
                <button
                  className="btn-link"
                  disabled={busyId === f.id}
                  onClick={() => approveKyc(f.id)}
                >
                  {busyId === f.id ? "Approving…" : "Approve KYC"}
                </button>
              )}
              <Link to={`/agent/farmers/${f.id}/intent`} className="btn-link" style={{ marginLeft: "auto" }}>
                Capture intent →
              </Link>
            </div>
          </div>
        ))
      )}
    </main>
  );
}
