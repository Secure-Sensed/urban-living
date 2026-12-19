// Phase 6: thin admin-triggered wrapper around generate_forecast_snapshots()
// (supabase/migrations/0026) -- same auth-forwarding pattern as
// disburse-escrow: forward the caller's own token (not the service role) so
// the RPC's own is_admin() check resolves against *them*, and the actual
// work (reading forecast_inputs, the weighting/decay/confidence math,
// upserting forecast_snapshots) happens server-side in one function call.
//
// Deployed by copying this file into the self-hosted Supabase's functions
// volume (~/urban-living-infra/supabase-docker/volumes/functions/generate-forecast-snapshot/)
// -- see supabase/functions/README.md.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing bearer token" }, 401);

  const caller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await caller.rpc("generate_forecast_snapshots");

  if (error) {
    const status = /not authorized/i.test(error.message) ? 403 : 400;
    return json({ error: error.message }, status);
  }

  return json({ snapshots: data, count: Array.isArray(data) ? data.length : 0 });
});
