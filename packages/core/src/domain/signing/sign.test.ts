import { describe, expect, it } from "vitest";
import { exportPublicKeySpkiBase64, generateSigningKeyPair, importPublicKeySpkiBase64, signPayload, verifySignature } from "./sign.js";

const SAMPLE_INTAKE_PAYLOAD = {
  deposit_id: "d1c1b1a1-0000-0000-0000-000000000001",
  actual_weight_kg: 1024.5,
  moisture_pct: 12.3,
  grade: "Grade A",
  warehouse_id: "w1c1b1a1-0000-0000-0000-000000000002",
  operator_id: "o1c1b1a1-0000-0000-0000-000000000003",
  inspected_at: "2026-08-25T12:00:00.000Z",
};

describe("signing round trip", () => {
  it("signs a payload and verifies it with the matching public key", async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const signed = await signPayload(privateKey, SAMPLE_INTAKE_PAYLOAD);
    const ok = await verifySignature(publicKey, SAMPLE_INTAKE_PAYLOAD, signed.signatureBase64);
    expect(ok).toBe(true);
  });

  it("fails verification if the payload changed after signing", async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const signed = await signPayload(privateKey, SAMPLE_INTAKE_PAYLOAD);
    const tampered = { ...SAMPLE_INTAKE_PAYLOAD, actual_weight_kg: 999 };
    const ok = await verifySignature(publicKey, tampered, signed.signatureBase64);
    expect(ok).toBe(false);
  });

  it("fails verification against a different operator's public key", async () => {
    const a = await generateSigningKeyPair();
    const b = await generateSigningKeyPair();
    const signed = await signPayload(a.privateKey, SAMPLE_INTAKE_PAYLOAD);
    const ok = await verifySignature(b.publicKey, SAMPLE_INTAKE_PAYLOAD, signed.signatureBase64);
    expect(ok).toBe(false);
  });

  it("round-trips the public key through SPKI base64 export/import and still verifies", async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const spki = await exportPublicKeySpkiBase64(publicKey);
    const reimported = await importPublicKeySpkiBase64(spki);
    const signed = await signPayload(privateKey, SAMPLE_INTAKE_PAYLOAD);
    const ok = await verifySignature(reimported, SAMPLE_INTAKE_PAYLOAD, signed.signatureBase64);
    expect(ok).toBe(true);
  });

  it("is order-independent -- signing the same fields in a different object order produces a verifiable signature over the same canonical payload", async () => {
    const { privateKey, publicKey } = await generateSigningKeyPair();
    const reordered = {
      inspected_at: SAMPLE_INTAKE_PAYLOAD.inspected_at,
      grade: SAMPLE_INTAKE_PAYLOAD.grade,
      operator_id: SAMPLE_INTAKE_PAYLOAD.operator_id,
      warehouse_id: SAMPLE_INTAKE_PAYLOAD.warehouse_id,
      moisture_pct: SAMPLE_INTAKE_PAYLOAD.moisture_pct,
      actual_weight_kg: SAMPLE_INTAKE_PAYLOAD.actual_weight_kg,
      deposit_id: SAMPLE_INTAKE_PAYLOAD.deposit_id,
    };
    const signed = await signPayload(privateKey, SAMPLE_INTAKE_PAYLOAD);
    const ok = await verifySignature(publicKey, reordered, signed.signatureBase64);
    expect(ok).toBe(true);
  });
});
