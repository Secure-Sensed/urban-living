import type { Profile } from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import StatusStepper, { type Step } from "../components/StatusStepper.js";
import Tilt from "../design/Tilt.js";
import { ClockScene, FieldScene, TruckScene } from "../design/Art.js";

// Home for aggregator and logistics accounts. Shows exactly where the account stands (progress tracker),
// the account's own details, and what is coming next, so nobody is left on a blank or confusing screen.
const COMING: Record<string, string[]> = {
  aggregator: ["Record produce you collect from farmers in your area", "Group it into lots and deliver to a warehouse", "See your earnings"],
  logistics: ["See pickup and delivery jobs near you", "Accept a job and update it step by step, with photo and GPS proof", "See your earnings"],
};

export default function AccountStatus({ profile }: { profile: Profile }) {
  const roleLabel = profile.role === "logistics" ? "logistics provider" : String(profile.role);
  const kyc = profile.kyc_status;
  const verified = kyc === "verified";
  const rejected = kyc === "rejected";

  const steps: Step[] = [
    { title: "Account created", sub: "Your details are saved", state: "done" },
    rejected
      ? { title: "Review: not approved", sub: "Please contact support to review your details", state: "rejected" }
      : { title: verified ? "Approved by an administrator" : "Waiting for approval", sub: verified ? "Your account is verified" : "An administrator is checking your details", state: verified ? "done" : "current" },
    { title: "Your tools unlock", sub: verified ? "Being built now. You will be notified here." : "Available once you are approved", state: verified ? "current" : "todo" },
  ];

  const title = verified ? "You're verified" : rejected ? "Account not approved" : "Waiting for approval";
  const body = verified
    ? `Thank you, ${profile.full_name ?? ""}. Your ${roleLabel} tools are on the way.`
    : rejected
      ? "We could not approve this account."
      : `Your ${roleLabel} account has been created. You will get a notification here as soon as it is approved.`;
  // Verified users see their own world (farm or road); anyone still waiting (or rejected) sees the calm clock.
  const Scene = verified ? (profile.role === "logistics" ? TruckScene : FieldScene) : ClockScene;
  const place = [profile.lga, profile.state].filter(Boolean).join(", ");
  const coming = COMING[String(profile.role)] ?? [];

  return (
    <main className="page">
      <div className="top-nav">
        <h1>Sulezeen</h1>
      </div>

      <Tilt className="rise" style={{ borderRadius: 18, marginBottom: 16 }}>
        <div className="hero-card">
          <Scene />
          <div style={{ textAlign: "center", padding: "6px 6px 14px" }}>
            <span className={`chip ${rejected ? "bad" : verified ? "" : "warn"}`}>{roleLabel} · {kyc}</span>
            <h2 style={{ margin: "10px 0 4px", fontSize: "1.35rem" }}>{title}</h2>
            <p className="muted" style={{ margin: 0 }}>{body}</p>
          </div>
        </div>
      </Tilt>

      <section className="card rise" style={{ ["--i" as string]: 1 }} aria-label="Progress">
        <StatusStepper steps={steps} />
      </section>

      {verified && coming.length > 0 && (
        <section className="card rise" style={{ ["--i" as string]: 2 }}>
          <strong>Coming next</strong>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>{coming.map((c) => <li key={c} className="muted" style={{ margin: "4px 0" }}>{c}</li>)}</ul>
        </section>
      )}

      <section className="card rise" style={{ ["--i" as string]: 3 }} aria-label="Your details">
        <dl className="kv">
          <dt>Name</dt><dd>{profile.full_name ?? "—"}</dd>
          <dt>Phone</dt><dd>{profile.phone ?? "—"}</dd>
          <dt>Location</dt><dd>{place || "—"}</dd>
          <dt>Role</dt><dd style={{ textTransform: "capitalize" }}>{roleLabel}</dd>
        </dl>
      </section>

      <button type="button" className="btn btn-ghost rise" style={{ ["--i" as string]: 4 }} onClick={() => supabase.auth.signOut()}>Sign out</button>
    </main>
  );
}
