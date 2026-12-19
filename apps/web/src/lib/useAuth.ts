import { useEffect, useState } from "react";
import type { Profile } from "@urban-living/core";
import { supabase } from "./supabase.js";

export interface AuthState {
  loading: boolean;
  userId: string | null;
  profile: Profile | null;
}

/**
 * Session + profile lookup shared by every guarded route. `profile` is
 * fetched separately from the auth session because role-based routing needs
 * `profiles.role`, which only exists once `handle_new_user` has run.
 */
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ loading: true, userId: null, profile: null });

  useEffect(() => {
    let cancelled = false;

    async function loadProfile(userId: string | null) {
      if (!userId) {
        if (!cancelled) setState({ loading: false, userId: null, profile: null });
        return;
      }
      const { data } = await supabase.from("profiles").select("*").eq("id", userId).single();
      if (!cancelled) setState({ loading: false, userId, profile: (data as Profile) ?? null });
    }

    supabase.auth.getSession().then(({ data }) => loadProfile(data.session?.user.id ?? null));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setState((s) => ({ ...s, loading: true }));
      loadProfile(session?.user.id ?? null);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  return state;
}
