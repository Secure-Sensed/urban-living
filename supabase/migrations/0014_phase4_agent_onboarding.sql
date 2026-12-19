-- Phase 4: an agent onboards a farmer via the onboard-farmer Edge Function,
-- which calls auth.admin.createUser({ user_metadata: { role: 'farmer',
-- agent_id: <agents.id>, ... } }). handle_new_user (0008) previously only
-- read full_name/phone/role/state/lga/cooperative_name from
-- raw_user_meta_data -- agent_id was silently dropped, so an agent-onboarded
-- farmer's profile never actually linked back to the agent. Extend it.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, role, state, lga, cooperative_name, agent_id)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone',
    coalesce((new.raw_user_meta_data ->> 'role')::user_role, 'farmer'),
    new.raw_user_meta_data ->> 'state',
    new.raw_user_meta_data ->> 'lga',
    new.raw_user_meta_data ->> 'cooperative_name',
    nullif(new.raw_user_meta_data ->> 'agent_id', '')::uuid
  );
  return new;
end;
$$;

-- KYC approvals need a ledger-worthy action distinguishable from a generic
-- profile update; no schema change needed (kyc_status already exists and
-- guard_profiles_privileged_fields from 0004 already lets an agent move
-- their own farmers' kyc_status), this migration just documents that the
-- app layer now calls append_ledger_entry alongside that update.
