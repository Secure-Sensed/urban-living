import { motion, useReducedMotion } from "framer-motion";
import type { UserRole } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";

// Shown on the web console to roles whose tools live in the phone app (farmer, agent, aggregator, logistics).
// Replaces the old dead-end "later phase" page: says plainly where to go and gives the links.
const APK = "https://m-sulezeen.zeenthecyber.online/download/urban-living-field.apk";
const PWA = "https://m-sulezeen.zeenthecyber.online";
const INSTALL = "https://m-sulezeen.zeenthecyber.online/install";

const LABEL: Partial<Record<UserRole, string>> = { farmer: "Farmer", agent: "Field agent", aggregator: "Aggregator", logistics: "Logistics provider" };

function Scene() {
  const reduced = useReducedMotion();
  const sway = (d: number) => (reduced ? {} : { animate: { rotate: [-4, 4, -4] }, transition: { duration: 3.2, repeat: Infinity, ease: "easeInOut" as const, delay: d } });
  return (
    <svg viewBox="0 0 320 170" className="mx-auto w-full max-w-xs" aria-hidden="true" focusable="false">
      <defs><linearGradient id="mo-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dff1e6" /><stop offset="1" stopColor="#ffffff" /></linearGradient></defs>
      <rect width="320" height="170" rx="14" fill="url(#mo-sky)" />
      <motion.circle cx="262" cy="42" r="16" fill="#f6c453" animate={reduced ? undefined : { scale: [1, 1.06, 1] }} transition={{ duration: 4, repeat: Infinity }} />
      <path d="M0 118 C60 90 120 94 180 108 C230 120 280 100 320 92 V170 H0Z" fill="#7fd0a4" opacity="0.55" />
      <path d="M0 138 C70 118 140 130 210 130 C260 130 295 122 320 118 V170 H0Z" fill="#14754a" />
      <path d="M0 154 C90 144 200 150 320 142 V170 H0Z" fill="#0f5c3a" />
      {[44, 96, 148, 200, 252].map((x, i) => (
        <g key={x} transform={`translate(${x} ${150 + (i % 2) * 6})`}>
          <motion.g style={{ originX: 0, originY: 1, transformBox: "fill-box" }} {...sway(i * 0.25)}>
            <path d="M0 0V-24" stroke="#0f5c3a" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            <path d="M0 -12C-12 -14 -16 -22 -15 -28C-6 -27 0 -21 0 -12Z" fill="#14754a" />
            <path d="M0 -17C12 -19 16 -27 15 -33C6 -32 0 -26 0 -17Z" fill="#7fd0a4" />
          </motion.g>
        </g>
      ))}
    </svg>
  );
}

export default function MobileOnly({ role }: { role: UserRole }) {
  const label = LABEL[role] ?? "Your";
  const btn = "inline-flex w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-semibold transition active:scale-[0.99]";
  return (
    <motion.main initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-5 py-10 text-slate-100">
      <div className="w-full max-w-md text-center">
        <Scene />
        <h1 className="mt-6 text-2xl font-semibold">{label === "Your" ? "Your tools are in the Sulezeen app" : `${label} tools are in the Sulezeen phone app`}</h1>
        <p className="mt-2 text-slate-400">This web console is for warehouse operators, merchants, financiers and administrators. Sign in on your phone with the same email and password.</p>
        <div className="mt-6 flex flex-col gap-3">
          <a href={APK} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}>Download the Android app</a>
          <a href={INSTALL} className={`${btn} border border-slate-700 text-slate-200 hover:bg-slate-900`}>Install on iPhone</a>
          <a href={PWA} className={`${btn} border border-slate-700 text-slate-200 hover:bg-slate-900`}>Open the mobile web app</a>
        </div>
        <button onClick={() => supabase.auth.signOut()} className="mt-6 text-sm text-slate-500 hover:text-slate-300">Sign out</button>
      </div>
    </motion.main>
  );
}
