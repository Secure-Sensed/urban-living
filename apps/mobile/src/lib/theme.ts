// Light / Dark / follow-the-phone. The choice is remembered on this device. CSS does the colouring (design/motion.css),
// this only sets data-theme and the browser bar colour.
export type ThemePref = "system" | "light" | "dark";
const KEY = "sz_theme";
export const THEME_EVENT = "sz-theme-changed";

export function getThemePref(): ThemePref {
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; }
}
export function resolveTheme(pref: ThemePref = getThemePref()): "light" | "dark" {
  if (pref !== "system") return pref;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
export function applyTheme(pref: ThemePref = getThemePref()) {
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", pref);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolveTheme(pref) === "dark" ? "#0b1410" : "#0f5c3a");
  window.dispatchEvent(new Event(THEME_EVENT));
}
export function setThemePref(pref: ThemePref) {
  try { if (pref === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, pref); } catch { /* storage unavailable: still apply for this visit */ }
  applyTheme(pref);
}
/** Call once at start-up. Also follows the phone's setting live while the choice is "system". */
export function initTheme() {
  applyTheme();
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (getThemePref() === "system") applyTheme("system"); });
}
