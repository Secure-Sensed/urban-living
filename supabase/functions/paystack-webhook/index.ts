// Receives Paystack's transfer.success/transfer.failed/transfer.reversed
// callbacks (test mode) and resolves the matching wallet_transactions row's
// provider_status via record_provider_webhook_result() (migration 0028).
// This is a real security boundary: an unverified webhook would let anyone
// on the internet POST a forged "transfer succeeded" event. Every request
// must carry a valid `x-paystack-signature` header -- a hex-encoded
// HMAC-SHA512 of the *raw* request body, keyed with PAYSTACK_SECRET_KEY
// (paystack.com/docs/payments/webhooks, confirmed against docs + a
// corroborating third-party engineering writeup, not guessed -- SHA-512,
// not the SHA-256 most providers use).
//
// Publicly reachable at https://api-sulezeen.zeenthecyber.online/functions/v1/paystack-webhook
// (Envoy proxies /functions/v1/<name> to this file's directory name, same
// convention as every other deployed function). Register this exact URL in
// the Paystack dashboard's webhook settings -- that step can't be done from
// here, it's a manual dashboard action.
//
// Deployed by copying this file into the self-hosted Supabase's functions
// volume (~/urban-living-infra/supabase-docker/volumes/functions/paystack-webhook/)
// -- see supabase/functions/README.md.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Mirrors packages/core/src/domain/escrow/paystackWebhookSignature.ts's
// pure logic (which carries the unit tests, including a known-answer HMAC
// test vector) -- reimplemented inline for the same reason disburse-escrow
// mirrors PaystackProvider.ts rather than importing it: this edge-runtime
// doesn't resolve local npm-workspace packages.
async function hmacSha512Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifySignature(rawBody: string, header: string | null): Promise<boolean> {
  if (!header || !PAYSTACK_SECRET_KEY) return false;
  const expected = await hmacSha512Hex(PAYSTACK_SECRET_KEY, rawBody);
  if (expected.length !== header.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return mismatch === 0;
}

function mapEventToStatus(event: string): "completed" | "failed" | "pending" | null {
  if (event === "transfer.success") return "completed";
  if (event === "transfer.failed" || event === "transfer.reversed") return "failed";
  return null; // an event type we don't act on (e.g. transfer.otp) -- ack it, don't error.
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature");

  if (!(await verifySignature(rawBody, signature))) {
    return json({ error: "invalid signature" }, 401);
  }

  const event = JSON.parse(rawBody) as { event?: string; data?: { transfer_code?: string; reference?: string } };
  const providerStatus = mapEventToStatus(event.event ?? "");
  const providerRef = event.data?.transfer_code ?? event.data?.reference;

  if (!providerStatus || !providerRef) {
    // Acknowledge anyway -- Paystack retries on non-2xx, and an
    // event type/shape we don't act on isn't a delivery failure.
    return json({ received: true, acted: false });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { error } = await admin.rpc("record_provider_webhook_result", {
    p_provider_ref: providerRef,
    p_provider_status: providerStatus,
  });

  if (error) {
    // No matching wallet_transaction, or some other DB error -- log-worthy,
    // but still ack so Paystack doesn't retry indefinitely for a reference
    // that will never resolve on our side.
    return json({ received: true, acted: false, error: error.message });
  }

  return json({ received: true, acted: true });
});
