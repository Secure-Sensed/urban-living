import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Icon, { IconTile } from "../../design/Icon.js";
import CountUp from "../../design/CountUp.js";
import CoachTip from "../../components/CoachTip.js";
import { useLiveQuery } from "../../offline/useLiveQuery.js";
import { supabase } from "../../lib/supabase.js";
import { outboxDb } from "../../offline/db.js";

interface TerritoryRow {
  id: string;
  name: string;
  states: string[];
  lgas: string[];
}

interface AgentRow {
  id: string;
  commission_rate: number;
  farmers_onboarded: number;
  status: string;
  territory_id: string | null;
}

export default function TerritoryDashboard({ agentUserId }: { agentUserId: string }) {
  const [agent, setAgent] = useState<AgentRow | null>(null);
  const [territory, setTerritory] = useState<TerritoryRow | null>(null);
  const [farmerCount, setFarmerCount] = useState<number | null>(null);

  const pendingCount = useLiveQuery(
    () => outboxDb.outbox.where("status").anyOf("pending", "syncing", "failed").count(),
    [],
    0,
  );

  useEffect(() => {
    (async () => {
      const { data: agentRow } = await supabase
        .from("agents")
        .select("id, commission_rate, farmers_onboarded, status, territory_id")
        .eq("profile_id", agentUserId)
        .single();
      setAgent(agentRow as AgentRow);

      if (agentRow?.territory_id) {
        const { data: territoryRow } = await supabase
          .from("territories")
          .select("id, name, states, lgas")
          .eq("id", agentRow.territory_id)
          .single();
        setTerritory(territoryRow as TerritoryRow);
      }

      if (agentRow) {
        const { count } = await supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("agent_id", agentRow.id);
        setFarmerCount(count ?? 0);
      }
    })();
  }, [agentUserId]);

  return (
    <main className="page">
      <CoachTip id="agent-home" text="Start with Onboard a farmer. Everything saves on your phone first, so no signal is fine." />
      <div className="top-nav">
        <h1>Territory dashboard</h1>
        <button onClick={() => supabase.auth.signOut()} className="btn-link">Sign out</button>
      </div>

      {!agent ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="card">
            <strong>{territory?.name ?? "No territory assigned"}</strong>
            {territory && <p className="muted">{territory.states.join(", ")} · {territory.lgas.join(", ")}</p>}
            <p className="muted" style={{ marginTop: 6 }}>Status: {agent.status}</p>
          </div>

          <div className="card rise stat">
            <IconTile name="users" />
            <div><b><CountUp to={farmerCount ?? 0} /></b><span className="muted">Farmers onboarded</span></div>
          </div>

          {pendingCount > 0 && (
            <div className="card" style={{ borderColor: "var(--accent)" }}>
              <strong>{pendingCount} record{pendingCount === 1 ? "" : "s"} waiting to sync</strong>
              <p className="muted">Some captures haven't reached the server yet.</p>
            </div>
          )}
        </>
      )}

      <div className="tiles">
        <Link to="/agent/onboard" className="tile primary" style={{ ["--i" as string]: 0 }}>
          <IconTile name="plus" size={24} />
          <div><strong style={{ fontSize: "1.05rem" }}>Onboard a farmer</strong><br /><span className="sub">Photo, farm location and phone number</span></div>
          <Icon name="chevron" size={22} className="go" />
        </Link>
        <Link to="/agent/farmers" className="tile" style={{ ["--i" as string]: 1 }}><IconTile name="users" /><strong>My farmers</strong><span className="sub">List produce for them</span></Link>
        <Link to="/agent/sync" className="tile" style={{ ["--i" as string]: 2 }}>{pendingCount > 0 && <b className="badge">{pendingCount}</b>}<IconTile name="sync" tone="blue" /><strong>Pending sync</strong><span className="sub">{pendingCount > 0 ? "Waiting for data" : "All sent"}</span></Link>
        <Link to="/agent/commission" className="tile" style={{ ["--i" as string]: 3, gridColumn: "1 / -1" } as React.CSSProperties}><div className="row"><IconTile name="coin" tone="gold" /><div className="grow"><strong>Commission ledger</strong><br /><span className="sub">What you have earned</span></div><Icon name="chevron" size={20} /></div></Link>
      </div>
    </main>
  );
}
