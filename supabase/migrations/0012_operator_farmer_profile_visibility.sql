-- Gap found during Phase 2 end-to-end testing: an operator's incoming
-- queue needs to show which farmer a deposit belongs to (full_name/phone),
-- but `profiles_select` had no clause letting an operator read a farmer's
-- profile at all -- only the farmer themselves, an admin, or the farmer's
-- assigned agent could. Extend it: an operator may read a farmer's profile
-- only for a farmer who has a deposit currently matched to the operator's
-- own assigned warehouse (not blanket farmer visibility).

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.is_admin()
  or (public.current_role() = 'agent' and agent_id = public.current_agent_id())
  or (
    public.current_role() = 'operator'
    and exists (
      select 1 from public.deposits d
      where d.farmer_id = profiles.id
        and d.matched_warehouse_id = public.current_warehouse_id()
    )
  )
);
