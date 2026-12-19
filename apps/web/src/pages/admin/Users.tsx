import { useCallback, useEffect, useState } from "react";
import { appendLedgerEntry, type KycStatus, type Profile, type UserRole } from "@urban-living/core";
import { supabase } from "../../lib/supabase.js";
import { AdminNav } from "../../components/AdminNav.js";
import { SkeletonRows } from "../../components/motion.js";

const ALL_ROLES: UserRole[] = ["farmer", "agent", "operator", "merchant", "financier", "aggregator", "logistics", "admin"];
// Roles that need no extra records, so they can be switched here. Agent, operator, merchant and financier accounts
// need an agent record, a warehouse or an organisation, which are set up on their own pages.
const SWITCHABLE: UserRole[] = ["farmer", "aggregator", "logistics", "admin"];
const PAGE = 50;

export default function Users() {
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [total, setTotal] = useState(0);
  const [role, setRole] = useState<UserRole | "">("");
  const [kyc, setKyc] = useState<KycStatus | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [me, setMe] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? "")); }, []);

  const load = useCallback(async () => {
    setRows(null);
    let q = supabase.from("profiles").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (role) q = q.eq("role", role);
    if (kyc) q = q.eq("kyc_status", kyc);
    const term = search.trim().replace(/[%,()]/g, "");
    if (term) q = q.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%`);
    const { data, count, error: e } = await q;
    if (e) setError(e.message);
    setRows((data as Profile[]) ?? []);
    setTotal(count ?? 0);
  }, [role, kyc, search, page]);

  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);

  async function change(p: Profile, patch: { role?: UserRole; kyc_status?: KycStatus }) {
    const what = patch.role ? `change ${p.full_name ?? "this user"} from ${p.role} to ${patch.role}` : `set ${p.full_name ?? "this user"} to ${patch.kyc_status}`;
    const extra = patch.role === "admin" ? "\n\nAdmins can see and change everything. Only do this for someone you fully trust." : "";
    if (!confirm(`Really ${what}?${extra}`)) return;
    setBusyId(p.id);
    setError(null);
    const { error: e } = await supabase.from("profiles").update(patch).eq("id", p.id);
    if (e) setError(e.message);
    else {
      try { await appendLedgerEntry(supabase, { actorId: me, action: patch.role ? "admin.changed_role" : "admin.changed_kyc_status", entity: "profiles", entityId: p.id, payload: { from: patch.role ? p.role : p.kyc_status, to: patch.role ?? patch.kyc_status } }); } catch { /* the change itself succeeded */ }
    }
    setBusyId(null);
    await load();
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <AdminNav />
      <h1 className="mb-1 text-xl font-semibold">Users</h1>
      <p className="mb-4 max-w-2xl text-sm text-slate-400">
        Every account on the platform. Role and verification changes are recorded in the audit ledger. You cannot change your own role.
      </p>

      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <input value={search} onChange={(e) => { setPage(0); setSearch(e.target.value); }} placeholder="Search name or phone" className="w-56 rounded border border-slate-700 bg-slate-900 px-3 py-1.5" />
        <select value={role} onChange={(e) => { setPage(0); setRole(e.target.value as UserRole | ""); }} className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 capitalize">
          <option value="">All roles</option>
          {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select value={kyc} onChange={(e) => { setPage(0); setKyc(e.target.value as KycStatus | ""); }} className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 capitalize">
          <option value="">Any status</option>
          <option value="pending">pending</option><option value="verified">verified</option><option value="rejected">rejected</option>
        </select>
      </div>

      {error && <p className="mb-3 text-sm text-red-400">{error}</p>}

      {rows === null ? (
        <SkeletonRows rows={6} className="max-w-4xl" />
      ) : rows.length === 0 ? (
        <p className="text-slate-400">No users match.</p>
      ) : (
        <div className="max-w-4xl overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase text-slate-400">
              <tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Contact</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Joined</th></tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const self = p.id === me;
                const canSwitch = !self && SWITCHABLE.includes(p.role);
                return (
                  <tr key={p.id} className="border-t border-slate-800">
                    <td className="px-3 py-2"><div className="font-medium">{p.full_name ?? "(no name)"}{self && <span className="ml-2 text-xs text-amber-400">you</span>}</div><div className="text-xs text-slate-500">{[p.lga, p.state].filter(Boolean).join(", ")}</div></td>
                    <td className="px-3 py-2 text-slate-400">{p.phone ?? "—"}</td>
                    <td className="px-3 py-2">
                      {canSwitch ? (
                        <select disabled={busyId === p.id} value={p.role} onChange={(e) => void change(p, { role: e.target.value as UserRole })} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 capitalize">
                          {SWITCHABLE.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      ) : (
                        <span className="capitalize" title={self ? "You cannot change your own role" : "Managed on its own page (agents, operations, merchants or financiers)"}>{p.role}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <select disabled={busyId === p.id || self} value={p.kyc_status} onChange={(e) => void change(p, { kyc_status: e.target.value as KycStatus })} className="rounded border border-slate-700 bg-slate-900 px-2 py-1 capitalize">
                        <option value="pending">pending</option><option value="verified">verified</option><option value="rejected">rejected</option>
                      </select>
                    </td>
                    <td className="px-3 py-2 text-slate-500">{new Date(p.created_at).toLocaleDateString("en-GB")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-center gap-3 text-sm text-slate-400">
        <button disabled={page === 0} onClick={() => setPage((n) => n - 1)} className="rounded border border-slate-700 px-3 py-1 disabled:opacity-40">Previous</button>
        <span>{total === 0 ? 0 : page * PAGE + 1}–{Math.min(total, page * PAGE + PAGE)} of {total}</span>
        <button disabled={(page + 1) * PAGE >= total} onClick={() => setPage((n) => n + 1)} className="rounded border border-slate-700 px-3 py-1 disabled:opacity-40">Next</button>
      </div>
    </main>
  );
}
