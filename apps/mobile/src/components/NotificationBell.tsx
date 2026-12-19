import { Link, useLocation } from "react-router-dom";

// Floating so it works on every farmer/agent screen without touching each page's own layout.
export default function NotificationBell({ unread }: { unread: number }) {
  const { pathname } = useLocation();
  if (pathname === "/notifications") return null;
  return (
    <Link
      to="/notifications"
      aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      style={{
        position: "fixed", top: 10, right: 12, zIndex: 20, width: 40, height: 40, borderRadius: 20,
        background: "var(--surface-2)", border: "1px solid var(--line)", display: "flex", alignItems: "center",
        justifyContent: "center", textDecoration: "none", color: "var(--text)",
      }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </svg>
      {unread > 0 && (
        <span
          style={{
            position: "absolute", top: -4, right: -4, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9,
            background: "#0f5c3a", color: "#ffffff", fontSize: 11, fontWeight: 700, display: "flex",
            alignItems: "center", justifyContent: "center",
          }}
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
