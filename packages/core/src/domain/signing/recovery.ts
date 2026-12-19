import { base64ToBuffer, bufferToBase64 } from "./encoding.js";

const PBKDF2_ITERATIONS = 100_000;

interface RecoveryBlobV1 {
  v: 1;
  alg: "ECDSA-P256";
  kdf: "PBKDF2-SHA256-100000";
  salt: string;
  iv: string;
  ciphertext: string;
}

/**
 * Exports an operator's private key as a passphrase-encrypted recovery
 * blob (JWK -> AES-GCM under a PBKDF2-derived key). This is what the
 * "download recovery blob" action in apps/web hands to `URL.createObjectURL`
 * for download -- this module only produces the string, it doesn't touch
 * the DOM or IndexedDB.
 */
export async function exportRecoveryBlob(privateKey: CryptoKey, passphrase: string): Promise<string> {
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(passphrase, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, new TextEncoder().encode(JSON.stringify(jwk)));

  const blob: RecoveryBlobV1 = {
    v: 1,
    alg: "ECDSA-P256",
    kdf: "PBKDF2-SHA256-100000",
    salt: bufferToBase64(salt.buffer),
    iv: bufferToBase64(iv.buffer),
    ciphertext: bufferToBase64(ciphertext),
  };
  return JSON.stringify(blob);
}

/** Re-imports a private key from a recovery blob + the passphrase it was encrypted under. Throws if the passphrase is wrong (AES-GCM auth tag fails to verify). */
export async function importRecoveryBlob(blobJson: string, passphrase: string): Promise<CryptoKey> {
  const blob = JSON.parse(blobJson) as RecoveryBlobV1;
  if (blob.v !== 1 || blob.alg !== "ECDSA-P256") throw new Error("Unrecognised recovery blob format");

  const salt = new Uint8Array(base64ToBuffer(blob.salt));
  const iv = new Uint8Array(base64ToBuffer(blob.iv));
  const aesKey = await deriveAesKey(passphrase, salt);

  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, base64ToBuffer(blob.ciphertext));
  } catch {
    throw new Error("Wrong passphrase, or the recovery blob is corrupted.");
  }

  const jwk = JSON.parse(new TextDecoder().decode(plaintext));
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
