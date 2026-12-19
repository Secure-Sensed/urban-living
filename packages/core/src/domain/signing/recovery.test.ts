import { describe, expect, it } from "vitest";
import { generateSigningKeyPair, signPayload, verifySignature } from "./sign.js";
import { exportRecoveryBlob, importRecoveryBlob } from "./recovery.js";

describe("recovery blob", () => {
  it("recovers a private key that still produces verifiable signatures", async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const blob = await exportRecoveryBlob(privateKey, "correct horse battery staple");
    const recovered = await importRecoveryBlob(blob, "correct horse battery staple");

    const payload = { a: 1 };
    const signed = await signPayload(recovered, payload);
    expect(await verifySignature(publicKey, payload, signed.signatureBase64)).toBe(true);
  });

  it("rejects the wrong passphrase", async () => {
    const { privateKey } = await generateSigningKeyPair();
    const blob = await exportRecoveryBlob(privateKey, "correct horse battery staple");
    await expect(importRecoveryBlob(blob, "wrong passphrase")).rejects.toThrow();
  });

  it("produces a different ciphertext each time (random salt/iv) even for the same key+passphrase", async () => {
    const { privateKey } = await generateSigningKeyPair();
    const blobA = await exportRecoveryBlob(privateKey, "same passphrase");
    const blobB = await exportRecoveryBlob(privateKey, "same passphrase");
    expect(blobA).not.toBe(blobB);
  });
});
