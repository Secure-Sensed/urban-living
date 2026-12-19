-- Phase 3: carriers (bike, tricycle, van, truck) and shipment booking.
--
-- A farmer (or their agent) books a carrier for a matched deposit. The carrier accepts, collects the produce using a
-- pickup code the farmer holds, and delivers it to the matched warehouse. Every step is validated by the database:
-- capacity, value limit, fare, location checks, code checks. Clients never write shipments directly; they call the
-- functions below, which re-check who is calling and what state the shipment is in.
--
-- Privacy: the farm's exact location and the farmer's phone reach a carrier only AFTER the carrier accepts.
-- The pickup code is never readable by the carrier.

-- ------------------------------------------------------------------ helpers
create function public.haversine_km(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric)
returns numeric language sql immutable parallel safe as $$
  select (2 * 6371 * asin(sqrt(least(1,
    power(sin(radians(b_lat - a_lat) / 2), 2)
    + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2)))))::numeric
$$;

-- NULL-safe authorisation helpers. SQL's "x = NULL" is NULL, not false, and "NOT NULL" is NULL, which an IF treats as
-- false: so a plain "not (a = uid or b = uid)" check silently lets everyone through whenever b is NULL (e.g. a deposit
-- with no agent). Every permission test below goes through these, which always return a real true or false.
create function public._is_deposit_party(d public.deposits) returns boolean language sql stable set search_path = public, pg_temp as $$
  select auth.uid() is not null and (d.farmer_id = auth.uid() or coalesce(d.agent_id = auth.uid(), false) or coalesce(public.is_admin(), false))
$$;
-- ------------------------------------------------------------------ carriers
create table public.carriers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('bike', 'tricycle', 'van', 'truck')),
  vehicle_label text not null check (char_length(vehicle_label) between 2 and 60),
  plate_number text check (plate_number is null or char_length(plate_number) between 3 and 15),
  capacity_kg numeric(10,2) not null check (capacity_kg > 0),
  max_value_ngn numeric(14,2) not null check (max_value_ngn > 0),
  base_state text not null check (char_length(base_state) between 2 and 40),
  base_lga text not null check (char_length(base_lga) between 2 and 60),
  base_lat numeric(9,6) check (base_lat is null or base_lat between 4.0 and 14.0),
  base_lng numeric(9,6) check (base_lng is null or base_lng between 2.6 and 14.8),
  rate_per_km_ngn numeric(8,2) not null check (rate_per_km_ngn between 20 and 2000),
  min_fare_ngn numeric(10,2) not null check (min_fare_ngn between 200 and 100000),
  available boolean not null default false,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A bike cannot claim a truck's load: limits per vehicle type.
  constraint carriers_limits_by_type check (
    (vehicle_type = 'bike'     and capacity_kg <= 100   and max_value_ngn <= 200000) or
    (vehicle_type = 'tricycle' and capacity_kg <= 1000  and max_value_ngn <= 1500000) or
    (vehicle_type = 'van'      and capacity_kg <= 3000  and max_value_ngn <= 6000000) or
    (vehicle_type = 'truck'    and capacity_kg <= 30000 and max_value_ngn <= 60000000)
  )
);

