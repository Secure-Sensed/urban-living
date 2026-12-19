import { Link, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase.js";

const LINKS = [
  { to: "/admin/overview", label: "Overview" },
  { to: "/admin/users", label: "Users" },
  { to: "/admin/verification", label: "Verification" },
  { to: "/admin/ledger", label: "Ledger" },
  { to: "/admin/territories", label: "Territories" },
  { to: "/admin/agents", label: "Agents" },
  { to: "/admin/analytics", label: "Analytics" },
  { to: "/admin/operations", label: "Operations" },
  { to: "/admin/merchants", label: "Merchants" },
  { to: "/admin/financiers", label: "Financiers" },
  { to: "/admin/farmers", label: "Farmers" },
  { to: "/admin/approvals", label: "Approvals" },
];

// Admin oversight of operator/merchant/financier/farmer activity is
// deliberately read-only (see Operations/Merchants/Financiers/Farmers pages)
// -- see those files' top comments for why write parity isn't safe/possible
// for every action (cryptographic signing in particular).
export function AdminNav() {
  const location = useLocation();
  return (
    <nav className="mb-6 flex flex-wrap gap-4 text-sm text-slate-400">
      {LINKS.map((l) => (
        <Link
          key={l.to}
          to={l.to}
          className={location.pathname.startsWith(l.to) ? "text-slate-200" : "hover:text-slate-200"}
        >
          {l.label}
        </Link>
      ))}
      <button onClick={() => supabase.auth.signOut()} className="ml-auto hover:text-slate-200">
        Sign out
      </button>
    </nav>
  );
}
