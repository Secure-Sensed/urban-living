import type { CapacitorConfig } from "@capacitor/cli";

// Wraps the built PWA (dist/) in a native Android shell. The app is bundled, not loaded
// from the server, so it still opens offline -- same as the installed PWA.
const config: CapacitorConfig = {
  appId: "com.urbanliving.field",
  appName: "Sulezeen",
  webDir: "dist",
  backgroundColor: "#ffffff",
  android: { allowMixedContent: false },
};

export default config;
