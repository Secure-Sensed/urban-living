import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";

interface BankAccountRow {
  id: string;
  account_number: string;
  bank_code: string;
  bank_name: string | null;
  account_name: string | null;
}

/**
 * Where a real advance payout is sent (Paystack, test mode). Farmer-scoped
 * (profile_id) -- the merchant/financier equivalent is apps/web's
 * BankDetails.tsx (organisation-scoped instead). Without a row here, the
 * advance still happens internally (pool debited, wallet credited, ledger
 * written -- see disburse-escrow's own note) but no real transfer is
 * attempted; provider_status shows 'awaiting_bank_details' instead.
 */
export default function BankDetails({ farmerId }: { farmerId: string }) {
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
      .eq("profile_id", farmerId)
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
  }, [farmerId]);

  async function save() {
    setBusy(true);
    setStatus(null);
    const payload = {
      profile_id: farmerId,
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
    <main className="page">
      <div className="top-nav">
        <h1>Payout bank account</h1>
        <Link to="/" className="btn-link">← Back</Link>
      </div>

      <p className="muted" style={{ marginBottom: 20 }}>
        This is where a real Paystack (test mode) transfer is sent when your e-WR advance pays out. Test mode — no real
        money moves, but the transfer attempt itself is real.
      </p>

      <div className="field">
        <label htmlFor="account_number">Account number</label>
        <input id="account_number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="bank_code">Bank code</label>
        <input id="bank_code" value={bankCode} onChange={(e) => setBankCode(e.target.value)} placeholder="e.g. 058 for GTBank" />
      </div>
      <div className="field">
        <label htmlFor="bank_name">Bank name (optional)</label>
        <input id="bank_name" value={bankName} onChange={(e) => setBankName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="account_name">Account name</label>
        <input id="account_name" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
      </div>

      <button className="btn" onClick={save} disabled={busy || !accountNumber || !bankCode}>
        {existing ? "Update" : "Save"}
      </button>
      {status && <p className="muted" style={{ marginTop: 12 }}>{status}</p>}
    </main>
  );
}
