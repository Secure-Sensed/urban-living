import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { outboxDb, type OutboxRecord } from "../../offline/db.js";
import { drainOutbox } from "../../offline/sync.js";
import { useLiveQuery } from "../../offline/useLiveQuery.js";

const STATUS_ICON: Record<OutboxRecord["status"], string> = {
  pending: "⏳",
  syncing: "↻",
  synced: "✓",
  failed: "✕",
};

const KIND_LABEL: Record<OutboxRecord["kind"], string> = {
  farmer_onboarding: "Farmer onboarding",
  deposit_intent: "Deposit intent",
};

export default function SyncQueue() {
  const records = useLiveQuery(() => outboxDb.outbox.orderBy("createdAt").reverse().toArray(), [], [] as OutboxRecord[]);

  async function retry(localId: string) {
    await outboxDb.outbox.update(localId, { status: "pending", error: null });
    await drainOutbox(supabase);
  }

  return (
    <main className="page">
      <div className="top-nav">
        <h1>Pending sync</h1>
        <Link to="/agent" className="btn-link">Dashboard</Link>
      </div>

      {!navigator.onLine && (
        <div className="card" style={{ borderColor: "var(--accent)" }}>
          <strong>Offline</strong>
          <p className="muted">Queued records will sync automatically once you're back online.</p>
        </div>
      )}

      {records.length === 0 ? (
        <p className="muted">Nothing queued -- everything's synced.</p>
      ) : (
        records.map((r) => (
          <div key={r.localId} className="card">
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{KIND_LABEL[r.kind]}</strong>
              <span title={r.status}>{STATUS_ICON[r.status]} {r.status}</span>
            </div>
            <p className="muted" style={{ marginTop: 4 }}>
              {(r.payload.full_name as string) ?? (r.payload.commodity_id as string) ?? r.localId.slice(0, 8)}
            </p>
            {r.status === "failed" && (
              <>
                <p className="error">{r.error}</p>
                <button className="btn-link" onClick={() => retry(r.localId)}>Retry</button>
              </>
            )}
          </div>
        ))
      )}
    </main>
  );
}
