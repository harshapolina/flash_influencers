/** Which part of the app this device shows: the marketplace (brand / influencer) or the admin console. */
const KEY = "orbitly.appMode";
const EVENT = "orbitly:app-mode";

export type AppMode = "market" | "admin";

export const readAppMode = (): AppMode => (localStorage.getItem(KEY) === "admin" ? "admin" : "market");

export function openAdminConsole() {
  localStorage.setItem(KEY, "admin");
  window.dispatchEvent(new Event(EVENT));
}

/** Leaving the console reloads the app so none of the console's styles stay behind. */
export function leaveAdminConsole() {
  localStorage.removeItem(KEY);
  window.location.hash = "";
  window.location.reload();
}

export function onAppModeChange(fn: () => void) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
