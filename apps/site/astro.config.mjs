import { defineConfig } from "astro/config";

// Static output, no auth, no framework runtime shipped by default -- chosen
// over a Next.js static export specifically for "fast on Nigerian mobile
// networks" (see the README's "Why Astro" section). Revisit if the team
// wants stack consistency with apps/web instead.
export default defineConfig({
  output: "static",
});
