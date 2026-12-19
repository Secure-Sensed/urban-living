import { NavLink, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import Icon from "../design/Icon.js";

interface Tab { to: string; label: string; icon: ReactNode; end?: boolean; badge?: boolean }

export function tabsFor(role: string): Tab[] {
  const alerts: Tab = { to: "/notifications", label: "Alerts", icon: <Icon name="bell" />, badge: true };
  const me: Tab = { to: "/profile", label: "Profile", icon: <Icon name="user" /> };
  if (role === "carrier") return [{ to: "/", label: "Jobs", icon: <Icon name="truck" />, end: true }, alerts, me];
  if (role === "agent") return [{ to: "/agent", label: "Home", icon: <Icon name="home" />, end: true }, { to: "/agent/farmers", label: "Farmers", icon: <Icon name="users" /> }, { to: "/agent/commission", label: "Earnings", icon: <Icon name="coin" /> }, alerts, me];
  if (role === "farmer") return [{ to: "/", label: "Home", icon: <Icon name="home" />, end: true }, { to: "/receipts", label: "Receipts", icon: <Icon name="receipt" /> }, alerts, me];
  return [{ to: "/", label: "Home", icon: <Icon name="home" />, end: true }, alerts, me];
}

/** Bottom tab bar. Only on the main screens, so it never covers a form's buttons. */
export default function BottomNav({ role, unread }: { role: string; unread: number }) {
  const tabs = tabsFor(role);
  const { pathname } = useLocation();
  const norm = pathname.replace(/\/$/, "") || "/";
  if (!tabs.some((t) => t.to === norm)) return null;
  return (
    <nav className="bnav" aria-label="Main">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `bnav-i${isActive ? " on" : ""}`}>
          <span className="bnav-ico">{t.icon}{t.badge && unread > 0 && <b className="bnav-badge">{unread > 9 ? "9+" : unread}</b>}</span>
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
