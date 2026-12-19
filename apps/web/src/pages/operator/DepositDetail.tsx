import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { appendLedgerEntry, sha256Hex, signPayload, type DepositStatus, type IntakeRecord, type WarehouseReceipt } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";
import { getStoredPrivateKey } from "../../lib/keyStorage.js";
import KeyEnrollment from "./KeyEnrollment.js";

interface DepositDetailRow {
  id: string;
  status: DepositStatus;
  estimated_qty: number;
  unit: string;
  harvest_date: string | null;
  commodity_id: string;
  matched_warehouse_id: string;
  commodities: { name: string } | null;
  farmer: { full_name: string | null; phone: string | null } | null;
}

const GRADES = ["Grade A", "Grade B", "Grade C"];

export default function DepositDetail({ operatorId }: { operatorId: string }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [deposit, setDeposit] = useState<DepositDetailRow | null>(null);
  const [intake, setIntake] = useState<IntakeRecord | null>(null);
  const [receipt, setReceipt] = useState<WarehouseReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [weight, setWeight] = useState("");
  const [moisture, setMoisture] = useState("");
  const [grade, setGrade] = useState(GRADES[0]);
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<FileList | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showReject, setShowReject] = useState(false);
  const [registeredPublicKey, setRegisteredPublicKey] = useState<string | null>(null);
  const [needsEnrollment, setNeedsEnrollment] = useState(false);
  const [disbursement, setDisbursement] = useState<{ amount_ngn: number } | null>(null);
  const [disbursementError, setDisbursementError] = useState<string | null>(null);

  async function load() {
    if (!id) return;
    const { data } = await supabase
      .from("deposits")
      .select("id, status, estimated_qty, unit, harvest_date, commodity_id, matched_warehouse_id, commodities:commodity_id(name), farmer:profiles!deposits_farmer_id_fkey(full_name, phone)")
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

    const { data: opProfile } = await supabase.from("profiles").select("signing_public_key").eq("id", operatorId).single();
    setRegisteredPublicKey((opProfile?.signing_public_key as string | null) ?? null);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function confirmArrival() {
    if (!deposit) return;
    setBusy(true);
    setError(null);
    try {
      if (deposit.status === "matched") {
        const { error: e1 } = await supabase.from("deposits").update({ status: "in_transit" }).eq("id", deposit.id);
        if (e1) throw e1;
      }
      const { error: e2 } = await supabase.from("deposits").update({ status: "arrived" }).eq("id", deposit.id);
      if (e2) throw e2;

      await appendLedgerEntry(supabase, {
        actorId: operatorId,
        action: "deposit.arrived",
        entity: "deposits",
        entityId: deposit.id,
        payload: { warehouse_id: deposit.matched_warehouse_id },
      });

      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitIntake(e: React.FormEvent) {
    e.preventDefault();
    if (!deposit) return;
    setBusy(true);
    setError(null);
    try {
      const photoUrls: string[] = [];
      if (photos) {
        for (const file of Array.from(photos)) {
          const path = `${deposit.id}/${Date.now()}-${file.name}`;
          const { error: uploadError } = await supabase.storage.from("intake-photos").upload(path, file);
          if (uploadError) throw uploadError;
          photoUrls.push(path);
        }
      }

      const { data: intakeRow, error: intakeError } = await supabase
        .from("intake_records")
        .insert({
          deposit_id: deposit.id,
          operator_id: operatorId,
          actual_weight_kg: Number(weight),
          moisture_pct: Number(moisture),
          grade,
          notes: notes || null,
          photos: photoUrls,
        })
        .select("id")
        .single();
      if (intakeError) throw intakeError;

      const { error: statusError } = await supabase.from("deposits").update({ status: "graded" }).eq("id", deposit.id);
      if (statusError) throw statusError;

      await appendLedgerEntry(supabase, {
        actorId: operatorId,
        action: "deposit.graded",
        entity: "intake_records",
        entityId: intakeRow!.id,
        payload: { actual_weight_kg: Number(weight), moisture_pct: Number(moisture), grade },
      });

      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signAndIssue() {
    if (!deposit || !intake) return;
    setError(null);

    const privateKey = await getStoredPrivateKey(operatorId);
    if (!privateKey) {
      setNeedsEnrollment(true);
      return;
    }

    setBusy(true);
    try {
      // Canonical intake payload per the plan's §3 signing design -- the
      // exact fields a receipt verifier recomputes and re-signs-checks
      // against later.
      const signingPayload = {
        deposit_id: deposit.id,
        actual_weight_kg: intake.actual_weight_kg,
        moisture_pct: intake.moisture_pct,
        grade: intake.grade,
        warehouse_id: deposit.matched_warehouse_id,
        operator_id: operatorId,
        inspected_at: intake.inspected_at,
      };
      const signed = await signPayload(privateKey, signingPayload);
      const keyId = (await sha256Hex(registeredPublicKey ?? "")).slice(0, 16);

      const { error: signError } = await supabase
        .from("intake_records")
        .update({ signature: signed.signatureBase64, signing_key_id: keyId, payload_hash: signed.payloadHash })
        .eq("id", intake.id);
      if (signError) throw signError;

      await appendLedgerEntry(supabase, {
        actorId: operatorId,
        action: "intake.signed",
        entity: "intake_records",
        entityId: intake.id,
        payload: { payload_hash: signed.payloadHash, signing_key_id: keyId },
      });

      const { error: e1 } = await supabase.from("deposits").update({ status: "signed" }).eq("id", deposit.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("deposits").update({ status: "receipt_issued" }).eq("id", deposit.id);
      if (e2) throw e2;

      const { data: farmerData } = await supabase.from("deposits").select("farmer_id").eq("id", deposit.id).single();

      const receiptNumber = `EWR-${new Date().getFullYear()}-${deposit.id.slice(0, 8).toUpperCase()}`;
      const qrPayload = JSON.stringify({
        receipt_number: receiptNumber,
        deposit_id: deposit.id,
        payload_hash: signed.payloadHash,
        signature: signed.signatureBase64,
        signing_key_id: keyId,
        public_key: registeredPublicKey,
      });

      const { data: receiptRow, error: receiptError } = await supabase
        .from("warehouse_receipts")
        .insert({
          receipt_number: receiptNumber,
          deposit_id: deposit.id,
          farmer_id: farmerData!.farmer_id,
          warehouse_id: deposit.matched_warehouse_id,
          commodity_id: deposit.commodity_id,
          net_weight_kg: intake.actual_weight_kg,
          grade: intake.grade,
          moisture_pct: intake.moisture_pct,
          issued_at: new Date().toISOString(),
          issued_by: operatorId,
          status: "active",
          verification_hash: signed.payloadHash,
          qr_payload: qrPayload,
        })
        .select("id")
        .single();
      if (receiptError) throw receiptError;

      await appendLedgerEntry(supabase, {
        actorId: operatorId,
        action: "ewr.issued",
        entity: "warehouse_receipts",
        entityId: receiptRow!.id,
        payload: { receipt_number: receiptNumber, deposit_id: deposit.id, net_weight_kg: intake.actual_weight_kg, grade: intake.grade },
      });

      // Retroactively wires up the Phase 3 trigger point: a signed e-WR now
      // actually triggers the farmer advance, via the shared disbursement
      // engine (packages/core/domain/escrow + supabase/functions/disburse-escrow).
      // A disbursement failure (e.g. no funded pool yet) doesn't roll back
      // the e-WR -- the receipt is real regardless; the advance can be
      // retried once a pool exists, idempotently, since disburse_escrow()
      // is safe to call again for the same deposit.
      const { error: disburseError } = await supabase.functions.invoke("disburse-escrow", {
        body: { product_type: "ewr_advance", entity_id: deposit.id },
      });
      if (disburseError) setDisbursementError(disburseError.message);

      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    if (!deposit || !rejectReason.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { error: e1 } = await supabase
        .from("deposits")
        .update({ status: "rejected" })
        .eq("id", deposit.id);
      if (e1) throw e1;
      // Rejection reason isn't a deposits column -- recorded as an intake
      // note so it isn't lost, and now durably on the ledger too (its real
      // home, per the Phase 2 stub note this replaces).
      if (!intake) {
        await supabase.from("intake_records").insert({
          deposit_id: deposit.id,
          operator_id: operatorId,
          actual_weight_kg: 0,
          moisture_pct: 0,
          grade: "n/a",
          notes: `Rejected: ${rejectReason}`,
        });
      }

      await appendLedgerEntry(supabase, {
        actorId: operatorId,
        action: "deposit.rejected",
        entity: "deposits",
        entityId: deposit.id,
        payload: { reason: rejectReason },
      });

      navigate("/operator");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!deposit) {
    return (
      <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
        <SkeletonRows rows={3} className="max-w-2xl" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <button onClick={() => navigate("/operator")} className="mb-4 text-sm text-slate-400 hover:text-slate-200">
        ← Back to queue
      </button>

      <h1 className="text-xl font-semibold">{deposit.commodities?.name ?? "Deposit"}</h1>
      <p className="mt-1 text-slate-400">
        {deposit.farmer?.full_name ?? "Unknown farmer"} · {deposit.estimated_qty} {deposit.unit} estimated · status: {deposit.status}
      </p>

      {error && <p className="mt-4 rounded border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-300">{error}</p>}

      {(deposit.status === "matched" || deposit.status === "in_transit") && (
        <div className="mt-6 flex gap-3">
          <button onClick={confirmArrival} disabled={busy} className="rounded bg-amber-500 px-4 py-2 font-medium text-slate-950 disabled:opacity-60">
            Confirm arrival at warehouse
          </button>
          <button onClick={() => setShowReject((v) => !v)} className="rounded border border-slate-700 px-4 py-2 text-slate-200">
            Reject
          </button>
        </div>
      )}

      {deposit.status === "arrived" && !intake && (
        <form onSubmit={submitIntake} className="mt-6 max-w-md space-y-4 rounded border border-slate-800 bg-slate-900 p-6">
          <h2 className="font-medium">Intake & grading</h2>
          <div className="space-y-1">
            <label className="text-sm text-slate-400">Actual weight (kg)</label>
            <input required type="number" step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2" />
          </div>
          <div className="space-y-1">
            <label className="text-sm text-slate-400">Moisture (%)</label>
            <input required type="number" step="0.01" value={moisture} onChange={(e) => setMoisture(e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2" />
          </div>
          <div className="space-y-1">
            <label className="text-sm text-slate-400">Grade</label>
            <select value={grade} onChange={(e) => setGrade(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2">
              {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-sm text-slate-400">Notes</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2" />
          </div>
          <div className="space-y-1">
            <label className="text-sm text-slate-400">Photos</label>
            <input type="file" accept="image/*" multiple onChange={(e) => setPhotos(e.target.files)}
              className="w-full text-sm" />
          </div>
          <div className="flex gap-3">
            <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 font-medium text-slate-950 disabled:opacity-60">
              Save intake & grade
            </button>
            <button type="button" onClick={() => setShowReject((v) => !v)} className="rounded border border-slate-700 px-4 py-2 text-slate-200">
              Reject
            </button>
          </div>
        </form>
      )}

      {intake && (
        <div className="mt-6 max-w-md space-y-1 rounded border border-slate-800 bg-slate-900 p-6 text-sm">
          <h2 className="mb-2 font-medium">Intake record</h2>
          <p>Weight: {intake.actual_weight_kg} kg</p>
          <p>Moisture: {intake.moisture_pct}%</p>
          <p>Grade: {intake.grade}</p>
          {intake.notes && <p>Notes: {intake.notes}</p>}
          {deposit.status === "graded" && (
            <button onClick={signAndIssue} disabled={busy} className="mt-4 rounded bg-amber-500 px-4 py-2 font-medium text-slate-950 disabled:opacity-60">
              Sign &amp; issue e-WR
            </button>
          )}

          {needsEnrollment && (
            <KeyEnrollment
              operatorId={operatorId}
              registeredPublicKey={registeredPublicKey}
              onEnrolled={() => setNeedsEnrollment(false)}
            />
          )}
        </div>
      )}

      {receipt && (
        <div className="mt-6 max-w-md space-y-1 rounded border border-emerald-800 bg-emerald-950/40 p-6 text-sm">
          <h2 className="mb-2 font-medium text-emerald-300">e-WR issued &amp; signed</h2>
          <p>Receipt no.: {receipt.receipt_number}</p>
          <p>Net weight: {receipt.net_weight_kg} kg</p>
          <p>Grade: {receipt.grade}</p>
          <p className="break-all text-slate-500">Verification hash: {receipt.verification_hash}</p>
          {disbursement && (
            <p className="mt-2 font-medium text-amber-300">
              Farmer advance disbursed: ₦{disbursement.amount_ngn.toLocaleString("en-NG")}
            </p>
          )}
          {!disbursement && disbursementError && (
            <p className="mt-2 text-red-400">Advance not disbursed yet: {disbursementError}</p>
          )}
        </div>
      )}

      {deposit.status === "rejected" && (
        <p className="mt-6 rounded border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-300">This deposit was rejected.</p>
      )}

      {showReject && (
        <div className="mt-4 max-w-md space-y-2 rounded border border-red-900 bg-red-950/30 p-4">
          <label className="text-sm text-slate-300">Reason for rejection</label>
          <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={2}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          <button onClick={reject} disabled={busy || !rejectReason.trim()} className="rounded bg-red-700 px-4 py-2 text-sm font-medium disabled:opacity-60">
            Confirm reject
          </button>
        </div>
      )}
    </main>
  );
}
