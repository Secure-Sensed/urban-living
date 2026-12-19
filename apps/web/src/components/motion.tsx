import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useEffect, useRef } from "react";

/**
 * Phase 7 motion primitives, shared across every dashboard screen. Kept in
 * one place so `prefers-reduced-motion` is honoured consistently rather than
 * re-implemented per screen.
 */

export { AnimatePresence };

// A single spot to read the user's reduced-motion preference; every
// primitive below degrades to an instant, non-animated render when true.
export function useMotionPrefs() {
  const reduced = useReducedMotion();
  return { reduced };
}

/** Skeleton bar — pulses unless the user prefers reduced motion. */
export function SkeletonBar({ className = "" }: { className?: string }) {
  const { reduced } = useMotionPrefs();
  return (
    <div
      className={`rounded bg-slate-800 ${reduced ? "" : "animate-pulse"} ${className}`}
      aria-hidden="true"
    />
  );
}

/** A block of skeleton rows standing in for a table/list while data loads. */
export function SkeletonRows({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonBar key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

/** A grid of skeleton panels, matching the shape of the analytics dashboard. */
export function SkeletonPanels({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded border border-slate-800 bg-slate-900 p-4">
          <SkeletonBar className="mb-3 h-4 w-1/3" />
          <SkeletonRows rows={3} />
        </div>
      ))}
    </div>
  );
}

/**
 * Skeleton -> content transition with no layout jank: the skeleton and the
 * real content occupy the same slot via AnimatePresence + mode="wait", so
 * nothing shifts underneath the fade.
 */
export function SkeletonToContent({
  loading,
  skeleton,
  children,
}: {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) {
  const { reduced } = useMotionPrefs();
  if (reduced) return <>{loading ? skeleton : children}</>;
  return (
    <AnimatePresence mode="wait" initial={false}>
      {loading ? (
        <motion.div key="skeleton" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          {skeleton}
        </motion.div>
      ) : (
        <motion.div key="content" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Animated counter — tweens the displayed number from its previous value to
 * `value` whenever it changes. Used for tonnage, warehouse utilisation, and
 * liquidity pool balances per the spec. Falls back to an instant swap under
 * reduced motion.
 */
export function AnimatedCounter({
  value,
  format = (n: number) => Math.round(n).toLocaleString("en-NG"),
  className = "",
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const { reduced } = useMotionPrefs();
  const motionValue = useMotionValue(value);
  const rounded = useTransform(motionValue, (v) => format(v));
  const prev = useRef(value);

  useEffect(() => {
    if (reduced) {
      motionValue.set(value);
      prev.current = value;
      return;
    }
    const controls = animate(prev.current, value, {
      duration: 0.6,
      ease: "easeOut",
      onUpdate: (v) => motionValue.set(v),
    });
    prev.current = value;
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduced]);

  return <motion.span className={className}>{rounded}</motion.span>;
}

/** Wraps a list so realtime-added/removed/reordered rows animate rather than jump-cut. */
export function MotionListItem({
  id,
  children,
  className = "",
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { reduced } = useMotionPrefs();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      key={id}
      layout
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.25 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Standard page-level fade-in, mirroring the one App.tsx already uses for RoleShell. */
export function PageFade({ children }: { children: React.ReactNode }) {
  const { reduced } = useMotionPrefs();
  if (reduced) return <>{children}</>;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
      {children}
    </motion.div>
  );
}

/** Full-page suspense fallback for the code-split routes in App.tsx. */
export function RouteLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950">
      <div className="w-full max-w-3xl space-y-4 p-6">
        <SkeletonBar className="h-6 w-1/4" />
        <SkeletonRows rows={5} />
      </div>
    </main>
  );
}
