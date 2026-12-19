-- The matching engine ranks by distance from the farmer, but nothing in the
-- Phase 1 schema records where a farmer actually is. Captured client-side
-- (browser Geolocation API) at the moment a deposit intent is submitted --
-- field-first, matches how a farmer/agent would really use this in the
-- field -- and persisted here so a match can be recomputed or audited later
-- without needing a fresh location fix.
alter table public.deposits
  add column lat numeric(9,6),
  add column lng numeric(9,6);
