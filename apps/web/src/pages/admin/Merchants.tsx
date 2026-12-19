import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { appendLedgerEntry, type Allocation, type Commodity, type Invoice, type OfftakeOrder, type Organisation } from "@urban-living/core";

interface AvailableReceipt {
  id: string;
  receipt_number: string;
  commodity_id: string;
  net_weight_kg: number;
  grade: string;
  moisture_pct: number;
}
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../../lib/useAuth.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

// Reads are explicitly organisation_id-filtered rather than reusing
// merchant/OfftakeOrders|Allocations|Invoices' own load() calls -- those
// rely on RLS implicitly scoping rows to the CALLER's own org, which only
// works when the caller really is that merchant. Admin's session bypasses
// RLS (is_admin()), so an unscoped select would return every
// organisation's rows mixed together.
//
// Writes below DO reuse the exact same insert/ledger shape those
// components use (raise an order, issue an invoice) -- those write
// functions already take organisationId/userId as explicit props rather
// than deriving them from the caller's own profile, so they're safe to
// drive on an admin-picked org's behalf, attributed to the admin's own id.
export default function Merchants() {
  const { orgId } = useParams();
  const navigate = useNavigate();
  const { userId } = useAuth();
  const [orgs, setOrgs] = useState<Organisation[] | null>(null);
  const [orders, setOrders] = useState<OfftakeOrder[] | null>(null);
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [allocations, setAllocations] = useState<(Allocation & { offtake_orders: { organisation_id: string } | null })[] | null>(null);
  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [otherOrgs, setOtherOrgs] = useState<{ id: string; name: string }[]>([]);

  const [commodityId, setCommodityId] = useState("");
  const [targetTonnage, setTargetTonnage] = useState("");
  const [gradeRequired, setGradeRequired] = useState("");
  const [buyerOrgId, setBuyerOrgId] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [allocatingOrderId, setAllocatingOrderId] = useState("");
  const [available, setAvailable] = useState<AvailableReceipt[] | null>(null);
  const [busyReceiptId, setBusyReceiptId] = useState<string | null>(null);

  useEffect(() => {
    supabase.from("organisations").select("*").eq("type", "merchant").order("name")
      .then(({ data }) => setOrgs((data as Organisation[]) ?? []));
    supabase.from("commodities").select("*").order("name")
      .then(({ data }) => setCommodities((data as Commodity[]) ?? []));
  }, []);

  async function loadOrgData() {
    if (!orgId) return;
    supabase.from("offtake_orders").select("*").eq("organisation_id", orgId).order("created_at", { ascending: false })
      .then(({ data }) => setOrders((data as OfftakeOrder[]) ?? []));
    supabase.from("invoices").select("*").or(`supplier_id.eq.${orgId},buyer_organisation_id.eq.${orgId}`).order("created_at", { ascending: false })
      .then(({ data }) => setInvoices((data as Invoice[]) ?? []));
    supabase.from("allocations").select("*, offtake_orders!inner(organisation_id)").eq("offtake_orders.organisation_id", orgId).order("allocated_at", { ascending: false })
      .then(({ data }) => setAllocations((data as (Allocation & { offtake_orders: { organisation_id: string } | null })[]) ?? []));
    supabase.from("organisations").select("id, name").neq("id", orgId)
      .then(({ data }) => setOtherOrgs((data as { id: string; name: string }[]) ?? []));
  }

  useEffect(() => {
    if (!orgId) {
      setOrders(null);
      setInvoices(null);
      setAllocations(null);
      return;
    }
    loadOrgData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  async function raiseOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!orgId || !userId) return;
    setBusy(true);
    setError(null);
    const { data: order, error: insertError } = await supabase
      .from("offtake_orders")
      .insert({ organisation_id: orgId, commodity_id: commodityId, target_tonnage: Number(targetTonnage), grade_required: gradeRequired || null })
      .select("id")
      .single();
    if (insertError) {
      setError(insertError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "offtake_order.raised",
        entity: "offtake_orders",
        entityId: order!.id,
        payload: { commodity_id: commodityId, target_tonnage: Number(targetTonnage), raised_by_admin: true },
      });
      setTargetTonnage("");
      setGradeRequired("");
      await loadOrgData();
    }
    setBusy(false);
  }

  async function raiseInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!orgId || !userId) return;
    setBusy(true);
    setError(null);
    const { data: invoice, error: insertError } = await supabase
      .from("invoices")
      .insert({ supplier_id: orgId, buyer_organisation_id: buyerOrgId, amount_ngn: Number(amount), due_date: dueDate, status: "issued" })
      .select("id")
      .single();
    if (insertError) {
      setError(insertError.message);
    } else {
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "invoice.issued",
        entity: "invoices",
        entityId: invoice!.id,
        payload: { buyer_organisation_id: buyerOrgId, amount_ngn: Number(amount), raised_by_admin: true },
      });
      setAmount("");
      setDueDate("");
      await loadOrgData();
    }
    setBusy(false);
  }

  async function pickOrderToAllocate(orderId: string) {
    setAllocatingOrderId(orderId);
    setAvailable(null);
    const order = orders?.find((o) => o.id === orderId);
    if (!order) return;
    const { data } = await supabase
      .from("available_receipts")
      .select("id, receipt_number, commodity_id, net_weight_kg, grade, moisture_pct")
      .eq("commodity_id", order.commodity_id);
    setAvailable((data as AvailableReceipt[]) ?? []);
  }

  async function allocate(receipt: AvailableReceipt) {
    if (!allocatingOrderId || !userId) return;
    setBusyReceiptId(receipt.id);
    setError(null);
    const tonnage = receipt.net_weight_kg / 1000;
    const { data: allocationRow, error: insertError } = await supabase
      .from("allocations")
      .insert({ offtake_order_id: allocatingOrderId, receipt_id: receipt.id, tonnage })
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
        payload: { offtake_order_id: allocatingOrderId, receipt_id: receipt.id, tonnage, allocated_by_admin: true },
      });
      await pickOrderToAllocate(allocatingOrderId);
      await loadOrgData();
    }
    setBusyReceiptId(null);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-6 text-xl font-semibold">Merchants</h1>

      <div className="mb-6 max-w-xs">
        <select
          value={orgId ?? ""}
          onChange={(e) => navigate(e.target.value ? `/admin/merchants/${e.target.value}` : "/admin/merchants")}
          className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="">Select a merchant…</option>
          {orgs?.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </div>

      {orgs === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : !orgId ? (
        <p className="text-slate-500">Pick a merchant to see and act on their orders, invoices and allocations.</p>
      ) : (
        <div className="max-w-3xl space-y-6">
          {error && <p className="text-sm text-red-400">{error}</p>}

          <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-3 font-medium">Offtake orders</h2>
            {orders === null ? <SkeletonRows rows={2} /> : orders.length === 0 ? (
              <p className="mb-3 text-slate-500">None yet.</p>
            ) : (
              <ul className="mb-3 space-y-1 text-slate-300">
                {orders.map((o) => (
                  <li key={o.id}>{o.target_tonnage} mt {o.grade_required ? `· ${o.grade_required}` : ""} · <span className="capitalize">{o.status}</span></li>
                ))}
              </ul>
            )}
            <form onSubmit={raiseOrder} className="flex flex-wrap gap-2">
              <select required value={commodityId} onChange={(e) => setCommodityId(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                <option value="" disabled>Commodity</option>
                {commodities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input required type="number" min="0" step="0.01" placeholder="Target tonnage" value={targetTonnage}
                onChange={(e) => setTargetTonnage(e.target.value)}
                className="w-40 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
              <input placeholder="Grade (optional)" value={gradeRequired} onChange={(e) => setGradeRequired(e.target.value)}
                className="w-40 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
              <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
                {busy ? "Raising…" : "Raise order"}
              </button>
            </form>
          </section>

          <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-3 font-medium">Invoices</h2>
            {invoices === null ? <SkeletonRows rows={2} /> : invoices.length === 0 ? (
              <p className="mb-3 text-slate-500">None yet.</p>
            ) : (
              <ul className="mb-3 space-y-1 text-slate-300">
                {invoices.map((inv) => (
                  <li key={inv.id}>
                    ₦{inv.amount_ngn.toLocaleString()} · {inv.supplier_id === orgId ? "as supplier" : "as buyer"} · <span className="capitalize">{inv.status.replace(/_/g, " ")}</span>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={raiseInvoice} className="flex flex-wrap gap-2">
              <select required value={buyerOrgId} onChange={(e) => setBuyerOrgId(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                <option value="" disabled>Buyer organisation</option>
                {otherOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <input required type="number" min="0" step="0.01" placeholder="Amount (₦)" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-40 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
              <input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
              <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
                {busy ? "Issuing…" : "Issue invoice"}
              </button>
            </form>
          </section>

          <section className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-3 font-medium">Allocations</h2>
            {allocations === null ? <SkeletonRows rows={2} /> : allocations.length === 0 ? (
              <p className="mb-3 text-slate-500">None yet.</p>
            ) : (
              <ul className="mb-3 space-y-1 text-slate-300">
                {allocations.map((a) => (
                  <li key={a.id}>{a.tonnage} mt allocated {new Date(a.allocated_at).toLocaleDateString("en-GB")}</li>
                ))}
              </ul>
            )}

            {orders && orders.filter((o) => o.status === "open").length === 0 ? (
              <p className="text-xs text-slate-500">No open offtake orders to allocate against.</p>
            ) : (
              <>
                <select value={allocatingOrderId} onChange={(e) => pickOrderToAllocate(e.target.value)}
                  className="mb-3 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                  <option value="" disabled>Select an open order to allocate against…</option>
                  {orders?.filter((o) => o.status === "open").map((o) => (
                    <option key={o.id} value={o.id}>{o.target_tonnage} mt — order {o.id.slice(0, 8)}</option>
                  ))}
                </select>

                {allocatingOrderId && (
                  available === null ? (
                    <SkeletonRows rows={2} />
                  ) : available.length === 0 ? (
                    <p className="text-xs text-slate-500">No unallocated signed receipts for this commodity yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {available.map((r) => (
                        <li key={r.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 p-2 text-xs">
                          <span>{r.receipt_number} · {r.net_weight_kg} kg · grade {r.grade} · {r.moisture_pct}% moisture</span>
                          <button onClick={() => allocate(r)} disabled={busyReceiptId === r.id}
                            className="rounded bg-amber-500 px-2 py-1 font-medium text-slate-950 disabled:opacity-60">
                            {busyReceiptId === r.id ? "Allocating…" : "Allocate"}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
