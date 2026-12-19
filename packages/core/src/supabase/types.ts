// Placeholder until `supabase gen types typescript --local` can run against
// a live local instance (see the README's "Regenerating types" section) --
// Docker wasn't available in the environment this Phase 1 pass was built in,
// so this couldn't be generated for real. Replace this whole file with the
// generated output; nothing else in packages/core needs to change since
// createSupabaseClient() only depends on the `Database` type shape below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = any;
