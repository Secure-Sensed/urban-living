import { useState } from "react";
import { exportRecoveryBlob, generateSigningKeyPair, importRecoveryBlob } from "@urban-living/core";
import { storePrivateKey } from "../../lib/keyStorage.js";
import { derivePublicKeySpkiFromPrivate } from "../../lib/signing.js";
import { supabase } from "../../lib/supabase.js";

interface Props {
  operatorId: string;
  /** Null if this operator has never enrolled a signing key on any device. */
  registeredPublicKey: string | null;
  onEnrolled: () => void;
}

/**
 * Shown the first time an operator tries to sign something and this
 * browser has no local private key. Two paths:
 *  - No key registered yet anywhere -> generate a fresh keypair, write the
 *    public half to profiles.signing_public_key (trust-on-first-use, per
 *    the plan's §3 -- a stated simplification, not a silent gap).
 *  - A key IS already registered (enrolled on a different device) -> this
 *    browser needs the recovery blob to recover the matching private key,
 *    rather than silently generating a new one that wouldn't match the
 *    identity already on file.
 */
export default function KeyEnrollment({ operatorId, registeredPublicKey, onEnrolled }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryFile, setRecoveryFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [newPassphrase, setNewPassphrase] = useState("");

  async function generateNew() {
    if (newPassphrase.length < 8) {
      setError("Choose a recovery passphrase of at least 8 characters -- you'll need it if you ever sign in on a new device.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { privateKey, publicKeySpkiBase64 } = await generateSigningKeyPair();
      await storePrivateKey(operatorId, privateKey);
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ signing_public_key: publicKeySpkiBase64 })
        .eq("id", operatorId);
      if (updateError) throw updateError;

      const blob = await exportRecoveryBlob(privateKey, newPassphrase);
      const url = URL.createObjectURL(new Blob([blob], { type: "application/json" }));
      setDownloadUrl(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function recoverFromBlob() {
    if (!recoveryFile || !passphrase) return;
    setBusy(true);
    setError(null);
    try {
      const blobText = await recoveryFile.text();
      const privateKey = await importRecoveryBlob(blobText, passphrase);

      if (registeredPublicKey) {
        const derived = await derivePublicKeySpkiFromPrivate(privateKey);
        if (derived !== registeredPublicKey) {
          throw new Error("This recovery blob's key doesn't match the signing key already registered on this account.");
        }
      }

      await storePrivateKey(operatorId, privateKey);
      onEnrolled();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (downloadUrl) {
    return (
      <div className="mt-6 max-w-md space-y-3 rounded border border-emerald-800 bg-emerald-950/40 p-6 text-sm">
        <h2 className="font-medium text-emerald-300">Signing key created</h2>
        <p className="text-slate-300">
          Download your recovery blob now and keep it somewhere safe -- it's the only way to sign again from a different
          device or browser. It's encrypted with the passphrase you just chose; anyone who gets the file still needs that
          passphrase to use it.
        </p>
        <a
          href={downloadUrl}
          download={`urban-living-signing-recovery-${operatorId.slice(0, 8)}.json`}
          className="inline-block rounded bg-amber-500 px-4 py-2 font-medium text-slate-950"
        >
          Download recovery blob
        </a>
        <button onClick={onEnrolled} className="block text-slate-400 hover:text-slate-200">
          Continue →
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6 max-w-md space-y-6 rounded border border-amber-800 bg-amber-950/20 p-6 text-sm">
      <h2 className="font-medium text-amber-300">Set up your signing key</h2>
      <p className="text-slate-300">
        Signing an e-WR proves you personally verified this shipment. Your key lives only in this browser -- Sulezeen
        never sees your private key.
      </p>

      {error && <p className="rounded border border-red-800 bg-red-950 px-3 py-2 text-red-300">{error}</p>}

      {!registeredPublicKey && (
        <div className="space-y-2 border-t border-amber-900 pt-4">
          <label className="text-slate-400">Choose a recovery passphrase</label>
          <input
            type="password"
            value={newPassphrase}
            onChange={(e) => setNewPassphrase(e.target.value)}
            className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            placeholder="At least 8 characters"
          />
          <button onClick={generateNew} disabled={busy} className="rounded bg-amber-500 px-4 py-2 font-medium text-slate-950 disabled:opacity-60">
            Generate signing key
          </button>
        </div>
      )}

      <div className="space-y-2 border-t border-amber-900 pt-4">
        <p className="text-slate-400">
          {registeredPublicKey ? "This account already has a signing key registered — recover it here:" : "Already have a recovery blob from another device?"}
        </p>
        <input type="file" accept="application/json" onChange={(e) => setRecoveryFile(e.target.files?.[0] ?? null)} className="text-sm" />
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="Recovery passphrase"
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
        />
        <button
          onClick={recoverFromBlob}
          disabled={busy || !recoveryFile || !passphrase}
          className="rounded border border-slate-600 px-4 py-2 text-slate-200 disabled:opacity-60"
        >
          Recover key
        </button>
      </div>
    </div>
  );
}
