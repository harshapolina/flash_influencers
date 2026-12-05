import { useEffect, useMemo, useRef, useState } from "react";
import { HomeBookings } from "../../components/HomeBookings";
import {
  brandCampaigns,
  buildBrandHomeMetrics,
  creators as fallbackCreators,
  formatCompactCount,
  formatCompactInr,
  formatInr,
} from "../../data";
import { BrandHomeSheet, type BrandHomeSheetKind } from "../../components/sheets/BrandHomeSheet";
import { VoiceSearchSheet } from "../../components/sheets/VoiceSearchSheet";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { SectionTitle } from "../../components/ui/SectionTitle";
import { istScheduleOptions } from "../../lib/istDate";
import { useAppStore } from "../../store/AppStore";
import { PreciseLocationSheet } from "../bookings/PreciseLocationSheet";
import {
  loadBookingSearchMode,
  saveBookingSearchMode,
  type BookingSearchMode,
} from "../../lib/sessionPrefs";
import type { AppFlow, Creator, IconName } from "../../types";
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
  const { state, setFilters, refreshCreators, setExactLocation, toggleSaveCreator, toggleSaveCampaign } =
    useAppStore();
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
  const allCreators =
    state.creatorsCache.length > 0
      ? state.creatorsCache
      : state.apiOnline
        ? []
        : fallbackCreators;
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

  const metrics = useMemo(() => buildBrandHomeMetrics(allCreators), [allCreators]);
  const {
    featured: featuredCampaign,
    applicationsCampaign,
    activeCampaignCount,
    applicationsPending,
    pendingApprovals,
    assignedCreators,
    collaboratingCreators,
    applicantCreators,
    audienceReach,
    totalSpend,
    views,
    engagement,
    clicks,
    conversions,
    chartHighlight,
    reachGrowth,
    paymentDue,
    attentionItems,
  } = metrics;

  const featuredSaved = state.savedCampaignIds.includes(featuredCampaign.id);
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
    const date = override?.date ?? scheduledDay;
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
              <strong>{Math.max(creators.length, 1)} {Math.max(creators.length, 1) === 1 ? "creator" : "creators"} online</strong>
            </span>
            <small>Average response · 15 min</small>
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

      <HomeBookings role="brand" onSeeAll={onCampaigns} />

      <SectionTitle title="Campaigns for you" action="See all" onClick={onCampaigns} />
      <div className="brand-market-deals">
        {brandCampaigns.slice(0, 3).map((campaign, index) => (
          <button
            key={campaign.id}
            type="button"
            onClick={() =>
              openFlow?.({
                name: index === 0 ? "brand-campaign" : index === 1 ? "applications" : "payment",
                role: "brand",
                title: campaign.title,
              })
            }
          >
            <img src={fallbackCreators[index % fallbackCreators.length].image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>
              {campaign.status === "active"
                ? `${campaign.progress}% complete`
                : campaign.status === "applications"
                  ? campaign.creatorsConfirmed
                  : formatInr(paymentDue)}
            </span>
            <strong>{campaign.title}</strong>
            <small>{campaign.deliverables}</small>
            <b>Open</b>
          </button>
        ))}
      </div>

      <SectionTitle title="Creators ready now" action="Explore" onClick={onExplore} />
      <div className="brand-market-ready">
        {creators.slice(0, 3).map((creator, index) => (
          <button key={creator.id} type="button" onClick={() => onCreator(creator)}>
            <img src={creator.image} alt={creator.name} />
            <p>
              <strong>{creator.name}</strong>
              <small>
                {creator.niche} · replies in {8 + index * 3} min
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
              <small>Average response in 15 minutes</small>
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
          {attentionItems} item{attentionItems === 1 ? "" : "s"} need your attention today.
        </p>
      </section>

      <div className="bv2-chips bv2-hscroll">
        <button type="button" className="active">
          Overview
        </button>
        <button type="button" onClick={() => setSheet("approvals")}>
          Approvals {pendingApprovals > 0 ? <b>{pendingApprovals}</b> : null}
        </button>
        <button type="button" onClick={() => setSheet("applications")}>
          Applications {applicationsPending > 0 ? <b>{applicationsPending}</b> : null}
        </button>
        <button type="button" onClick={() => setSheet("reports")}>
          Reports
        </button>
        <button type="button" onClick={() => setSheet("live")}>
          Live {activeCampaignCount > 0 ? <b>{activeCampaignCount}</b> : null}
        </button>
        <button type="button" onClick={() => setSheet("payment")}>
          Payments
        </button>
      </div>

      <section className="bv2-featured">
        <div className="bv2-featured-media">
          <img
            src="https://images.unsplash.com/photo-1723218624898-2089a034fd36?crop=faces&fit=crop&w=850&h=600&q=88"
            alt={`${featuredCampaign.title} campaign`}
          />
          <div className="bv2-featured-shade" />
          <span className="bv2-live">
            <i /> {featuredCampaign.status === "active" ? "ACTIVE" : featuredCampaign.status.toUpperCase()}
          </span>
          <button
            type="button"
            className={`bv2-save ${featuredSaved ? "saved" : ""}`}
            onClick={() => void toggleSaveCampaign(featuredCampaign.id)}
            aria-label="Save campaign"
          >
            <Icon name="bookmark" size={16} fill={featuredSaved} />
          </button>
          <div className="bv2-featured-copy">
            <small>{featuredCampaign.title.toUpperCase()}</small>
            <h2>
              Colour made
              <br />
              for every day.
            </h2>
            <div>
              <span>
                <Icon name="user" size={12} /> {featuredCampaign.creatorsConfirmed.replace(" confirmed", "")}
              </span>
              <span>
                <Icon name="calendar" size={12} /> Due {featuredCampaign.due}
              </span>
            </div>
          </div>
        </div>
        <div className="bv2-campaign-progress">
          <div className="bv2-progress-meta">
            <span>Campaign progress</span>
            <strong>{featuredCampaign.progress}%</strong>
          </div>
          <div className="bv2-progress-track" aria-hidden>
            <i style={{ width: `${featuredCampaign.progress}%` }} />
          </div>
          <button type="button" onClick={() => setSheet("live")}>
            Manage campaign <Icon name="arrow" size={13} />
          </button>
        </div>
      </section>

      <div className="bv2-stat-scroll bv2-hscroll">
        {(
          [
            [String(activeCampaignCount), "Active campaigns", "briefcase", false, "campaigns"],
            [
              String(pendingApprovals),
              "Pending approval",
              "clock",
              pendingApprovals > 0,
              "submissions",
            ],
            [String(assignedCreators), "Creators", "user", false, "explore"],
            [formatCompactInr(totalSpend), "Total spend", "wallet", false, "analytics"],
            [formatCompactCount(audienceReach), "Audience reach", "trending", false, "analytics"],
          ] as const
        ).map(([value, label, icon, attention, action]) => (
          <button
            type="button"
            className={attention ? "attention" : ""}
            key={label}
            onClick={() => {
              if (action === "campaigns") onCampaigns?.();
              else if (action === "explore") onExplore();
              else if (action === "submissions") setSheet("approvals");
              else setSheet("reports");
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

      <SectionTitle
        title="Needs your attention"
        action="See all"
        onClick={() => setSheet("approvals")}
      />
      <div className="bv2-list">
        {(
          [
            [
              "camera",
              featuredCampaign.needsAttention || "Review submissions",
              `${featuredCampaign.title} · Due ${featuredCampaign.due}`,
              "Review",
              "lavender",
              "approvals",
            ],
            [
              "user",
              applicationsCampaign?.creatorsConfirmed || "Creator applications",
              `${applicationsCampaign?.title || "Campaign"} · Due ${applicationsCampaign?.due || ""}`,
              "View",
              "green",
              "applications",
            ],
            [
              "wallet",
              "Payment due tomorrow",
              `${featuredCampaign.title} · ${formatInr(paymentDue)}`,
              "Pay",
              "orange",
              "payment",
            ],
          ] as const
        ).map(([icon, title, detail, action, tone, sheetKind]) => (
          <button
            type="button"
            key={title}
            onClick={() => setSheet(sheetKind)}
          >
            <span className={tone}>
              <Icon name={icon} size={17} />
            </span>
            <p>
              <strong>{title}</strong>
              <small>{detail}</small>
            </p>
            <b>{action}</b>
          </button>
        ))}
      </div>

      <SectionTitle
        title="Performance"
        action="Full report"
        onClick={() => setSheet("reports")}
      />
      <section className="bv2-performance" onClick={() => setSheet("reports")}>
        <header>
          <div>
            <small>TOTAL REACH</small>
            <strong>{formatCompactCount(audienceReach)}</strong>
          </div>
          <span>
            <Icon name="trending" size={13} /> {reachGrowth}%
          </span>
        </header>
        <div className="bv2-chart">
          <svg viewBox="0 0 350 120" preserveAspectRatio="none">
            <defs>
              <linearGradient id="bv2Fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#278fc5" stopOpacity=".24" />
                <stop offset="1" stopColor="#278fc5" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              className="bv2-area"
              d="M0 100c42-4 45-38 81-31s45 22 78-11 48 7 78-19 51-16 113-31v112H0Z"
            />
            <path
              className="bv2-line"
              d="M0 100c42-4 45-38 81-31s45 22 78-11 48 7 78-19 51-16 113-31"
            />
          </svg>
          <span>
            <b>{formatCompactCount(chartHighlight)}</b> Jun 18
          </span>
        </div>
        <div className="bv2-performance-grid">
          {[
            [formatCompactCount(views), "Views"],
            [formatCompactCount(engagement), "Engagement"],
            [formatCompactCount(clicks), "Clicks"],
            [conversions.toLocaleString("en-IN"), "Conversions"],
          ].map(([value, label]) => (
            <div key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <SectionTitle
        title="Creator applications"
        action={`${applicationsPending} new`}
        onClick={() => setSheet("applications")}
      />
      <div className="bv2-applications bv2-hscroll">
        {applicantCreators.map((creator) => (
          <article key={creator.id}>
            <img src={creator.image} alt={creator.name} />
            <div>
              <span>{creator.match}% MATCH</span>
              <strong>{creator.name}</strong>
              <small>
                {creator.niche} · {creator.followers}
              </small>
              <p>{applicationsCampaign?.title || featuredCampaign.title}</p>
            </div>
            <aside>
              <strong>{creator.price}</strong>
              <button type="button" onClick={() => setSheet("applications")}>
                Review
              </button>
            </aside>
          </article>
        ))}
      </div>

      <SectionTitle
        title="Collaborating creators"
        action={`${collaboratingCreators.length} live`}
        onClick={onExplore}
      />
      <div className="bv2-collaborators bv2-hscroll">
        {collaboratingCreators.map((creator, index) => (
          <button type="button" key={creator.id} onClick={() => onCreator(creator)}>
            <div>
              <img src={creator.image} alt={creator.name} />
              <i className={creator.available ? "" : "away"} />
            </div>
            <strong>{creator.name.split(" ")[0]}</strong>
            <small>
              {creator.available
                ? ["Submitted", "Creating", "Awaiting", "Approved"][index % 4]
                : "Unavailable"}
            </small>
          </button>
        ))}
      </div>

      <section className="bv2-insight">
        <header>
          <span>
            <Icon name="sparkles" size={16} />
          </span>
          <div>
            <small>AI INSIGHT</small>
            <strong>A regional opportunity</strong>
          </div>
        </header>
        <h3>Telugu lifestyle creators are outperforming your category by 1.8×.</h3>
        <p>Based on audience overlap and 42 recent fashion campaigns.</p>
        <div className="bv2-insight-actions">
          <button type="button" onClick={onExplore}>
            Explore creators
          </button>
          <button type="button" onClick={() => openFlow?.({ name: "ai-assistant", role: "brand" })}>
            Ask AI <Icon name="arrow" size={13} />
          </button>
        </div>
      </section>

      <SectionTitle
        title="Recent activity"
        action="All activity"
        onClick={() => openFlow?.({ name: "notifications", role: "brand" })}
      />
      <div className="bv2-activity">
        {[
          ["check", "Aarohi accepted your invitation", "Summer Edit 2025", "12m"],
          ["camera", "Rhea submitted a final reel", "Monsoon Stories", "1h"],
          ["wallet", "Payment processed", "Everyday Active · ₹18K", "1d"],
        ].map(([icon, title, detail, time], index) => (
          <button
            type="button"
            key={title}
            onClick={() =>
              setSheet(index === 0 ? "applications" : index === 1 ? "approvals" : "payment")
            }
          >
            <span className={`tone-${index}`}>
              <Icon name={icon as IconName} size={15} />
            </span>
            <p>
              <strong>{title}</strong>
              <small>{detail}</small>
            </p>
            <time>{time}</time>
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
          {["Find Telugu creators", "Plan a ₹50K launch", "Analyze Summer Edit"].map((item) => (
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
