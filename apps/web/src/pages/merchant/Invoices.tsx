import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { appendLedgerEntry, type Invoice, type OfftakeOrder } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";

interface OrgOption {
  id: string;
  name: string;
}

// The spec's actor model has the merchant/factory both raising invoices *and*
// requesting financing against them -- i.e. the merchant is the supply-side
// party here (invoices.supplier_id = their own org), invoicing a downstream
// buyer for produce they've received via allocation, then optionally
// pledging that invoice for early payment. Documented choice: buyer is any
// other organisation the merchant selects, since the spec doesn't name a
// distinct "buyer" actor beyond "financial institutions and factories".
export default function Invoices({ userId, organisationId }: { userId: string; organisationId: string }) {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [orders, setOrders] = useState<OfftakeOrder[]>([]);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [buyerOrgId, setBuyerOrgId] = useState("");
  const [offtakeOrderId, setOfftakeOrderId] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [financingAmounts, setFinancingAmounts] = useState<Record<string, string>>({});

  async function load() {
    const { data } = await supabase.from("invoices").select("*").order("created_at", { ascending: false });
    setInvoices((data as Invoice[]) ?? []);
  }

  useEffect(() => {
    load();
    supabase.from("offtake_orders").select("*").eq("organisation_id", organisationId).then(({ data }) => setOrders((data as OfftakeOrder[]) ?? []));
    supabase.from("organisations").select("id, name").neq("id", organisationId).then(({ data }) => setOrgs((data as OrgOption[]) ?? []));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function raiseInvoice(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data: invoice, error: insertError } = await supabase
      .from("invoices")
      .insert({
        supplier_id: organisationId,
        buyer_organisation_id: buyerOrgId,
        offtake_order_id: offtakeOrderId || null,
        amount_ngn: Number(amount),
        due_date: dueDate,
        status: "issued",
      })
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
        payload: { buyer_organisation_id: buyerOrgId, amount_ngn: Number(amount) },
      });
      setAmount("");
      setDueDate("");
      await load();
    }
    setBusy(false);
  }

  async function requestFinancing(invoice: Invoice) {
    setBusy(true);
    setError(null);
    const requestedAmount = Number(financingAmounts[invoice.id] ?? invoice.amount_ngn);
    const { data: request, error: insertError } = await supabase
      .from("financing_requests")
      .insert({ invoice_id: invoice.id, requested_by: organisationId, requested_amount: requestedAmount })
      .select("id")
      .single();
    if (insertError) {
      setError(insertError.message);
    } else {
      await supabase.from("invoices").update({ status: "financing_requested" }).eq("id", invoice.id);
      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "financing_request.raised",
        entity: "financing_requests",
        entityId: request!.id,
        payload: { invoice_id: invoice.id, requested_amount: requestedAmount },
      });
      await load();
    }
    setBusy(false);
  }

  async function settle(invoice: Invoice) {
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("settle_invoice", { p_invoice_id: invoice.id });
    if (rpcError) setError(rpcError.message);
    else await load();
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <Link to="/merchant/orders" className="hover:text-slate-200">Offtake orders</Link>
        <Link to="/merchant/allocations" className="hover:text-slate-200">Allocations</Link>
        <Link to="/merchant/invoices" className="text-slate-200">Invoices</Link>
        <Link to="/merchant/forecast" className="hover:text-slate-200">Supply forecast</Link>
        <Link to="/merchant/bank" className="hover:text-slate-200">Bank details</Link>
        <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">Sign out</button>
      </nav>

      <h1 className="mb-6 text-xl font-semibold">Invoices</h1>

      <form onSubmit={raiseInvoice} className="mb-8 max-w-md space-y-3 rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="font-medium">Raise an invoice</h2>
        <select required value={buyerOrgId} onChange={(e) => setBuyerOrgId(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
          <option value="" disabled>Buyer organisation</option>
          {orgs.map((o) => (<option key={o.id} value={o.id}>{o.name}</option>))}
        </select>
        <select value={offtakeOrderId} onChange={(e) => setOfftakeOrderId(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
          <option value="">Not linked to an offtake order</option>
          {orders.map((o) => (<option key={o.id} value={o.id}>{o.target_tonnage} mt — {o.id.slice(0, 8)}</option>))}
        </select>
        <input required type="number" min="0" step="0.01" placeholder="Amount (₦)" value={amount}
          onChange={(e) => setAmount(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input required type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
          {busy ? "Raising…" : "Raise invoice"}
        </button>
      </form>

      {invoices === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : invoices.length === 0 ? (
        <p className="text-slate-500">No invoices yet.</p>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => (
            <div key={inv.id} className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span>₦{inv.amount_ngn.toLocaleString("en-NG")} · due {new Date(inv.due_date).toLocaleDateString("en-NG")}</span>
                <span className="capitalize text-slate-400">{inv.status}</span>
              </div>
              {inv.supplier_id === organisationId && inv.status === "issued" && (
                <div className="mt-3 flex items-center gap-2">
                  <input type="number" placeholder="Requested amount" value={financingAmounts[inv.id] ?? ""}
                    onChange={(e) => setFinancingAmounts((prev) => ({ ...prev, [inv.id]: e.target.value }))}
                    className="w-40 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs" />
                  <button onClick={() => requestFinancing(inv)} disabled={busy}
                    className="rounded bg-slate-700 px-3 py-1 text-xs font-medium disabled:opacity-60">
                    Request financing
                  </button>
                </div>
              )}
              {inv.buyer_organisation_id === organisationId && inv.status !== "settled" && (
                <button onClick={() => settle(inv)} disabled={busy}
                  className="mt-3 rounded bg-emerald-700 px-3 py-1 text-xs font-medium disabled:opacity-60">
                  Mark settled (pay at term)
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
