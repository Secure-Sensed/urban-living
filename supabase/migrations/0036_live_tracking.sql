-- 0036: live carrier position for an active shipment.
-- The carrier's phone sends its position while a job is accepted or on the road. The farmer, the agent on the deposit,
-- the receiving warehouse and admins can read the LATEST position of that one shipment, and only while it is live.
-- Nobody can read the table directly; everything goes through two functions that re-check who is asking.
-- Positions older than 30 days are deleted (see push_location).

create table public.location_pings (
  id bigint generated always as identity primary key,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  lat numeric(9,6) not null check (lat between 4.0 and 14.0),
  lng numeric(9,6) not null check (lng between 2.6 and 14.8),
  accuracy_m numeric check (accuracy_m is null or (accuracy_m >= 0 and accuracy_m <= 100000)),
  heading numeric check (heading is null or (heading >= 0 and heading <= 360)),
  speed_kmh numeric check (speed_kmh is null or (speed_kmh >= 0 and speed_kmh <= 300)),
  recorded_at timestamptz not null default now()
);
create index location_pings_shipment_time on public.location_pings (shipment_id, recorded_at desc);
create index location_pings_age on public.location_pings (recorded_at);
alter table public.location_pings enable row level security;
revoke all on public.location_pings from public, anon, authenticated;   -- no policies on purpose: functions only

-- Carrier only. Silently ignores a ping that arrives less than 4 seconds after the previous one.
create function public.push_location(p_shipment_id uuid, p_lat numeric, p_lng numeric, p_accuracy numeric default null,
  p_heading numeric default null, p_speed_kmh numeric default null) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.shipments; c public.carriers; last_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.shipments where id = p_shipment_id;
  if not found then raise exception 'not found' using errcode = '02000'; end if;
  select * into c from public.carriers where id = s.carrier_id;
  if c.profile_id is distinct from auth.uid() or c.status <> 'active' then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status not in ('accepted', 'picked_up') then raise exception 'this job is not active' using errcode = '22023'; end if;
  if p_lat is null or p_lng is null or p_lat not between 4.0 and 14.0 or p_lng not between 2.6 and 14.8 then
    raise exception 'that position is outside Nigeria' using errcode = '22023';
  end if;
  select max(recorded_at) into last_at from public.location_pings where shipment_id = s.id;
  if last_at is not null and last_at > now() - interval '4 seconds' then return false; end if;
  insert into public.location_pings (shipment_id, lat, lng, accuracy_m, heading, speed_kmh)
  values (s.id, p_lat, p_lng, p_accuracy, p_heading, p_speed_kmh);
  -- housekeeping: about one ping in 50 clears everything older than 30 days
  if random() < 0.02 then delete from public.location_pings where recorded_at < now() - interval '30 days'; end if;
  return true;
end $$;

-- Latest position of a LIVE shipment, for anyone allowed to view that shipment. Null when none or not live.
create function public.shipment_location(p_shipment_id uuid) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare s public.shipments; p public.location_pings;
begin
  select * into s from public.shipments where id = p_shipment_id;
  if not found then return null; end if;
  if not public._can_view_shipment(s) then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status not in ('accepted', 'picked_up') then return null; end if;
  select * into p from public.location_pings where shipment_id = s.id order by recorded_at desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('lat', p.lat, 'lng', p.lng, 'accuracy_m', p.accuracy_m, 'heading', p.heading,
    'speed_kmh', p.speed_kmh, 'recorded_at', p.recorded_at, 'age_s', greatest(0, extract(epoch from (now() - p.recorded_at))::int));
end $$;

revoke all on function public.push_location(uuid, numeric, numeric, numeric, numeric, numeric), public.shipment_location(uuid) from public, anon;
grant execute on function public.push_location(uuid, numeric, numeric, numeric, numeric, numeric), public.shipment_location(uuid) to authenticated;
