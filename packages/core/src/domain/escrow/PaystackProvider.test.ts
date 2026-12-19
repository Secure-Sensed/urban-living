import { describe, expect, it, vi } from "vitest";
import { PaystackProvider, buildCreateRecipientPayload, buildInitiateTransferPayload, mapPaystackTransferStatus } from "./PaystackProvider.js";

describe("buildCreateRecipientPayload", () => {
  it("matches Paystack's documented transferrecipient shape", () => {
    const payload = buildCreateRecipientPayload({
      name: "Chinedu Okafor",
      accountNumber: "0123456789",
      bankCode: "058",
    });
    expect(payload).toEqual({
      type: "nuban",
      name: "Chinedu Okafor",
      account_number: "0123456789",
      bank_code: "058",
      currency: "NGN",
    });
  });
});

describe("buildInitiateTransferPayload", () => {
  it("converts naira to kobo and matches Paystack's documented transfer shape", () => {
    const payload = buildInitiateTransferPayload({
      recipientCode: "RCP_abc123",
      amountNgn: 87_500,
      reason: "Urban Living e-WR advance",
      reference: "wallet-tx-uuid-1",
    });
    expect(payload).toEqual({
      source: "balance",
      amount: 8_750_000, // kobo
      recipient: "RCP_abc123",
      reason: "Urban Living e-WR advance",
      reference: "wallet-tx-uuid-1",
    });
  });
});

describe("mapPaystackTransferStatus", () => {
  it("maps success to completed", () => {
    expect(mapPaystackTransferStatus("success")).toBe("completed");
  });
  it("maps failed and reversed to failed", () => {
    expect(mapPaystackTransferStatus("failed")).toBe("failed");
    expect(mapPaystackTransferStatus("reversed")).toBe("failed");
  });
  it("maps pending, otp, and unknown to pending (fail-safe, never silently claims success)", () => {
    expect(mapPaystackTransferStatus("pending")).toBe("pending");
    expect(mapPaystackTransferStatus("otp")).toBe("pending");
    expect(mapPaystackTransferStatus(undefined)).toBe("pending");
    expect(mapPaystackTransferStatus("something-new-paystack-adds-later")).toBe("pending");
  });
});

describe("PaystackProvider.disburse", () => {
  it("creates a recipient, initiates a transfer, and returns the mapped result", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(init!.body as string) });
      if (url.endsWith("/transferrecipient")) {
        return new Response(JSON.stringify({ status: true, message: "ok", data: { recipient_code: "RCP_new" } }), { status: 201 });
      }
      if (url.endsWith("/transfer")) {
        return new Response(JSON.stringify({ status: true, message: "ok", data: { transfer_code: "TRF_xyz", status: "success" } }), { status: 200 });
      }
      throw new Error(`unexpected url ${url}`);
    });

    const provider = new PaystackProvider({ secretKey: "sk_test_fake", fetchImpl: fetchImpl as unknown as typeof fetch });
    const result = await provider.disburse({
      productType: "ewr_advance",
      entityId: "deposit-1",
      amountNgn: 87_500,
      beneficiary: { name: "Chinedu Okafor", accountNumber: "0123456789", bankCode: "058" },
      reason: "advance",
      reference: "wallet-tx-1",
    });

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("/transferrecipient");
    expect(calls[1].url).toContain("/transfer");
    expect((calls[1].body as { recipient: string }).recipient).toBe("RCP_new");
    expect(result).toEqual({ providerRef: "TRF_xyz", status: "completed", recipientCode: "RCP_new" });
  });

  it("skips recipient creation when an existingRecipientCode is provided", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.toString().endsWith("/transfer")) {
        return new Response(JSON.stringify({ status: true, message: "ok", data: { transfer_code: "TRF_2", status: "pending" } }), { status: 200 });
      }
      throw new Error(`unexpected call to ${url} -- recipient creation should have been skipped`);
    });

    const provider = new PaystackProvider({ secretKey: "sk_test_fake", fetchImpl: fetchImpl as unknown as typeof fetch });
    const result = await provider.disburse({
      productType: "invoice_factoring",
      entityId: "invoice-1",
      amountNgn: 1_425_000,
      beneficiary: { name: "Acme Traders", accountNumber: "0987654321", bankCode: "058", existingRecipientCode: "RCP_cached" },
      reason: "factoring",
      reference: "wallet-tx-2",
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ providerRef: "TRF_2", status: "pending", recipientCode: "RCP_cached" });
  });

  it("throws when Paystack responds with status: false", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ status: false, message: "Invalid account number" }), { status: 422 }),
    );
    const provider = new PaystackProvider({ secretKey: "sk_test_fake", fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(
      provider.disburse({
        productType: "ewr_advance",
        entityId: "deposit-2",
        amountNgn: 1000,
        beneficiary: { name: "Bad Account", accountNumber: "0000000000", bankCode: "999" },
        reason: "advance",
        reference: "wallet-tx-3",
      }),
    ).rejects.toThrow(/Invalid account number/);
  });

  it("requires a secretKey", () => {
    expect(() => new PaystackProvider({ secretKey: "" })).toThrow(/secretKey/);
  });
});
