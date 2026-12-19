-- SECURITY FIX: handle_new_user() used to copy `role` and `agent_id` straight from
-- raw_user_meta_data, which the person signing up controls. With public signup open, anyone could
-- register themselves as admin / operator / merchant / financier, or attach themselves to any agent.
--
-- Now:
--  * role: only 'farmer', 'aggregator' or 'logistics' are honoured; anything else becomes 'farmer'.
--    Privileged roles (agent, operator, merchant, financier, admin) are assigned by an admin only.
--  * agent_id: read from raw_app_meta_data, which only server-side code (the service role / the
--    onboard-farmer edge function) can set -- never from the user-editable metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requested text := new.raw_user_meta_data ->> 'role';
  v_role user_role := 'farmer';
  v_agent uuid;
begin
  if v_requested in ('farmer', 'aggregator', 'logistics') then
    v_role := v_requested::user_role;
  end if;

  begin
    v_agent := nullif(new.raw_app_meta_data ->> 'agent_id', '')::uuid;
  exception when others then
    v_agent := null;
  end;

  insert into public.profiles (id, full_name, phone, role, state, lga, cooperative_name, agent_id)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    coalesce(new.raw_user_meta_data ->> 'phone', new.phone),
    v_role,
    new.raw_user_meta_data ->> 'state',
    new.raw_user_meta_data ->> 'lga',
    new.raw_user_meta_data ->> 'cooperative_name',
    v_agent
  );
  return new;
end;
$$;
