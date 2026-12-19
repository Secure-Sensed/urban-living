// Phase 5: the shared escrow engine. A signed e-WR triggers a farmer
// advance; an approved invoice's financier triggers invoice factoring --
// both product types go through one liquidity_pools disbursement path.
//
// The actual atomic *internal accounting* (advisory lock, idempotency
// check, pool debit, wallet credit, ledger write, all in one Postgres
// transaction) lives in disburse_escrow() (0019 + 0020/0024/0025
// authz-hardening fixes) -- that function is itself the security boundary
// (derives the actor from auth.uid(), checks the caller actually owns the
// relevant warehouse/financier relationship) and stays completely
// untouched by the Paystack integration below.
//
// Paystack integration (test mode, added after Phase 7): once the internal
// accounting above succeeds, this function makes a *best-effort* attempt
// to actually move the money via Paystack -- create/reuse a transfer
// recipient for the beneficiary's bank_accounts row, initiate a transfer,
// and record the result on the same wallet_transactions row via a new
// `provider_status` column, distinct from and never overwriting the
// existing `status` column (which continues to mean "our internal
// ledger/pool accounting is done" and stays 'completed' regardless of
// whether the real transfer succeeds, fails, or is still pending -- other
// code, e.g. deposits.status='disbursed', already depends on that meaning
// staying stable). If there's no bank account on file, or the Paystack
// call itself fails, the internal accounting is NOT rolled back --
// provider_status just reflects reality ('awaiting_bank_details' or
// 'dispatch_failed') for someone to resolve later.
//
// Idempotency for the Paystack step specifically: disburse_escrow() itself
// is idempotent (a retry returns the same completed row), so a retried
// request would otherwise attempt a second real transfer for money that's
// already been dispatched -- guarded below by skipping dispatch entirely
// once provider_status is already set.
//
// Deployed by copying this file into the self-hosted Supabase's functions
// volume (~/urban-living-infra/supabase-docker/volumes/functions/disburse-escrow/)
// -- see supabase/functions/README.md.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");
const PAYSTACK_BASE_URL = "https://api.paystack.co";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Mirrors packages/core/src/domain/escrow/PaystackProvider.ts's pure logic
// (which carries the unit tests) -- reimplemented inline because this Deno
// edge-runtime doesn't resolve local npm-workspace packages, only
// `npm:`-specifier packages actually published to the registry (same
// reason generate-forecast-snapshot mirrors packages/core's forecast math
// in SQL rather than importing it -- see that migration's own note).
function mapPaystackTransferStatus(status: string | undefined): "completed" | "pending" | "failed" {
  if (status === "success") return "completed";
  if (status === "failed" || status === "reversed") return "failed";
  return "pending";
}

