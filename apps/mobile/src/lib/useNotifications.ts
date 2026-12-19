import { useCallback, useEffect, useState } from "react";
import {
  countUnread,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
  type AppNotification,
} from "@urban-living/core";
import { supabase } from "./supabase.js";

export interface NotificationsState {
  items: AppNotification[];
  unread: number;
  loading: boolean;
  /** True when the last fetch failed (typically offline); the previous list is kept. */
  failed: boolean;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  refresh: () => Promise<void>;
}

/** Idle (empty, not loading) until a user is signed in. */
export function useNotifications(userId: string | null): NotificationsState {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(userId !== null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setItems(await listNotifications(supabase));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setItems([]);
      setLoading(false);
      return;
    }
    void refresh();
    const unsubscribe = subscribeToNotifications(supabase, userId, () => void refresh());
    window.addEventListener("online", refresh);
    return () => {
      unsubscribe();
      window.removeEventListener("online", refresh);
    };
  }, [userId, refresh]);

  const markRead = useCallback(async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id && !n.read_at ? { ...n, read_at: new Date().toISOString() } : n)));
    try { await markNotificationRead(supabase, id); } catch { void refresh(); }
  }, [refresh]);

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })));
    try { await markAllNotificationsRead(supabase); } catch { void refresh(); }
  }, [refresh]);

  return { items, unread: countUnread(items), loading, failed, markRead, markAllRead, refresh };
}
