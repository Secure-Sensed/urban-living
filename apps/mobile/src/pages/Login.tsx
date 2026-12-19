import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { FieldScene } from "../design/Art.js";
import Icon from "../design/Icon.js";

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [show, setShow] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    else navigate("/");
    setSubmitting(false);
  }

  return (
    <main className="page" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div className="rise" style={{ marginBottom: 8 }}><FieldScene /></div>
      <h1 className="rise" style={{ marginBottom: 20, textAlign: "center", ["--i" as string]: 1 }}>Sulezeen</h1>
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <div className="input-ic"><Icon name="mail" size={18} /><input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="input-ic"><Icon name="lock" size={18} /><input id="password" type={show ? "text" : "password"} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" className="eye" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}><Icon name={show ? "eyeoff" : "eye"} size={20} /></button></div>
        </div>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={submitting} className="btn">{submitting ? <><span className="spin" /> Signing in…</> : "Sign in"}</button>
      </form>
      <p className="muted" style={{ marginTop: 16, textAlign: "center" }}>
        New here? <Link to="/signup" className="btn-link">Register as a farmer</Link>
      </p>
    </main>
  );
}