async function paystackPost(path: string, body: unknown): Promise<{ status: boolean; message: string; data: any }> {
  const res = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const parsed = await res.json();
  if (!res.ok || parsed.status === false) {
    throw new Error(`Paystack ${path} failed: ${parsed.message ?? res.statusText}`);
  }
  return parsed;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing bearer token" }, 401);

  const body = (await req.json().catch(() => null)) as { product_type?: string; entity_id?: string } | null;
  if (!body?.product_type || !body?.entity_id) {
    return json({ error: "product_type and entity_id are required" }, 400);
  }
  if (body.product_type !== "ewr_advance" && body.product_type !== "invoice_factoring") {
    return json({ error: "product_type must be ewr_advance or invoice_factoring" }, 400);
  }

  // Forward the caller's own token so auth.uid()/current_organisation_id()/
  // current_warehouse_id() resolve to *them* inside disburse_escrow(),
  // which is what its authorization checks are keyed on.
  const caller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: transaction, error } = await caller.rpc("disburse_escrow", {
    p_product_type: body.product_type,
    p_entity_id: body.entity_id,
  });

  if (error) {
    // Postgres RAISE EXCEPTION messages (not-authorized, no funded pool,
    // already-issued-check, etc.) are already client-safe/explanatory --
    // pass them through rather than masking with a generic 500.
    const status = /not authorized/i.test(error.message) ? 403 : 400;
    return json({ error: error.message }, status);
  }

  // Internal accounting is done. Everything below is the *external*
  // payment attempt -- failures here are reported alongside the successful
  // transaction, not as a top-level error, since the disbursement itself
  // already happened in our own books.
  const provider: { attempted: boolean; status?: string; ref?: string; note?: string } = { attempted: false };

  if (transaction.provider_status) {
    // Already dispatched on a prior call (disburse_escrow's own
    // idempotency returned the same row) -- do not re-dispatch a second
    // real transfer for the same money.
    provider.attempted = false;
    provider.note = "already dispatched on a previous call";
    provider.status = transaction.provider_status;
    provider.ref = transaction.provider_ref;
    return json({ transaction, provider });
  }

  const { data: userRes } = await caller.auth.getUser();
  const actorId = userRes?.user?.id ?? null;

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const beneficiaryFilter = transaction.beneficiary_id
    ? { column: "profile_id", value: transaction.beneficiary_id }
    : { column: "organisation_id", value: transaction.beneficiary_organisation_id };

  const { data: bankAccount } = await admin
    .from("bank_accounts")
    .select("id, account_number, bank_code, account_name, paystack_recipient_code")
    .eq(beneficiaryFilter.column, beneficiaryFilter.value)
    .maybeSingle();

  if (!bankAccount) {
    const { data: updated } = await admin.rpc("record_provider_dispatch", {
      p_wallet_transaction_id: transaction.id,
      p_provider_ref: transaction.provider_ref,
      p_provider_status: "awaiting_bank_details",
      p_actor_id: actorId,
    });
    return json({ transaction: updated ?? transaction, provider: { attempted: false, status: "awaiting_bank_details", note: "no bank account on file for this beneficiary" } });
  }

  if (!PAYSTACK_SECRET_KEY) {
    return json({ transaction, provider: { attempted: false, note: "PAYSTACK_SECRET_KEY not configured" } }, 200);
  }

  try {
    let recipientCode = bankAccount.paystack_recipient_code as string | null;
    if (!recipientCode) {
      const recipientRes = await paystackPost("/transferrecipient", {
        type: "nuban",
        name: bankAccount.account_name ?? "Urban Living beneficiary",
        account_number: bankAccount.account_number,
        bank_code: bankAccount.bank_code,
        currency: "NGN",
      });
      recipientCode = recipientRes.data.recipient_code;
      await admin.from("bank_accounts").update({ paystack_recipient_code: recipientCode }).eq("id", bankAccount.id);
    }

    const transferRes = await paystackPost("/transfer", {
      source: "balance",
      amount: Math.round(Number(transaction.amount_ngn) * 100),
      recipient: recipientCode,
      reason: body.product_type === "ewr_advance" ? "Urban Living e-WR advance" : "Urban Living invoice factoring",
      reference: transaction.id,
    });

    const providerRef = transferRes.data.transfer_code ?? transferRes.data.reference ?? transaction.id;
    const providerStatus = mapPaystackTransferStatus(transferRes.data.status);

    const { data: updated } = await admin.rpc("record_provider_dispatch", {
      p_wallet_transaction_id: transaction.id,
      p_provider_ref: providerRef,
      p_provider_status: providerStatus,
      p_actor_id: actorId,
    });

    return json({ transaction: updated ?? transaction, provider: { attempted: true, status: providerStatus, ref: providerRef } });
  } catch (paystackError) {
    const { data: updated } = await admin.rpc("record_provider_dispatch", {
      p_wallet_transaction_id: transaction.id,
      p_provider_ref: transaction.provider_ref,
      p_provider_status: "dispatch_failed",
      p_actor_id: actorId,
    });
    return json({
      transaction: updated ?? transaction,
      provider: { attempted: true, status: "dispatch_failed", note: String((paystackError as Error).message) },
    });
  }
});
