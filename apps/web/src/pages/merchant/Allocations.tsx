import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { appendLedgerEntry, type Allocation, type OfftakeOrder } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows, SkeletonToContent } from "../../components/motion.js";

interface AvailableReceipt {
  id: string;
  receipt_number: string;
  warehouse_id: string;
  commodity_id: string;
  net_weight_kg: number;
  grade: string;
  moisture_pct: number;
  issued_at: string | null;
}

export default function Allocations({ userId }: { userId: string }) {
  const [orders, setOrders] = useState<OfftakeOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [available, setAvailable] = useState<AvailableReceipt[] | null>(null);
  const [allocations, setAllocations] = useState<(Allocation & { offtake_orders: { commodity_id: string } | null })[] | null>(null);
  const [busyReceiptId, setBusyReceiptId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? null;
  const selectedOrderRef = useRef(selectedOrder);
  selectedOrderRef.current = selectedOrder;

  async function loadOrders() {
    const { data } = await supabase.from("offtake_orders").select("*").eq("status", "open").order("created_at", { ascending: false });
    setOrders((data as OfftakeOrder[]) ?? []);
  }

  async function loadAvailable(commodityId: string) {
    const { data } = await supabase.from("available_receipts").select("*").eq("commodity_id", commodityId).order("issued_at");
    setAvailable((data as AvailableReceipt[]) ?? []);
  }

  async function loadAllocations() {
    const { data } = await supabase
      .from("allocations")
      .select("*, offtake_orders:offtake_order_id(commodity_id)")
      .order("allocated_at", { ascending: false });
    setAllocations((data as (Allocation & { offtake_orders: { commodity_id: string } | null })[]) ?? []);
  }

  useEffect(() => {
    loadOrders();
    loadAllocations();

    // Realtime: the spec calls this out specifically -- the merchant's
    // supply view should reflect an operator's e-WR issuance (new
    // available inventory) without a manual refresh.
    const channel = supabase
      .channel("merchant-allocations")
      .on("postgres_changes", { event: "*", schema: "public", table: "warehouse_receipts" }, () => {
        if (selectedOrderRef.current) loadAvailable(selectedOrderRef.current.commodity_id);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "allocations" }, () => loadAllocations())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedOrder) loadAvailable(selectedOrder.commodity_id);
    else setAvailable(null);
  }, [selectedOrderId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function allocate(receipt: AvailableReceipt) {
    if (!selectedOrder) return;
    setBusyReceiptId(receipt.id);
    setError(null);
    const tonnage = receipt.net_weight_kg / 1000;
    const { data: allocationRow, error: insertError } = await supabase
      .from("allocations")
      .insert({ offtake_order_id: selectedOrder.id, receipt_id: receipt.id, tonnage })
      .select("id")
      .single();
    if (insertError) {
      setError(insertError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "allocation.created",
        entity: "allocations",
        entityId: allocationRow!.id,
        payload: { offtake_order_id: selectedOrder.id, receipt_id: receipt.id, tonnage },
      });
      await loadAvailable(selectedOrder.commodity_id);
      await loadAllocations();
    }
    setBusyReceiptId(null);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/merchant/orders" className="hover:text-slate-200">Offtake orders</Link>
        <Link to="/merchant/allocations" className="text-slate-200">Allocations</Link>
        <Link to="/merchant/invoices" className="hover:text-slate-200">Invoices</Link>
        <Link to="/merchant/forecast" className="hover:text-slate-200">Supply forecast</Link>
        <Link to="/merchant/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-6 text-xl font-semibold">Allocate inventory</h1>

      <div className="mb-8 max-w-md space-y-3">
        <select value={selectedOrderId} onChange={(e) => setSelectedOrderId(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
          <option value="">Select an open offtake order…</option>
          {orders.map((o) => (
            <option key={o.id} value={o.id}>{o.target_tonnage} mt — order {o.id.slice(0, 8)}</option>
          ))}
        </select>
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>

      {selectedOrder && (
        <>
          <h2 className="mb-3 text-sm font-medium text-slate-300">Available inventory for this commodity</h2>
          <SkeletonToContent loading={available === null} skeleton={<SkeletonRows rows={3} className="mb-8 max-w-2xl" />}>
            {available && available.length === 0 ? (
              <p className="mb-8 text-slate-500">No unallocated signed receipts for this commodity yet.</p>
            ) : (
              <div className="mb-8 space-y-2">
                {(available ?? []).map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-900 p-3 text-sm">
                    <span>{r.receipt_number} · {r.net_weight_kg} kg · grade {r.grade} · {r.moisture_pct}% moisture</span>
                    <button onClick={() => allocate(r)} disabled={busyReceiptId === r.id}
                      className="rounded bg-amber-500 px-3 py-1 text-xs font-medium text-slate-950 disabled:opacity-60">
                      {busyReceiptId === r.id ? "Allocating…" : "Allocate"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SkeletonToContent>
        </>
      )}

      <h2 className="mb-3 text-sm font-medium text-slate-300">Inbound deliveries (your allocations)</h2>
      <SkeletonToContent loading={allocations === null} skeleton={<SkeletonRows rows={3} className="max-w-2xl" />}>
        {allocations && allocations.length === 0 ? (
          <p className="text-slate-500">No allocations yet.</p>
        ) : (
          <div className="space-y-2">
            {(allocations ?? []).map((a) => (
              <div key={a.id} className="rounded border border-slate-800 bg-slate-900 p-3 text-sm text-slate-300">
                {a.tonnage} mt allocated {new Date(a.allocated_at).toLocaleDateString("en-NG")}
              </div>
            ))}
          </div>
        )}
      </SkeletonToContent>
    </main>
  );
}
