import { useEffect, useRef, useState, type ReactNode } from "react";
import { FieldScene, WarehouseScene, TruckScene, ShieldScene } from "../design/Art.js";
import { finishTour, tourDone, TOUR_EVENT } from "../lib/tourStore.js";

interface Slide { title: string; text: string; art: ReactNode }

const TRUST: Slide = { title: "Everything is checked and recorded", text: "Photos, locations and warehouse signatures are saved against every step, so everyone can trust the record.", art: <ShieldScene /> };

const SLIDES: Record<string, Slide[]> = {
  farmer: [
    { title: "Welcome to Sulezeen", text: "Sell your produce without the stress. List it, send it to a warehouse and get a signed receipt, all from your phone.", art: <FieldScene /> },
    { title: "List your produce", text: "Tap the big green button, pick your crop, say how much you have and when you harvested. It takes under a minute and works without data.", art: <FieldScene /> },
    { title: "Follow it like a trip", text: "Watch your produce move from your farm to the warehouse, step by step, like tracking a ride.", art: <TruckScene /> },
    TRUST,
  ],
  agent: [
    { title: "Welcome, field agent", text: "Register farmers, record what they plan to sell and earn commission for the produce that reaches a warehouse.", art: <FieldScene /> },
    { title: "Onboard a farmer", text: "Take a photo and the farm location, and add their phone number. Everything is saved on the phone first, so no signal is fine.", art: <FieldScene /> },
    { title: "Sync when you can", text: "Records upload by themselves when data returns. The bar at the top shows what is waiting.", art: <WarehouseScene /> },
    TRUST,
  ],
  aggregator: [
    { title: "Welcome, aggregator", text: "See what produce is ready near you, how much, how good and when it was harvested.", art: <WarehouseScene /> },
    { title: "Get approved first", text: "We check every aggregator once. When you are approved your tools unlock and you get a notification.", art: <ShieldScene /> },
    { title: "Plan with real data", text: "Farmers give checked details when they list produce, so you can plan collections with confidence.", art: <FieldScene /> },
  ],
  logistics: [
    { title: "Welcome, carrier", text: "Bike, tricycle, van or truck: if you can carry produce, you can earn on Sulezeen. You set your own price.", art: <TruckScene /> },
    { title: "Set up your vehicle", text: "Tell us what you drive and how much it can carry. Farmers only see you for loads that fit your vehicle.", art: <TruckScene /> },
    { title: "Approved first, then online", text: "We check every carrier once so farmers can trust who they book. Once approved, switch Online to get pickup requests.", art: <ShieldScene /> },
    { title: "Collect with a code", text: "At the farm, the farmer gives you a 4-digit code. Photograph the load at pickup and again at the warehouse, and you are done.", art: <ShieldScene /> },
  ],
};

export default function Tour({ userId, role }: { userId: string; role: string }) {
  const slides = SLIDES[role] ?? SLIDES.farmer;
  const [open, setOpen] = useState(() => !tourDone(userId));
  const [i, setI] = useState(0);
  const startX = useRef<number | null>(null);

  useEffect(() => {
    const again = () => { setI(0); setOpen(true); };
    window.addEventListener(TOUR_EVENT, again);
    return () => window.removeEventListener(TOUR_EVENT, again);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(true); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });

  if (!open) return null;
  const last = i === slides.length - 1;
  const s = slides[i];
  function close(skipped: boolean) { finishTour(userId, skipped); setOpen(false); }

  return (
    <div
      className="tour" role="dialog" aria-modal="true" aria-label="Quick guide"
      onTouchStart={(e) => { startX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (startX.current === null) return;
        const dx = e.changedTouches[0].clientX - startX.current; startX.current = null;
        if (dx < -50 && !last) setI(i + 1); else if (dx > 50 && i > 0) setI(i - 1);
      }}
    >
      <button className="tour-skip" onClick={() => close(true)}>Skip</button>
      <div className="tour-body" key={i}>
        <div className="tour-art rise">{s.art}</div>
        <h2 className="rise" style={{ ["--i" as string]: 1 }}>{s.title}</h2>
        <p className="rise" style={{ ["--i" as string]: 2 }}>{s.text}</p>
      </div>
      <div className="tour-dots" aria-hidden="true">{slides.map((_, n) => <span key={n} className={n === i ? "on" : ""} />)}</div>
      <div className="tour-actions">
        {i > 0 ? <button className="btn btn-ghost" onClick={() => setI(i - 1)}>Back</button> : <span />}
        <button className="btn" onClick={() => (last ? close(false) : setI(i + 1))}>{last ? "Get started" : "Next"}</button>
      </div>
    </div>
  );
}
