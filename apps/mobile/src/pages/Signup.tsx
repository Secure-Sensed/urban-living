import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import PhoneField from "../components/PhoneField.js";
import StateLgaFields from "../components/StateLgaFields.js";

type SignupRole = "farmer" | "aggregator" | "logistics";

const ROLE_OPTIONS: { value: SignupRole; label: string; hint: string }[] = [
  { value: "farmer", label: "Farmer", hint: "I grow produce and want to sell or store it." },
  { value: "aggregator", label: "Aggregator", hint: "I buy from farmers and consolidate produce. Needs approval." },
  { value: "logistics", label: "Logistics provider", hint: "I transport produce. Needs approval." },
];

export default function Signup() {
  const navigate = useNavigate();
  const [role, setRole] = useState<SignupRole>("farmer");
  const [businessName, setBusinessName] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setStateField] = useState("");
  const [lga, setLga] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, phone, state, lga, role, cooperative_name: role === "farmer" ? undefined : businessName || undefined },
      },
    });
    if (error) setError(error.message);
    else navigate("/");
    setSubmitting(false);
  }

  return (
    <main className="page" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <h1 style={{ marginBottom: 16 }}>Create your account</h1>
      <form onSubmit={handleSubmit}>
        <fieldset style={{ border: "none", padding: 0, margin: "0 0 16px" }}>
          <legend className="muted" style={{ marginBottom: 8 }}>I am a…</legend>
          {ROLE_OPTIONS.map((o) => (
            <label key={o.value} className="card" style={{ display: "block", cursor: "pointer", borderColor: role === o.value ? "var(--accent)" : undefined, marginBottom: 8 }}>
              <input type="radio" name="role" value={o.value} checked={role === o.value} onChange={() => setRole(o.value)} style={{ marginRight: 8 }} />
              <strong>{o.label}</strong>
              <div className="muted" style={{ fontSize: "0.85rem", marginTop: 4 }}>{o.hint}</div>
            </label>
          ))}
        </fieldset>
        {role !== "farmer" && (
          <div className="field">
            <label htmlFor="business">Business name</label>
            <input id="business" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
          </div>
        )}
        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input id="fullName" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <PhoneField value={phone} onChange={setPhone} />
        <StateLgaFields state={state} lga={lga} onChange={(st, l) => { setStateField(st); setLga(l); }} />
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={submitting} className="btn">{submitting ? "Creating account…" : "Create account"}</button>
      </form>
      <p className="muted" style={{ marginTop: 16, textAlign: "center" }}>
        Already registered? <Link to="/login" className="btn-link">Sign in</Link>
      </p>
    </main>
  );
}
