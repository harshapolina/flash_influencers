export type ThemePreference = "Light" | "Dark";

export type NotificationPrefs = {
  campaignUpdates: boolean;
  newMessages: boolean;
  paymentActivity: boolean;
  marketingInsights: boolean;
  profileDiscovery: boolean;
};

export type LocalePrefs = {
  language: string;
  region: string;
  currency: string;
  timeZone: string;
};

export type AppPreferences = {
  theme: ThemePreference;
  reduceMotion: boolean;
  notifications: NotificationPrefs;
  locale: LocalePrefs;
  twoStepVerification: boolean;
};

const STORAGE_KEY = "orbitly.preferences.v1";

const defaultPrefs: AppPreferences = {
  theme: "Light",
  reduceMotion: false,
  notifications: {
    campaignUpdates: true,
    newMessages: true,
    paymentActivity: true,
    marketingInsights: false,
    profileDiscovery: true,
  },
  locale: {
    language: "English",
    region: "India",
    currency: "INR",
    timeZone: "IST",
  },
  twoStepVerification: false,
};

function readStored(): Partial<AppPreferences> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<AppPreferences>;
  } catch {
    return {};
  }
}

export function loadPreferences(): AppPreferences {
  const stored = readStored();
  return {
    ...defaultPrefs,
    ...stored,
    // Light is the default; older saves may hold "System", which no longer follows the device.
    theme: stored.theme === "Dark" ? "Dark" : "Light",
    notifications: { ...defaultPrefs.notifications, ...stored.notifications },
    locale: { ...defaultPrefs.locale, ...stored.locale },
  };
}

export function savePreferences(prefs: AppPreferences) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

export function resolveTheme(theme: ThemePreference): "light" | "dark" {
  return theme === "Dark" ? "dark" : "light";
}

/** Both apps share one light-only palette for now; dark would leave white cards on a dark page. */
export const DARK_READY = false;

export function applyDocumentTheme(theme: ThemePreference, reduceMotion: boolean) {
  const resolved = DARK_READY ? resolveTheme(theme) : "light";
  document.documentElement.setAttribute("data-theme", resolved);
  document.documentElement.style.colorScheme = resolved;
  document.documentElement.classList.toggle("reduce-motion", reduceMotion);
}

export { defaultPrefs };
