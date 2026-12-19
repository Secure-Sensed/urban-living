// Sulezeen illustration set: hand-built SVG scenes in the green-and-white palette, animated with CSS (see motion.css).
// All are decorative (aria-hidden); the text next to them carries the meaning.

const G = { d: "#0b3d2a", m: "#0f5c3a", s: "#14754a", l: "#7fd0a4", p: "#e8f4ec", w: "#ffffff", sun: "#f6c453" };

function Sprout({ x, y, d, s = 1 }: { x: number; y: number; d: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="sway" style={{ ["--d" as string]: d }}>
        <path d="M0 0 V-24" stroke={G.m} strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M0 -12 C-12 -14 -16 -22 -15 -28 C-6 -27 0 -21 0 -12Z" fill={G.s} />
        <path d="M0 -17 C12 -19 16 -27 15 -33 C6 -32 0 -26 0 -17Z" fill={G.l} />
      </g>
    </g>
  );
}

function Cube({ x, y, s, d = 0, tone = 0 }: { x: number; y: number; s: number; d?: number; tone?: number }) {
  const top = tone ? "#d9a35c" : G.l, left = tone ? "#b9803e" : G.s, right = tone ? "#9a6a31" : G.m;
  return (
    <g className="floaty" style={{ ["--d" as string]: d }}>
      <polygon points={`${x},${y} ${x + s},${y + s / 2} ${x},${y + s} ${x - s},${y + s / 2}`} fill={top} />
      <polygon points={`${x - s},${y + s / 2} ${x},${y + s} ${x},${y + 2 * s} ${x - s},${y + 1.5 * s}`} fill={left} />
      <polygon points={`${x},${y + s} ${x + s},${y + s / 2} ${x + s},${y + 1.5 * s} ${x},${y + 2 * s}`} fill={right} />
    </g>
  );
}

function Sky({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dff1e6" /><stop offset="1" stopColor="#ffffff" /></linearGradient>
      </defs>
      <rect width="320" height="200" rx="14" fill={`url(#${id}-sky)`} />
      <g className="sun">
        <g className="sun-rays" transform="translate(262 46)" stroke={G.sun} strokeWidth="2.5" strokeLinecap="round">
          {Array.from({ length: 12 }).map((_, i) => <line key={i} x1="0" y1="-24" x2="0" y2="-31" transform={`rotate(${i * 30})`} />)}
        </g>
        <circle cx="262" cy="46" r="17" fill={G.sun} />
      </g>
      <g fill="#fff" opacity="0.95">
        <g className="cloud" style={{ ["--d" as string]: 0 }}><ellipse cx="70" cy="42" rx="26" ry="9" /><ellipse cx="88" cy="36" rx="16" ry="9" /></g>
        <g className="cloud" style={{ ["--d" as string]: 1.4 }}><ellipse cx="170" cy="30" rx="20" ry="7" /><ellipse cx="184" cy="25" rx="12" ry="7" /></g>
      </g>
    </>
  );
}

/** Farmland: used for farmers and aggregators. */
export function FieldScene() {
  return (
    <svg className="scene" viewBox="0 0 320 200" aria-hidden="true" focusable="false">
      <Sky id="field" />
      <path d="M0 140 C60 108 120 112 180 128 C230 140 280 120 320 112 V200 H0Z" fill={G.l} opacity="0.55" />
      <path d="M0 160 C70 138 140 150 210 150 C260 150 295 142 320 138 V200 H0Z" fill={G.s} />
      <path d="M0 178 C90 166 200 172 320 164 V200 H0Z" fill={G.m} />
      {[40, 78, 116, 154, 192, 230, 268].map((x, i) => <Sprout key={x} x={x} y={176 + (i % 2) * 6} d={i * 0.25} s={0.95} />)}
      {[58, 136, 214, 292].map((x, i) => <Sprout key={x} x={x} y={192} d={0.6 + i * 0.3} s={1.15} />)}
    </svg>
  );
}

