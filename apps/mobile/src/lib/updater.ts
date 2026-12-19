import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

// Native updater (android/app/src/main/java/com/urbanliving/field/updater). All verification -- signed manifest,
// hash, certificate, anti-rollback -- happens in native code; this is only the bridge.
export type CheckResult =
  | { status: "up_to_date" }
  | { status: "available"; versionCode: number; versionName: string; notes: string; sizeBytes: number; mandatory: boolean };

export type InstallResult = { status: "up_to_date" | "needs_permission" | "installing" };

interface AppUpdaterPlugin {
  check(): Promise<CheckResult>;
  downloadAndInstall(): Promise<InstallResult>;
  addListener(eventName: "progress", listener: (e: { done: number; total: number }) => void): Promise<PluginListenerHandle>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>("AppUpdater");

/** Only the installed Android app can self-update; the web version updates through its service worker. */
export const canSelfUpdate = Capacitor.getPlatform() === "android";

/** The native layer rejects with "rejected: ..." when a security check fails (as opposed to a network error). */
export function isSecurityRejection(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : (err as { message?: string })?.message ?? "";
  return msg.startsWith("rejected:");
}
