-- Phase 4: agent onboarding captures a KYC photo of the farmer. Objects are
-- stored as `{agent_profile_id}/{local_outbox_id}/{filename}` -- keyed by
-- the *agent's own* id rather than the farmer's, because the farmer's
-- profile doesn't exist yet at capture time (it's created later, possibly
-- offline-then-synced, via the onboard-farmer Edge Function) whereas the
-- agent's own auth.uid() is always known client-side.
insert into storage.buckets (id, name, public)
values ('kyc-photos', 'kyc-photos', false)
on conflict (id) do nothing;

create policy kyc_photos_select on storage.objects for select to authenticated
using (
  bucket_id = 'kyc-photos'
  and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
);

create policy kyc_photos_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'kyc-photos'
  and public.current_role() = 'agent'
  and (storage.foldername(name))[1] = auth.uid()::text
);
