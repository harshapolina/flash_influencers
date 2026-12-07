import { useEffect, useMemo, useRef, useState } from "react";
import { formatCompactCount, formatCompactInr, formatInr } from "../../data";
import { BrandHomeSheet, type BrandHomeSheetKind } from "../../components/sheets/BrandHomeSheet";
import { VoiceSearchSheet } from "../../components/sheets/VoiceSearchSheet";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { SectionTitle } from "../../components/ui/SectionTitle";
import { istScheduleOptions } from "../../lib/istDate";
import { useAppStore } from "../../store/AppStore";
import { PreciseLocationSheet } from "../bookings/PreciseLocationSheet";
import { LiveBookingCard } from "../bookings/LiveBookingCard";
import {
  loadBookingSearchMode,
  saveBookingSearchMode,
  type BookingSearchMode,
} from "../../lib/sessionPrefs";
import type { AppFlow, Booking, BookingStatus, Campaign, Creator, IconName } from "../../types";
import { InstantCreatorDeck } from "./discovery/InstantCreatorDeck";
import { api, type MatchResult } from "../../lib/api";
import { CreatorSearchPreferences, type SearchPrefs } from "./discovery/CreatorSearchPreferences";
import { CreatorMatchLoader } from "./discovery/CreatorMatchLoader";
import { ensureMotionPermission, useGyroWater } from "../../lib/useGyroWater";

