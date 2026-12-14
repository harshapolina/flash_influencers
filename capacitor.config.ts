import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.orbitly.creator",
  appName: "TheHype",
  webDir: "dist",
  server: {
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    // Keeps background location updates flowing past Android's 5-minute WebView limit.
    useLegacyBridge: true,
  },
  plugins: {
    LocalNotifications: {
      iconColor: "#1f80bb",
    },
  },
};

export default config;
