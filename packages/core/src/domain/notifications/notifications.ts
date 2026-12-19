import type { SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "../../types/index.js";

// Row shape of public.notifications (migration 0030). Rows are written only by database
// triggers; clients can read their own rows and set read_at.
export interface AppNotification {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

// The hand-written Database type does not list this table, so these helpers take an untyped client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export async function listNotifications(client: AnyClient, limit = 50): Promise<AppNotification[]> {
  const { data, error } = await client
    .from("notifications")
    .select("id, user_id, kind, title, body, link, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as AppNotification[];
}

export async function markNotificationRead(client: AnyClient, id: string): Promise<void> {
  const { error } = await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .is("read_at", null);
  if (error) throw error;
}

export async function markAllNotificationsRead(client: AnyClient): Promise<void> {
  const { error } = await client
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (error) throw error;
}

/** Calls onChange whenever a notification for this user is inserted or updated. Returns an unsubscribe function. */
export function subscribeToNotifications(client: AnyClient, userId: string, onChange: () => void): () => void {
  const channel = client
    .channel(`notifications:${userId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, onChange)
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}

export function countUnread(items: Pick<AppNotification, "read_at">[]): number {
  return items.filter((n) => n.read_at === null).length;
}

/**
 * Notification links are written role-neutral by the database. This maps one to a route that exists
 * for the viewing role, or null when that role has no matching screen (the item is then not tappable).
 */
export function resolveNotificationLink(role: UserRole, link: string | null): string | null {
  if (!link) return null;
  // Defence in depth against open-redirect tricks (backslashes, control characters) in router navigation.
  if (/[\\\u0000-\u001f\u007f]/.test(link)) return null;
  switch (role) {
    case "farmer":
      return link.startsWith("/deposits/") || link.startsWith("/shipments/") || link === "/receipts" ? link : null;
    case "agent":
      // Agents have no deposit detail screen; send them to their dashboard.
      return link.startsWith("/deposits/") || link.startsWith("/shipments/") || link === "/receipts" ? "/agent" : null;
    case "logistics":
      return link.startsWith("/jobs/") ? link : null;
    case "operator":
      return link.startsWith("/operator/") ? link : null;
    default:
      return null;
  }
}

/** "5 min ago", "2 h ago", "3 d ago" -- short and unambiguous on a small screen. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
