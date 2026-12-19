-- Gap found before writing the financier screens (same shape as every prior
-- phase's "the schema anticipated the actor but not the exact query surface"
-- fix): financing_requests are created with financier_organisation_id NULL
-- (the requesting merchant doesn't know which financier will pick it up),
-- but financing_requests_select/_update (0004) only match
-- `financier_organisation_id = current_organisation_id()` -- NULL = anything
-- is NULL in SQL, so no financier could ever see an unclaimed request to
-- underwrite it in the first place. Add an open-queue clause: any
-- financier-role user can see and claim (via UPDATE, setting
-- financier_organisation_id to their own org as part of the same
-- approve/decline action) a request nobody has claimed yet.

drop policy if exists financing_requests_select on public.financing_requests;
create policy financing_requests_select on public.financing_requests for select to authenticated
using (
  requested_by = public.current_organisation_id()
  or financier_organisation_id = public.current_organisation_id()
  or public.is_admin()
  or (public.current_role() = 'financier' and financier_organisation_id is null)
);

drop policy if exists financing_requests_update on public.financing_requests;
create policy financing_requests_update on public.financing_requests for update to authenticated
using (
  requested_by = public.current_organisation_id()
  or financier_organisation_id = public.current_organisation_id()
  or public.is_admin()
  or (public.current_role() = 'financier' and financier_organisation_id is null)
)
with check (
  requested_by = public.current_organisation_id()
  or financier_organisation_id = public.current_organisation_id()
  or public.is_admin()
);
