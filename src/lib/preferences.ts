export type ThemePreference = "Light" | "Dark" | "System";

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
  theme: "System",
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
    notifications: { ...defaultPrefs.notifications, ...stored.notifications },
    locale: { ...defaultPrefs.locale, ...stored.locale },
  };
}

export function savePreferences(prefs: AppPreferences) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

export function resolveTheme(theme: ThemePreference): "light" | "dark" {
  if (theme === "Light") return "light";
  if (theme === "Dark") return "dark";
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function applyDocumentTheme(theme: ThemePreference, reduceMotion: boolean) {
  const resolved = resolveTheme(theme);
  document.documentElement.setAttribute("data-theme", resolved);
  document.documentElement.style.colorScheme = resolved;
  document.documentElement.classList.toggle("reduce-motion", reduceMotion);
}

export { defaultPrefs };
