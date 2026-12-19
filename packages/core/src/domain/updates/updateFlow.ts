// Pure state logic for the in-app updater. The native plugin (apps/mobile android) does all the security
// checks; this only decides what the screen shows, so it can be tested without a phone.

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "up_to_date" }
  | { kind: "available"; versionName: string; notes: string; sizeBytes: number; mandatory: boolean }
  | { kind: "downloading"; versionName: string; mandatory: boolean; done: number; total: number }
  | { kind: "needs_permission"; versionName: string; mandatory: boolean }
  | { kind: "installing"; versionName: string; mandatory: boolean }
  | { kind: "error"; message: string; mandatory: boolean; retryable: boolean };

export type UpdateEvent =
  | { type: "check_started" }
  | { type: "check_done_current" }
  | { type: "check_done_available"; versionName: string; notes: string; sizeBytes: number; mandatory: boolean }
  | { type: "check_failed" }
  | { type: "install_started" }
  | { type: "progress"; done: number; total: number }
  | { type: "needs_permission" }
  | { type: "installing" }
  | { type: "install_failed"; rejected: boolean }
  | { type: "dismissed" };

export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const carry = (s: UpdateState): { versionName: string; mandatory: boolean } | null =>
  s.kind === "available" || s.kind === "downloading" || s.kind === "needs_permission" || s.kind === "installing"
    ? { versionName: s.versionName, mandatory: s.mandatory }
    : null;

export function nextUpdateState(state: UpdateState, ev: UpdateEvent): UpdateState {
  switch (ev.type) {
    case "check_started":
      // Never interrupt a download or install that is already running.
      return state.kind === "downloading" || state.kind === "installing" ? state : { kind: "checking" };
    case "check_done_current":
      return state.kind === "downloading" || state.kind === "installing" ? state : { kind: "up_to_date" };
    case "check_done_available":
      if (state.kind === "downloading" || state.kind === "installing") return state;
      return { kind: "available", versionName: ev.versionName, notes: ev.notes, sizeBytes: ev.sizeBytes, mandatory: ev.mandatory };
    case "check_failed":
      // A failed background check is silent unless a mandatory update is already pending.
      return state.kind === "checking" ? { kind: "idle" } : state;
    case "install_started": {
      const c = carry(state);
      return c ? { kind: "downloading", ...c, done: 0, total: 0 } : state;
    }
    case "progress": {
      const c = carry(state);
      return c && state.kind === "downloading" ? { kind: "downloading", ...c, done: ev.done, total: ev.total } : state;
    }
    case "needs_permission": {
      const c = carry(state);
      return c ? { kind: "needs_permission", ...c } : state;
    }
    case "installing": {
      const c = carry(state);
      return c ? { kind: "installing", ...c } : state;
    }
    case "install_failed": {
      const c = carry(state);
      return {
        kind: "error",
        mandatory: c?.mandatory ?? false,
        retryable: !ev.rejected,
        message: ev.rejected
          ? "This update could not be verified, so it was not installed. Your current version is unchanged."
          : "The update could not be downloaded. Check your connection and try again.",
      };
    }
    case "dismissed":
      // A mandatory update cannot be dismissed.
      return state.kind === "available" && state.mandatory ? state : state.kind === "available" || state.kind === "error" || state.kind === "needs_permission" ? { kind: "idle" } : state;
  }
}

export function shouldCheckForUpdate(lastCheckedAt: number | null, now: number, intervalMs = CHECK_INTERVAL_MS): boolean {
  if (lastCheckedAt === null) return true;
  if (lastCheckedAt > now) return true; // clock moved backwards: don't trust the stored time
  return now - lastCheckedAt >= intervalMs;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function progressPercent(done: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}
