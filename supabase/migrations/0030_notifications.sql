-- Phase M1a: in-app notifications.
--
-- Rows are written only by the trigger functions below (security definer); clients can read their
-- own rows and set read_at, nothing else. Every trigger swallows its own errors so a notification
-- problem can never block a deposit status change or a KYC decision.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_user_recent_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select using (user_id = auth.uid());

create policy notifications_mark_read_own on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Least privilege: clients may read, and may change read_at only. No insert, no delete.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Internal writer. Not callable by clients.
create function public.create_notification(
  p_user_id uuid, p_kind text, p_title text, p_body text default '', p_link text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, link)
  values (p_user_id, p_kind, p_title, coalesce(p_body, ''), p_link);
end;
$$;

revoke all on function public.create_notification(uuid, text, text, text, text) from public, anon, authenticated;

-- Deposit status changes -> farmer, the agent who captured it, and (on match) the warehouse operators.
create function public.notify_deposit_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commodity text;
  v_title text;
  v_body text;
  v_link text := '/deposits/' || new.id;
  v_operator uuid;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  select name into v_commodity from public.commodities where id = new.commodity_id;
  v_commodity := coalesce(v_commodity, 'produce');

  case new.status
    when 'matched' then
      v_title := 'Deposit matched to a warehouse';
      v_body := 'Your ' || v_commodity || ' deposit has been matched. Open it to see where to deliver.';
    when 'in_transit' then
      v_title := 'Deposit in transit';
      v_body := 'Your ' || v_commodity || ' is on its way to the warehouse.';
    when 'arrived' then
      v_title := 'Deposit arrived';
      v_body := 'Your ' || v_commodity || ' has arrived and is waiting to be graded.';
    when 'graded' then
      v_title := 'Deposit graded';
      v_body := 'Your ' || v_commodity || ' has been weighed and graded.';
    when 'signed' then
      v_title := 'Deposit signed off';
      v_body := 'The warehouse has signed off your ' || v_commodity || ' deposit.';
    when 'receipt_issued' then
      v_title := 'Your warehouse receipt is ready';
      v_body := 'A receipt has been issued for your ' || v_commodity || '. You can view it under Receipts.';
      v_link := '/receipts';
    when 'disbursed' then
      v_title := 'Payment sent';
      v_body := 'Payment for your ' || v_commodity || ' deposit has been sent.';
    when 'rejected' then
      v_title := 'Deposit not accepted';
      v_body := 'Your ' || v_commodity || ' deposit was not accepted. Open it for details.';
    else
      return new;
  end case;

  perform public.create_notification(new.farmer_id, 'deposit.' || new.status, v_title, v_body, v_link);
  if new.agent_id is not null and new.agent_id is distinct from new.farmer_id then
    perform public.create_notification(new.agent_id, 'deposit.' || new.status, v_title, v_body, v_link);
  end if;

  if new.status = 'matched' and new.matched_warehouse_id is not null then
    for v_operator in
      select id from public.profiles
      where role = 'operator' and assigned_warehouse_id = new.matched_warehouse_id
    loop
      perform public.create_notification(
        v_operator, 'deposit.incoming', 'New deposit incoming',
        'A ' || v_commodity || ' deposit has been matched to your warehouse.', '/operator/deposits/' || new.id);
    end loop;
  end if;

  return new;
exception when others then
  raise warning 'notify_deposit_status_change failed: %', sqlerrm;
  return new;
end;
$$;

create trigger deposits_notify_status_change
  after update of status on public.deposits
  for each row execute function public.notify_deposit_status_change();

-- KYC decisions -> the person concerned.
create function public.notify_kyc_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kyc_status is not distinct from old.kyc_status then
    return new;
  end if;
  if new.kyc_status = 'verified' then
    perform public.create_notification(new.id, 'kyc.verified', 'Your account is verified',
      'Your identity check is complete. You can now use all features.', null);
  elsif new.kyc_status = 'rejected' then
    perform public.create_notification(new.id, 'kyc.rejected', 'Verification not approved',
      'We could not verify your details. Please contact support or your field agent.', null);
  end if;
  return new;
exception when others then
  raise warning 'notify_kyc_status_change failed: %', sqlerrm;
  return new;
end;
$$;

create trigger profiles_notify_kyc_change
  after update of kyc_status on public.profiles
  for each row execute function public.notify_kyc_status_change();

-- Live updates: the realtime service honours RLS, so each user only receives their own rows.
alter publication supabase_realtime add table public.notifications;
