import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ACCOUNT_ACCESS_EVENT, api, getToken, setToken, type ApiUser } from "../lib/api";
import { isCreatorFreeOnDate, parseIsoDate, startOfDay } from "../lib/availability";
import {
  applyDocumentTheme,
  loadPreferences,
  savePreferences,
  type AppPreferences,
  type LocalePrefs,
  type NotificationPrefs,
  type ThemePreference,
} from "../lib/preferences";
import type { Booking, Creator, ExploreFilters, OnboardingRole } from "../types";
import {
  loadCachedLocation,
  saveCachedLocation,
  resolveDeviceLocation,
  type AppLocation,
  type LocationStatus,
} from "../lib/location";
import {
  loadBookingSearchMode,
  loadUserSessionPrefs,
  saveBookingSearchMode,
  saveUserSessionPrefs,
} from "../lib/sessionPrefs";

const defaultFilters: ExploreFilters = {
  category: "all",
  city: "All",
  minFollowers: 0,
  maxFollowers: 10_000_000,
  availableOnly: false,
  niche: "For you",
  sort: "match",
  savedOnly: false,
  freeOnDate: undefined,
  bookingMode: loadBookingSearchMode("instant") === "schedule" ? "scheduled" : "instant",
};

type AppState = {
  bootstrapping: boolean;
  user: ApiUser | null;
  onboardingDone: boolean;
  role: OnboardingRole;
  likedIds: number[];
  savedIds: number[];
  savedCampaignIds: string[];
  appliedCampaignIds: string[];
  bookings: Booking[];
  filters: ExploreFilters;
  creatorsCache: Creator[];
  apiOnline: boolean;
  preferences: AppPreferences;
  location: AppLocation | null;
  locationStatus: LocationStatus;
  /** Creator Instant availability — server + local cache, survives logout/login. */
  creatorInstantOn: boolean;
};

type AppStoreValue = {
  state: AppState;
  completeOnboarding: (role: OnboardingRole, profile?: Record<string, unknown>) => Promise<void>;
  demoEnter: (role: OnboardingRole) => Promise<void>;
  login: (email: string, password: string, role?: OnboardingRole) => Promise<ApiUser>;
  /** Sign in (or sign up, with a role) with the 6-digit code emailed to them. */
  codeLogin: (email: string, code: string, role?: OnboardingRole) => Promise<ApiUser>;
  googleLogin: (idToken: string, role?: OnboardingRole) => Promise<ApiUser | { needsRole: true; email: string; name: string }>;
  resetSession: () => void;
  setUser: (user: ApiUser | null, token?: string | null) => void;
  refreshLocation: (force?: boolean) => Promise<AppLocation | null>;
  /** Saves an exact spot (precise GPS fix or a searched / pinned place) as the user's location. */
  setExactLocation: (location: AppLocation) => void;
  refreshCreatorInstant: () => Promise<boolean>;
  setCreatorInstant: (next: boolean) => Promise<boolean>;
  toggleLike: (id: number) => Promise<void>;
  toggleSaveCreator: (id: number) => Promise<void>;
  toggleSaveCampaign: (id: string) => Promise<void>;
  applyCampaign: (id: string) => Promise<{
    applied: boolean;
    accepted?: boolean;
    appliedCampaignIds: string[];
    threadId?: string;
  }>;
  syncCampaignPrefs: (prefs: {
    savedCampaignIds?: string[];
    appliedCampaignIds?: string[];
  }) => void;
  setFilters: (filters: Partial<ExploreFilters>) => void;
  clearFilters: () => void;
  setTheme: (theme: ThemePreference) => void;
  setReduceMotion: (enabled: boolean) => void;
  setNotificationPref: (key: keyof NotificationPrefs, enabled: boolean) => void;
  setLocalePrefs: (locale: Partial<LocalePrefs>) => void;
  setTwoStepVerification: (enabled: boolean) => void;
  addBooking: (input: {
    creatorId: number;
    creatorIds?: number[];
    deliverable: string;
    price: number;
    date: string;
    time?: string;
    location: string;
    mode?: "instant" | "schedule";
    bookingType?: import("../types").BookingType;
    brief?: string;
    multiplier?: number;
    offerAmount?: number;
    geo?: { lat: number; lon: number };
    paymentMethod?: "upi" | "card" | "netbanking";
    contentPlan?: import("../types").ContentPlan;
    durationMins?: number;
    deliverables?: import("../types").BookingDeliverable[];
    paymentType?: import("../types").PaymentType;
    barterDetails?: string;
    references?: import("../types").BookingReference[];
    payAfterConfirm?: boolean;
  }) => Promise<Booking>;
  updateBookingStatus: (
    id: string,
    status: "accepted" | "rejected" | "completed",
  ) => Promise<Booking>;
  refreshBookings: () => Promise<Booking[]>;
  filterCreators: (query: string) => Creator[];
  refreshCreators: (query?: string, filterOverride?: Partial<ExploreFilters>) => Promise<Creator[]>;
  refreshSession: () => Promise<void>;
};

