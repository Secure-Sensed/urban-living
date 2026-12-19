import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { appendLedgerEntry, type Commodity, type Deposit, type Profile, type WarehouseReceipt } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

interface WarehouseCandidate {
  id: string;
  name: string;
  state: string;
  lga: string;
  capacity_mt: number;
  used_capacity_mt: number;
  commodities: string[];
}

type DepositRow = Deposit & { commodities: { name: string } | null };

// Farmer/agent screens live in the separate apps/mobile app (a different
// Vite package -- not directly importable here), so reads are
// re-implemented directly rather than importing across package boundaries,
// explicitly filtered by farmer_id.
//
// The deposit-creation write below mirrors mobile/NewDeposit.tsx's insert
// shape exactly, minus its offline-outbox queueing (admin's web session
// always has connectivity, so a direct insert is the right equivalent, not
// something to fake through the outbox). Traced mobile/MatchResult.tsx to
// confirm matching isn't a DB trigger -- it's the farmer picking a
// candidate warehouse client-side (matchWarehouse() ranks by distance,
// needs the farmer's GPS). Admin won't have that, so this offers a manual
// pick from eligible warehouses (matching commodity) with no distance
// ranking, rather than guessing coordinates.
export default function Farmers() {
  const { farmerId } = useParams();
  const navigate = useNavigate();
  const [farmers, setFarmers] = useState<Profile[] | null>(null);
  const [deposits, setDeposits] = useState<DepositRow[] | null>(null);
  const [receipts, setReceipts] = useState<WarehouseReceipt[] | null>(null);
  const [commodities, setCommodities] = useState<Commodity[]>([]);

  const [commodityId, setCommodityId] = useState("");
  const [qty, setQty] = useState("");
  const [harvestDate, setHarvestDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [matchingDepositId, setMatchingDepositId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<WarehouseCandidate[] | null>(null);

  useEffect(() => {
    supabase.from("profiles").select("*").eq("role", "farmer").order("full_name")
      .then(({ data }) => setFarmers((data as Profile[]) ?? []));
    supabase.from("commodities").select("*").order("name")
      .then(({ data }) => setCommodities((data as Commodity[]) ?? []));
  }, []);

  async function loadFarmerData() {
    if (!farmerId) return;
    supabase.from("deposits").select("*, commodities:commodity_id(name)").eq("farmer_id", farmerId).order("created_at", { ascending: false })
      .then(({ data }) => setDeposits((data as DepositRow[]) ?? []));
    supabase.from("warehouse_receipts").select("*").eq("farmer_id", farmerId).order("created_at", { ascending: false })
      .then(({ data }) => setReceipts((data as WarehouseReceipt[]) ?? []));
  }

  useEffect(() => {
    if (!farmerId) {
      setDeposits(null);
      setReceipts(null);
      return;
    }
    loadFarmerData();
    setMatchingDepositId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmerId]);

  const selected = farmers?.find((f) => f.id === farmerId) ?? null;

  async function recordDeposit(e: React.FormEvent) {
    e.preventDefault();
    if (!farmerId) return;
    setBusy(true);
    setError(null);
    const { error: insertError } = await supabase
      .from("deposits")
      .insert({
        farmer_id: farmerId,
        commodity_id: commodityId,
        estimated_qty: Number(qty),
        harvest_date: harvestDate || null,
      });
    if (insertError) {
      setError(insertError.message);
    } else {
      setQty("");
      setHarvestDate("");
      await loadFarmerData();
    }
    setBusy(false);
  }

  async function openMatch(deposit: DepositRow) {
    setMatchingDepositId(deposit.id);
    setCandidates(null);
    const { data } = await supabase
      .from("warehouses_public")
      .select("id, name, state, lga, capacity_mt, used_capacity_mt, commodities")
      .contains("commodities", [deposit.commodity_id]);
    setCandidates((data as WarehouseCandidate[]) ?? []);
  }

  async function confirmMatch(deposit: DepositRow, warehouseId: string) {
    if (!farmerId) return;
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase
      .from("deposits")
      .update({ matched_warehouse_id: warehouseId, status: "matched" })
      .eq("id", deposit.id);
    if (updateError) {
      setError(updateError.message);
    } else {
      // Attributed to the farmer, not admin -- matching a deposit is
      // inherently the farmer's own action (see mobile/MatchResult.tsx's
      // confirm()), even though admin drove the UI on their behalf here.
      await appendLedgerEntry(supabase, {
        actorId: farmerId,
        action: "deposit.matched",
        entity: "deposits",
        entityId: deposit.id,
        payload: { warehouse_id: warehouseId, matched_by_admin: true },
      });
      setMatchingDepositId(null);
      await loadFarmerData();
    }
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-6 text-xl font-semibold">Farmers</h1>

      <div className="mb-6 max-w-xs">
        <select
          value={farmerId ?? ""}
          onChange={(e) => navigate(e.target.value ? `/admin/farmers/${e.target.value}` : "/admin/farmers")}
          className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="">Select a farmer…</option>
          {farmers?.map((f) => (
            <option key={f.id} value={f.id}>{f.full_name ?? f.id} {f.state ? `(${f.state})` : ""}</option>
          ))}
        </select>
      </div>

      {farmers === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : !farmerId ? (
        <p className="text-slate-500">Pick a farmer to see and record deposits.</p>
      ) : (
        <div className="max-w-2xl space-y-6">
          <div className="text-sm text-slate-400">
            KYC: <span className="capitalize">{selected?.kyc_status}</span> · {selected?.lga}, {selected?.state}
            {selected?.cooperative_name && ` · ${selected.cooperative_name}`}
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}

          <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-3 font-medium">Deposits</h2>
            {deposits === null ? <SkeletonRows rows={2} /> : deposits.length === 0 ? (
              <p className="mb-3 text-slate-500">None yet.</p>
            ) : (
              <ul className="mb-3 space-y-2 text-slate-300">
                {deposits.map((d) => (
                  <li key={d.id}>
                    <div>
                      {d.commodities?.name ?? "—"} · {d.estimated_qty} {d.unit} · <span className="capitalize">{d.status.replace(/_/g, " ")}</span>
                      {d.status === "submitted" && (
                        <button onClick={() => openMatch(d)} className="ml-2 text-xs text-amber-400 hover:underline">
                          Match to warehouse
                        </button>
                      )}
                    </div>
                    {matchingDepositId === d.id && (
                      <div className="mt-2 rounded border border-slate-800 bg-slate-950 p-3">
                        {candidates === null ? (
                          <SkeletonRows rows={2} />
                        ) : candidates.length === 0 ? (
                          <p className="text-xs text-slate-500">No active warehouses accept this commodity.</p>
                        ) : (
                          <ul className="space-y-1">
                            {candidates.map((w) => (
                              <li key={w.id} className="flex items-center justify-between text-xs">
                                <span>{w.name} · {w.state} · {(w.capacity_mt - w.used_capacity_mt).toFixed(1)} mt free</span>
                                <button disabled={busy} onClick={() => confirmMatch(d, w.id)}
                                  className="rounded bg-amber-500 px-2 py-1 font-medium text-slate-950 disabled:opacity-60">
                                  Select
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={recordDeposit} className="flex flex-wrap gap-2">
              <select required value={commodityId} onChange={(e) => setCommodityId(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                <option value="" disabled>Commodity</option>
                {commodities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input required type="number" min="0" step="0.01" placeholder="Estimated qty (kg)" value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-44 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
              <input type="date" value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
              <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
                {busy ? "Recording…" : "Record deposit"}
              </button>
            </form>
          </section>

          <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-3 font-medium">Warehouse receipts (read-only)</h2>
            {receipts === null ? <SkeletonRows rows={2} /> : receipts.length === 0 ? (
              <p className="text-slate-500">None yet.</p>
            ) : (
              <ul className="space-y-1 text-slate-300">
                {receipts.map((r) => (
                  <li key={r.id}>{r.receipt_number} · {r.net_weight_kg} kg · <span className="capitalize">{r.status}</span></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
