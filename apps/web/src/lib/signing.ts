import { exportPublicKeySpkiBase64 } from "@urban-living/core";

/** Derives the SPKI-base64 public key from a private ECDSA key -- used to confirm a recovered/imported key actually matches what's registered on the operator's profile before trusting it for signing. */
export async function derivePublicKeySpkiFromPrivate(privateKey: CryptoKey): Promise<string> {
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  const { d: _d, ...publicJwk } = jwk as JsonWebKey;
  const publicKey = await crypto.subtle.importKey("jwk", publicJwk, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  return exportPublicKeySpkiBase64(publicKey);
}
