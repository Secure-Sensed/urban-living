// The escrow engine's internal accounting (pool debit, wallet credit,
// ledger write) lives server-side in Postgres (`disburse_escrow`, migration
// 0019) -- that's what "atomically, in one transaction" in the architecture
// plan requires, and stays untouched by which payment rail is behind this
// interface. `DisbursementProvider` is specifically the swappable seam for
// the *external* payment attempt: given a computed amount and a
// beneficiary's bank details, actually try to move money (or, for
// `MockProvider`, pretend to). `MockProvider` remains the default -- no
// real money moves unless a real provider is explicitly wired in (see
// `PaystackProvider`).

export interface DisbursementBeneficiary {
  /** Recipient's account name on file with their bank, used for the transfer recipient. */
  name: string;
  accountNumber: string;
  bankCode: string;
  /** A provider-specific recipient id/code from a prior call, if one exists -- lets a provider skip recreating it. */
  existingRecipientCode?: string | null;
}

export interface DisbursementRequest {
  productType: "ewr_advance" | "invoice_factoring";
  /** deposit id for ewr_advance, invoice id for invoice_factoring */
  entityId: string;
  amountNgn: number;
  beneficiary: DisbursementBeneficiary;
  /** Human-readable reason for the transfer, shown on the provider's side. */
  reason: string;
  /** Our own reference (e.g. the wallet_transactions row id) so the provider's records can be reconciled back to ours. */
  reference: string;
}

export interface DisbursementResult {
  providerRef: string;
  /** "completed" if the provider confirms immediately; "pending" if resolution comes later (e.g. via webhook); "failed" if the provider rejected the attempt outright. */
  status: "completed" | "pending" | "failed";
  /** The provider's recipient id/code, if one was created or reused -- callers should persist this to avoid recreating it next time. */
  recipientCode?: string;
}

export interface DisbursementProvider {
  disburse(request: DisbursementRequest): Promise<DisbursementResult>;
}
