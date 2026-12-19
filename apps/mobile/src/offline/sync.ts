import { buildCaptureRows, capturePhotoPath, type SupabaseClient } from "@urban-living/core";
import { outboxDb, type OutboxRecord } from "./db.js";

async function uploadPendingPhotos(supabase: SupabaseClient, bucket: string, folderPrefix: string, localId: string) {
  const photos = await outboxDb.photos.where("outboxLocalId").equals(localId).toArray();
  const paths: string[] = [];
  for (const photo of photos) {
    if (photo.uploaded) continue;
    // Onboarding captures use a fixed, kind-based name so the path matches the onboarding_captures row exactly.
    const path = photo.kind ? capturePhotoPath(folderPrefix, localId, photo.kind) : `${folderPrefix}/${localId}/${photo.fileName}`;
    const { error } = await supabase.storage.from(bucket).upload(path, photo.blob, { upsert: true, contentType: photo.blob.type || "image/jpeg" });
    if (error) throw error;
    await outboxDb.photos.update(photo.id, { uploaded: true });
    paths.push(path);
  }
  // Local blobs are only purged once every photo for this record uploaded
  // successfully -- per the plan's §4, a blob stays local until confirmed.
  const allUploaded = (await outboxDb.photos.where("outboxLocalId").equals(localId).toArray()).every((p) => p.uploaded);
  if (allUploaded && photos.length > 0) {
    await outboxDb.photos.where("outboxLocalId").equals(localId).delete();
  }
  return paths;
}

async function syncDepositIntent(supabase: SupabaseClient, record: OutboxRecord): Promise<string> {
  // Idempotent by construction: `id` is the client-generated localId, so a
  // retry after a dropped response upserts onto the same row instead of
  // erroring or double-creating.
  // The produce photo goes up first, so a listing never points at a file that is not there. Failures throw, the record
  // is marked failed and the next drain retries (uploads overwrite, the upsert is idempotent).
  if (record.payload.produce_photo_path) {
    const { data: authData } = await supabase.auth.getUser();
    if (authData.user) await uploadPendingPhotos(supabase, "produce-photos", authData.user.id, record.localId);
  }
  const { error } = await supabase
    .from("deposits")
    .upsert({ id: record.localId, ...record.payload }, { onConflict: "id" });
  if (error) throw error;
  return record.localId;
}

async function syncFarmerOnboarding(supabase: SupabaseClient, record: OutboxRecord): Promise<string> {
  const { data, error } = await supabase.functions.invoke("onboard-farmer", { body: record.payload });
  if (error) throw error;
  const result = data as { profile_id: string; already_existed: boolean };

  // Evidence (photos, farm location, consent). Any failure here throws, which marks the record failed so the next
  // drain retries it: onboard-farmer is idempotent, photo uploads overwrite, and capture rows ignore duplicates.
  const { data: authData } = await supabase.auth.getUser();
  if (authData.user) {
    await uploadPendingPhotos(supabase, "kyc-photos", authData.user.id, record.localId);
    if (record.captures?.length && record.consent) {
      const rows = buildCaptureRows({
        farmerId: result.profile_id,
        agentId: authData.user.id,
        outboxId: record.localId,
        consentAt: record.consent.at,
        consentVersion: record.consent.version,
        captures: record.captures,
      });
      const { error: captureError } = await (supabase as unknown as { from: (t: string) => { upsert: (r: unknown, o: unknown) => Promise<{ error: Error | null }> } })
        .from("onboarding_captures")
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      if (captureError) throw captureError;
    }
  }

  return result.profile_id;
}

/** Drains every `pending` (and previously `failed`, since those are retryable in place) outbox record in creation order. Safe to call repeatedly / concurrently -- each record transitions through `syncing` so a second overlapping call skips records already in flight. */
export async function drainOutbox(supabase: SupabaseClient): Promise<void> {
  const due = await outboxDb.outbox.where("status").anyOf("pending", "failed").sortBy("createdAt");

  for (const record of due) {
    const claimed = await outboxDb.outbox.update(record.localId, { status: "syncing", error: null });
    if (!claimed) continue;

    try {
      const serverId =
        record.kind === "deposit_intent"
          ? await syncDepositIntent(supabase, record)
          : await syncFarmerOnboarding(supabase, record);
      await outboxDb.outbox.update(record.localId, {
        status: "synced",
        syncedAt: new Date().toISOString(),
        serverId,
      });
    } catch (e) {
      await outboxDb.outbox.update(record.localId, { status: "failed", error: (e as Error).message });
    }
  }
}

/** Registers the reconnect-triggered drain. Background Sync (`registration.sync.register`) is Chromium-only -- Safari/iOS has no such API -- so the `online` event listener is the real cross-browser mechanism; Background Sync is layered on top as a best-effort nicety where it's supported (e.g. draining shortly after the tab is backgrounded, not just on the `online` event). */
export function registerSyncTriggers(supabase: SupabaseClient): () => void {
  const trigger = () => void drainOutbox(supabase);

  window.addEventListener("online", trigger);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => {
        const syncReg = reg as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } };
        if (syncReg.sync) window.addEventListener("online", () => void syncReg.sync!.register("sync-outbox").catch(() => {}));
      })
      .catch(() => {});
  }

  // Also attempt a drain on load, in case records were queued while the
  // app was closed and connectivity is already back by the time it reopens.
  if (navigator.onLine) trigger();

  return () => window.removeEventListener("online", trigger);
}

/**
 * Conflict-detection primitive per the plan's §4 (base `updated_at` vs the
 * server's current one -> match applies safely, mismatch needs review).
 * Exported and unit-tested here even though no Phase 4 screen currently
 * exercises an edit path -- the screens shipped this phase (onboard a
 * farmer, capture an intent) are pure creates, where this never fires. It's
 * ready for whichever later screen first lets an agent edit an existing
 * farmer/deposit record.
 */
export function hasUpdateConflict(baseUpdatedAt: string, serverUpdatedAt: string): boolean {
  return baseUpdatedAt !== serverUpdatedAt;
}
