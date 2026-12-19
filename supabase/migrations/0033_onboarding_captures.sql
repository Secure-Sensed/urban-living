-- Phase 3: evidence captured while an agent onboards a farmer (farmer photo, farm photo, optional ID document photo,
-- farm GPS location), each tied to the consent the farmer gave. Photos live in the private `kyc-photos` bucket
-- (path `{agent_id}/{outbox_id}/{kind}.jpg`); this table records what each file is and where/when it was taken.
-- Rows are append-only for clients: agents can add rows for their own farmers, nobody can edit or delete them.

create table public.onboarding_captures (
  id uuid primary key,                       -- client-generated, so an offline retry is idempotent
  farmer_id uuid not null references public.profiles(id) on delete cascade,
  captured_by uuid not null references public.profiles(id),
  kind text not null check (kind in ('farmer_photo', 'farm_photo', 'id_document', 'farm_location')),
  storage_path text,
  latitude double precision,
  longitude double precision,
  accuracy_m real,
  captured_at timestamptz not null,
  consent_at timestamptz not null,
  consent_version text not null check (length(consent_version) between 1 and 40),
  created_at timestamptz not null default now(),
  constraint capture_file_matches_kind check ((kind = 'farm_location') = (storage_path is null)),
  constraint capture_coords_match_kind check ((kind = 'farm_location') = (latitude is not null and longitude is not null)),
  constraint capture_lat_range check (latitude is null or latitude between -90 and 90),
  constraint capture_lng_range check (longitude is null or longitude between -180 and 180),
  constraint capture_accuracy_sane check (accuracy_m is null or (accuracy_m >= 0 and accuracy_m < 100000)),
  -- the file must sit in the capturing agent's own folder, mirroring the storage policy
  constraint capture_path_in_own_folder check (storage_path is null or split_part(storage_path, '/', 1) = captured_by::text)
);

create index on public.onboarding_captures (farmer_id);
create index on public.onboarding_captures (captured_by);

-- True when the signed-in agent is the farmer's assigned agent. Definer so it does not depend on the agent's profile visibility.
create function public.is_my_farmer(p_farmer uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.profiles f
    join public.agents a on a.id = f.agent_id
    where f.id = p_farmer and a.profile_id = auth.uid()
  );
$$;
revoke all on function public.is_my_farmer(uuid) from public, anon;
grant execute on function public.is_my_farmer(uuid) to authenticated;

alter table public.onboarding_captures enable row level security;

create policy onboarding_captures_select on public.onboarding_captures for select to authenticated
using (
  public.is_admin()
  or captured_by = auth.uid()
  or (farmer_id = auth.uid() and kind <> 'id_document')   -- a farmer can see their own photos/location, never the ID scan record
);

create policy onboarding_captures_insert on public.onboarding_captures for insert to authenticated
with check (
  public.current_role() = 'agent'
  and captured_by = auth.uid()
  and public.is_my_farmer(farmer_id)
);

revoke all on public.onboarding_captures from anon, authenticated;
grant select, insert on public.onboarding_captures to authenticated;

-- Uploads are phone photos: cap size and type at the bucket so a bad client cannot store arbitrary files.
update storage.buckets
set file_size_limit = 3145728,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'kyc-photos';
