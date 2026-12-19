import { nairaToKobo } from "../../utils/money.js";
import type { DisbursementBeneficiary, DisbursementProvider, DisbursementRequest, DisbursementResult } from "./DisbursementProvider.js";

// Real Paystack integration (test mode -- "test transfers always return
// success, because there is no processing involved", per Paystack's docs;
// no real money moves either way). The secret key and the actual `fetch`
// calls that carry it are injected via the constructor rather than read
// from any environment global here, so this class can only ever do
// anything with a real key when something (only the disburse-escrow Edge
// Function, in practice) deliberately constructs it with one -- this file
// is shared code that ships to `apps/web`/`apps/mobile` bundles too, and
// must never itself hold or reach for a secret.
//
// Two real API calls, per Paystack's docs (paystack.com/docs/transfers):
//   POST /transferrecipient -- create (or the caller may reuse) a recipient
//   POST /transfer          -- initiate a transfer to that recipient
// Amounts are in kobo. `reference` is set to our own wallet_transactions id
// so a later webhook (or manual reconciliation) can map back to it.

const PAYSTACK_BASE_URL = "https://api.paystack.co";

export interface PaystackProviderOptions {
  secretKey: string;
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  baseUrl?: string;
}

interface PaystackApiResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

interface PaystackRecipientData {
  recipient_code: string;
}

interface PaystackTransferData {
  transfer_code?: string;
  reference?: string;
  status?: string; // "success" | "pending" | "otp" | "failed" | etc.
}

/** Pure payload builder -- unit-testable without any network mocking. */
export function buildCreateRecipientPayload(beneficiary: DisbursementBeneficiary) {
  return {
    type: "nuban",
    name: beneficiary.name,
    account_number: beneficiary.accountNumber,
    bank_code: beneficiary.bankCode,
    currency: "NGN",
  };
}

/** Pure payload builder -- unit-testable without any network mocking. */
export function buildInitiateTransferPayload(params: {
  recipientCode: string;
  amountNgn: number;
  reason: string;
  reference: string;
}) {
  return {
    source: "balance",
    amount: nairaToKobo(params.amountNgn),
    recipient: params.recipientCode,
    reason: params.reason,
    reference: params.reference,
  };
}

/**
 * Paystack's transfer `status` field means different things depending on
 * account-level OTP settings: "success" only happens in test mode or once
 * a live transfer actually clears; "pending" means it's processing (or the
 * account has OTP confirmation disabled and a webhook will resolve it
 * later); "otp" means the account has "Confirm transfers before sending"
 * enabled and a human needs to supply an OTP via Paystack's own dashboard
 * or the Finalize Transfer endpoint -- this can't be resolved automatically
 * by this integration, so it's mapped to "pending" too (visible as stuck
 * until someone acts, rather than silently misreported as failed).
 */
export function mapPaystackTransferStatus(paystackStatus: string | undefined): "completed" | "pending" | "failed" {
  switch (paystackStatus) {
    case "success":
      return "completed";
    case "failed":
    case "reversed":
      return "failed";
    default:
      return "pending"; // "pending", "otp", or anything unrecognized -- fail safe toward "not yet confirmed", never silently claim success.
  }
}

export class PaystackProvider implements DisbursementProvider {
  private readonly secretKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor(options: PaystackProviderOptions) {
    if (!options.secretKey) throw new Error("PaystackProvider requires a secretKey");
    this.secretKey = options.secretKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.baseUrl = options.baseUrl ?? PAYSTACK_BASE_URL;
  }

  private async post<T>(path: string, body: unknown): Promise<PaystackApiResponse<T>> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as PaystackApiResponse<T>;
    if (!res.ok || json.status === false) {
      throw new Error(`Paystack ${path} failed: ${json.message ?? res.statusText}`);
    }
    return json;
  }

  private async ensureRecipient(beneficiary: DisbursementBeneficiary): Promise<string> {
    if (beneficiary.existingRecipientCode) return beneficiary.existingRecipientCode;
    const payload = buildCreateRecipientPayload(beneficiary);
    const res = await this.post<PaystackRecipientData>("/transferrecipient", payload);
    return res.data.recipient_code;
  }

  async disburse(request: DisbursementRequest): Promise<DisbursementResult> {
    const recipientCode = await this.ensureRecipient(request.beneficiary);

    const payload = buildInitiateTransferPayload({
      recipientCode,
      amountNgn: request.amountNgn,
      reason: request.reason,
      reference: request.reference,
    });
    const res = await this.post<PaystackTransferData>("/transfer", payload);

    return {
      providerRef: res.data.transfer_code ?? res.data.reference ?? request.reference,
      status: mapPaystackTransferStatus(res.data.status),
      recipientCode,
    };
  }
}