/** Isometric 3D warehouse with floating crates: used for warehouses, deposits and receipts. */
export function WarehouseScene() {
  return (
    <svg className="scene" viewBox="0 0 320 200" aria-hidden="true" focusable="false">
      <Sky id="wh" />
      <ellipse cx="160" cy="160" rx="120" ry="26" fill={G.l} opacity="0.5" />
      <polygon points="80,70 160,110 160,150 80,110" fill={G.s} />
      <polygon points="160,110 240,70 240,110 160,150" fill={G.m} />
      <polygon points="80,70 160,30 240,70 160,110" fill={G.l} />
      <polygon points="80,70 160,30 240,70 160,110" fill="none" stroke={G.w} strokeWidth="1.2" opacity="0.7" />
      <polygon points="178,141 214,123 214,97 178,115" fill={G.d} />
      <g stroke={G.w} strokeWidth="1.4" opacity="0.5"><line x1="178" y1="128" x2="214" y2="110" /></g>
      {[96, 120, 144].map((x) => <polygon key={x} points={`${x},${84 + (x - 96) * 0.5} ${x + 14},${91 + (x - 96) * 0.5} ${x + 14},${103 + (x - 96) * 0.5} ${x},${96 + (x - 96) * 0.5}`} fill={G.p} opacity="0.85" />)}
      <Cube x={252} y={128} s={13} d={0.2} tone={1} />
      <Cube x={62} y={134} s={11} d={0.9} />
      <Cube x={274} y={150} s={9} d={1.5} />
    </svg>
  );
}

/** Truck on a moving road: used for logistics. */
export function TruckScene() {
  return (
    <svg className="scene" viewBox="0 0 320 200" aria-hidden="true" focusable="false">
      <Sky id="truck" />
      <path d="M0 140 C60 112 120 116 190 130 C240 140 285 126 320 118 V200 H0Z" fill={G.l} opacity="0.55" />
      <rect x="0" y="150" width="320" height="50" fill="#2b3a33" />
      <rect x="0" y="150" width="320" height="4" fill={G.l} opacity="0.8" />
      <line className="road" x1="-10" y1="178" x2="330" y2="178" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <g className="truck">
        <rect x="62" y="96" width="112" height="52" rx="5" fill={G.m} />
        <rect x="62" y="96" width="112" height="9" rx="4" fill={G.s} />
        <g fill={G.p} opacity="0.9"><rect x="76" y="114" width="24" height="18" rx="2" /><rect x="108" y="114" width="24" height="18" rx="2" /><rect x="140" y="114" width="24" height="18" rx="2" /></g>
        <path d="M176 112 H206 L226 130 V148 H176Z" fill={G.d} />
        <path d="M184 118 H204 L216 130 H184Z" fill={G.p} />
        {[100, 204].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="150" r="13" fill="#17211c" />
            <g className="wheel"><circle cx={cx} cy="150" r="7" fill="#cfe5d7" /><path d={`M${cx} 143V157M${cx - 7} 150H${cx + 7}`} stroke="#17211c" strokeWidth="2.2" /></g>
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Verified: a shield that draws its tick. */
export function ShieldScene() {
  return (
    <svg className="scene" viewBox="0 0 320 200" aria-hidden="true" focusable="false">
      <Sky id="ok" />
      <g transform="translate(160 108)">
        <circle className="ring" r="46" fill="none" stroke={G.s} strokeWidth="3" />
        <circle className="ring" r="46" fill="none" stroke={G.s} strokeWidth="3" style={{ ["--d" as string]: 1.2 }} />
        <g className="pop">
          <path d="M0 -58 L46 -40 V0 C46 32 24 52 0 62 C-24 52 -46 32 -46 0 V-40Z" fill={G.m} />
          <path d="M0 -58 L46 -40 V0 C46 32 24 52 0 62Z" fill={G.s} opacity="0.55" />
          <path className="draw" d="M-20 2 L-6 16 L22 -14" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}

/** Under review: a calm clock. */
export function ClockScene() {
  return (
    <svg className="scene" viewBox="0 0 320 200" aria-hidden="true" focusable="false">
      <Sky id="wait" />
      <g transform="translate(160 106)">
        <circle className="ring" r="46" fill="none" stroke={G.s} strokeWidth="3" />
        <g className="pop">
          <circle r="46" fill="#fff" stroke={G.m} strokeWidth="6" />
          {Array.from({ length: 12 }).map((_, i) => <line key={i} x1="0" y1="-38" x2="0" y2={i % 3 === 0 ? "-30" : "-34"} stroke={G.s} strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${i * 30})`} />)}
          <line x1="0" y1="0" x2="0" y2="-22" stroke={G.d} strokeWidth="4" strokeLinecap="round" transform="rotate(-50)" />
          <g className="hand"><line x1="0" y1="0" x2="0" y2="-32" stroke={G.s} strokeWidth="3" strokeLinecap="round" /></g>
          <circle r="4.5" fill={G.d} />
        </g>
      </g>
    </svg>
  );
}
