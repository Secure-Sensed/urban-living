import { useRef, type ReactNode, type CSSProperties } from "react";

// A card that leans toward the finger/cursor with a moving highlight (CSS 3D, no WebGL, so it is cheap on any phone).
// Disabled automatically for people who prefer reduced motion. Children may use .tilt-pop to float above the card.
export default function Tilt({ children, max = 7, style, className = "" }: { children: ReactNode; max?: number; style?: CSSProperties; className?: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  function move(e: React.PointerEvent) {
    const el = outer.current; if (!el || reduced) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${((px - 0.5) * 2 * max).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${((0.5 - py) * 2 * max).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    el.classList.add("is-active");
  }
  function leave() {
    const el = outer.current; if (!el) return;
    el.classList.remove("is-active");
    el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg");
  }
  return (
    <div ref={outer} className={`tilt ${className}`} onPointerMove={move} onPointerLeave={leave} onPointerCancel={leave} onPointerUp={leave} style={style}>
      <div className="tilt-inner" style={{ borderRadius: "inherit" }}>{children}</div>
    </div>
  );
}