create function public.carriers_guard() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  -- Only an approved account can go online. (Approval = the admin's KYC verification.)
  if new.available and not exists (select 1 from public.profiles p where p.id = new.profile_id and p.kyc_status = 'verified') then
    raise exception 'your account has not been approved yet' using errcode = '42501';
  end if;
  if new.available and new.status <> 'active' then
    raise exception 'this carrier account is suspended' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger carriers_guard before insert or update on public.carriers for each row execute function public.carriers_guard();

alter table public.carriers enable row level security;
create policy carriers_select on public.carriers for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy carriers_insert on public.carriers for insert to authenticated
  with check (profile_id = auth.uid() and public.current_role() = 'logistics');
create policy carriers_update on public.carriers for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
revoke all on public.carriers from anon, authenticated;
grant select on public.carriers to authenticated;
-- Column-level: a carrier can edit their own details but never their own `status` (suspension is an admin action).
grant insert (profile_id, vehicle_type, vehicle_label, plate_number, capacity_kg, max_value_ngn, base_state, base_lga, base_lat, base_lng, rate_per_km_ngn, min_fare_ngn, available) on public.carriers to authenticated;
grant update (vehicle_type, vehicle_label, plate_number, capacity_kg, max_value_ngn, base_state, base_lga, base_lat, base_lng, rate_per_km_ngn, min_fare_ngn, available) on public.carriers to authenticated;

-- ------------------------------------------------------------------ shipments
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  deposit_id uuid not null references public.deposits(id),
  carrier_id uuid not null references public.carriers(id),
  farmer_id uuid not null references public.profiles(id),
  warehouse_id uuid not null references public.warehouses(id),
  status text not null default 'requested' check (status in ('requested', 'accepted', 'declined', 'cancelled', 'picked_up', 'delivered')),
  pickup_lat numeric(9,6) not null,
  pickup_lng numeric(9,6) not null,
  pickup_note text check (pickup_note is null or char_length(pickup_note) <= 200),
  distance_km numeric(8,2) not null check (distance_km > 0),
  fare_ngn numeric(10,2) not null check (fare_ngn > 0),
  weight_kg numeric(12,2) not null,
  cargo_value_ngn numeric(14,2) not null,
  pickup_attempts integer not null default 0,
  pickup_photo_path text,
  delivery_photo_path text,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One live shipment per deposit; a declined or cancelled one can be rebooked.
create unique index shipments_one_live_per_deposit on public.shipments (deposit_id) where status in ('requested', 'accepted', 'picked_up');
create index shipments_carrier_idx on public.shipments (carrier_id, created_at desc);
create index shipments_farmer_idx on public.shipments (farmer_id, created_at desc);

-- The pickup code lives apart, with no client access at all (read only through my_pickup_code).
create table public.shipment_secrets (
  shipment_id uuid primary key references public.shipments(id) on delete cascade,
  pickup_code text not null
);
alter table public.shipment_secrets enable row level security;
revoke all on public.shipment_secrets from anon, authenticated;

-- Append-only trail of what happened, who did it and where.
create table public.shipment_events (
  id bigint generated always as identity primary key,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  actor_id uuid,
  kind text not null,
  lat numeric(9,6),
  lng numeric(9,6),
  created_at timestamptz not null default now()
);
create index shipment_events_shipment_idx on public.shipment_events (shipment_id, created_at);
alter table public.shipment_events enable row level security;

alter table public.shipments enable row level security;
-- Reads: the farmer, their agent, the receiving warehouse's operators, admins. Carriers read through carrier_jobs()
-- so the farm location stays hidden until they accept.
create policy shipments_select on public.shipments for select to authenticated using (
  farmer_id = auth.uid()
  or public.is_admin()
  or exists (select 1 from public.deposits d where d.id = shipments.deposit_id and d.agent_id = auth.uid())
  or warehouse_id = public.current_warehouse_id()
);
create policy shipment_events_select on public.shipment_events for select to authenticated using (
  exists (select 1 from public.shipments s where s.id = shipment_events.shipment_id and (
    s.farmer_id = auth.uid() or public.is_admin() or s.warehouse_id = public.current_warehouse_id()
    or exists (select 1 from public.deposits d where d.id = s.deposit_id and d.agent_id = auth.uid())))
);
revoke all on public.shipments, public.shipment_events from anon, authenticated;
grant select on public.shipments, public.shipment_events to authenticated;

-- ------------------------------------------------------------------ internal helpers
create function public._can_view_shipment(s public.shipments) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and (
    s.farmer_id = auth.uid()
    or coalesce(public.is_admin(), false)
    or coalesce(s.warehouse_id = public.current_warehouse_id(), false)
    or exists (select 1 from public.carriers c where c.id = s.carrier_id and c.profile_id = auth.uid())
    or exists (select 1 from public.deposits d where d.id = s.deposit_id and d.agent_id = auth.uid()))
$$;

create function public._notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.create_notification(p_user, p_kind, p_title, p_body, p_link);
exception when others then
  raise warning 'notify failed: %', sqlerrm;  -- a notification problem must never block a booking
end $$;
revoke all on function public._notify(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public._is_deposit_party(public.deposits), public._can_view_shipment(public.shipments) from public, anon;
grant execute on function public._is_deposit_party(public.deposits), public._can_view_shipment(public.shipments) to authenticated;

create function public._fare(p_rate numeric, p_min numeric, p_km numeric) returns numeric language sql immutable as $$
  select greatest(p_min, ceil(p_rate * p_km / 50) * 50)
$$;
create function public._road_km(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric) returns numeric language sql immutable as $$
  select greatest(1, round(public.haversine_km(a_lat, a_lng, b_lat, b_lng) * 1.3, 1))  -- roads are longer than the straight line
$$;

-- What a viewer is allowed to see of a shipment. A carrier sees no farm coordinates, farmer name or phone until accepted.
create function public._shipment_json(s public.shipments, p_viewer uuid) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  c public.carriers; cp public.profiles; fp public.profiles; w public.warehouses; d public.deposits;
  v_crop text; v_is_carrier boolean; v_open boolean;
begin
  select * into c from public.carriers where id = s.carrier_id;
  select * into cp from public.profiles where id = c.profile_id;
  select * into fp from public.profiles where id = s.farmer_id;
  select * into w from public.warehouses where id = s.warehouse_id;
  select * into d from public.deposits where id = s.deposit_id;
  select name into v_crop from public.commodities where id = d.commodity_id;
  v_is_carrier := (c.profile_id = p_viewer);
  v_open := s.status in ('accepted', 'picked_up', 'delivered');
  return jsonb_build_object(
    'id', s.id, 'status', s.status, 'deposit_id', s.deposit_id, 'crop', v_crop,
    'weight_kg', s.weight_kg, 'cargo_value_ngn', s.cargo_value_ngn, 'fare_ngn', s.fare_ngn, 'distance_km', s.distance_km,
    'pickup_note', s.pickup_note, 'attempts_left', greatest(0, 5 - s.pickup_attempts),
    'requested_at', s.requested_at, 'accepted_at', s.accepted_at, 'picked_up_at', s.picked_up_at,
    'delivered_at', s.delivered_at, 'closed_at', s.closed_at, 'cancel_reason', s.cancel_reason,
    'pickup_area', jsonb_build_object('state', fp.state, 'lga', fp.lga),
    'pickup', case when (not v_is_carrier) or v_open then jsonb_build_object('lat', s.pickup_lat, 'lng', s.pickup_lng) else null end,
    'warehouse', jsonb_build_object('name', w.name, 'state', w.state, 'lga', w.lga,
        'lat', case when (not v_is_carrier) or v_open then w.lat else null end,
        'lng', case when (not v_is_carrier) or v_open then w.lng else null end),
    'farmer', case when (not v_is_carrier) or v_open then jsonb_build_object('name', fp.full_name, 'phone', fp.phone) else null end,
    'carrier', jsonb_build_object('name', cp.full_name, 'vehicle_type', c.vehicle_type, 'vehicle_label', c.vehicle_label,
        'capacity_kg', c.capacity_kg,
        'phone', case when v_open or v_is_carrier then cp.phone else null end,
        'plate', case when v_open or v_is_carrier then c.plate_number else null end)
  );
end $$;
revoke all on function public._shipment_json(public.shipments, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ client functions
-- Carriers a farmer can book for this deposit: approved, online, load and value fit, near enough, cheapest first.
create function public.list_eligible_carriers(p_deposit_id uuid)
returns table (carrier_id uuid, name text, vehicle_type text, vehicle_label text, capacity_kg numeric,
               to_pickup_km numeric, distance_km numeric, fare_ngn numeric, weight_kg numeric, cargo_value_ngn numeric)
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare
  d public.deposits; w public.warehouses; v_ref numeric; v_value numeric; v_km numeric; v_state text;
begin
  select * into d from public.deposits where id = p_deposit_id;
  if not found or not public._is_deposit_party(d) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if d.status <> 'matched' or d.matched_warehouse_id is null then
    raise exception 'this deposit is not ready for a carrier yet' using errcode = '22023';
  end if;
  if d.lat is null or d.lng is null then
    raise exception 'the farm location is needed to find carriers' using errcode = '22023';
  end if;
  if exists (select 1 from public.shipments s where s.deposit_id = d.id and s.status in ('requested', 'accepted', 'picked_up')) then
    raise exception 'a carrier is already booked for this deposit' using errcode = '22023';
  end if;
  select * into w from public.warehouses where id = d.matched_warehouse_id;
  select reference_price_ngn_per_kg into v_ref from public.commodities where id = d.commodity_id;
  v_value := d.estimated_qty * coalesce(d.asking_price_ngn_per_kg, v_ref);
  v_km := public._road_km(d.lat, d.lng, w.lat, w.lng);
  select state into v_state from public.profiles where id = d.farmer_id;
  return query
    select c.id, p.full_name, c.vehicle_type, c.vehicle_label, c.capacity_kg,
           case when c.base_lat is not null then round(public.haversine_km(c.base_lat, c.base_lng, d.lat, d.lng), 1) end,
           v_km, public._fare(c.rate_per_km_ngn, c.min_fare_ngn, v_km), d.estimated_qty, round(v_value, 0)
    from public.carriers c join public.profiles p on p.id = c.profile_id
    where c.status = 'active' and c.available and p.kyc_status = 'verified'
      and c.capacity_kg >= d.estimated_qty and c.max_value_ngn >= v_value
      and (case when c.base_lat is not null then public.haversine_km(c.base_lat, c.base_lng, d.lat, d.lng) <= 100
                else c.base_state = v_state end)
    order by 8, 6 nulls last
    limit 20;
end $$;

create function public.request_shipment(p_deposit_id uuid, p_carrier_id uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.deposits; w public.warehouses; c public.carriers; cp public.profiles;
  v_ref numeric; v_value numeric; v_km numeric; v_id uuid; v_crop text; v_fare numeric; v_state text;
begin
  select * into d from public.deposits where id = p_deposit_id for update;
  if not found or not public._is_deposit_party(d) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if d.status <> 'matched' or d.matched_warehouse_id is null then raise exception 'this deposit is not ready for a carrier yet' using errcode = '22023'; end if;
  if d.lat is null or d.lng is null then raise exception 'the farm location is needed to book a carrier' using errcode = '22023'; end if;
  if p_note is not null and char_length(p_note) > 200 then raise exception 'the pickup note is too long' using errcode = '22023'; end if;
  if exists (select 1 from public.shipments s where s.deposit_id = d.id and s.status in ('requested', 'accepted', 'picked_up')) then
    raise exception 'a carrier is already booked for this deposit' using errcode = '22023';
  end if;
  select * into c from public.carriers where id = p_carrier_id;
  select * into cp from public.profiles where id = c.profile_id;
  select * into w from public.warehouses where id = d.matched_warehouse_id;
  select reference_price_ngn_per_kg, name into v_ref, v_crop from public.commodities where id = d.commodity_id;
  v_value := d.estimated_qty * coalesce(d.asking_price_ngn_per_kg, v_ref);
  select state into v_state from public.profiles where id = d.farmer_id;
  if not found or c.status <> 'active' or not c.available or cp.kyc_status <> 'verified'
     or c.capacity_kg < d.estimated_qty or c.max_value_ngn < v_value
     or not (case when c.base_lat is not null then public.haversine_km(c.base_lat, c.base_lng, d.lat, d.lng) <= 100 else c.base_state = v_state end) then
    raise exception 'that carrier cannot take this load' using errcode = '22023';
  end if;
  v_km := public._road_km(d.lat, d.lng, w.lat, w.lng);
  v_fare := public._fare(c.rate_per_km_ngn, c.min_fare_ngn, v_km);
  insert into public.shipments (deposit_id, carrier_id, farmer_id, warehouse_id, pickup_lat, pickup_lng, pickup_note, distance_km, fare_ngn, weight_kg, cargo_value_ngn)
  values (d.id, c.id, d.farmer_id, w.id, d.lat, d.lng, nullif(btrim(p_note), ''), v_km, v_fare, d.estimated_qty, round(v_value, 0))
  returning id into v_id;
  insert into public.shipment_secrets (shipment_id, pickup_code) values (v_id, lpad((floor(random() * 10000))::int::text, 4, '0'));
  insert into public.shipment_events (shipment_id, actor_id, kind, lat, lng) values (v_id, auth.uid(), 'requested', d.lat, d.lng);
  perform public._notify(c.profile_id, 'shipment.requested', 'New pickup request',
    round(d.estimated_qty)::text || ' kg of ' || coalesce(v_crop, 'produce') || ', ' || v_km::text || ' km, fare ₦' || v_fare::text || '. Open it to accept or decline.', '/jobs/' || v_id);
  return v_id;
end $$;

create function public.respond_shipment(p_shipment_id uuid, p_accept boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.shipments; c public.carriers; v_crop text; d public.deposits;
begin
  select * into s from public.shipments where id = p_shipment_id for update;
  if not found then raise exception 'not found' using errcode = '02000'; end if;
  select * into c from public.carriers where id = s.carrier_id;
  if c.profile_id <> auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status <> 'requested' then raise exception 'this request is no longer open' using errcode = '22023'; end if;
  select * into d from public.deposits where id = s.deposit_id;
  select name into v_crop from public.commodities where id = d.commodity_id;
  if p_accept then
    update public.shipments set status = 'accepted', accepted_at = now(), updated_at = now() where id = s.id;
    insert into public.shipment_events (shipment_id, actor_id, kind) values (s.id, auth.uid(), 'accepted');
    perform public._notify(s.farmer_id, 'shipment.accepted', 'Carrier accepted', 'Your carrier is on the way to collect the ' || coalesce(v_crop, 'produce') || '. Open it for the pickup code.', '/shipments/' || s.id);
    if d.agent_id is not null and d.agent_id <> s.farmer_id then perform public._notify(d.agent_id, 'shipment.accepted', 'Carrier accepted', 'A carrier accepted the pickup.', '/shipments/' || s.id); end if;
  else
    update public.shipments set status = 'declined', closed_at = now(), cancel_reason = left(nullif(btrim(p_reason), ''), 200), updated_at = now() where id = s.id;
    insert into public.shipment_events (shipment_id, actor_id, kind) values (s.id, auth.uid(), 'declined');
    perform public._notify(s.farmer_id, 'shipment.declined', 'Carrier unavailable', 'The carrier could not take your pickup. Choose another carrier.', '/deposits/' || s.deposit_id);
  end if;
  return public._shipment_json((select x from public.shipments x where x.id = s.id), auth.uid());
end $$;

create function public.cancel_shipment(p_shipment_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.shipments; c public.carriers; d public.deposits; v_other uuid; v_by_carrier boolean;
begin
  select * into s from public.shipments where id = p_shipment_id for update;
  if not found then raise exception 'not found' using errcode = '02000'; end if;
  select * into c from public.carriers where id = s.carrier_id;
  select * into d from public.deposits where id = s.deposit_id;
  v_by_carrier := (c.profile_id = auth.uid());
  if not (v_by_carrier or public._is_deposit_party(d)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status not in ('requested', 'accepted') then raise exception 'it is too late to cancel this pickup' using errcode = '22023'; end if;
  update public.shipments set status = 'cancelled', closed_at = now(), cancel_reason = left(nullif(btrim(p_reason), ''), 200), updated_at = now() where id = s.id;
  insert into public.shipment_events (shipment_id, actor_id, kind) values (s.id, auth.uid(), 'cancelled');
  v_other := case when v_by_carrier then s.farmer_id else c.profile_id end;
  perform public._notify(v_other, 'shipment.cancelled', 'Pickup cancelled', case when v_by_carrier then 'The carrier cancelled. Choose another carrier.' else 'The farmer cancelled this pickup.' end,
    case when v_by_carrier then '/deposits/' || s.deposit_id else '/jobs/' || s.id end);
  return public._shipment_json((select x from public.shipments x where x.id = s.id), auth.uid());
end $$;

-- The code the farmer reads out to the carrier at pickup. Only the farmer or their agent, only while it matters.
create function public.my_pickup_code(p_shipment_id uuid) returns text
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare s public.shipments; d public.deposits; v text;
begin
  select * into s from public.shipments where id = p_shipment_id;
  if not found then raise exception 'not found' using errcode = '02000'; end if;
  select * into d from public.deposits where id = s.deposit_id;
  if not (s.farmer_id = auth.uid() or coalesce(d.agent_id = auth.uid(), false)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status not in ('requested', 'accepted') then return null; end if;
  select pickup_code into v from public.shipment_secrets where shipment_id = s.id;
  return v;
end $$;

create function public.confirm_pickup(p_shipment_id uuid, p_code text, p_lat numeric, p_lng numeric, p_photo_path text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.shipments; c public.carriers; v_code text; v_left int;
begin
  select * into s from public.shipments where id = p_shipment_id for update;
  if not found then raise exception 'not found' using errcode = '02000'; end if;
  select * into c from public.carriers where id = s.carrier_id;
  if c.profile_id <> auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status <> 'accepted' then raise exception 'this pickup is not ready for collection' using errcode = '22023'; end if;
  if p_lat is null or p_lng is null then raise exception 'your location is needed to confirm the pickup' using errcode = '22023'; end if;
  if p_photo_path is null or split_part(p_photo_path, '/', 1) <> auth.uid()::text then raise exception 'a photo of the loaded produce is needed' using errcode = '22023'; end if;
  if public.haversine_km(p_lat, p_lng, s.pickup_lat, s.pickup_lng) > 2 then
    raise exception 'you are too far from the pickup point' using errcode = '22023';
  end if;
  if s.pickup_attempts >= 5 then return jsonb_build_object('ok', false, 'error', 'locked', 'attempts_left', 0); end if;
  select pickup_code into v_code from public.shipment_secrets where shipment_id = s.id;
  if p_code is distinct from v_code then
    update public.shipments set pickup_attempts = pickup_attempts + 1, updated_at = now() where id = s.id;
    insert into public.shipment_events (shipment_id, actor_id, kind, lat, lng) values (s.id, auth.uid(), 'wrong_code', p_lat, p_lng);
    v_left := greatest(0, 4 - s.pickup_attempts);
    if v_left = 0 then perform public._notify(s.farmer_id, 'shipment.locked', 'Pickup code locked', 'Too many wrong codes were entered. Cancel and choose another carrier if this was not you.', '/shipments/' || s.id); end if;
    return jsonb_build_object('ok', false, 'error', case when v_left = 0 then 'locked' else 'wrong_code' end, 'attempts_left', v_left);
  end if;
  update public.shipments set status = 'picked_up', picked_up_at = now(), pickup_photo_path = p_photo_path, updated_at = now() where id = s.id;
  update public.deposits set status = 'in_transit' where id = s.deposit_id and status = 'matched';
  insert into public.shipment_events (shipment_id, actor_id, kind, lat, lng) values (s.id, auth.uid(), 'picked_up', p_lat, p_lng);
  perform public._notify(s.farmer_id, 'shipment.picked_up', 'Produce collected', 'Your carrier has collected the produce and is heading to the warehouse.', '/shipments/' || s.id);
  return jsonb_build_object('ok', true);
end $$;

create function public.confirm_delivery(p_shipment_id uuid, p_lat numeric, p_lng numeric, p_photo_path text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.shipments; c public.carriers; w public.warehouses;
begin
  select * into s from public.shipments where id = p_shipment_id for update;
  if not found then raise exception 'not found' using errcode = '02000'; end if;
  select * into c from public.carriers where id = s.carrier_id;
  if c.profile_id <> auth.uid() then raise exception 'not allowed' using errcode = '42501'; end if;
  if s.status <> 'picked_up' then raise exception 'this load has not been collected yet' using errcode = '22023'; end if;
  if p_lat is null or p_lng is null then raise exception 'your location is needed to confirm the delivery' using errcode = '22023'; end if;
  if p_photo_path is null or split_part(p_photo_path, '/', 1) <> auth.uid()::text then raise exception 'a photo at the warehouse is needed' using errcode = '22023'; end if;
  select * into w from public.warehouses where id = s.warehouse_id;
  if public.haversine_km(p_lat, p_lng, w.lat, w.lng) > 0.5 then raise exception 'you are not at the warehouse yet' using errcode = '22023'; end if;
  update public.shipments set status = 'delivered', delivered_at = now(), closed_at = now(), delivery_photo_path = p_photo_path, updated_at = now() where id = s.id;
  update public.deposits set status = 'arrived' where id = s.deposit_id and status = 'in_transit';
  insert into public.shipment_events (shipment_id, actor_id, kind, lat, lng) values (s.id, auth.uid(), 'delivered', p_lat, p_lng);
  perform public._notify(s.farmer_id, 'shipment.delivered', 'Delivered to the warehouse', 'Your produce reached the warehouse and is waiting to be graded.', '/deposits/' || s.deposit_id);
  return jsonb_build_object('ok', true);
end $$;

-- One shipment, shown as the caller is allowed to see it.
create function public.shipment_view(p_shipment_id uuid) returns jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare s public.shipments; c public.carriers; d public.deposits;
begin
  select * into s from public.shipments where id = p_shipment_id;
  if not found then return null; end if;
  select * into c from public.carriers where id = s.carrier_id;
  select * into d from public.deposits where id = s.deposit_id;
  if not public._can_view_shipment(s) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return public._shipment_json(s, auth.uid());
end $$;

-- The caller's own shipments: a carrier's jobs, or a farmer's / agent's bookings.
create function public.my_shipments() returns setof jsonb
language plpgsql security definer stable set search_path = public, pg_temp as $$
declare s public.shipments;
begin
  for s in
    select x.* from public.shipments x
    where x.carrier_id in (select id from public.carriers where profile_id = auth.uid())
       or x.farmer_id = auth.uid()
       or exists (select 1 from public.deposits d where d.id = x.deposit_id and d.agent_id = auth.uid())
    order by x.created_at desc limit 100
  loop
    return next public._shipment_json(s, auth.uid());
  end loop;
end $$;

revoke all on function public.list_eligible_carriers(uuid), public.request_shipment(uuid, uuid, text), public.respond_shipment(uuid, boolean, text),
  public.cancel_shipment(uuid, text), public.my_pickup_code(uuid), public.confirm_pickup(uuid, text, numeric, numeric, text),
  public.confirm_delivery(uuid, numeric, numeric, text), public.shipment_view(uuid), public.my_shipments() from public, anon;
grant execute on function public.list_eligible_carriers(uuid), public.request_shipment(uuid, uuid, text), public.respond_shipment(uuid, boolean, text),
  public.cancel_shipment(uuid, text), public.my_pickup_code(uuid), public.confirm_pickup(uuid, text, numeric, numeric, text),
  public.confirm_delivery(uuid, numeric, numeric, text), public.shipment_view(uuid), public.my_shipments() to authenticated;

-- ------------------------------------------------------------------ proof photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shipment-photos', 'shipment-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy shipment_photos_insert on storage.objects for insert to authenticated
with check (bucket_id = 'shipment-photos' and public.current_role() = 'logistics' and (storage.foldername(name))[1] = auth.uid()::text);
create policy shipment_photos_select on storage.objects for select to authenticated
using (bucket_id = 'shipment-photos' and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text
  or exists (select 1 from public.shipments s where (s.pickup_photo_path = name or s.delivery_photo_path = name)
       and (s.farmer_id = auth.uid() or s.warehouse_id = public.current_warehouse_id()))));
