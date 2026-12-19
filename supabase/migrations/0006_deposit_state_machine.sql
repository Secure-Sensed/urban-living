-- Enforces the deposit status state machine at the database level so it
-- holds regardless of which surface (web/mobile) or role is writing:
--   submitted -> matched -> in_transit -> arrived -> graded -> signed
--     -> receipt_issued -> disbursed
--   any of submitted..arrived -> rejected
-- Farmers/agents may only touch a deposit while it's still `submitted`
-- (before an operator has taken custody of the flow); everything from
-- `matched` onward is operator/system-driven.

create function public.enforce_deposit_status_transition()
returns trigger
language plpgsql
as $$
declare
  v_allowed boolean := false;
begin
  if tg_op = 'INSERT' then
    return new;
  end if;

  if old.status = new.status then
    return new;
  end if;

  v_allowed := (old.status, new.status) in (
    ('submitted','matched'), ('submitted','rejected'),
    ('matched','in_transit'), ('matched','rejected'),
    ('in_transit','arrived'), ('in_transit','rejected'),
    ('arrived','graded'), ('arrived','rejected'),
    ('graded','signed'),
    ('signed','receipt_issued'),
    ('receipt_issued','disbursed')
  );

  if not v_allowed then
    raise exception 'invalid deposit status transition: % -> %', old.status, new.status;
  end if;

  if public.current_role() in ('farmer','agent') and old.status <> 'submitted' then
    raise exception 'farmers/agents may only modify a deposit while it is still submitted';
  end if;

  return new;
end;
$$;

create trigger deposits_enforce_status_transition
  before update on public.deposits
  for each row execute function public.enforce_deposit_status_transition();
