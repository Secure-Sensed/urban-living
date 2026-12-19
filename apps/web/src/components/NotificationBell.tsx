import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  countUnread,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  resolveNotificationLink,
  subscribeToNotifications,
  timeAgo,
  type AppNotification,
} from "@urban-living/core";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/useAuth.js";

// Fixed top-right so it appears on every console screen without touching each page's layout.
export default function NotificationBell() {
  const { userId, profile } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setItems(await listNotifications(supabase));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setItems([]);
      return;
    }
    void refresh();
    return subscribeToNotifications(supabase, userId, () => void refresh());
  }, [userId, refresh]);

  if (!userId || !profile) return null;
  const unread = countUnread(items);

  function onOpenItem(n: AppNotification) {
    if (!n.read_at) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      void markNotificationRead(supabase, n.id).catch(() => void refresh());
    }
    const target = resolveNotificationLink(profile!.role, n.link);
    if (target) {
      setOpen(false);
      navigate(target);
    }
  }

  function onMarkAll() {
    setItems((prev) => prev.map((x) => (x.read_at ? x : { ...x, read_at: new Date().toISOString() })));
    void markAllNotificationsRead(supabase).catch(() => void refresh());
  }

  return (
    <div className="fixed right-4 top-3 z-50 text-slate-100">
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-700 bg-slate-800 hover:bg-slate-700"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-bold text-slate-950">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 max-h-[70vh] w-80 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
            <strong className="text-sm">Notifications</strong>
            {unread > 0 && (
              <button type="button" onClick={onMarkAll} className="text-xs text-amber-400 hover:text-amber-300">
                Mark all as read
              </button>
            )}
          </div>
          {failed && <p className="px-3 py-2 text-xs text-slate-400">Can't reach the server. Showing the last loaded list.</p>}
          {items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-400">Nothing yet.</p>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpenItem(n)}
                className={`block w-full border-b border-slate-800 px-3 py-2 text-left hover:bg-slate-800 ${n.read_at ? "" : "border-l-2 border-l-amber-500"}`}
              >
                <div className="flex justify-between gap-2">
                  <span className={`text-sm ${n.read_at ? "font-medium" : "font-bold"}`}>{n.title}</span>
                  <span className="whitespace-nowrap text-xs text-slate-500">{timeAgo(n.created_at)}</span>
                </div>
                {n.body && <p className="mt-1 text-xs text-slate-400">{n.body}</p>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
