import Dexie, { type Table } from "dexie";
import type { PendingCapture, PhotoKind } from "@urban-living/core";

// Local outbox for the field surface's offline queueing -- see plan §4.
// Deliberately lives in the app, not packages/core: IndexedDB/Dexie is a
// browser storage concern, not portable business logic.

export type OutboxKind = "farmer_onboarding" | "deposit_intent";
export type OutboxStatus = "pending" | "syncing" | "synced" | "failed";

export interface OutboxRecord {
  /** Client-generated UUID, assigned at creation time -- the record's stable identity before it ever reaches the server. For `deposit_intent` this becomes the deposits row's own primary key, making the sync insert a true idempotent upsert. */
  localId: string;
  kind: OutboxKind;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  error: string | null;
  createdAt: string;
  syncedAt: string | null;
  /** The server-assigned id once synced -- the deposit's own id (== localId) for deposit_intent, or the profile_id an onboard-farmer call returned. */
  serverId: string | null;
  /** Onboarding evidence queued with this record (photos live in `photos`; the location is carried here). */
  captures?: PendingCapture[];
  consent?: { at: string; version: string };
}

export interface OutboxPhoto {
  id: string;
  outboxLocalId: string;
  fileName: string;
  blob: Blob;
  uploaded: boolean;
  /** Which kind of capture this photo is (onboarding photos only). */
  kind?: PhotoKind;
}

class OutboxDb extends Dexie {
  outbox!: Table<OutboxRecord, string>;
  photos!: Table<OutboxPhoto, string>;

  constructor() {
    super("urban-living-outbox");
    this.version(1).stores({
      outbox: "localId, kind, status, createdAt",
      photos: "id, outboxLocalId",
    });
  }
}

export const outboxDb = new OutboxDb();

export function newLocalId(): string {
  return crypto.randomUUID();
}
