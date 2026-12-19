-- SECURITY DEFINER + a fixed search_path so these run as the function owner
-- (which bypasses RLS on the tables they read) rather than as the calling
-- role -- otherwise a policy on `profiles` that calls a function that reads
-- `profiles` would recurse into itself.

create function public.current_role()
returns user_role
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false);
$$;

create function public.current_organisation_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select organisation_id from public.profiles where id = auth.uid();
$$;

create function public.current_warehouse_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select assigned_warehouse_id from public.profiles where id = auth.uid();
$$;

create function public.current_agent_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select id from public.agents where profile_id = auth.uid();
$$;

create function public.current_territory_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select territory_id from public.agents where profile_id = auth.uid();
$$;
