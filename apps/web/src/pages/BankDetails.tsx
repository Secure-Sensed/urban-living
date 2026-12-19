import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";

interface Props {
  organisationId: string;
  backTo: string;
}

interface BankAccountRow {
  id: string;
  account_number: string;
  bank_code: string;
  bank_name: string | null;
  account_name: string | null;
}

/**
 * Where a payout actually goes. Shared between merchant and financier
 * (both org-scoped via organisation_id) -- the equivalent farmer-facing
 * screen is apps/mobile's BankDetails.tsx (profile-scoped instead).
 * Without a row here, disbursement/settlement still completes internally
 * (see disburse-escrow's own note) but no real transfer is attempted.
 */
export default function BankDetails({ organisationId, backTo }: Props) {
  const [existing, setExisting] = useState<BankAccountRow | null>(null);
  const [accountNumber, setAccountNumber] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("bank_accounts")
      .select("id, account_number, bank_code, bank_name, account_name")
      .eq("organisation_id", organisationId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setExisting(data);
          setAccountNumber(data.account_number);
          setBankCode(data.bank_code);
          setBankName(data.bank_name ?? "");
          setAccountName(data.account_name ?? "");
        }
      });
  }, [organisationId]);

  async function save() {
    setBusy(true);
    setStatus(null);
    const payload = {
      organisation_id: organisationId,
      account_number: accountNumber,
      bank_code: bankCode,
      bank_name: bankName || null,
      account_name: accountName || null,
    };
    const { error } = existing
      ? await supabase.from("bank_accounts").update(payload).eq("id", existing.id)
      : await supabase.from("bank_accounts").insert(payload);
    setBusy(false);
    setStatus(error ? error.message : "Saved.");
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <nav className="mb-6 flex gap-4 text-sm text-slate-400">
        <a href={backTo} className="hover:text-slate-200">← Back</a>
      </nav>

      <h1 className="mb-2 text-xl font-semibold">Payout bank account</h1>
      <p className="mb-6 max-w-md text-sm text-slate-400">
        This is where a real Paystack (test mode) transfer is sent when a disbursement or settlement pays out to your
        organisation. Test mode -- no real money moves, but the transfer attempt itself is real.
      </p>

      <div className="max-w-md space-y-3">
        <div>
          <label className="block text-sm text-slate-400">Account number</label>
          <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm text-slate-400">Bank code</label>
          <input value={bankCode} onChange={(e) => setBankCode(e.target.value)} placeholder="e.g. 058 for GTBank"
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm text-slate-400">Bank name (optional, for display only)</label>
          <input value={bankName} onChange={(e) => setBankName(e.target.value)}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm text-slate-400">Account name</label>
          <input value={accountName} onChange={(e) => setAccountName(e.target.value)}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        </div>
        <button onClick={save} disabled={busy || !accountNumber || !bankCode}
          className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
          {existing ? "Update" : "Save"}
        </button>
        {status && <p className="text-sm text-slate-400">{status}</p>}
      </div>
    </main>
  );
}
