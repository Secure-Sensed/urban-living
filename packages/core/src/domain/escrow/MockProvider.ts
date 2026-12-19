import type { DisbursementProvider, DisbursementRequest, DisbursementResult } from "./DisbursementProvider.js";

/** No real money moves -- always "succeeds" with a mock reference. The default provider unless a real one (e.g. PaystackProvider) is explicitly wired in. */
export class MockProvider implements DisbursementProvider {
  async disburse(request: DisbursementRequest): Promise<DisbursementResult> {
    return {
      providerRef: `mock-${request.productType}-${request.entityId}-${Date.now()}`,
      status: "completed",
    };
  }
}
