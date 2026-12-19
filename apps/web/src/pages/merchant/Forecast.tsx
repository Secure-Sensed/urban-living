import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ForecastResult } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";

interface SnapshotRow {
  id: string;
  state: string | null;
  window_start: string;
  window_end: string;
  expected_tonnage: number;
  confidence: number;
  inputs: ForecastResult["inputs"];
  commodities: { name: string; unit: string } | null;
}

export default function Forecast() {
  const [snapshots, setSnapshots] = useState<SnapshotRow[] | null>(null);

  useEffect(() => {
    supabase
      .from("forecast_snapshots")
      .select("id, state, window_start, window_end, expected_tonnage, confidence, inputs, commodities:commodity_id(name, unit)")
      .order("window_start", { ascending: true })
      .then(({ data }) => setSnapshots((data as unknown as SnapshotRow[]) ?? []));
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/merchant/orders" className="hover:text-slate-200">Offtake orders</Link>
        <Link to="/merchant/allocations" className="hover:text-slate-200">Allocations</Link>
        <Link to="/merchant/invoices" className="hover:text-slate-200">Invoices</Link>
        <Link to="/merchant/forecast" className="text-slate-200">Supply forecast</Link>
        <Link to="/merchant/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-2 text-xl font-semibold">Supply forecast</h1>
      <p className="mb-6 max-w-2xl text-sm text-slate-400">
        A transparent statistical baseline — expected tonnage weighted by farmer historical fulfilment, with a
        confidence score from sample size and fulfilment-rate variance. This is a statistical model, not an AI
        system, and the inputs behind every number are shown alongside it.
      </p>

      {snapshots === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : snapshots.length === 0 ? (
        <p className="text-slate-500">
          No forecast snapshots yet — an admin needs to generate one from the analytics screen once there's enough
          deposit history to forecast from.
        </p>
      ) : (
        <div className="space-y-3">
          {snapshots.map((s) => (
            <div key={s.id} className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <div className="flex items-baseline justify-between">
                <strong>
                  {s.commodities?.name ?? "—"} {s.state ? `· ${s.state}` : ""}
                </strong>
                <span className="text-slate-500">
                  {s.window_start} → {s.window_end}
                </span>
              </div>
              <p className="mt-1 text-lg font-medium text-amber-400">
                {s.expected_tonnage.toLocaleString()} {s.commodities?.unit ?? "kg"}
              </p>

              <div className="mt-2 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
                  <div className="h-full bg-amber-500" style={{ width: `${Math.round(s.confidence * 100)}%` }} />
                </div>
                <span className="w-12 text-right text-xs text-slate-400">{Math.round(s.confidence * 100)}%</span>
              </div>

              <details className="mt-2 text-xs text-slate-500">
                <summary className="cursor-pointer select-none">Inputs</summary>
                <ul className="mt-1 space-y-0.5">
                  <li>Intents in window: {s.inputs.intentCount}</li>
                  <li>Intent tonnage: {s.inputs.intentTonnage}</li>
                  <li>Avg farmer fulfilment rate: {(s.inputs.avgFarmerFulfilmentRate * 100).toFixed(1)}%</li>
                  <li>Fulfilment-rate stddev: {s.inputs.fulfilmentRateStddev.toFixed(3)}</li>
                  <li>Seasonality factor: {s.inputs.seasonalityFactor}</li>
                  <li>Distance decay: {s.inputs.distanceDecay.toFixed(3)}</li>
                </ul>
              </details>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
