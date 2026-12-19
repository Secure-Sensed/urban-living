import { IconTile } from "../design/Icon.js";
import { Link, useNavigate } from "react-router-dom";
import { resolveNotificationLink, timeAgo, type AppNotification, type UserRole } from "@urban-living/core";
import type { NotificationsState } from "../lib/useNotifications.js";

export default function Notifications({ role, state }: { role: UserRole; state: NotificationsState }) {
  const navigate = useNavigate();
  const { items, unread, loading, failed, markRead, markAllRead } = state;
  const home = role === "agent" ? "/agent" : "/";

  function open(n: AppNotification) {
    void markRead(n.id);
    const target = resolveNotificationLink(role, n.link);
    if (target) navigate(target);
  }

  return (
    <main className="page">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Notifications</h1>
        <Link to={home} className="btn-link">Back</Link>
      </div>

      {failed && <p className="muted">Can't reach the server right now. Showing what was loaded last.</p>}
      {unread > 0 && (
        <button type="button" className="btn-link" style={{ marginBottom: 12 }} onClick={() => void markAllRead()}>
          Mark all as read
        </button>
      )}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <div className="rise" style={{ textAlign: "center", padding: "30px 0" }}><IconTile name="bell" tone="slate" size={28} /><p className="muted">Nothing yet. Updates about your deposits and account will appear here.</p></div>
      ) : (
        items.map((n) => {
          const tappable = resolveNotificationLink(role, n.link) !== null;
          return (
            <button
              key={n.id}
              type="button"
              className="card"
              onClick={() => open(n)}
              style={{
                display: "block", width: "100%", textAlign: "left", color: "inherit", cursor: tappable || !n.read_at ? "pointer" : "default",
                borderLeft: n.read_at ? undefined : "3px solid var(--accent)",
              }}
            >
              <div className="row" style={{ alignItems: "flex-start" }}>
                <IconTile name={n.read_at ? "bell" : "bolt"} tone={n.read_at ? "slate" : "green"} />
                <div className="grow">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <strong style={{ fontWeight: n.read_at ? 500 : 700 }}>{n.title}</strong>
                    <span className="muted" style={{ fontSize: "0.75rem", whiteSpace: "nowrap" }}>{timeAgo(n.created_at)}</span>
                  </div>
                  {n.body && <p className="muted" style={{ margin: "6px 0 0" }}>{n.body}</p>}
                </div>
              </div>
            </button>
          );
        })
      )}
    </main>
  );
}
