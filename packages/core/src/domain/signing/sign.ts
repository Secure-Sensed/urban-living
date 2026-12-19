import { canonicalize } from "./canonicalize.js";
import { base64ToBuffer, bufferToBase64, sha256Hex } from "./encoding.js";

const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;

export interface OperatorKeyPair {
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeySpkiBase64: string;
}

export interface SignedPayload {
  signatureBase64: string;
  payloadHash: string;
  canonical: string;
}

/**
 * Generates an operator's signing keypair. Extractable is deliberate (not
 * the more "secure" non-extractable default) -- it's what makes the
 * recovery-blob export in recovery.ts possible. Private key is meant to
 * live only in the browser (IndexedDB); this module never persists
 * anything itself.
 */
export async function generateSigningKeyPair(): Promise<OperatorKeyPair> {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(ALGO, true, ["sign", "verify"]);
  return { publicKey, privateKey, publicKeySpkiBase64: await exportPublicKeySpkiBase64(publicKey) };
}

export async function exportPublicKeySpkiBase64(key: CryptoKey): Promise<string> {
  return bufferToBase64(await crypto.subtle.exportKey("spki", key));
}

export async function importPublicKeySpkiBase64(base64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("spki", base64ToBuffer(base64), ALGO, true, ["verify"]);
}

/** Signs the canonical JSON of `payload`. Returns the signature, the payload's own hash, and the canonical string that was actually signed (useful for debugging/verification UIs). */
export async function signPayload(privateKey: CryptoKey, payload: unknown): Promise<SignedPayload> {
  const canonical = canonicalize(payload);
  const payloadHash = await sha256Hex(canonical);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(canonical));
  return { signatureBase64: bufferToBase64(signature), payloadHash, canonical };
}

/** Recomputes canonical JSON from `payload` and verifies `signatureBase64` against it -- works fully offline once `publicKey` is available (e.g. cached from the operator's profile). */
export async function verifySignature(publicKey: CryptoKey, payload: unknown, signatureBase64: string): Promise<boolean> {
  const canonical = canonicalize(payload);
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    base64ToBuffer(signatureBase64),
    new TextEncoder().encode(canonical),
  );
}
