// One consistent icon set (24x24, rounded 2px stroke, inherits currentColor). Hand-built so there is no icon library to
// download. Decorative by default (aria-hidden); pass `label` when an icon stands alone.
const c = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const P = {
  home: "M3 11 12 3l9 8M5 10v10h14V10M10 20v-6h4v6",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  user: `${c(12, 8, 4)}M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5`,
  users: `${c(9, 8, 3.2)}M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 5.5a3 3 0 0 1 0 5.6M18 14.8c2 .7 3 2.4 3 5.2`,
  coin: `${c(12, 12, 9)}M12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.5-2.5 1.9-2.5.9-2.5 2 1 1.7 2.5 1.7 2.5-.7 2.5-1.7`,
  leaf: "M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19c2-5 5-8 9-10",
  camera: `M4 8h3l2-3h6l2 3h3v12H4z${c(12, 13, 3.5)}`,
  pin: `M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z${c(12, 10, 2.5)}`,
  truck: `M2 6h12v10H2zM14 10h4l3 3v3h-7${c(6, 17.5, 2)}${c(17, 17.5, 2)}`,
  warehouse: "M3 21V9l9-5 9 5v12M7 21v-7h10v7M7 17h10",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: `${c(12, 12, 9)}M12 7v5l3 2`,
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  eye: `M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z${c(12, 12, 3)}`,
  eyeoff: "M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.2 7.8A17 17 0 0 0 2 12s4 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2",
  droplet: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  sun: `${c(12, 12, 4)}M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4`,
  snow: "M12 2v20M4 6l16 12M20 6L4 18",
  store: "M3 9l2-5h14l2 5M3 9h18M5 9v11h14V9M10 20v-5h4v5",
  tag: "M3 12V3h9l9 9-9 9zM8 8h.01",
  scale: "M12 3v18M7 21h10M3 8h18M6 8l-3 7a3.5 3.5 0 0 0 7 0zM18 8l-3 7a3.5 3.5 0 0 0 7 0z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  chevron: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  sync: "M20 11a8 8 0 0 0-14.5-3M4 5v4h4M4 13a8 8 0 0 0 14.5 3M20 19v-4h-4",
  life: `${c(12, 12, 9)}${c(12, 12, 3.5)}M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9`,
  bank: "M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18",
  logout: "M9 4H5v16h4M16 8l4 4-4 4M20 12H9",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  box: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  phone: "M7 2h10v20H7zM11 18h2",
  bike: `${c(6, 17, 3)}${c(18, 17, 3)}M6 17l4-8h5l3 8M10 9l-1-3H7M13 9l1-3h3`,
  tricycle: `M3 16h12M5 16V8h9v8M14 11h4l3 3v2${c(7, 17.5, 2)}${c(18, 17.5, 2)}`,
  van: `M2 7h12v9H2zM14 10h4l4 3v3h-8${c(6, 17.5, 2)}${c(18, 17.5, 2)}`,
  call: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  nav: "M3 11l18-8-8 18-2-8z",
  x: "M6 6l12 12M18 6L6 18",
  alert: `M12 3l10 18H2zM12 10v5M12 18h.01`,
} as const;

export type IconName = keyof typeof P;

export default function Icon({ name, size = 22, label, className }: { name: IconName; size?: number; label?: string; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={P[name]} />
    </svg>
  );
}

/** Icon on a soft rounded tile. `tone` picks the colour family. */
export function IconTile({ name, tone = "green", size = 22 }: { name: IconName; tone?: "green" | "gold" | "blue" | "rose" | "slate"; size?: number }) {
  return <span className={`itile ${tone}`}><Icon name={name} size={size} /></span>;
}
