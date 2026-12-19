# Edge Functions — deploy step

This directory is the source of truth (versioned in the app repo). The
self-hosted Supabase stack actually serves functions from a **separate**
directory outside this repo: `~/urban-living-infra/supabase-docker/volumes/functions/`
(mounted into the `supabase-edge-functions` container). There's no CI/CD
wired up yet (not built this phase), so after editing a function here, copy
it across manually:

```bash
cp supabase/functions/<name>/index.ts ~/urban-living-infra/supabase-docker/volumes/functions/<name>/index.ts
```

**Real bug hit doing this for the Paystack integration:** `cp -r supabase/functions/<name> ~/.../functions/<name>`
looks right but is wrong when the destination directory *already exists* (i.e. redeploying an
existing function, not creating a new one) -- `cp -r src dst` copies `src` **into** `dst` as a
subdirectory (`dst/<name>/index.ts`) instead of overwriting `dst/index.ts`, so the edge-runtime
keeps serving the stale file and the new one just sits there unused, with no error to tell you.
Copy the file directly (as above), not the directory, when redeploying.

The edge-runtime's `main` router dynamically spins up a worker per request
path (`/functions/v1/<name>` -> `/home/deno/functions/<name>`), so a new or
changed function is live immediately — no container restart needed.

`onboard-farmer` (Phase 4), `disburse-escrow` (Phase 5), and
`generate-forecast-snapshot` (Phase 6) are real and deployed this way.
`verify-signature` is still a Phase 1 stub -- Phase 3's signing landed as
client-side WebCrypto instead of an Edge Function (see the plan §3), so it
may end up unused.

## Paystack (test mode)

`disburse-escrow` was extended (post-Phase-7) to make a real Paystack test-mode
transfer after `disburse_escrow()`'s internal accounting succeeds, and
`paystack-webhook` is a new function that receives Paystack's
transfer.success/failed/reversed callbacks. Both need `PAYSTACK_SECRET_KEY`
set on the `functions` container's environment (`~/urban-living-infra/supabase-docker/.env`
+ that service's block in `docker-compose.yml`) -- server-side only, never
in any client bundle.

**Manual step still needed, can't be done from here:** register
`https://api-sulezeen.zeenthecyber.online/functions/v1/paystack-webhook` as the webhook URL
in the Paystack dashboard (Settings → API Keys & Webhooks).

Farmers/orgs need a `bank_accounts` row (migration 0027) before a real
transfer can be attempted -- without one, disbursement still completes
internally (pool debited, wallet credited, ledger written, exactly as
before) but `wallet_transactions.provider_status` is set to
`'awaiting_bank_details'` instead of actually attempting a transfer.
