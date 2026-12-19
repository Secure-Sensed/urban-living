-- Phase 2 (Supply loop) additions:
--   1. warehouses_public needs accreditation fields so the matching engine
--      can filter on "accreditation still valid" client-side (per the
--      matching-logic spec) without exposing the full operator-only table.
--   2. An intake-photos storage bucket + RLS so operators can attach photos
--      during intake & grading, per the intake & grading screen spec.

drop view if exists public.warehouses_public;
create view public.warehouses_public
with (security_invoker = true)
as
select
  id, name, state, lga, lat, lng, capacity_mt, used_capacity_mt, commodities, status,
  sec_accreditation_id, accreditation_expiry
from public.warehouses
where status = 'active';

grant select on public.warehouses_public to authenticated;

insert into storage.buckets (id, name, public)
values ('intake-photos', 'intake-photos', false)
on conflict (id) do nothing;

-- Objects are stored as `{deposit_id}/{filename}`; visibility mirrors the
-- deposit's own RLS (farmer who owns it, the matched warehouse's operator,
-- or admin).
create policy intake_photos_select on storage.objects for select to authenticated
using (
  bucket_id = 'intake-photos'
  and (
    public.is_admin()
    or exists (
      select 1 from public.deposits d
      where d.id::text = (storage.foldername(name))[1]
        and (d.farmer_id = auth.uid() or d.matched_warehouse_id = public.current_warehouse_id())
    )
  )
);

create policy intake_photos_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'intake-photos'
  and (
    public.is_admin()
    or exists (
      select 1 from public.deposits d
      where d.id::text = (storage.foldername(name))[1]
        and d.matched_warehouse_id = public.current_warehouse_id()
    )
  )
);
