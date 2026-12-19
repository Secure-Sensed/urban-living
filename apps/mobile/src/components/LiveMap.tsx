import { useEffect, useMemo, useRef, useState } from "react";
import { DARK_MAP_STYLE, LIGHT_MAP_STYLE, loadMaps, mapsConfigured } from "../lib/maps.js";
import { resolveTheme, THEME_EVENT } from "../lib/theme.js";
import Icon from "../design/Icon.js";

export interface MapPoint { lat: number; lng: number }
interface Props {
  farm?: MapPoint | null;
  warehouse?: (MapPoint & { name?: string }) | null;
  carrier?: (MapPoint & { heading?: number | null }) | null;
  vehicle?: "bike" | "tricycle" | "van" | "truck";
  /** Where the carrier is heading; a line is drawn from the carrier to it. */
  heading?: "farm" | "warehouse";
  stale?: boolean;
}

const COLORS = { farm: "#1f9d62", warehouse: "#2f6fe4", carrier: "#f0a21a" };
const pinSvg = (c: string) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="34" height="44" viewBox="0 0 34 44"><path d="M17 43C17 43 3 28 3 16a14 14 0 0 1 28 0c0 12-14 27-14 27z" fill="${c}" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>`);
const dotSvg = (c: string, stale: boolean) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="${c}" fill-opacity="${stale ? 0.15 : 0.28}"/><circle cx="22" cy="22" r="10" fill="${stale ? "#8a8f8c" : c}" stroke="#fff" stroke-width="3"/></svg>`);

/** A live map: farm and warehouse pins, the carrier moving, and a line to where they are heading. If Google Maps
 *  cannot load (no key, no signal, blocked) it falls back to a simple drawn map so the screen still makes sense. */
export default function LiveMap(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const objs = useRef<{ map: any; farm: any; wh: any; car: any; line: any; fitted: boolean } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [mode, setMode] = useState<"loading" | "google" | "fallback">(mapsConfigured() ? "loading" : "fallback");
  const [theme, setTheme] = useState(resolveTheme());
  useEffect(() => { const f = () => setTheme(resolveTheme()); window.addEventListener(THEME_EVENT, f); return () => window.removeEventListener(THEME_EVENT, f); }, []);

  useEffect(() => {
    if (mode !== "loading" || !el.current) return;
    let dead = false;
    loadMaps().then((g) => {
      if (dead || !el.current) return;
      const c = p.warehouse ?? p.farm ?? p.carrier ?? { lat: 9.08, lng: 8.67 };
      const map = new g.Map(el.current, { center: c, zoom: 12, disableDefaultUI: true, zoomControl: true, gestureHandling: "greedy", clickableIcons: false, styles: theme === "dark" ? DARK_MAP_STYLE : LIGHT_MAP_STYLE });
      objs.current = { map, farm: null, wh: null, car: null, line: null, fitted: false };
      setMode("google");
    }).catch(() => { if (!dead) setMode("fallback"); });
    return () => { dead = true; };
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // keep markers in step with the data
  useEffect(() => {
    const o = objs.current; const g = (window as any).google?.maps; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (mode !== "google" || !o || !g) return;
    o.map.setOptions({ styles: theme === "dark" ? DARK_MAP_STYLE : LIGHT_MAP_STYLE });
    const put = (k: "farm" | "wh" | "car", pos: MapPoint | null | undefined, icon: unknown, title: string) => {
      if (!pos) { o[k]?.setMap(null); o[k] = null; return; }
      if (!o[k]) o[k] = new g.Marker({ map: o.map, position: pos, icon, title, zIndex: k === "car" ? 3 : 1 });
      else { o[k].setPosition(pos); o[k].setIcon(icon); }
    };
    put("farm", p.farm, { url: pinSvg(COLORS.farm), scaledSize: new g.Size(34, 44), anchor: new g.Point(17, 43) }, "Farm");
    put("wh", p.warehouse, { url: pinSvg(COLORS.warehouse), scaledSize: new g.Size(34, 44), anchor: new g.Point(17, 43) }, p.warehouse?.name ?? "Warehouse");
    put("car", p.carrier, { url: dotSvg(COLORS.carrier, !!p.stale), scaledSize: new g.Size(44, 44), anchor: new g.Point(22, 22) }, "Carrier");
    const dest = p.heading === "warehouse" ? p.warehouse : p.farm;
    if (p.carrier && dest) {
      const path = [p.carrier, dest];
      if (!o.line) o.line = new g.Polyline({ map: o.map, path, strokeColor: COLORS.carrier, strokeOpacity: 0, icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 3 }, offset: "0", repeat: "14px" }] });
      else o.line.setPath(path);
    } else if (o.line) { o.line.setMap(null); o.line = null; }
    const pts = [p.farm, p.warehouse, p.carrier].filter(Boolean) as MapPoint[];
    if (pts.length > 1) { const b = new g.LatLngBounds(); pts.forEach((x) => b.extend(x)); if (!o.fitted || p.carrier) { o.map.fitBounds(b, 48); o.fitted = true; } }
    else if (pts[0]) { o.map.setCenter(pts[0]); }
  }, [mode, theme, p.farm?.lat, p.farm?.lng, p.warehouse?.lat, p.warehouse?.lng, p.carrier?.lat, p.carrier?.lng, p.heading, p.stale]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="live-map" data-mode={mode} data-testid="live-map">
      {mode !== "fallback" && <div ref={el} className="live-map-g" aria-label="Map" />}
      {mode === "loading" && <div className="skeleton live-map-skel" />}
      {mode === "fallback" && <Fallback {...p} />}
      <div className="map-legend" aria-hidden="true">
        {p.farm && <span><i style={{ background: COLORS.farm }} />Farm</span>}
        {p.warehouse && <span><i style={{ background: COLORS.warehouse }} />Warehouse</span>}
        {p.carrier && <span><i style={{ background: COLORS.carrier }} />Carrier</span>}
      </div>
    </div>
  );
}

