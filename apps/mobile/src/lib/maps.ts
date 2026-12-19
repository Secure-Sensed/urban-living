// Loads Google Maps on demand, only on screens that show a map. The key is a public, referrer-restricted browser key
// (VITE_GOOGLE_MAPS_KEY); it is not a secret and is never logged. If there is no key, no network, or Google refuses,
// loadMaps() rejects and the screen shows its simple built-in map instead, so nothing depends on Google being up.
/* eslint-disable @typescript-eslint/no-explicit-any */
let loading: Promise<any> | null = null;

export const mapsConfigured = () => Boolean(import.meta.env.VITE_GOOGLE_MAPS_KEY);

export function loadMaps(timeoutMs = 8000): Promise<any> {
  if (loading) return loading;
  const key = import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined;
  loading = new Promise((resolve, reject) => {
    if (!key) return reject(new Error("no maps key"));
    if (!navigator.onLine) return reject(new Error("offline"));
    const w = window as any;
    if (w.google?.maps?.Map) return resolve(w.google.maps);
    const timer = setTimeout(() => reject(new Error("maps timeout")), timeoutMs);
    w.__szMapsReady = () => { clearTimeout(timer); resolve(w.google.maps); };
    w.gm_authFailure = () => { clearTimeout(timer); reject(new Error("maps auth")); };
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=__szMapsReady&loading=async`;
    s.async = true;
    s.onerror = () => { clearTimeout(timer); reject(new Error("maps script")); };
    document.head.appendChild(s);
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

/** Night look for the map, matching the app's dark theme. */
export const DARK_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#16221c" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9db3a6" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0b1410" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2a3b32" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#0b1410" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0a1f2b" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
];
export const LIGHT_MAP_STYLE = [{ featureType: "poi", stylers: [{ visibility: "off" }] }, { featureType: "transit", stylers: [{ visibility: "off" }] }];
