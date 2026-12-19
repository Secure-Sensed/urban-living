-- Phase 4: the admin console's territory management screen needs to create
-- and edit territories -- 0004 only ever granted SELECT on this table (no
-- write path existed for any role, since Phase 1 seed data inserted rows
-- directly as postgres, bypassing RLS entirely).
grant insert, update on public.territories to authenticated;

create policy territories_insert on public.territories for insert to authenticated
with check (public.is_admin());

create policy territories_update on public.territories for update to authenticated
using (public.is_admin())
with check (public.is_admin());
