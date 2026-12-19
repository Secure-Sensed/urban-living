-- guard_profiles_privileged_fields() only allowed admin-authenticated updates
-- to role/agent_id/assigned_warehouse_id/organisation_id (via is_admin(),
-- which checks auth.uid()'s own profile). Service-role-authenticated requests
-- (auth.uid() is null) always failed this check, blocking legitimate backend
-- writes (seed scripts, Edge Functions like onboard-farmer) even though
-- service_role already bypasses RLS policies -- triggers aren't RLS, so they
-- weren't covered by that bypass. Add an explicit service_role escape hatch.
create or replace function public.guard_profiles_privileged_fields()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
    or new.agent_id is distinct from old.agent_id
    or new.assigned_warehouse_id is distinct from old.assigned_warehouse_id
    or new.organisation_id is distinct from old.organisation_id
  then
    raise exception 'only an admin may change role, agent_id, assigned_warehouse_id or organisation_id';
  end if;

  if new.kyc_status is distinct from old.kyc_status
    and not (public.current_role() = 'agent' and old.agent_id = public.current_agent_id())
  then
    raise exception 'only an admin or the farmer''s assigned agent may change kyc_status';
  end if;

  return new;
end;
$$;
