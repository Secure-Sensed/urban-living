// Runtime permission helpers. The OS shows its own pop-up when we ask; we only ask when the user taps a button
// (and after a one-line reason), never all at once at start-up.
export type PermKey = "location" | "camera" | "notifications";
export type PermState = "granted" | "denied" | "prompt" | "unsupported";

export const PERMS: { key: PermKey; title: string; why: string }[] = [
  { key: "location", title: "Location", why: "Finds carriers and warehouses near your farm and proves where a pickup or delivery happened." },
  { key: "camera", title: "Camera", why: "Takes photos of your produce, your farm and delivery proof." },
  { key: "notifications", title: "Notifications", why: "Tells you when a carrier accepts, picks up and delivers, and when your receipt is signed." },
];

export async function permState(key: PermKey): Promise<PermState> {
  try {
    if (key === "notifications") {
      if (typeof Notification === "undefined") return "unsupported";
      return Notification.permission === "default" ? "prompt" : Notification.permission;
    }
    if (!navigator.permissions?.query) return "prompt";
    const r = await navigator.permissions.query({ name: (key === "location" ? "geolocation" : "camera") as PermissionName });
    return r.state as PermState;
  } catch {
    return "prompt";
  }
}

export async function requestPerm(key: PermKey): Promise<PermState> {
  try {
    if (key === "location") {
      await new Promise<void>((res, rej) => navigator.geolocation.getCurrentPosition(() => res(), rej, { timeout: 15_000 }));
    } else if (key === "camera") {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      s.getTracks().forEach((t) => t.stop());
    } else if (typeof Notification !== "undefined") {
      await Notification.requestPermission();
    }
  } catch {
    /* denied or unavailable: report the real state below */
  }
  return permState(key);
}
