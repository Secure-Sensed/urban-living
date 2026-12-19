-- Bug found live-testing Phase 4's onboard-farmer function: admin.createUser({
-- phone: ... }) sets auth.users.phone (a first-class column), it does NOT
-- mirror that value into raw_user_meta_data -- so 0008/0014's
-- handle_new_user left profiles.phone empty for every phone-auth account.
-- Fall back to auth.users.phone when the metadata doesn't carry it.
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
    coalesce(new.raw_user_meta_data ->> 'phone', new.phone),
    coalesce((new.raw_user_meta_data ->> 'role')::user_role, 'farmer'),
    new.raw_user_meta_data ->> 'state',
    new.raw_user_meta_data ->> 'lga',
    new.raw_user_meta_data ->> 'cooperative_name',
    nullif(new.raw_user_meta_data ->> 'agent_id', '')::uuid
  );
  return new;
end;
$$;
