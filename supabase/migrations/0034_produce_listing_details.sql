-- Phase 2: valid, structured produce listings.
-- Farmers (and agents on their behalf) now record what aggregators need to plan with: the amount as entered, a declared
-- quality grade, where the produce is stored, an optional asking price, and a photo. The rules are enforced HERE as well
-- as in the app (packages/core/src/domain/listing), so a modified or out-of-date app cannot store nonsense.
--
-- Backward compatible: every new column is nullable, so apps that predate this keep working; only the always-true
-- sanity rules (quantity range, harvest window, duplicate guard, location inside Nigeria) apply to them.

alter table public.deposits
  add column entered_qty numeric(12,2),
  add column entered_unit text,
  add column grade_declared text,
  add column storage_condition text,
  add column asking_price_ngn_per_kg numeric(10,2),
  add column irrigated boolean,
  add column produce_photo_path text;

alter table public.deposits
  add constraint deposits_qty_range check (estimated_qty >= 1 and estimated_qty <= 100000),
  add constraint deposits_entered_pair check ((entered_qty is null) = (entered_unit is null)),
  add constraint deposits_entered_qty_pos check (entered_qty is null or entered_qty > 0),
  add constraint deposits_entered_unit_ok check (entered_unit is null or entered_unit in ('kg', 'bag50', 'bag100', 'tonne')),
  add constraint deposits_grade_ok check (grade_declared is null or grade_declared in ('A', 'B', 'C')),
  add constraint deposits_storage_ok check (storage_condition is null or storage_condition in ('field', 'home_dry', 'store', 'cold')),
  add constraint deposits_price_pos check (asking_price_ngn_per_kg is null or asking_price_ngn_per_kg > 0),
  add constraint deposits_in_nigeria check (
    (lat is null or lat between 4.0 and 14.0) and (lng is null or lng between 2.6 and 14.8)
  ),
  -- the photo must sit in the uploader's own folder, mirroring the storage policy below
  add constraint deposits_photo_in_own_folder check (
    produce_photo_path is null
    or split_part(produce_photo_path, '/', 1) = coalesce(agent_id, farmer_id)::text
  );

-- Rules that need other rows or other tables.
create function public.deposits_validate_listing() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_ref numeric;
begin
  if new.harvest_date is not null
     and (tg_op = 'INSERT' or new.harvest_date is distinct from old.harvest_date)
     and (new.harvest_date < current_date - 90 or new.harvest_date > current_date + 14) then
    raise exception 'harvest date must be within the last 90 days or the next 14 days' using errcode = '23514';
  end if;

  if new.asking_price_ngn_per_kg is not null
     and (tg_op = 'INSERT' or new.asking_price_ngn_per_kg is distinct from old.asking_price_ngn_per_kg) then
    select reference_price_ngn_per_kg into v_ref from public.commodities where id = new.commodity_id;
    if v_ref is not null and v_ref > 0
       and (new.asking_price_ngn_per_kg < v_ref * 0.25 or new.asking_price_ngn_per_kg > v_ref * 4) then
      raise exception 'asking price is outside the allowed range for this crop' using errcode = '23514';
    end if;
  end if;

  -- Same farmer, same crop, same amount within 10 minutes is a double tap or a retry with a new id, not a new listing.
  -- A retry with the SAME id is the app's normal idempotent upsert, so it is excluded.
  if tg_op = 'INSERT' and exists (
    select 1 from public.deposits d
    where d.farmer_id = new.farmer_id and d.commodity_id = new.commodity_id and d.estimated_qty = new.estimated_qty
      and d.id <> new.id and d.created_at > now() - interval '10 minutes'
  ) then
    raise exception 'this looks like a duplicate of a listing made a moment ago' using errcode = '23505';
  end if;
  return new;
end $$;

create trigger deposits_validate_listing
  before insert or update on public.deposits
  for each row execute function public.deposits_validate_listing();

-- Produce photos: private bucket, phone photos only, each person writes only to their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('produce-photos', 'produce-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy produce_photos_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'produce-photos'
  and public.current_role() in ('farmer', 'agent')
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Owner and admins can read. (Aggregator access is added with the insights phase, deliberately not now.)
create policy produce_photos_select on storage.objects for select to authenticated
using (
  bucket_id = 'produce-photos'
  and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
);

-- An agent uploads under their own id, so the farmer must be able to see it too.
create policy produce_photos_select_farmer on storage.objects for select to authenticated
using (
  bucket_id = 'produce-photos'
  and exists (select 1 from public.deposits d where d.produce_photo_path = name and d.farmer_id = auth.uid())
);
