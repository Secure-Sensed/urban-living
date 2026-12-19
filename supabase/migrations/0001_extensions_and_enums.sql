create extension if not exists "pgcrypto";
create extension if not exists "uuid-ossp";

create type user_role as enum ('farmer','agent','operator','merchant','financier','admin');
create type kyc_status_type as enum ('pending','verified','rejected');
create type organisation_type as enum ('merchant','financier','cooperative');
create type deposit_status as enum (
  'submitted','matched','in_transit','arrived','graded','signed','receipt_issued','disbursed','rejected'
);
create type receipt_status as enum ('active','allocated','redeemed','cancelled');
create type invoice_status as enum (
  'draft','issued','financing_requested','financed','settled','overdue','disputed'
);

-- Reused by every table below that carries an updated_at column.
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
