// Paystack webhook verification: every delivery carries an
// `x-paystack-signature` header, a hex-encoded HMAC-SHA512 of the *raw*
// request body, keyed with the account's secret key (paystack.com/docs
// /payments/webhooks -- confirmed via docs + corroborating third-party
// engineering writeups during Phase "Paystack integration", not guessed).
// SHA-512, not the SHA-256 most providers use -- easy to get wrong.
//
// Pure and Web-Crypto-based (not Node's `crypto`) so this runs unchanged in
// the Deno Edge Function runtime and is unit-testable without any Deno-only
// APIs from the vitest suite in packages/core.

async function hmacSha512Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Verifies a Paystack webhook's signature against the raw request body.
 * `rawBody` MUST be the exact bytes/string Paystack sent, not a
 * re-serialized `JSON.stringify(parsed)` -- key ordering/whitespace
 * differences would break the hash.
 */
export async function verifyPaystackWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secretKey: string,
): Promise<boolean> {
  if (!signatureHeader) return false;
  const expected = await hmacSha512Hex(secretKey, rawBody);
  // Constant-time-ish comparison: lengths differ -> false fast, otherwise
  // compare every character rather than short-circuiting on first mismatch.
  if (expected.length !== signatureHeader.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= expected.charCodeAt(i) ^ signatureHeader.charCodeAt(i);
  }
  return mismatch === 0;
}