const AppStoreContext = createContext<AppStoreValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => {
    const preferences = loadPreferences();
    applyDocumentTheme(preferences.theme, preferences.reduceMotion);
    return {
      bootstrapping: true,
      user: null,
      onboardingDone: false,
      role: "brand",
      likedIds: [],
      savedIds: [],
      savedCampaignIds: [],
      appliedCampaignIds: [],
      bookings: [],
      filters: defaultFilters,
      creatorsCache: [],
      apiOnline: false,
      preferences,
      location: loadCachedLocation(),
      locationStatus: loadCachedLocation() ? "ready" : "idle",
      creatorInstantOn: false,
    };
  });

  const updatePreferences = useCallback(
    (patch: {
      theme?: ThemePreference;
      reduceMotion?: boolean;
      notifications?: Partial<NotificationPrefs>;
      locale?: Partial<LocalePrefs>;
      twoStepVerification?: boolean;
    }) => {
      setState((s) => {
        const preferences: AppPreferences = {
          ...s.preferences,
          ...patch,
          notifications: patch.notifications
            ? { ...s.preferences.notifications, ...patch.notifications }
            : s.preferences.notifications,
          locale: patch.locale ? { ...s.preferences.locale, ...patch.locale } : s.preferences.locale,
        };
        savePreferences(preferences);
        applyDocumentTheme(preferences.theme, preferences.reduceMotion);
        return { ...s, preferences };
      });
    },
    [],
  );

  const setUser = useCallback((user: ApiUser | null, token?: string | null) => {
    if (token !== undefined) setToken(token);
    setState((s) => ({
      ...s,
      user,
      onboardingDone: user?.onboardingDone ?? false,
      role: (user?.role as OnboardingRole) || s.role,
    }));
  }, []);

  // Latest filters, readable synchronously. (A setState updater runs later, so reading
  // filters from inside one sent every request with the default filters.)
  const filtersRef = useRef(state.filters);
  filtersRef.current = state.filters;

  // Stable so effects that depend on it don't re-run (and refetch) on every state change.
  const setFilters = useCallback((filters: Partial<ExploreFilters>) => {
    filtersRef.current = { ...filtersRef.current, ...filters };
    setState((s) => {
      const next = { ...s.filters, ...filters };
      if (filters.bookingMode === "instant" || filters.bookingMode === "scheduled") {
        const uiMode = filters.bookingMode === "scheduled" ? "schedule" : "instant";
        saveBookingSearchMode(uiMode);
        if (s.user?.id) {
          saveUserSessionPrefs(s.user.id, { bookingMode: uiMode });
        }
      }
      return { ...s, filters: next };
    });
  }, []);

  const refreshCreators = useCallback(
    async (query = "", filterOverride?: Partial<ExploreFilters>) => {
      const applied: ExploreFilters = { ...filtersRef.current, ...filterOverride };
      filtersRef.current = applied;
      setState((s) => ({ ...s, filters: applied }));
      try {
        const data = await api.listCreators({
          query,
          category: applied.category,
          city: applied.city,
          niche: applied.niche,
          minFollowers: applied.minFollowers,
          maxFollowers: applied.maxFollowers,
          availableOnly: applied.availableOnly,
          savedOnly: applied.savedOnly,
          sort: applied.sort,
          ...(applied.freeOnDate ? { date: applied.freeOnDate } : {}),
          ...(applied.bookingMode ? { bookingMode: applied.bookingMode } : {}),
        });
        setState((s) => ({
          ...s,
          creatorsCache: data.creators,
          likedIds: data.likedIds,
          savedIds: data.savedIds,
          apiOnline: true,
        }));
        return data.creators;
      } catch {
        setState((s) => ({ ...s, apiOnline: false }));
        return [];
      }
    },
    [],
  );

  const refreshCreatorInstant = useCallback(async () => {
    try {
      const { creator } = await api.myCreatorProfile();
      const on = Boolean(creator.available && creator.availability?.sameDay);
      setState((s) => {
        if (s.user?.id) saveUserSessionPrefs(s.user.id, { instantOn: on });
        return { ...s, creatorInstantOn: on };
      });
      return on;
    } catch {
      return false;
    }
  }, []);

  const setCreatorInstant = useCallback(async (next: boolean) => {
    setState((s) => {
      if (s.user?.id) saveUserSessionPrefs(s.user.id, { instantOn: next });
      return { ...s, creatorInstantOn: next };
    });
    try {
      await api.updateMyAvailability({ available: next, sameDay: next });
      const on = await refreshCreatorInstant();
      // Brands see updated Instant pool immediately.
      void refreshCreators("", {
        availableOnly: true,
        niche: "available now",
        bookingMode: "instant",
      }).catch(() => {});
      return on;
    } catch (error) {
      setState((s) => {
        if (s.user?.id) saveUserSessionPrefs(s.user.id, { instantOn: !next });
        return { ...s, creatorInstantOn: !next };
      });
      throw error;
    }
  }, [refreshCreatorInstant, refreshCreators]);

  const refreshSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setState((s) => ({ ...s, bootstrapping: false, user: null, onboardingDone: false }));
      return;
    }
    try {
      const { user } = await api.me();
      const cachedPrefs = loadUserSessionPrefs(user.id);
      const uiMode = cachedPrefs.bookingMode || loadBookingSearchMode("instant");
      const bookingMode = uiMode === "schedule" ? ("scheduled" as const) : ("instant" as const);
      setState((s) => ({
        ...s,
        bootstrapping: false,
        user,
        onboardingDone: user.onboardingDone,
        role: user.role,
        apiOnline: true,
        creatorInstantOn:
          user.role === "creator" ? Boolean(cachedPrefs.instantOn) : false,
        filters: {
          ...s.filters,
          bookingMode,
          ...(bookingMode === "instant"
            ? { availableOnly: true, niche: "available now" as const }
            : { availableOnly: true, niche: "For you" as const }),
        },
      }));
      if (user) {
        const [creators, bookings, campaigns] = await Promise.all([
          api.listCreators({
            query: "",
            category: "all",
            city: "All",
            niche: bookingMode === "instant" ? "available now" : "For you",
            minFollowers: 0,
            maxFollowers: 10000000,
            availableOnly: bookingMode === "instant",
            savedOnly: false,
            sort: "match",
            ...(bookingMode === "instant" ? { bookingMode: "instant" as const } : {}),
          }),
          api.listBookings().catch(() => ({ bookings: [] as Booking[] })),
          user.role === "creator"
            ? api.listCampaigns({}).catch(() => ({
                campaigns: [],
                savedCampaignIds: [] as string[],
                appliedCampaignIds: [] as string[],
              }))
            : Promise.resolve({
                campaigns: [],
                savedCampaignIds: [] as string[],
                appliedCampaignIds: [] as string[],
              }),
        ]);
        setState((s) => ({
          ...s,
          creatorsCache: creators.creators,
          likedIds: creators.likedIds,
          savedIds: creators.savedIds,
          bookings: bookings.bookings,
          savedCampaignIds: campaigns.savedCampaignIds || s.savedCampaignIds,
          appliedCampaignIds: campaigns.appliedCampaignIds || s.appliedCampaignIds,
        }));
        if (user.role === "creator") {
          void refreshCreatorInstant();
        }
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      // Only clear session on auth failure — keep the user signed in through API blips.
      if (status === 401 || status === 403) {
        setToken(null);
        setState((s) => ({
          ...s,
          bootstrapping: false,
          user: null,
          onboardingDone: false,
          apiOnline: false,
        }));
        return;
      }
      setState((s) => ({
        ...s,
        bootstrapping: false,
        apiOnline: false,
      }));
    }
  }, [refreshCreatorInstant]);

  const refreshLocation = useCallback(async (force = false) => {
    setState((s) => ({ ...s, locationStatus: "loading" }));
    try {
      const location = await resolveDeviceLocation({ force, allowCache: !force });
      setState((s) => ({
        ...s,
        location,
        locationStatus: "ready",
        // Keep explore "Nearby" / city filters aligned with live position.
        filters: {
          ...s.filters,
          city: location.city || s.filters.city,
        },
      }));
      void api
        .updateMyLocation({
          city: location.city,
          label: location.label,
          lat: location.lat,
          lon: location.lon,
        })
        .then(({ user }) => {
          if (user) setState((s) => ({ ...s, user }));
        })
        .catch(() => {});
      return location;
    } catch (error) {
      const denied =
        typeof error === "object" &&
        error &&
        "code" in error &&
        ((error as GeolocationPositionError).code === 1 || (error as { code?: unknown }).code === "denied");
      setState((s) => ({
        ...s,
        locationStatus: denied ? "denied" : "error",
        location: s.location || loadCachedLocation(),
      }));
      return null;
    }
  }, []);

  const setExactLocation = useCallback((location: AppLocation) => {
    saveCachedLocation(location);
    setState((s) => ({
      ...s,
      location,
      locationStatus: "ready",
      filters: { ...s.filters, city: location.city || s.filters.city },
    }));
    void api
      .updateMyLocation({
        city: location.city || location.label,
        label: location.street ? `${location.street}, ${location.city}` : location.label,
        lat: location.lat,
        lon: location.lon,
      })
      .then(({ user }) => {
        if (user) setState((s) => ({ ...s, user }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // A 403 ACCOUNT_RESTRICTED/BLOCKED means access changed server-side: reload the user so
  // the account status screen takes over. Throttled so a burst of failing calls refreshes once.
  useEffect(() => {
    let last = 0;
    const onAccess = () => {
      if (Date.now() - last < 5000) return;
      last = Date.now();
      void refreshSession();
    };
    window.addEventListener(ACCOUNT_ACCESS_EVENT, onAccess);
    return () => window.removeEventListener(ACCOUNT_ACCESS_EVENT, onAccess);
  }, [refreshSession]);

  useEffect(() => {
    if (state.bootstrapping || !state.user) return;
    void refreshLocation(false);
  }, [state.bootstrapping, state.user?.id, refreshLocation]);

  useEffect(() => {
    applyDocumentTheme(state.preferences.theme, state.preferences.reduceMotion);
  }, [state.preferences.theme, state.preferences.reduceMotion]);

  const syncCampaignPrefs = useCallback(
    (prefs: { savedCampaignIds?: string[]; appliedCampaignIds?: string[] }) => {
      setState((s) => {
        const nextSaved = prefs.savedCampaignIds ?? s.savedCampaignIds;
        const nextApplied = prefs.appliedCampaignIds ?? s.appliedCampaignIds;
        const sameSaved =
          nextSaved.length === s.savedCampaignIds.length &&
          nextSaved.every((id, i) => id === s.savedCampaignIds[i]);
        const sameApplied =
          nextApplied.length === s.appliedCampaignIds.length &&
          nextApplied.every((id, i) => id === s.appliedCampaignIds[i]);
        if (sameSaved && sameApplied) return s;
        return { ...s, savedCampaignIds: nextSaved, appliedCampaignIds: nextApplied };
      });
    },
    [],
  );

  const value = useMemo<AppStoreValue>(() => {
    return {
      state,
      setUser,
      refreshSession,
      refreshCreators,
      completeOnboarding: async (role, profile) => {
        const { user } = await api.completeOnboarding({ role, profile });
        setUser(user);
        await refreshSession();
      },
      demoEnter: async (role) => {
        const { token, user } = await api.demoLogin(role);
        setToken(token);
        setUser(user, token);
        await refreshSession();
      },
      login: async (email, password, role) => {
        const result = await api.login({ email, password, role });
        if (!result?.token || !result?.user) {
          throw new Error("Login failed. Please try again.");
        }
        setToken(result.token);
        setUser(result.user, result.token);
        await refreshSession();
        return result.user;
      },
      codeLogin: async (email, code, role) => {
        const result = await api.verifyOtp(email, code, role ? { role } : undefined);
        if (!result.token || !result.user) throw new Error("That code didn't work. Try again.");
        setToken(result.token);
        setUser(result.user, result.token);
        await refreshSession();
        return result.user;
      },
      googleLogin: async (idToken, role) => {
        const result = await api.googleLogin({ idToken, role });
        if (result.needsRole) {
          return {
            needsRole: true as const,
            email: result.email || "",
            name: result.name || "",
          };
        }
        if (!result.token || !result.user) {
          throw new Error("Google sign-in failed");
        }
        setToken(result.token);
        setUser(result.user, result.token);
        await refreshSession();
        return result.user;
      },
      resetSession: () => {
        setToken(null);
        setState((s) => ({
          bootstrapping: false,
          user: null,
          onboardingDone: false,
          role: "brand",
          likedIds: [],
          savedIds: [],
          savedCampaignIds: [],
          appliedCampaignIds: [],
          bookings: [],
          filters: defaultFilters,
          creatorsCache: [],
          apiOnline: s.apiOnline,
          preferences: s.preferences,
          location: s.location,
          locationStatus: s.locationStatus,
          creatorInstantOn: false,
        }));
      },
      refreshLocation,
      setExactLocation,
      refreshCreatorInstant,
      setCreatorInstant,
      setTheme: (theme) => updatePreferences({ theme }),
      setReduceMotion: (reduceMotion) => updatePreferences({ reduceMotion }),
      setNotificationPref: (key, enabled) => updatePreferences({ notifications: { [key]: enabled } }),
      setLocalePrefs: (locale) => updatePreferences({ locale }),
      setTwoStepVerification: (twoStepVerification) => updatePreferences({ twoStepVerification }),
      toggleLike: async (id) => {
        const data = await api.likeCreator(id);
        setState((s) => ({ ...s, likedIds: data.likedIds }));
      },
      toggleSaveCreator: async (id) => {
        const data = await api.saveCreator(id);
        setState((s) => ({ ...s, savedIds: data.savedIds }));
      },
      toggleSaveCampaign: async (id) => {
        const data = await api.saveCampaign(id);
        setState((s) => ({ ...s, savedCampaignIds: data.savedCampaignIds }));
      },
      applyCampaign: async (id) => {
        const data = await api.applyCampaign(id);
        setState((s) => ({ ...s, appliedCampaignIds: data.appliedCampaignIds }));
        return data;
      },
      setFilters,
      clearFilters: () => setState((s) => ({ ...s, filters: { ...defaultFilters } })),
      addBooking: async (input) => {
        const { booking, bookings: group } = await api.createBooking(input);
        const created = group?.length ? group : [booking];
        const ids = new Set(created.map((b) => b.id));
        setState((s) => ({ ...s, bookings: [...created, ...s.bookings.filter((b) => !ids.has(b.id))] }));
        return booking;
      },
      syncCampaignPrefs,
      updateBookingStatus: async (id, status) => {
        const { booking } = await api.updateBookingStatus(id, status);
        setState((s) => ({
          ...s,
          bookings: s.bookings.map((b) => (b.id === id ? booking : b)),
        }));
        return booking;
      },
      refreshBookings: async () => {
        try {
          const { bookings } = await api.listBookings();
          setState((s) => ({ ...s, bookings, apiOnline: true }));
          return bookings;
        } catch {
          setState((s) => ({ ...s, apiOnline: false }));
          return state.bookings;
        }
      },
      filterCreators: (query: string) => {
        const q = query.trim().toLowerCase();
        const { filters, creatorsCache, savedIds, bookings } = state;
        let list = [...creatorsCache];
        const targetDate =
          (filters.freeOnDate && parseIsoDate(filters.freeOnDate)) || startOfDay(new Date());
        const mode = filters.bookingMode || (filters.availableOnly ? "instant" : "scheduled");
        if (q) {
          list = list.filter((c) =>
            `${c.name} ${c.city} ${c.niche} ${c.handle}`.toLowerCase().includes(q),
          );
        }
        if (filters.savedOnly) {
          list = list.filter((c) => savedIds.includes(c.id));
        }
        if (filters.category && filters.category !== "all") {
          list = list.filter((c) => c.category === filters.category);
        }
        if (filters.city && filters.city !== "All" && filters.niche !== "Nearby") {
          const city = filters.city.toLowerCase();
          list = list.filter((c) => (c.city || "").toLowerCase() === city);
        }
        if (filters.availableOnly || filters.freeOnDate || filters.niche === "available now") {
          list = list.filter((c) => {
            const creatorBookings = bookings.filter((b) => b.creatorId === c.id);
            const instantMode =
              filters.niche === "available now" ||
              filters.bookingMode === "instant" ||
              (filters.availableOnly && !filters.freeOnDate);
            return isCreatorFreeOnDate(
              c,
              targetDate,
              creatorBookings,
              instantMode ? "instant" : mode,
            );
          });
        }
        if (filters.minFollowers > 0 || filters.maxFollowers < 10_000_000) {
          list = list.filter(
            (c) =>
              (c.followersCount ?? 0) >= (filters.minFollowers || 0) &&
              (c.followersCount ?? 0) <= (filters.maxFollowers || 10_000_000),
          );
        }
        if (filters.niche && filters.niche !== "For you") {
          const niche = filters.niche.toLowerCase();
          list = list.filter((c) => {
            if (niche === "nearby") {
              const here = (state.location?.city || "").toLowerCase();
              if (here) return (c.city || "").toLowerCase() === here;
              return ["Mumbai", "Pune"].includes(c.city);
            }
            if (niche === "available now") {
              const creatorBookings = bookings.filter((b) => b.creatorId === c.id);
              return isCreatorFreeOnDate(c, startOfDay(new Date()), creatorBookings, "instant");
            }
            return (
              c.tags.some((t) => t.toLowerCase() === niche) || c.niche.toLowerCase().includes(niche)
            );
          });
        }
        list.sort((a, b) => {
          if (filters.sort === "followers") return b.followersCount - a.followersCount;
          if (filters.sort === "price") return a.priceValue - b.priceValue;
          return b.match - a.match;
        });
        return list;
      },
    };
  }, [
    state,
    setUser,
    refreshSession,
    refreshCreators,
    refreshLocation,
    setExactLocation,
    refreshCreatorInstant,
    setCreatorInstant,
    syncCampaignPrefs,
    updatePreferences,
    setFilters,
  ]);

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore() {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error("useAppStore must be used within AppStoreProvider");
  return ctx;
}

export { defaultFilters };
