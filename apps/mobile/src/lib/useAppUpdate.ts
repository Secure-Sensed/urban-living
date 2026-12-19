import { useCallback, useEffect, useReducer, useRef } from "react";
import { nextUpdateState, shouldCheckForUpdate, type UpdateState } from "@urban-living/core";
import { AppUpdater, canSelfUpdate, isSecurityRejection } from "./updater.js";

const LAST_CHECK_KEY = "ul.update.lastCheck";

function readLastCheck(): number | null {
  try {
    const v = Number(localStorage.getItem(LAST_CHECK_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function useAppUpdate() {
  const [state, dispatch] = useReducer(nextUpdateState, { kind: "idle" } as UpdateState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const check = useCallback(async (force = false) => {
    if (!canSelfUpdate) return;
    if (!force && !shouldCheckForUpdate(readLastCheck(), Date.now())) return;
    dispatch({ type: "check_started" });
    try {
      const r = await AppUpdater.check();
      try { localStorage.setItem(LAST_CHECK_KEY, String(Date.now())); } catch { /* storage unavailable: just check again next time */ }
      if (r.status === "available") {
        dispatch({ type: "check_done_available", versionName: r.versionName, notes: r.notes, sizeBytes: r.sizeBytes, mandatory: r.mandatory });
      } else {
        dispatch({ type: "check_done_current" });
      }
    } catch {
      dispatch({ type: "check_failed" });
    }
  }, []);

  const install = useCallback(async () => {
    dispatch({ type: "install_started" });
    const handle = await AppUpdater.addListener("progress", (e) => dispatch({ type: "progress", done: e.done, total: e.total }));
    try {
      const r = await AppUpdater.downloadAndInstall();
      if (r.status === "needs_permission") dispatch({ type: "needs_permission" });
      else if (r.status === "installing") dispatch({ type: "installing" });
      else dispatch({ type: "check_done_current" });
    } catch (err) {
      dispatch({ type: "install_failed", rejected: isSecurityRejection(err) });
    } finally {
      void handle.remove();
    }
  }, []);

  useEffect(() => {
    if (!canSelfUpdate) return;
    void check();
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void check(), 30 * 60 * 1000); // re-evaluated against the 6 h throttle
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [check]);

  return { state, install, dismiss: () => dispatch({ type: "dismissed" }) };
}