function enableDragScroll(node: HTMLElement) {
  let active = false;
  let axis: "x" | "y" | null = null;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let moved = false;
  let pointerId: number | null = null;

  const canScrollX = () => node.scrollWidth > node.clientWidth + 1;

  const onDown = (event: PointerEvent) => {
    if (!canScrollX()) return;
    active = true;
    axis = null;
    moved = false;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startLeft = node.scrollLeft;
  };

  const onMove = (event: PointerEvent) => {
    if (!active || pointerId !== event.pointerId) return;
    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;

    if (!axis) {
      if (Math.abs(deltaX) < 4 && Math.abs(deltaY) < 4) return;
      // Lock to horizontal only when the gesture is clearly sideways.
      axis = Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y";
      if (axis === "y") {
        active = false;
        return;
      }
      node.classList.add("is-dragging");
      try {
        node.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    }

    if (axis !== "x") return;
    moved = true;
    node.scrollLeft = startLeft - deltaX;
    event.preventDefault();
  };

  const onUp = (event: PointerEvent) => {
    if (pointerId !== event.pointerId) return;
    active = false;
    axis = null;
    pointerId = null;
    node.classList.remove("is-dragging");
    try {
      if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onClickCapture = (event: MouseEvent) => {
    if (!moved) return;
    event.preventDefault();
    event.stopPropagation();
    moved = false;
  };

  const onWheel = (event: WheelEvent) => {
    // Vertical wheel and trackpad scrolls the page. Only a sideways wheel moves the row.
    if (Math.abs(event.deltaY) >= Math.abs(event.deltaX)) return;
    if (!canScrollX()) return;
    node.scrollLeft += event.deltaX;
    event.preventDefault();
  };

  node.addEventListener("pointerdown", onDown);
  node.addEventListener("pointermove", onMove, { passive: false });
  node.addEventListener("pointerup", onUp);
  node.addEventListener("pointercancel", onUp);
  node.addEventListener("click", onClickCapture, true);
  node.addEventListener("wheel", onWheel, { passive: false });

  return () => {
    node.removeEventListener("pointerdown", onDown);
    node.removeEventListener("pointermove", onMove);
    node.removeEventListener("pointerup", onUp);
    node.removeEventListener("pointercancel", onUp);
    node.removeEventListener("click", onClickCapture, true);
    node.removeEventListener("wheel", onWheel);
  };
}

export function BrandHomeV2({
  onExplore,
  onCampaigns,
  onProfile,
  onInbox,
  onOpenChat,
  onCreator,
  onOpen,
  onBookInstant,
}: {
  onExplore: () => void;
  onCampaigns?: () => void;
  onProfile?: () => void;
  onInbox?: () => void;
  onOpenChat?: (creator?: Creator) => void;
  onCreator: (creator: Creator) => void;
  onOpen?: (flow: AppFlow) => void;
  onOpenFlow?: (flow: AppFlow) => void;
  onBookInstant?: (creator: Creator) => void;
}) {
  const openFlow = onOpen;
  const { state, setFilters, refreshCreators, refreshBookings, setExactLocation, toggleSaveCreator } =
    useAppStore();
  const refreshBookingsRef = useRef(refreshBookings);
  refreshBookingsRef.current = refreshBookings;
  const [exactOpen, setExactOpen] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const instantFillRef = useRef<HTMLSpanElement>(null);

  const [prompt, setPrompt] = useState("");
  const [searchMode, setSearchMode] = useState<BookingSearchMode>(() => loadBookingSearchMode("instant"));
  const scheduleOptions = useMemo(() => istScheduleOptions(4), []);
  const [scheduledDay, setScheduledDay] = useState(() => istScheduleOptions(4)[1]?.iso || "");
  const [matchStage, setMatchStage] = useState<number | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [matchError, setMatchError] = useState("");
  const [matchRadius, setMatchRadius] = useState(25);
  const [scanDone, setScanDone] = useState(false);
  const [lastPrefs, setLastPrefs] = useState<SearchPrefs | null>(null);
  const [searchId, setSearchId] = useState(0);
  // Days a brand can fall back to when nobody is free right away (tomorrow onwards).
  const fallbackDays = useMemo(() => istScheduleOptions(7).slice(1), []);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [instantDeckOpen, setInstantDeckOpen] = useState(false);
  const [sheet, setSheet] = useState<BrandHomeSheetKind | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const instantOn = searchMode === "instant";
  useGyroWater(instantOn, instantFillRef);

  const setBookingMode = (mode: BookingSearchMode) => {
    saveBookingSearchMode(mode);
    setSearchMode(mode);
    setFilters({
      bookingMode: mode === "schedule" ? "scheduled" : "instant",
      ...(mode === "instant"
        ? { availableOnly: true, niche: "available now" as const, freeOnDate: undefined }
        : { availableOnly: true, niche: "For you" as const }),
    });
  };

  const openInstantMode = async () => {
    // Motion permission must stay inside the tap gesture (iOS / WebView).
    if (!instantOn) await ensureMotionPermission();
    setBookingMode("instant");
    setPreferencesOpen(true);
  };

  // Prefer live API cache so creator Instant toggles are reflected for brands.
  // Seed fallback only when the API is offline and cache is empty.
  // Real creator accounts only (the server already leaves out anyone without a connected social profile).
  const allCreators = state.creatorsCache;
  const savedIds = state.savedIds;

  const creators = useMemo(() => {
    if (searchMode === "instant") {
      return allCreators.filter(
        (c) => Boolean(c.available) && c.availability?.sameDay !== false,
      );
    }
    return allCreators;
  }, [allCreators, searchMode]);

  // Live Instant creators with real coords → map person icons while matching runs.
  const liveMapCreators = useMemo(
    () =>
      creators
        .filter((c) => Boolean(c.userId) && c.socialVerified)
        .filter((c) => typeof c.lat === "number" && typeof c.lon === "number")
        .map((c) => ({
          ...c,
          lat: c.lat,
          lon: c.lon,
          distanceKm: null as number | null,
          replyMinutes: null,
          reliability: null,
          verified: Boolean(c.socialVerified),
          matchReasons: [] as string[],
          platforms: c.platforms ?? [],
        })),
    [creators],
  );

  // Everything on this dashboard comes from the brand's own bookings and campaigns.
  const [ownCampaigns, setOwnCampaigns] = useState<Campaign[]>([]);
  useEffect(() => {
    api
      .listCampaigns({})
      .then((data) => setOwnCampaigns(data.campaigns || []))
      .catch(() => setOwnCampaigns([]));
  }, []);
  const home = useMemo(() => realBrandHome(state.bookings, allCreators), [state.bookings, allCreators]);
  const replyTimes = allCreators
    .map((c) => (c as Creator & { replyMinutes?: number | null }).replyMinutes)
    .filter((v): v is number => typeof v === "number");
  const avgReply = replyTimes.length ? Math.round(replyTimes.reduce((a, b) => a + b, 0) / replyTimes.length) : null;
  const scheduledLabel =
    [...scheduleOptions, ...fallbackDays].find((option) => option.iso === scheduledDay)?.label ||
    "selected day";

  useEffect(() => {
    if (matchStage === null || matchStage >= 4) return;
    // The last step only finishes once the real results are back.
    if (matchStage === 3 && (!scanDone || (!matchResult && !matchError))) return;
    const timer = window.setTimeout(() => setMatchStage((stage) => (stage ?? 0) + 1), 1050);
    return () => window.clearTimeout(timer);
  }, [matchStage, matchResult, matchError, scanDone]);

  const runMatch = (prefs: SearchPrefs, override?: { mode: "instant" | "schedule"; date?: string }) => {
    const mode = override?.mode ?? searchMode;
    const date = override?.date ?? (mode === "schedule" && prefs.date ? prefs.date : scheduledDay);
    if (!override && mode === "schedule" && prefs.date && prefs.date !== scheduledDay) setScheduledDay(prefs.date);
    if (override) {
      setSearchMode(override.mode);
      if (override.date) setScheduledDay(override.date);
    }
    setLastPrefs(prefs);
    setSearchId((id) => id + 1);
    setMatchResult(null);
    setMatchError("");
    setMatchRadius(prefs.radiusKm);
    setScanDone(false);
    setMatchStage(0);
    api
      .matchCreators({
        mode,
        date: mode === "schedule" ? date : undefined,
        radiusKm: prefs.radiusKm,
        budget: prefs.budget,
        count: prefs.count,
        niches: prefs.niches,
        platforms: prefs.platforms,
        gender: prefs.gender,
        languages: prefs.languages,
        minFollowers: prefs.minFollowers,
        minEngagement: prefs.minEngagement,
        audienceCity: prefs.audienceCity,
        lat: state.location?.lat,
        lon: state.location?.lon,
      })
      .then(setMatchResult)
      .catch((error) => setMatchError(error instanceof Error ? error.message : "Matching failed"));
  };

  useEffect(() => {
    const next =
      searchMode === "instant"
        ? {
            availableOnly: true,
            niche: "available now" as const,
            bookingMode: "instant" as const,
            freeOnDate: undefined,
          }
        : {
            availableOnly: true,
            niche: "For you" as const,
            bookingMode: "scheduled" as const,
            freeOnDate: scheduledDay,
          };
    setFilters(next);
    void refreshCreators("", next);
  }, [searchMode, scheduledDay, setFilters, refreshCreators]);

  // Creators go online, offline or busy all the time: keep the "online" count and the ready-now
  // list (and the Live / Requests counts) current while the brand is looking at home, and refresh as soon as the app comes back.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void refreshCreators("");
      void refreshBookingsRef.current();
    };
    const id = window.setInterval(refresh, 20_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refreshCreators]);

  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    const rows = Array.from(root.querySelectorAll<HTMLElement>(".bv2-hscroll"));
    const cleanups = rows.map((row) => enableDragScroll(row));
    return () => cleanups.forEach((fn) => fn());
  }, [allCreators.length, searchMode]);

  const initials = (state.user?.name || "Brand")
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "OR";

  return (
    <div className={`screen brand-v2 brand-home-enter${preferencesOpen ? " prefs-open" : ""}`} ref={pageRef}>
      <div className="brand-market-sticky">
        <StatusBar />
        <section className="brand-market-top">
          <header>
            <button className="brand-market-avatar" type="button" onClick={onProfile} aria-label="Open profile">
              {initials}
            </button>
            {exactOpen && (
              <PreciseLocationSheet
                current={state.location}
                subtitle="Creators are ranked by distance from this exact spot."
                onSave={setExactLocation}
                onClose={() => setExactOpen(false)}
              />
            )}
            <button
              type="button"
              className="creator-location-chip"
              onClick={() => setExactOpen(true)}
              aria-label="Set exact location"
            >
              <small>
                <Icon name="pin" size={12} /> BRAND WORKSPACE
              </small>
              <strong>
                {state.user?.name || "The Loom"}{" "}
                <span>
                  ·{" "}
                  {state.location?.label ||
                    (state.locationStatus === "loading" ? "Detecting…" : "Set location")}
                </span>{" "}
                <Icon name="chevron" size={13} />
              </strong>
            </button>
            <button
              className="brand-market-bell"
              type="button"
              onClick={() => openFlow?.({ name: "notifications", role: "brand" })}
              aria-label="Open notifications"
            >
              <Icon name="bell" size={19} />
              <i />
            </button>
          </header>
        </section>
      </div>

      <div className="brand-market-search">
        <Icon name="search" size={20} />
        <input
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search creators, campaigns or niches"
          onKeyDown={(event) => {
            if (event.key === "Enter") onExplore();
          }}
        />
        <button type="button" onClick={() => setPreferencesOpen(true)} aria-label="Search filters">
          <Icon name="filter" size={17} />
        </button>
      </div>

      <section className="brand-market-banner">
        <div className="brand-market-banner-copy">
          <span>BRAND COMMAND CENTRE</span>
          <h1>
            Make the next
            <br />
            move count.
          </h1>
          <p>Everything you need to launch, review, and measure campaigns.</p>
          <div className="brand-online-status">
            <span>
              <i />
              <strong>
                {creators.length} {creators.length === 1 ? "creator" : "creators"} online
              </strong>
            </span>
            {avgReply !== null ? <small>Average response · {formatMinutes(avgReply)}</small> : null}
          </div>
          <div className="brand-market-mode-actions">
            <button
              type="button"
              className={`instant-avail-btn${instantOn ? " on active" : ""}`}
              onClick={() => void openInstantMode()}
              aria-label="Open Instant search"
            >
              <span className="instant-fill" aria-hidden="true">
                <span className="instant-water" ref={instantFillRef}>
                  <i />
                </span>
              </span>
              <span className="instant-avail-label">
                <Icon name="trending" size={14} />
                Instant
              </span>
            </button>
            <button
              type="button"
              className={searchMode === "schedule" ? "active" : ""}
              onClick={() => {
                setBookingMode("schedule");
                setPreferencesOpen(true);
              }}
            >
              <Icon name="calendar" size={14} />
              Schedule
            </button>
          </div>
        </div>
      </section>

      <LiveBookingCard role="brand" creators={allCreators} />

      <SectionTitle title="Campaigns for you" action="See all" onClick={onCampaigns} />
      <div className="brand-market-deals">
        {ownCampaigns.length === 0 ? (
          <div className="real-empty">
            <Icon name="briefcase" size={18} />
            <p>
              <strong>No campaigns yet</strong>
              <small>Post a campaign and creators can apply to it.</small>
            </p>
            <button type="button" onClick={() => openFlow?.({ name: "campaign-create", role: "brand" })}>
              Create
            </button>
          </div>
        ) : (
          ownCampaigns.slice(0, 3).map((campaign) => (
            <button key={campaign.id} type="button" onClick={onCampaigns}>
              <span className="real-cover" aria-hidden="true">
                {campaign.title.slice(0, 1).toUpperCase()}
              </span>
              <div className="brand-market-deal-shade" />
              <span>{campaign.status === "completed" ? "Completed" : campaign.status === "applications" ? "Taking applications" : "Active"}</span>
              <strong>{campaign.title}</strong>
              <small>{campaign.deliverables || campaign.type}</small>
              <b>Open</b>
            </button>
          ))
        )}
      </div>

      <SectionTitle title="Creators ready now" action="Explore" onClick={onExplore} />
      <div className="brand-market-ready">
        {creators.length === 0 && (
          <div className="real-empty">
            <Icon name="user" size={18} />
            <p>
              <strong>Nobody is available right now</strong>
              <small>Try Schedule to book a creator for another day.</small>
            </p>
          </div>
        )}
        {creators.slice(0, 3).map((creator) => (
          <button key={creator.id} type="button" onClick={() => onCreator(creator)}>
            <img src={creator.image} alt={creator.name} />
            <p>
              <strong>{creator.name}</strong>
              <small>
                {[creator.niche, creator.city].filter(Boolean).join(" · ")}
              </small>
            </p>
            <span>{creator.match}%</span>
          </button>
        ))}
      </div>

      <header className="bv2-header">
        {exactOpen && (
          <PreciseLocationSheet
            current={state.location}
            subtitle="Creators are ranked by distance from this exact spot."
            onSave={setExactLocation}
            onClose={() => setExactOpen(false)}
          />
        )}
        <button
          type="button"
          className="bv2-location"
          onClick={() => setExactOpen(true)}
          aria-label="Set exact location"
        >
          <small>WORKSPACE</small>
          <strong>
            {state.location?.city || state.user?.name || "The Loom"} <Icon name="chevron" size={13} />
          </strong>
        </button>
        <button
          type="button"
          className="bv2-icon-button"
          onClick={() => openFlow?.({ name: "notifications", role: "brand" })}
          aria-label="Open notifications"
        >
          <Icon name="bell" size={18} />
          <i />
        </button>
        <button type="button" className="bv2-avatar" onClick={onProfile} aria-label="Open profile">
          {initials}
        </button>
      </header>

      <div className="bv2-search">
        <Icon name="search" size={18} />
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            searchMode === "instant"
              ? "Search influencers available now…"
              : "Search influencers for a date…"
          }
        />
        <button
          type="button"
          className="bv2-voice-btn"
          onClick={() => setVoiceOpen(true)}
          aria-label="Voice search"
        >
          <Icon name="mic" size={17} />
        </button>
      </div>

      <section className={`bv2-search-modes ${searchMode}`}>
        {searchMode === "instant" ? (
          <div className="bv2-instant-state">
            <div className="instant-avatars">
              {creators.slice(0, 3).map((creator) => (
                <img src={creator.image} alt="" key={creator.id} />
              ))}
              {creators.length > 3 ? <strong>+{creators.length - 3}</strong> : null}
            </div>
            <p>
              <strong>
                {creators.length} matching creator{creators.length === 1 ? "" : "s"} online
              </strong>
              {avgReply !== null ? <small>Average response in {formatMinutes(avgReply)}</small> : null}
            </p>
            <button type="button" onClick={() => setPreferencesOpen(true)}>
              Search now <Icon name="arrow" size={13} />
            </button>
          </div>
        ) : (
          <div className="bv2-schedule-state">
            <div className="schedule-days">
              {scheduleOptions.map((option) => (
                <button
                  type="button"
                  className={scheduledDay === option.iso ? "active" : ""}
                  onClick={() => setScheduledDay(option.iso)}
                  key={option.iso}
                  title={option.fullLabel}
                >
                  <small>{option.label}</small>
                  <strong>{option.dayNumber}</strong>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="schedule-search"
              onClick={() => setPreferencesOpen(true)}
            >
              Find for {scheduledLabel.toLowerCase()} <Icon name="arrow" size={13} />
            </button>
          </div>
        )}
      </section>

      <section className="bv2-greeting">
        <span>Good morning, {(state.user?.name || "there").split(" ")[0]}</span>
        <h1>
          Grow your brand
          <br />
          with the right <em>voices.</em>
        </h1>
        <p>
          {home.attention.length
            ? `${home.attention.length} item${home.attention.length === 1 ? " needs" : "s need"} your attention today.`
            : "You're all caught up."}
        </p>
      </section>

      <div className="bv2-chips bv2-hscroll">
        <button type="button" className="active">
          Overview
        </button>
        <button type="button" onClick={onCampaigns}>
          Approvals {home.toReview > 0 ? <b>{home.toReview}</b> : null}
        </button>
        <button type="button" onClick={onCampaigns}>
          Requests {home.waiting > 0 ? <b>{home.waiting}</b> : null}
        </button>
        <button type="button" onClick={onCampaigns}>
          Live {home.live.length > 0 ? <b>{home.live.length}</b> : null}
        </button>
        <button type="button" onClick={onCampaigns}>
          Payments
        </button>
      </div>

      {home.featured && (
        <section className="bv2-featured real-featured">
          <div className="bv2-featured-media">
            <span className="real-cover" aria-hidden="true">
              {(home.featured.creatorName || "C").slice(0, 1).toUpperCase()}
            </span>
            <div className="bv2-featured-shade" />
            <span className="bv2-live">
              <i /> {STATUS_TEXT[home.featured.status] || home.featured.status}
            </span>
            <div className="bv2-featured-copy">
              <small>{(home.featured.creatorName || "Creator").toUpperCase()}</small>
              <h2>{home.featured.deliverable}</h2>
              <div>
                <span>
                  <Icon name="calendar" size={12} /> {home.featured.date}
                  {home.featured.time ? ` · ${home.featured.time}` : ""}
                </span>
                <span>
                  <Icon name="wallet" size={12} /> {formatInr(home.featured.creatorFee ?? home.featured.price)}
                </span>
              </div>
            </div>
          </div>
          <div className="bv2-campaign-progress">
            <div className="bv2-progress-meta">
              <span>Booking progress</span>
              <strong>{bookingProgress(home.featured)}%</strong>
            </div>
            <div className="bv2-progress-track" aria-hidden>
              <i style={{ width: `${bookingProgress(home.featured)}%` }} />
            </div>
            <button type="button" onClick={onCampaigns}>
              Open booking <Icon name="arrow" size={13} />
            </button>
          </div>
        </section>
      )}

      <div className="bv2-stat-scroll bv2-hscroll">
        {(
          [
            [String(home.live.length), "Live bookings", "briefcase", false, "campaigns"],
            [String(home.toReview), "To review", "clock", home.toReview > 0, "campaigns"],
            [String(home.creatorCount), "Creators booked", "user", false, "campaigns"],
            [formatCompactInr(home.spend), "Total spend", "wallet", false, "campaigns"],
            [home.reach ? formatCompactCount(home.reach) : "—", "Audience reach", "trending", false, "campaigns"],
          ] as const
        ).map(([value, label, icon, attention, action]) => (
          <button
            type="button"
            className={attention ? "attention" : ""}
            key={label}
            onClick={() => {
              if (action === "campaigns") onCampaigns?.();
            }}
          >
            <span>
              <Icon name={icon} size={17} />
            </span>
            <strong>{value}</strong>
            <small>{label}</small>
          </button>
        ))}
      </div>

      <SectionTitle
        title="Quick start"
        action="Edit"
        onClick={() => openFlow?.({ name: "profile-section", role: "brand", title: "Quick actions" })}
      />
      <div className="bv2-actions">
        {[
          ["Create campaign", "plus"],
          ["Find creators", "search"],
          ["Invite", "user"],
          ["Ask AI", "sparkles"],
        ].map(([label, icon], index) => (
          <button
            className={`action-${index}`}
            key={label}
            onClick={() => {
              if (label === "Create campaign") openFlow?.({ name: "campaign-create", role: "brand" });
              else if (label === "Find creators") onExplore();
              else if (label === "Invite") openFlow?.({ name: "invite", role: "brand" });
              else openFlow?.({ name: "ai-assistant", role: "brand" });
            }}
          >
            <span>
              <Icon name={icon as IconName} size={19} />
            </span>
            <strong>{label}</strong>
          </button>
        ))}
      </div>

      <SectionTitle title="Recommended creators" action="See all" onClick={onExplore} />
      <div className="bv2-creators bv2-hscroll">
        {allCreators.map((creator) => (
          <article key={creator.id}>
            <div className="bv2-creator-image" onClick={() => onCreator(creator)}>
              <img src={creator.image} alt={creator.name} />
              <span>
                <Icon name="sparkles" size={10} /> {creator.match}% fit
              </span>
              <button
                type="button"
                className={savedIds.includes(creator.id) ? "saved" : ""}
                onClick={(event) => {
                  event.stopPropagation();
                  void toggleSaveCreator(creator.id);
                }}
              >
                <Icon name="heart" size={17} fill={savedIds.includes(creator.id)} />
              </button>
            </div>
            <div className="bv2-creator-copy">
              <h3>
                {creator.name}
                <b>
                  <Icon name="check" size={8} />
                </b>
              </h3>
              <p>
                {creator.niche} · {creator.city}
              </p>
              <div className="bv2-creator-metrics">
                <span>
                  <strong>{creator.followers}</strong>
                  <small>Followers</small>
                </span>
                <span>
                  <strong>{creator.engagement}</strong>
                  <small>Engagement</small>
                </span>
                <span>
                  <strong>{creator.views}</strong>
                  <small>Avg. views</small>
                </span>
              </div>
              <footer>
                <span>
                  From <b>{creator.price}</b>
                </span>
                <button type="button" onClick={() => onCreator(creator)}>
                  View profile
                </button>
              </footer>
            </div>
          </article>
        ))}
      </div>

      <SectionTitle title="Needs your attention" action="See all" onClick={onCampaigns} />
      <div className="bv2-list">
        {home.attention.length === 0 && (
          <div className="real-empty">
            <Icon name="check" size={18} />
            <p>
              <strong>Nothing needs you right now</strong>
              <small>Content to review and creator replies will show up here.</small>
            </p>
          </div>
        )}
        {home.attention.map((item) => (
          <button type="button" key={item.booking.id} onClick={onCampaigns}>
            <span className={item.tone}>
              <Icon name={item.icon} size={17} />
            </span>
            <p>
              <strong>{item.title}</strong>
              <small>
                {item.booking.creatorName || "Creator"} · {item.booking.deliverable}
              </small>
            </p>
            <b>{item.action}</b>
          </button>
        ))}
      </div>

      {home.collaborators.length > 0 && (
        <>
          <SectionTitle title="Collaborating creators" action={`${home.collaborators.length} live`} onClick={onCampaigns} />
          <div className="bv2-collaborators bv2-hscroll">
            {home.collaborators.map(({ booking, creator }) => (
              <button type="button" key={booking.id} onClick={() => (creator ? onCreator(creator) : onCampaigns?.())}>
                <div>
                  {creator?.image ? <img src={creator.image} alt={booking.creatorName || ""} /> : <span className="real-avatar">{(booking.creatorName || "C").slice(0, 1).toUpperCase()}</span>}
                  <i />
                </div>
                <strong>{(booking.creatorName || "Creator").split(" ")[0]}</strong>
                <small>{STATUS_TEXT[booking.status] || booking.status}</small>
              </button>
            ))}
          </div>
        </>
      )}

      <SectionTitle title="Recent activity" action="All bookings" onClick={onCampaigns} />
      <div className="bv2-activity">
        {home.recent.length === 0 && (
          <div className="real-empty">
            <Icon name="clock" size={18} />
            <p>
              <strong>No activity yet</strong>
              <small>Your bookings and their updates appear here.</small>
            </p>
          </div>
        )}
        {home.recent.map((booking, index) => (
          <button type="button" key={booking.id} onClick={onCampaigns}>
            <span className={`tone-${index % 3}`}>
              <Icon name={ACTIVITY_ICON[booking.status] || "clock"} size={15} />
            </span>
            <p>
              <strong>
                {booking.creatorName || "Creator"} · {STATUS_TEXT[booking.status] || booking.status}
              </strong>
              <small>
                {booking.deliverable} · {formatInr(booking.creatorFee ?? booking.price)}
              </small>
            </p>
            <time>{timeAgo(booking.completedAt || booking.acceptedAt || booking.createdAt)}</time>
            <Icon name="chevron" size={12} />
          </button>
        ))}
      </div>

      <section className="bv2-assistant">
        <div className="bv2-assistant-head">
          <span>
            <Icon name="sparkles" size={19} />
          </span>
          <div>
            <small>ORBITLY AI</small>
            <strong>Your marketing assistant</strong>
          </div>
        </div>
        <div className="bv2-prompts bv2-hscroll">
          {["Find creators near me", "Plan a launch budget", "Write a campaign brief"].map((item) => (
            <button type="button" key={item} onClick={() => setPrompt(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="bv2-ai-input">
          <input
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask anything about your growth…"
          />
          <button
            type="button"
            onClick={() => openFlow?.({ name: "ai-assistant", role: "brand", context: prompt })}
          >
            <Icon name="arrow" size={16} />
          </button>
        </div>
        <p>Recommendations are directional and require your confirmation.</p>
      </section>

      {matchStage !== null && (
        <CreatorMatchLoader
          key={searchId}
          stage={matchStage}
          prefs={lastPrefs}
          scheduleDays={fallbackDays.filter(
            (day) => !(searchMode === "schedule" && day.iso === scheduledDay),
          )}
          onSchedule={(iso) => lastPrefs && runMatch(lastPrefs, { mode: "schedule", date: iso })}
          onWidenRadius={(km) =>
            lastPrefs && runMatch({ ...lastPrefs, radiusKm: km }, { mode: searchMode, date: scheduledDay })
          }
          result={matchResult}
          error={matchError}
          radiusKm={matchRadius}
          liveMapCreators={liveMapCreators}
          onScanDone={() => setScanDone(true)}
          mode={searchMode}
          scheduledDay={scheduledLabel}
          onClose={() => setMatchStage(null)}
          onResults={() => {
            setMatchStage(null);
            if (searchMode === "instant") setInstantDeckOpen(true);
            else onExplore();
          }}
        />
      )}
      {preferencesOpen && (
        <CreatorSearchPreferences
          mode={searchMode}
          scheduledDay={scheduledLabel}
          scheduledIso={scheduledDay}
          onClose={() => setPreferencesOpen(false)}
          onSearch={(prefs) => {
            setPreferencesOpen(false);
            runMatch(prefs);
          }}
        />
      )}
      {instantDeckOpen && (
        <InstantCreatorDeck
          creators={matchResult?.creators ?? []}
          radiusKm={matchResult?.radiusKm}
          onClose={() => setInstantDeckOpen(false)}
          onOpenChat={(creator) => {
            setInstantDeckOpen(false);
            if (creator) onOpenChat?.(creator);
            else onInbox?.();
          }}
          onBrowseAll={() => {
            setInstantDeckOpen(false);
            onExplore();
          }}
          onBook={(creator) => {
            setInstantDeckOpen(false);
            onBookInstant?.(creator);
          }}
        />
      )}
      {sheet && (
        <BrandHomeSheet
          kind={sheet}
          onClose={() => setSheet(null)}
          onPaid={() => {
            /* payment marked in sheet toast */
          }}
        />
      )}
      {voiceOpen && (
        <VoiceSearchSheet
          onClose={() => setVoiceOpen(false)}
          onApply={(text) => {
            setSearchQuery(text);
            onExplore();
          }}
        />
      )}
    </div>
  );
}

const STATUS_TEXT: Partial<Record<BookingStatus, string>> = {
  pending: "Awaiting reply",
  accepted: "Booked",
  in_progress: "Shooting",
  delivered: "Content delivered",
  completed: "Paid",
  disputed: "Under review",
  cancelled: "Cancelled",
  declined: "Declined",
  rejected: "Declined",
  expired: "Expired",
  refunded: "Refunded",
  filled: "Filled",
};

const ACTIVITY_ICON: Partial<Record<BookingStatus, IconName>> = {
  pending: "clock",
  accepted: "check",
  in_progress: "camera",
  delivered: "camera",
  completed: "wallet",
  disputed: "shield",
};

const LIVE: BookingStatus[] = ["accepted", "in_progress", "delivered", "disputed"];

/** How far a booking is along: requested → booked → shooting → delivered → paid. */
function bookingProgress(b: Booking) {
  return ({ pending: 10, accepted: 35, in_progress: 60, delivered: 85, disputed: 85, completed: 100 } as Partial<Record<BookingStatus, number>>)[b.status] ?? 0;
}

function formatMinutes(min: number) {
  return min < 60 ? `${min} min` : `${Math.round(min / 60)} h`;
}

function timeAgo(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

type AttentionItem = { booking: Booking; title: string; action: string; icon: IconName; tone: string };

/** The brand dashboard, computed only from this brand's real bookings. */
function realBrandHome(bookings: Booking[], creators: Creator[]) {
  const byNewest = [...bookings].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const live = byNewest.filter((b) => LIVE.includes(b.status));
  const paid = bookings.filter((b) => ["accepted", "in_progress", "delivered", "completed"].includes(b.status));
  const creatorIds = new Set(paid.map((b) => b.creatorId));
  const creatorById = new Map(creators.map((c) => [c.id, c]));
  const attention: AttentionItem[] = [
    ...bookings
      .filter((b) => b.status === "delivered")
      .map((booking) => ({ booking, title: "Content ready to review", action: "Review", icon: "camera" as IconName, tone: "lavender" })),
    ...bookings
      .filter((b) => b.status === "pending" && b.offers?.some((o) => o.status === "open" && o.by === "creator"))
      .map((booking) => ({ booking, title: "Creator sent a counter offer", action: "Reply", icon: "message" as IconName, tone: "orange" })),
    ...bookings
      .filter((b) => b.status === "disputed")
      .map((booking) => ({ booking, title: "Issue under review", action: "View", icon: "shield" as IconName, tone: "orange" })),
  ].slice(0, 4);
  return {
    live,
    featured: live[0] || null,
    toReview: bookings.filter((b) => b.status === "delivered").length,
    waiting: bookings.filter((b) => b.status === "pending").length,
    creatorCount: creatorIds.size,
    spend: paid.reduce((sum, b) => sum + (b.creatorFee ?? b.price ?? 0), 0),
    reach: [...creatorIds].reduce((sum, id) => sum + (creatorById.get(id)?.followersCount || 0), 0),
    attention,
    collaborators: live.slice(0, 8).map((booking) => ({ booking, creator: creatorById.get(booking.creatorId) })),
    recent: byNewest.slice(0, 5),
  };
}
