import { describe, expect, it } from "vitest";
import { verifyPaystackWebhookSignature } from "./paystackWebhookSignature.js";

// Known-answer test: HMAC-SHA512("secret", "hello world") computed
// independently (Node crypto.createHmac("sha512","secret").update("hello world").digest("hex"))
// to confirm this Web-Crypto implementation matches Paystack's documented
// algorithm exactly, not just "some HMAC".
const KNOWN_SECRET = "secret";
const KNOWN_BODY = "hello world";
// Computed independently via Node: crypto.createHmac("sha512","secret").update("hello world").digest("hex")
const KNOWN_SIGNATURE =
  "6d32239b01dd1750557211629313d95e4f4fcb8ee517e443990ac1afc7562b" +
  "fd74ffa6118387efd9e168ff86d1da5cef4a55edc63cc4ba289c4c3a8b4f7bdfc2";

describe("verifyPaystackWebhookSignature", () => {
  it("accepts a correctly-signed body", async () => {
    const ok = await verifyPaystackWebhookSignature(KNOWN_BODY, KNOWN_SIGNATURE, KNOWN_SECRET);
    expect(ok).toBe(true);
  });

  it("rejects a tampered body", async () => {
    const ok = await verifyPaystackWebhookSignature("hello world!", KNOWN_SIGNATURE, KNOWN_SECRET);
    expect(ok).toBe(false);
  });

  it("rejects a wrong secret", async () => {
    const ok = await verifyPaystackWebhookSignature(KNOWN_BODY, KNOWN_SIGNATURE, "wrong-secret");
    expect(ok).toBe(false);
  });

  it("rejects a missing signature header", async () => {
    const ok = await verifyPaystackWebhookSignature(KNOWN_BODY, null, KNOWN_SECRET);
    expect(ok).toBe(false);
  });

  it("rejects a garbage signature of the wrong length", async () => {
    const ok = await verifyPaystackWebhookSignature(KNOWN_BODY, "not-a-real-signature", KNOWN_SECRET);
    expect(ok).toBe(false);
  });
});
