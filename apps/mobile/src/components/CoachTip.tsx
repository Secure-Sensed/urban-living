import { useEffect, useState } from "react";
import { dismissTip, tipVisible, TIPS_EVENT } from "../lib/tourStore.js";

/** A small one-time hint. Gone for good once dismissed, and never shown to anyone who skipped the guide. */
export default function CoachTip({ id, text }: { id: string; text: string }) {
  const [show, setShow] = useState(() => tipVisible(id));
  useEffect(() => {
    const again = () => setShow(tipVisible(id));
    window.addEventListener(TIPS_EVENT, again);
    return () => window.removeEventListener(TIPS_EVENT, again);
  }, [id]);
  if (!show) return null;
  return (
    <div className="coach rise" role="note">
      <span aria-hidden="true">💡</span>
      <span style={{ flex: 1 }}>{text}</span>
      <button className="btn-link" onClick={() => { dismissTip(id); setShow(false); }}>Got it</button>
    </div>
  );
}
