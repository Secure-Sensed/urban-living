import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { SkeletonRows } from "../../components/motion.js";
import { AdminNav } from "../../components/AdminNav.js";

interface TerritoryRow {
  id: string;
  name: string;
  states: string[];
  lgas: string[];
}

export default function Territories() {
  const [territories, setTerritories] = useState<TerritoryRow[] | null>(null);
  const [name, setName] = useState("");
  const [states, setStates] = useState("");
  const [lgas, setLgas] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase.from("territories").select("*").order("name");
    setTerritories((data as TerritoryRow[]) ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.from("territories").insert({
      name,
      states: states.split(",").map((s) => s.trim()).filter(Boolean),
      lgas: lgas.split(",").map((s) => s.trim()).filter(Boolean),
    });
    if (error) setError(error.message);
    else {
      setName("");
      setStates("");
      setLgas("");
      await load();
    }
    setBusy(false);
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />

      <h1 className="mb-6 text-xl font-semibold">Territories</h1>

      <form onSubmit={create} className="mb-8 max-w-md space-y-3 rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="font-medium">New territory</h2>
        <input placeholder="Name" required value={name} onChange={(e) => setName(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input placeholder="States (comma-separated)" value={states} onChange={(e) => setStates(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input placeholder="LGAs (comma-separated)" value={lgas} onChange={(e) => setLgas(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={busy} className="rounded bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-60">
          {busy ? "Creating…" : "Create territory"}
        </button>
      </form>

      {territories === null ? (
        <SkeletonRows rows={3} className="max-w-2xl" />
      ) : (
        <div className="space-y-3">
          {territories.map((t) => (
            <div key={t.id} className="rounded border border-slate-800 bg-slate-900 p-4 text-sm">
              <strong>{t.name}</strong>
              <p className="mt-1 text-slate-400">{t.states.join(", ")} · {t.lgas.join(", ")}</p>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