/** Drawn without Google: points are placed by their relative position, with a dashed line from carrier to target. */
function Fallback({ farm, warehouse, carrier, heading, stale }: Props) {
  const pts = [farm, warehouse, carrier].filter(Boolean) as MapPoint[];
  const view = useMemo(() => {
    if (pts.length === 0) return null;
    const la = pts.map((x) => x.lat), ln = pts.map((x) => x.lng);
    const minLa = Math.min(...la), maxLa = Math.max(...la), minLn = Math.min(...ln), maxLn = Math.max(...ln);
    const spanLa = Math.max(maxLa - minLa, 0.01), spanLn = Math.max(maxLn - minLn, 0.01);
    return (x: MapPoint) => ({ x: 14 + ((x.lng - minLn) / spanLn) * 72, y: 78 - ((x.lat - minLa) / spanLa) * 62 });
  }, [pts.map((x) => `${x.lat},${x.lng}`).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!view) return <div className="live-map-empty"><Icon name="pin" size={22} /> Map will appear here</div>;
  const dest = heading === "warehouse" ? warehouse : farm;
  const c = carrier ? view(carrier) : null, d = dest ? view(dest) : null;
  return (
    <svg viewBox="0 0 100 100" className="live-map-svg" role="img" aria-label="Simple map of the route">
      <defs><pattern id="mapgrid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="var(--line)" strokeWidth=".25" /></pattern></defs>
      <rect width="100" height="100" fill="url(#mapgrid)" />
      {c && d && <line x1={c.x} y1={c.y} x2={d.x} y2={d.y} stroke={COLORS.carrier} strokeWidth="1.2" strokeDasharray="3 2.4" />}
      {farm && <g data-pin="farm"><circle cx={view(farm).x} cy={view(farm).y} r="3.6" fill={COLORS.farm} stroke="#fff" strokeWidth="1" /></g>}
      {warehouse && <g data-pin="warehouse"><rect x={view(warehouse).x - 3.4} y={view(warehouse).y - 3.4} width="6.8" height="6.8" rx="1.4" fill={COLORS.warehouse} stroke="#fff" strokeWidth="1" /></g>}
      {c && <g data-pin="carrier"><circle cx={c.x} cy={c.y} r="6" fill={COLORS.carrier} opacity={stale ? 0.15 : 0.3} /><circle cx={c.x} cy={c.y} r="3.2" fill={stale ? "#8a8f8c" : COLORS.carrier} stroke="#fff" strokeWidth="1" /></g>}
    </svg>
  );
}
