import { useEffect, useRef, useState } from "react";
import { pushLocation } from "./shipments.js";

export type ShareState = "off" | "starting" | "sharing" | "denied" | "unavailable";
export interface MyFix { lat: number; lng: number; accuracy: number | null; heading: number | null; at: number }

/** While a job is live, send the carrier's position about every 10 seconds. Works while this screen is open
 *  (the Android app gets a background service later). Stops the moment `active` turns false or the screen closes. */
export function useShareLocation(shipmentId: string | undefined, active: boolean) {
  const [state, setState] = useState<ShareState>("off");
  const [me, setMe] = useState<MyFix | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!active || !shipmentId) { setState("off"); return; }
    if (!("geolocation" in navigator)) { setState("unavailable"); return; }
    setState("starting");
    let wake: { release: () => Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").then((w) => { wake = w; }).catch(() => undefined);
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const fix: MyFix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null, heading: p.coords.heading ?? null, at: Date.now() };
        setMe(fix); setState("sharing");
        if (Date.now() - lastSent.current < 10_000) return;
        lastSent.current = Date.now();
        const kmh = p.coords.speed != null && Number.isFinite(p.coords.speed) ? p.coords.speed * 3.6 : null;
        void pushLocation(shipmentId, fix.lat, fix.lng, fix.accuracy, fix.heading, kmh).catch(() => { lastSent.current = 0; });
      },
      (e) => setState(e.code === 1 ? "denied" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => { navigator.geolocation.clearWatch(id); void wake?.release().catch(() => undefined); };
  }, [shipmentId, active]);

  return { state, me };
}
