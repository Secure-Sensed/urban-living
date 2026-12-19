import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { appendLedgerEntry, matchWarehouse, type MatchResult as Match, type WarehouseCandidate } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";

interface DepositRow {
  id: string;
  farmer_id: string;
  commodity_id: string;
  estimated_qty: number;
  lat: number | null;
  lng: number | null;
  matched_warehouse_id: string | null;
  status: string;
}

export default function MatchResult() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [deposit, setDeposit] = useState<DepositRow | null>(null);
  const [results, setResults] = useState<Match[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function runMatch(d: DepositRow) {
    if (d.lat == null || d.lng == null) {
      setResults([]);
      return;
    }
    const { data: candidates } = await supabase
      .from("warehouses_public")
      .select("*")
      .contains("commodities", [d.commodity_id]);
    const ranked = matchWarehouse(
      { lat: d.lat, lng: d.lng },
      d.commodity_id,
      d.estimated_qty / 1000, // stored in kg, warehouse capacity is in MT
      (candidates as unknown as WarehouseCandidate[]) ?? [],
    );
    setResults(ranked);
  }

  async function load() {
    if (!id) return;
    const { data } = await supabase.from("deposits").select("*").eq("id", id).single();
    const d = data as DepositRow;
    setDeposit(d);
    if (d.status === "matched" || d.status !== "submitted") {
      navigate(`/deposits/${id}`, { replace: true });
      return;
    }
    await runMatch(d);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function enableLocation() {
    if (!deposit) return;
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        await supabase.from("deposits").update({ lat, lng }).eq("id", deposit.id);
        const updated = { ...deposit, lat, lng };
        setDeposit(updated);
        await runMatch(updated);
      },
      () => setError("Couldn't get your location — check your device's location permission."),
    );
  }

  async function confirm(warehouseId: string) {
    if (!deposit) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from("deposits")
      .update({ matched_warehouse_id: warehouseId, status: "matched" })
      .eq("id", deposit.id);
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    try {
      await appendLedgerEntry(supabase, {
        actorId: deposit.farmer_id,
        action: "deposit.matched",
        entity: "deposits",
        entityId: deposit.id,
        payload: { warehouse_id: warehouseId },
      });
    } catch {
      // Matching already succeeded (the deposits row is updated) -- a
      // failed ledger write here shouldn't block the farmer's flow, and
      // there's no user-facing action to retry. Worth surfacing in
      // monitoring later; out of scope for this phase.
    }

    navigate(`/deposits/${deposit.id}`);
  }

  if (!deposit || results === null) {
    return <main className="page"><p className="muted">Finding warehouses…</p></main>;
  }

  return (
    <main className="page">
      <h1 style={{ marginBottom: 8 }}>Match result</h1>

      {deposit.lat == null && (
        <div className="card">
          <p>We need your location to find the nearest accredited warehouse.</p>
          <button onClick={enableLocation} className="btn" style={{ marginTop: 8 }}>Enable location</button>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      {deposit.lat != null && results.length === 0 && (
        <p className="muted">No accredited warehouse currently accepts this commodity with enough free capacity nearby.</p>
      )}

      {results.map((r, i) => (
        <div key={r.warehouse.id} className="card">
          <strong>{i === 0 ? "Best match: " : "Alternative: "}{r.warehouse.name}</strong>
          <p className="muted">{r.warehouse.state}, {r.warehouse.lga} · {r.distanceKm.toFixed(1)} km away</p>
          <p className="muted">{r.reason}</p>
          <button onClick={() => confirm(r.warehouse.id)} disabled={busy} className="btn" style={{ marginTop: 8 }}>
            Confirm this warehouse
          </button>
        </div>
      ))}
    </main>
  );
}
