-- Creates a `profiles` row automatically when a new auth.users row appears.
-- Role and profile fields come from raw_user_meta_data passed at signup
-- (Supabase's auth.signUp(..., { data: {...} }) or admin.createUser({ user_metadata })).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, role, state, lga, cooperative_name)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone',
    coalesce((new.raw_user_meta_data ->> 'role')::user_role, 'farmer'),
    new.raw_user_meta_data ->> 'state',
    new.raw_user_meta_data ->> 'lga',
    new.raw_user_meta_data ->> 'cooperative_name'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
