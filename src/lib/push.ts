import { Capacitor } from "@capacitor/core";
import { api, getToken } from "./api";

const DEVICE_TOKEN_KEY = "orbitly.deviceToken";

function ensureDeviceToken() {
  let token = localStorage.getItem(DEVICE_TOKEN_KEY);
  if (!token) {
    token = `web_${crypto.randomUUID().replace(/-/g, "")}`;
    localStorage.setItem(DEVICE_TOKEN_KEY, token);
  }
  return token;
}

export async function registerForPush() {
  if (!getToken()) return;

  const platform = Capacitor.isNativePlatform()
    ? Capacitor.getPlatform() === "ios"
      ? "ios"
      : "android"
    : "web";

  try {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      await Notification.requestPermission();
    }
  } catch {
    /* permission optional */
  }

  try {
    await api.registerPushToken(ensureDeviceToken(), platform);
  } catch {
    /* offline / not critical */
  }
}

export function showLocalNotification(title: string, body: string) {
  try {
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    new Notification(title, { body, tag: "orbitly-booking" });
  } catch {
    /* ignore */
  }
}
