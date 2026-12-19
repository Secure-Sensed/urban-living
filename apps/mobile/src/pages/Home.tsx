import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { DepositStatus } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import { outboxDb } from "../offline/db.js";
import { useLiveQuery } from "../offline/useLiveQuery.js";
import { WarehouseScene } from "../design/Art.js";
import Icon, { IconTile } from "../design/Icon.js";
import CoachTip from "../components/CoachTip.js";

const STAGES = ["Listed", "Matched", "On the way", "At warehouse", "Receipt"];
const STAGE_OF: Record<string, number> = { queued: 0, syncing: 0, "sync failed": 0, submitted: 0, matched: 1, in_transit: 2, arrived: 3, graded: 3, signed: 4, receipt_issued: 4, disbursed: 4 };

interface DepositRow {
  id: string;
  status: DepositStatus | "queued" | "syncing" | "sync failed";
  estimated_qty: number;
  unit: string;
  created_at: string;
  commodities: { name: string } | null;
}

export default function Home({ farmerId, name }: { farmerId: string; name?: string | null }) {
  const [serverDeposits, setServerDeposits] = useState<DepositRow[] | null>(null);

  // Locally-queued intents not yet synced -- shown alongside server rows so
  // an offline capture doesn't appear to just vanish (plan §4: "visible
  // pending/synced/failed state per record").
  const pendingRecords = useLiveQuery(
    () => outboxDb.outbox.where("kind").equals("deposit_intent").and((r) => r.status !== "synced").sortBy("createdAt"),
    [],
    [],
  );

  useEffect(() => {
    supabase
      .from("deposits")
      .select("id, status, estimated_qty, unit, created_at, commodities:commodity_id(name)")
      .eq("farmer_id", farmerId)
      .order("created_at", { ascending: false })
      .then(({ data }) => setServerDeposits((data as unknown as DepositRow[]) ?? []));
  }, [farmerId]);

  const pendingAsRows: DepositRow[] = pendingRecords
    .filter((r) => r.payload.farmer_id === farmerId)
    .map((r) => ({
      id: r.localId,
      status: r.status === "failed" ? "sync failed" : r.status === "syncing" ? "syncing" : "queued",
      estimated_qty: (r.payload.estimated_qty as number) ?? 0,
      unit: "kg",
      created_at: r.createdAt,
      commodities: null,
    }));

  const deposits = serverDeposits === null ? null : [...pendingAsRows, ...serverDeposits];

  return (
    <main className="page">
      <p className="greet rise">Hello{name ? `, ${name.split(" ")[0]}` : ""} 👋</p>
      <CoachTip id="farmer-home" text="Tap the green button to list produce. Your deposits show below and move along as they travel." />

      <div className="hero-action rise" style={{ ["--i" as string]: 1 }}>
        <div className="hero-float" aria-hidden="true"><IconTile name="leaf" size={20} /><IconTile name="truck" size={20} /></div>
        <h2>Got produce to sell?</h2>
        <p>List it in under a minute. Works without data.</p>
        <Link to="/deposits/new" className="btn" style={{ textDecoration: "none" }}><Icon name="plus" size={20} /> List my produce</Link>
      </div>

      <h2 className="sec">My deposits</h2>

      {deposits === null ? (
        <div aria-label="Loading deposits"><div className="skeleton" style={{ height: 74, marginBottom: 12 }} /><div className="skeleton" style={{ height: 74 }} /></div>
      ) : deposits.length === 0 ? (
        <div className="rise" style={{ textAlign: "center", padding: "8px 0 16px" }}>
          <WarehouseScene />
          <p className="muted" style={{ marginTop: 8 }}>No deposits yet. Start one above and watch it move from your farm to the warehouse.</p>
        </div>
      ) : (
        deposits.map((d, i) => {
          const isSynced = !["queued", "syncing", "sync failed"].includes(d.status);
          const at = STAGE_OF[d.status] ?? 0;
          const content = (
            <>
              <div className="trk-head">
                <div><strong>{d.commodities?.name ?? "Deposit"}</strong><div className="muted">{d.estimated_qty} {d.unit}</div></div>
                <span className={`chip${d.status === "sync failed" || d.status === "rejected" ? " bad" : ""}`}>{d.status.replace("_", " ")}</span>
              </div>
              <div className="trk-line" aria-label={`Stage ${at + 1} of ${STAGES.length}: ${STAGES[at]}`}>
                {STAGES.map((n, k) => <div key={n} className={`trk-s ${k < at ? "done" : k === at ? "now" : ""}`} style={{ ["--k" as string]: k }}><span className="trk-d">{k < at && <Icon name="check" size={14} />}</span>{n}</div>)}
              </div>
            </>
          );
          return isSynced ? (
            <Link key={d.id} to={`/deposits/${d.id}`} className="card rise trk" style={{  ["--i" as string]: Math.min(i, 8) }}>
              {content}
            </Link>
          ) : (
            <div key={d.id} className="card rise" style={{ ["--i" as string]: Math.min(i, 8) }}>{content}</div>
          );
        })
      )}

    </main>
  );
}
