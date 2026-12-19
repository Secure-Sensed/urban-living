import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types.js";

export interface SupabaseClientConfig {
  url: string;
  anonKey: string;
}

/**
 * Framework-agnostic Supabase client factory. Each app (web, mobile, site)
 * supplies its own env-sourced config; packages/core never reads env vars
 * directly so it stays usable from Vite, Astro, Node scripts, and tests alike.
 */
export function createSupabaseClient(
  config: SupabaseClientConfig,
): SupabaseClient<Database> {
  return createClient<Database>(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

export type { SupabaseClient };
