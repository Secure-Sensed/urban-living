// Phase 4: a field agent onboards a farmer who has no account yet. This has
// to run server-side (not a plain client-side supabase.auth.signUp call)
// because signUp on the browser would replace the *agent's own* session
// with the new farmer's session -- there's no client-side way to create
// another user's auth account without ending your own. Edge Functions are
// exactly the "privileged server-side operation" escape hatch the platform
// architecture reserves for this (see plan §"Smart escrow contracts" for
// the same pattern applied to disbursement).
//
// Deployed by copying this file into the self-hosted Supabase's functions
// volume (~/urban-living-infra/supabase-docker/volumes/functions/onboard-farmer/)
// -- see supabase/functions/README.md.
import { createClient } from "npm:@supabase/supabase-js@2";
import { isValidStateLga, normalizeNigerianPhone } from "../_shared/nigeria.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing bearer token" }, 401);

  // Identify the caller with their own token (RLS still applies on this client).
  const caller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userErr } = await caller.auth.getUser(token);
  if (userErr || !userData?.user) return json({ error: "invalid session" }, 401);

  const { data: agentRow, error: agentErr } = await caller
    .from("agents")
    .select("id, status")
    .eq("profile_id", userData.user.id)
    .maybeSingle();
  if (agentErr || !agentRow || agentRow.status !== "active") {
    return json({ error: "caller is not an active agent" }, 403);
  }

  const body = await req.json().catch(() => null) as
    | { full_name?: string; phone?: string; state?: string; lga?: string; cooperative_name?: string }
    | null;
  if (!body?.full_name || !body?.phone) return json({ error: "full_name and phone are required" }, 400);

  // Never trust the client's formatting: accept any usual spelling of a Nigerian mobile number, store one canonical form.
  const e164 = normalizeNigerianPhone(body.phone);
  if (!e164) return json({ error: "phone must be a valid Nigerian mobile number, e.g. 0803 123 4567" }, 400);

  // State and LGA are free text in the database, so the rule that they are a real, matching pair lives here.
  if (body.state || body.lga) {
    if (!body.state || !body.lga || !isValidStateLga(body.state, body.lga)) {
      return json({ error: "state and lga must be a Nigerian state and one of its own LGAs" }, 400);
    }
  }

  // Supabase normalizes phone-auth identifiers by stripping a leading '+'
  // (E.164 with no plus) -- match that so dedupe below actually hits.
  const normalizedPhone = e164.replace(/^\+/, "");

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  // Idempotency: the mobile app retries this call from its offline outbox
  // keyed on a client-generated UUID, but a phone-auth account is keyed on
  // phone, not a client id we control -- so dedupe on phone instead. If a
  // farmer with this phone already exists, treat the call as already-synced
  // rather than erroring (same "safe to double-send" property the plan's
  // offline design requires of every sync path).
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("phone", normalizedPhone)
    .eq("role", "farmer")
    .maybeSingle();
  if (existing) return json({ profile_id: existing.id, already_existed: true });

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    phone: normalizedPhone,
    phone_confirm: true,
    user_metadata: {
      full_name: body.full_name,
      state: body.state ?? null,
      lga: body.lga ?? null,
      cooperative_name: body.cooperative_name ?? null,
      role: "farmer",
    },
  });
  if (createErr) {
    // Race: dedupe check passed but another request created this phone
    // first. Look it up rather than surfacing a false failure to the agent.
    if (/already registered/i.test(createErr.message)) {
      const { data: raced } = await admin
        .from("profiles")
        .select("id")
        .eq("phone", normalizedPhone)
        .eq("role", "farmer")
        .maybeSingle();
      if (raced) return json({ profile_id: raced.id, already_existed: true });
    }
    return json({ error: createErr.message }, 400);
  }

  // Link the farmer to the onboarding agent here, as the server. handle_new_user() deliberately no longer
  // trusts an agent_id in the signup metadata (migration 0032 security fix), and GoTrue writes app_metadata
  // after the auth row is inserted, so the trigger cannot see it either. The profile guard allows
  // service-role writes. If the link fails, remove the account so a retry starts clean instead of
  // hitting the "already exists" shortcut above with no agent attached.
  const { error: linkErr } = await admin
    .from("profiles")
    .update({ agent_id: agentRow.id })
    .eq("id", created.user!.id);
  if (linkErr) {
    await admin.auth.admin.deleteUser(created.user!.id);
    return json({ error: "could not link farmer to agent" }, 500);
  }

  return json({ profile_id: created.user!.id, already_existed: false });
});
