// First-run guide state, remembered per user on this phone. Storage can be unavailable (private mode), so every access is guarded.
const key = (userId: string) => `sz_tour_done_${userId}`;
const TIPS_OFF = "sz_tips_off";
const TIP = (id: string) => `sz_tip_${id}`;
export const TOUR_EVENT = "sz-tour-replay";
export const TIPS_EVENT = "sz-tips-changed";

export function tourDone(userId: string): boolean {
  try { return localStorage.getItem(key(userId)) === "1"; } catch { return true; }
}
export function finishTour(userId: string, skipped: boolean) {
  try { localStorage.setItem(key(userId), "1"); if (skipped) localStorage.setItem(TIPS_OFF, "1"); } catch { /* ignore */ }
  window.dispatchEvent(new Event(TIPS_EVENT));
}
export function replayTour(userId: string) {
  try { localStorage.removeItem(key(userId)); localStorage.removeItem(TIPS_OFF); Object.keys(localStorage).filter((k) => k.startsWith("sz_tip_")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  window.dispatchEvent(new Event(TIPS_EVENT));
  window.dispatchEvent(new Event(TOUR_EVENT));
}
export function tipVisible(id: string): boolean {
  try { return localStorage.getItem(TIPS_OFF) !== "1" && localStorage.getItem(TIP(id)) !== "1"; } catch { return false; }
}
export function dismissTip(id: string) { try { localStorage.setItem(TIP(id), "1"); } catch { /* ignore */ } }
