import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { appendLedgerEntry, type DepositStatus, type IntakeRecord, type WarehouseReceipt } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../../lib/useAuth.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

interface DepositDetailRow {
  id: string;
  status: DepositStatus;
  estimated_qty: number;
  unit: string;
  harvest_date: string | null;
  commodities: { name: string } | null;
  farmer: { full_name: string | null; phone: string | null } | null;
}

const GRADES = ["Grade A", "Grade B", "Grade C"];

// Read-only except for grading, which is safe: RLS's intake_records
// insert/update policies check the CALLER's own assigned warehouse, not
// who originally graded the row (see 0004_rls_policies.sql), so a real
// operator at this warehouse can still sign afterward even though admin's
// own id ends up as operator_id on the graded row. Deliberately does NOT
// add the sign-and-issue step -- see Operations.tsx's top comment for why
// that one can't be safely delegated to admin.
export default function AdminDepositView() {
  const { id } = useParams<{ id: string }>();
  const { userId } = useAuth();
  const [deposit, setDeposit] = useState<DepositDetailRow | null>(null);
  const [intake, setIntake] = useState<IntakeRecord | null>(null);
  const [receipt, setReceipt] = useState<WarehouseReceipt | null>(null);
  const [disbursement, setDisbursement] = useState<{ amount_ngn: number } | null>(null);

  const [weight, setWeight] = useState("");
  const [moisture, setMoisture] = useState("");
  const [grade, setGrade] = useState(GRADES[0]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!id) return;
    const { data } = await supabase
      .from("deposits")
      .select("id, status, estimated_qty, unit, harvest_date, commodities:commodity_id(name), farmer:profiles!deposits_farmer_id_fkey(full_name, phone)")
      .eq("id", id)
      .single();
    setDeposit(data as unknown as DepositDetailRow);

    const { data: intakeRow } = await supabase.from("intake_records").select("*").eq("deposit_id", id).maybeSingle();
    setIntake(intakeRow as IntakeRecord | null);

    const { data: receiptRow } = await supabase.from("warehouse_receipts").select("*").eq("deposit_id", id).maybeSingle();
    setReceipt(receiptRow as WarehouseReceipt | null);

    const { data: walletRow } = await supabase
      .from("wallet_transactions")
      .select("amount_ngn")
      .eq("deposit_id", id)
      .eq("product_type", "ewr_advance")
      .eq("type", "advance")
      .eq("status", "completed")
      .maybeSingle();
    setDisbursement(walletRow as { amount_ngn: number } | null);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function submitGrading(e: React.FormEvent) {
    e.preventDefault();
    if (!deposit || !id || !userId) return;
    setBusy(true);
    setError(null);
    try {
      const { data: intakeRow, error: intakeError } = await supabase
        .from("intake_records")
        .insert({
          deposit_id: id,
          operator_id: userId,
          actual_weight_kg: Number(weight),
          moisture_pct: Number(moisture),
          grade,
          notes: notes || null,
        })
        .select("id")
        .single();
      if (intakeError) throw intakeError;

      const { error: statusError } = await supabase.from("deposits").update({ status: "graded" }).eq("id", id);
      if (statusError) throw statusError;

      await appendLedgerEntry(supabase, {
        actorId: userId,
        action: "deposit.graded",
        entity: "intake_records",
        entityId: intakeRow!.id,
        payload: { actual_weight_kg: Number(weight), moisture_pct: Number(moisture), grade, recorded_by_admin: true },
      });

      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <Link to="/admin/operations" className="mb-4 inline-block text-sm text-amber-400 hover:underline">
        ← Back to operations
      </Link>

      {deposit === null ? (
        <SkeletonRows rows={4} className="max-w-2xl" />
      ) : (
        <div className="max-w-2xl space-y-6">
          <div>
            <h1 className="text-xl font-semibold">
              {deposit.commodities?.name ?? "—"} · {deposit.estimated_qty} {deposit.unit}
            </h1>
            <p className="text-slate-400">
              Farmer: {deposit.farmer?.full_name ?? "—"} ({deposit.farmer?.phone ?? "no phone"})
            </p>
            <p className="text-slate-400 capitalize">Status: {deposit.status.replace(/_/g, " ")}</p>
          </div>

          <div className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-2 font-medium">Intake / grading</h2>
            {intake ? (
              <ul className="space-y-1 text-slate-300">
                <li>Actual weight: {intake.actual_weight_kg} kg</li>
                <li>Moisture: {intake.moisture_pct}%</li>
                <li>Grade: {intake.grade}</li>
                {intake.notes && <li>Notes: {intake.notes}</li>}
                <li>Signed: {intake.signature ? "yes" : "not yet — needs a real operator with a signing key at this warehouse"}</li>
              </ul>
            ) : deposit.status !== "arrived" ? (
              <p className="text-slate-500">
                Not yet graded — deposit must be "arrived" at the warehouse before grading (currently: {deposit.status.replace(/_/g, " ")}).
              </p>
            ) : (
              <form onSubmit={submitGrading} className="space-y-3">
                <p className="text-slate-500">Not yet graded.</p>
                <input required type="number" min="0" step="0.01" placeholder="Actual weight (kg)" value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                <input required type="number" min="0" step="0.1" placeholder="Moisture %" value={moisture}
                  onChange={(e) => setMoisture(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                <select value={grade} onChange={(e) => setGrade(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                  {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <input placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
                {error && <p className="text-sm text-red-400">{error}</p>}
                <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
                  {busy ? "Recording…" : "Record grading"}
                </button>
              </form>
            )}
          </div>

          <div className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-2 font-medium">Warehouse receipt</h2>
            {receipt ? (
              <ul className="space-y-1 text-slate-300">
                <li>Receipt #: {receipt.receipt_number}</li>
                <li>Net weight: {receipt.net_weight_kg} kg</li>
                <li>Status: {receipt.status}</li>
              </ul>
            ) : (
              <p className="text-slate-500">No e-WR issued yet.</p>
            )}
          </div>

          <div className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
            <h2 className="mb-2 font-medium">Disbursement</h2>
            {disbursement ? (
              <p className="text-slate-300">₦{disbursement.amount_ngn.toLocaleString()} advanced</p>
            ) : (
              <p className="text-slate-500">No completed advance yet.</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
