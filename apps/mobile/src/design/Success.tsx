/** A drawn check inside a ring, with a burst of dots. Shown for a moment after something is saved. */
export default function Success({ label }: { label: string }) {
  const dots = Array.from({ length: 10 }, (_, i) => i);
  return (
    <div className="success" role="status">
      <div className="success-art">
        {dots.map((i) => <i key={i} style={{ ["--a" as string]: `${i * 36}deg`, ["--i" as string]: i % 3 }} />)}
        <svg viewBox="0 0 80 80" width="96" height="96" aria-hidden="true">
          <circle className="s-ring" cx="40" cy="40" r="34" fill="#e8f4ec" stroke="#14754a" strokeWidth="4" />
          <path className="s-tick" d="M24 41l11 11 21-23" fill="none" stroke="#0f5c3a" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p>{label}</p>
    </div>
  );
}
