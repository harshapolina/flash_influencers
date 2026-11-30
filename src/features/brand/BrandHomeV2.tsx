import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { SectionTitle } from "../../components/ui/SectionTitle";
import { useAppStore } from "../../store/AppStore";
import type { AppFlow, Creator, IconName } from "../../types";
import { InstantCreatorDeck } from "./discovery/InstantCreatorDeck";
import {
  CreatorSearchPreferences,
  type SearchLocationPrefs,
} from "./discovery/CreatorSearchPreferences";
import { CreatorMatchLoader } from "./discovery/CreatorMatchLoader";
import { api } from "../../lib/api";

type DashPayload = Awaited<ReturnType<typeof api.brandDashboard>>;

function scheduleDayChips(): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (let i = 0; i < 4; i += 1) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const label =
      i === 0
        ? "Today"
        : i === 1
          ? "Tomorrow"
          : d.toLocaleDateString(undefined, { weekday: "long" });
    out.push([label, String(d.getDate())]);
  }
  return out;
}

export function BrandHomeV2({
  onExplore,
  onCampaigns,
  onProfile,
  onInbox,
  onCreator,
  onOpen,
  onBookInstant,
  onScheduleBook,
  onOpenScheduleCart,
  scheduleCartCount = 0,
}: {
  onExplore: () => void;
  onCampaigns?: () => void;
  onProfile?: () => void;
  onInbox?: () => void;
  onCreator: (creator: Creator) => void;
  onOpen?: (flow: AppFlow) => void;
  onOpenFlow?: (flow: AppFlow) => void;
  onBookInstant?: (
    creator: Creator,
    location?: SearchLocationPrefs["location"] | null,
  ) => void;
  onScheduleBook?: (
    creator: Creator,
    location?: SearchLocationPrefs["location"] | null,
    scheduledDay?: string,
  ) => void;
  onOpenScheduleCart?: () => void;
  scheduleCartCount?: number;
}) {
  const openFlow = onOpen;
  const { state, setFilters, refreshCreators, toggleSaveCreator, toggleSaveCampaign } =
    useAppStore();

  const [prompt, setPrompt] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"instant" | "schedule">("instant");
  const dayChips = useMemo(() => scheduleDayChips(), []);
  const [scheduledDay, setScheduledDay] = useState(dayChips[1]?.[0] || "Tomorrow");
  const [matchStage, setMatchStage] = useState<number | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [instantDeckOpen, setInstantDeckOpen] = useState(false);
  const [searchPrefs, setSearchPrefs] = useState<SearchLocationPrefs | null>(null);
  const [nearbyCreators, setNearbyCreators] = useState<Creator[]>([]);
  const [recommended, setRecommended] = useState<Creator[]>([]);
  const [dash, setDash] = useState<DashPayload | null>(null);
  const [dashError, setDashError] = useState("");
  const dashStats = dash?.stats || {
    activeBookings: 0,
    pendingRequests: 0,
    upcomingCollaborations: 0,
    completedCollaborations: 0,
    activeCampaigns: 0,
    totalCreators: 0,
    savedCreators: 0,
    unreadMessages: 0,
    totalSpending: 0,
    pendingApprovals: 0,
    pendingDeliverables: 0,
  };

  const brandDisplay =
    dash?.brand.displayName ||
    (typeof state.user?.profile?.company === "string" && state.user.profile.company) ||
    state.user?.name ||
    "Your brand";
  const brandInitials =
    dash?.brand.initials ||
    brandDisplay
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") ||
    "BR";
  const firstName = (state.user?.name || brandDisplay).split(/\s+/)[0] || "there";

  const creators = useMemo(() => {
    // Never fall back to seed catalogue — empty when no live results.
    if (searchPrefs) return nearbyCreators;
    if (nearbyCreators.length) return nearbyCreators;
    if (recommended.length) return recommended;
    const live = state.creatorsCache;
    if (searchMode === "instant") {
      return live.filter((c) => c.available && (c.availability?.sameDay ?? true));
    }
    return live;
  }, [state.creatorsCache, searchMode, nearbyCreators, searchPrefs, recommended]);

  useEffect(() => {
    let cancelled = false;
    void api
      .brandDashboard()
      .then((data) => {
        if (cancelled) return;
        setDash(data);
        setDashError("");
      })
      .catch((err) => {
        if (cancelled) return;
        setDash(null);
        setDashError(err instanceof Error ? err.message : "Dashboard unavailable");
      });
    void api
      .recommendedCreators({ limit: 6 })
      .then((data) => {
        if (!cancelled) setRecommended(data.creators || []);
      })
      .catch(() => {
        if (!cancelled) setRecommended([]);
      });
    return () => {
      cancelled = true;
    };
  }, [state.user?.id, state.bookings.length]);

  useEffect(() => {
    if (matchStage === null || matchStage >= 4) return;
    const timer = window.setTimeout(() => setMatchStage((stage) => (stage ?? 0) + 1), 1050);
    return () => window.clearTimeout(timer);
  }, [matchStage]);

  useEffect(() => {
    const next =
      searchMode === "instant"
        ? { availableOnly: true, niche: "available now" as const }
        : { availableOnly: false, niche: "For you" as const };
    setFilters(next);
    void refreshCreators("", next);
  }, [searchMode]);

  return (
    <div className="screen brand-v2">
      <StatusBar />

      <header className="bv2-header">
        <div className="bv2-location">
          <small>WORKSPACE</small>
          <strong>
            {brandDisplay} <Icon name="chevron" size={13} />
          </strong>
        </div>
        <button
          className="bv2-icon-button"
          onClick={() => openFlow?.({ name: "notifications", role: "brand" })}
          aria-label="Open notifications"
        >
          <Icon name="bell" size={18} />
          {dashStats.unreadMessages > 0 ? <i /> : null}
        </button>
        <button className="bv2-avatar" onClick={onProfile} aria-label="Open profile">
          {brandInitials}
        </button>
      </header>

      <div className="bv2-search">
        <Icon name="search" size={19} />
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              void refreshCreators(searchQuery);
              onExplore();
            }
          }}
          placeholder={
            searchMode === "instant"
              ? "Search influencers available now…"
              : "Search influencers for a date…"
          }
        />
        <button onClick={onExplore} aria-label="Search filters">
          <Icon name="filter" size={17} />
        </button>
      </div>
      {dashError ? <p className="booking-error">{dashError}</p> : null}

      <section className={`bv2-search-modes ${searchMode}`}>
        <div className="bv2-mode-tabs">
          <button
            className={searchMode === "instant" ? "active" : ""}
            onClick={() => setSearchMode("instant")}
          >
            <span className="mode-icon instant">
              <Icon name="trending" size={17} />
              <i />
            </span>
            <p>
              <strong>Available now</strong>
              <small>Instant influencer search</small>
            </p>
            <i className="mode-radio" />
          </button>
          <button
            className={searchMode === "schedule" ? "active" : ""}
            onClick={() => setSearchMode("schedule")}
          >
            <span className="mode-icon schedule">
              <Icon name="calendar" size={17} />
            </span>
            <p>
              <strong>Schedule</strong>
              <small>Find creators for later</small>
            </p>
            <i className="mode-radio" />
          </button>
        </div>

        {searchMode === "instant" ? (
          <div className="bv2-instant-state">
            <div className="instant-avatars">
              {creators.slice(0, 3).map((creator) => (
                <img src={creator.image} alt="" key={creator.id} />
              ))}
              <strong>+{Math.max(0, creators.length)}</strong>
            </div>
            <p>
              <strong>{creators.length || 0} matching creators online</strong>
              <small>Average response in 15 minutes</small>
            </p>
            <button
              onClick={() => {
                setSearchMode("instant");
                setPreferencesOpen(true);
              }}
            >
              Search now <Icon name="arrow" size={13} />
            </button>
          </div>
        ) : (
          <div className="bv2-schedule-state">
            <div className="schedule-days">
              {dayChips.map(([label, date]) => (
                <button
                  className={scheduledDay === label ? "active" : ""}
                  onClick={() => setScheduledDay(label)}
                  key={label}
                >
                  <small>{label}</small>
                  <strong>{date}</strong>
                </button>
              ))}
            </div>
            <button className="schedule-search" onClick={() => setPreferencesOpen(true)}>
              Find for {scheduledDay.toLowerCase()} <Icon name="arrow" size={13} />
            </button>
          </div>
        )}
      </section>

      <section className="bv2-greeting">
        <span>
          {new Date().getHours() < 12
            ? "Good morning"
            : new Date().getHours() < 18
              ? "Good afternoon"
              : "Good evening"}
          , {firstName}
        </span>
        <h1>
          Grow your brand
          <br />
          with the right <em>voices.</em>
        </h1>
        <p>
          {dashStats.pendingRequests + dashStats.upcomingCollaborations > 0
            ? `${dashStats.pendingRequests + dashStats.upcomingCollaborations} item${
                dashStats.pendingRequests + dashStats.upcomingCollaborations === 1 ? "" : "s"
              } need your attention today.`
            : "You’re all caught up — start an Instant search when you’re ready."}
        </p>
      </section>

      <div className="bv2-chips">
        <span className="active">Overview</span>
        <button onClick={() => openFlow?.({ name: "submissions", role: "brand" })}>
          Approvals{" "}
          {dashStats.pendingApprovals > 0 ? <b>{dashStats.pendingApprovals}</b> : null}
        </button>
        <button onClick={() => openFlow?.({ name: "applications", role: "brand" })}>
          Applications{" "}
          {dashStats.pendingRequests > 0 ? <b>{dashStats.pendingRequests}</b> : null}
        </button>
        <button onClick={() => openFlow?.({ name: "brand-analytics", role: "brand" })}>Reports</button>
      </div>

      {dash?.featuredCampaign ? (
      <section className="bv2-featured">
        <img
          src={
            dash.featuredCampaign.image ||
            "https://images.unsplash.com/photo-1723218624898-2089a034fd36?crop=faces&fit=crop&w=850&h=600&q=88"
          }
          alt={dash.featuredCampaign.title}
        />
        <div className="bv2-featured-shade" />
        <span className="bv2-live">
          <i /> {String(dash.featuredCampaign.status || "active").toUpperCase()} CAMPAIGN
        </span>
        <button
          className="bv2-save"
          onClick={() => void toggleSaveCampaign(dash.featuredCampaign!.id)}
          aria-label="Save campaign"
        >
          <Icon name="bookmark" size={17} />
        </button>
        <div className="bv2-featured-copy">
          <small>{dash.featuredCampaign.title}</small>
          <h2>
            {dash.featuredCampaign.deliverables ||
              dash.featuredCampaign.title}
          </h2>
          <div>
            <span>
              <Icon name="user" size={13} /> {dash.featuredCampaign.creatorsConfirmed || "0 confirmed"}
            </span>
            <span>
              <Icon name="calendar" size={13} /> Due {dash.featuredCampaign.due || "—"}
            </span>
          </div>
        </div>
        <div className="bv2-campaign-progress">
          <div>
            <span>Campaign progress</span>
            <strong>{dash.featuredCampaign.progress || 0}%</strong>
          </div>
          <i>
            <b style={{ width: `${Math.min(100, dash.featuredCampaign.progress || 0)}%` }} />
          </i>
          <button
            onClick={() =>
              openFlow?.({
                name: "brand-campaign",
                role: "brand",
                title: dash.featuredCampaign!.title,
              })
            }
          >
            Manage campaign <Icon name="arrow" size={14} />
          </button>
        </div>
      </section>
      ) : (
        <section className="bv2-featured" style={{ minHeight: 180 }}>
          <div className="bv2-featured-shade" />
          <div className="bv2-featured-copy">
            <small>NO ACTIVE CAMPAIGN</small>
            <h2>
              Publish your first
              <br />
              opportunity.
            </h2>
          </div>
          <div className="bv2-campaign-progress">
            <button onClick={() => openFlow?.({ name: "campaign-create", role: "brand" })}>
              Create campaign <Icon name="arrow" size={14} />
            </button>
          </div>
        </section>
      )}

      <div className="bv2-stat-scroll">
        {[
          [String(dashStats.activeCampaigns), "Active campaigns", "briefcase"],
          [String(dashStats.totalCreators || dashStats.savedCreators), "Creators", "user"],
          [
            dashStats.totalSpending >= 1000
              ? `₹${Math.round(dashStats.totalSpending / 1000)}K`
              : `₹${Math.round(dashStats.totalSpending)}`,
            "Total spend",
            "wallet",
          ],
          [String(dashStats.pendingApprovals || dashStats.pendingRequests), "Pending approval", "clock"],
        ].map(([value, label, icon], index) => (
          <button
            className={index === 3 ? "attention" : ""}
            key={label}
            onClick={() => {
              if (index === 0) onCampaigns?.();
              else if (index === 1) onExplore();
              else if (index === 2) openFlow?.({ name: "brand-analytics", role: "brand" });
              else openFlow?.({ name: "submissions", role: "brand" });
            }}
          >
            <span>
              <Icon name={icon as IconName} size={17} />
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
      <div className="bv2-creators">
        {(recommended.length ? recommended : creators).slice(0, 3).map((creator) => (
          <article key={creator.id}>
            <div className="bv2-creator-image" onClick={() => onCreator(creator)}>
              <img src={creator.image} alt={creator.name} />
              {creator.match != null ? (
                <span>
                  <Icon name="sparkles" size={10} /> {creator.match}% fit
                </span>
              ) : (
                <span>
                  <Icon name="sparkles" size={10} /> Fit N/A
                </span>
              )}
              <button
                className={state.savedIds.includes(creator.id) ? "saved" : ""}
                onClick={(event) => {
                  event.stopPropagation();
                  void toggleSaveCreator(creator.id);
                }}
              >
                <Icon name="heart" size={17} fill={state.savedIds.includes(creator.id)} />
              </button>
            </div>
            <div className="bv2-creator-copy">
              <h3>
                {creator.name}
                {creator.socialVerified ? (
                  <b>
                    <Icon name="check" size={8} />
                  </b>
                ) : null}
              </h3>
              <p>
                {creator.niche} · {creator.city}
              </p>
              <div>
                <span>
                  <strong>{creator.followers || "N/A"}</strong>Followers
                </span>
                <span>
                  <strong>{creator.engagement || "N/A"}</strong>Engagement
                </span>
                <span>
                  <strong>{creator.views || "N/A"}</strong>Avg. views
                </span>
              </div>
              <footer>
                <span>
                  From <b>{creator.price}</b>
                </span>
                <button onClick={() => onCreator(creator)}>View profile</button>
              </footer>
            </div>
          </article>
        ))}
        {!recommended.length && !creators.length ? (
          <p className="maps-picker-hint">No recommended creators yet.</p>
        ) : null}
      </div>

      <SectionTitle
        title="Needs your attention"
        action="See all"
        onClick={() => openFlow?.({ name: "submissions", role: "brand" })}
      />
      <div className="bv2-list">
        {(dash?.attention || []).length === 0 ? (
          <p className="maps-picker-hint">You're all caught up.</p>
        ) : (
          (dash?.attention || []).map((item) => (
            <button
              key={item.title}
              onClick={() =>
                openFlow?.({
                  name: item.flow as AppFlow["name"],
                  role: "brand",
                })
              }
            >
              <span className={item.tone}>
                <Icon name={item.icon as IconName} size={17} />
              </span>
              <p>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </p>
              <b>{item.action}</b>
            </button>
          ))
        )}
      </div>

      <SectionTitle
        title="Performance"
        action="Full report"
        onClick={() => openFlow?.({ name: "brand-analytics", role: "brand" })}
      />
      <section
        className="bv2-performance"
        onClick={() => openFlow?.({ name: "brand-analytics", role: "brand" })}
      >
        <header>
          <div>
            <small>TOTAL REACH</small>
            <strong>{dash?.performance?.reachLabel || "N/A"}</strong>
          </div>
          <span>
            <Icon name="trending" size={13} /> {dash?.performance?.reachDeltaLabel || "—"}
          </span>
        </header>
        <div className="bv2-chart">
          <svg viewBox="0 0 350 120" preserveAspectRatio="none">
            <defs>
              <linearGradient id="bv2Fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#16a46c" stopOpacity=".24" />
                <stop offset="1" stopColor="#16a46c" stopOpacity="0" />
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
            <b>{dashStats.completedCollaborations}</b> completed
          </span>
        </div>
        <div className="bv2-performance-grid">
          {[
            [dash?.performance?.viewsLabel || "N/A", "Views"],
            [dash?.performance?.engagementLabel || "N/A", "Engagement"],
            [dash?.performance?.clicksLabel || "N/A", "Clicks"],
            [dash?.performance?.conversionsLabel || "0", "Conversions"],
          ].map(([value, label]) => (
            <div key={label}>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="maps-picker-hint" style={{ marginTop: 8 }}>
          {dash?.performance?.note ||
            "Marketplace metrics only. Connect Brand Instagram for social reach."}
        </p>
      </section>

      <SectionTitle
        title="Creator applications"
        action={dash?.applications?.length ? `${dash.applications.length} new` : "View"}
        onClick={() => openFlow?.({ name: "applications", role: "brand" })}
      />
      <div className="bv2-applications">
        {(dash?.applications || []).length === 0 ? (
          <p className="maps-picker-hint">No pending booking requests.</p>
        ) : (
          (dash?.applications || []).slice(0, 2).map((app) => (
            <article key={app.bookingId}>
              <img src={app.creatorImage || ""} alt={app.creatorName} />
              <div>
                <span>{app.match != null ? `${app.match}% MATCH` : "MATCH N/A"}</span>
                <strong>{app.creatorName}</strong>
                <small>
                  {app.niche} · {app.followers}
                </small>
                <p>{app.campaignTitle}</p>
              </div>
              <aside>
                <strong>{app.price}</strong>
                <button onClick={() => onCampaigns?.()}>Review</button>
              </aside>
            </article>
          ))
        )}
      </div>

      <SectionTitle title="Collaborating creators" action="View all" onClick={onCampaigns} />
      <div className="bv2-collaborators">
        {(dash?.collaborating || []).length === 0 ? (
          <p className="maps-picker-hint">No active collaborations.</p>
        ) : (
          (dash?.collaborating || []).map((row) => {
            const creator =
              creators.find((c) => c.id === row.creatorId) ||
              recommended.find((c) => c.id === row.creatorId);
            return (
              <button
                key={row.bookingId}
                onClick={() => {
                  if (creator) onCreator(creator);
                  else onCampaigns?.();
                }}
              >
                <div>
                  <img src={row.image || ""} alt={row.name} />
                  <i className={row.presence === "away" ? "away" : ""} />
                </div>
                <strong>{row.name.split(" ")[0]}</strong>
                <small>{row.status}</small>
              </button>
            );
          })
        )}
      </div>

      <section className="bv2-insight">
        <header>
          <span>
            <Icon name="sparkles" size={18} />
          </span>
          <div>
            <small>AI INSIGHT</small>
            <strong>Directional guidance</strong>
          </div>
        </header>
        <h3>
          {dashStats.activeBookings > 0
            ? `You have ${dashStats.activeBookings} active collaboration${dashStats.activeBookings === 1 ? "" : "s"} in progress.`
            : "Start an Instant search to find creators near your collaboration spot."}
        </h3>
        <p>
          Insights use your Orbitly bookings and preferences only — not fabricated social
          predictions.
        </p>
        <div>
          <button onClick={onExplore}>Explore creators</button>
          <button onClick={() => openFlow?.({ name: "ai-assistant", role: "brand" })}>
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
        {(dash?.activity || []).length === 0 ? (
          <p className="maps-picker-hint">No recent activity yet.</p>
        ) : (
          (dash?.activity || []).slice(0, 6).map((item, index) => (
            <button
              key={`${item.title}-${index}`}
              onClick={() =>
                openFlow?.({
                  name: (item.flow as AppFlow["name"]) || "notifications",
                  role: "brand",
                })
              }
            >
              <span className={`tone-${index % 3}`}>
                <Icon name={(item.icon as IconName) || "bell"} size={15} />
              </span>
              <p>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </p>
              <time>{item.time}</time>
              <Icon name="chevron" size={12} />
            </button>
          ))
        )}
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
        <div className="bv2-prompts">
          {["Find Telugu creators", "Plan a ₹50K launch", "Analyze Summer Edit"].map((item) => (
            <button key={item} onClick={() => setPrompt(item)}>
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
          <button onClick={() => openFlow?.({ name: "ai-assistant", role: "brand", context: prompt })}>
            <Icon name="arrow" size={16} />
          </button>
        </div>
        <p>Recommendations are directional and require your confirmation.</p>
      </section>

      {matchStage !== null && (
        <CreatorMatchLoader
          stage={matchStage}
          mode={searchMode}
          scheduledDay={scheduledDay}
          onClose={() => setMatchStage(null)}
          onResults={() => {
            setMatchStage(null);
            setInstantDeckOpen(true);
          }}
        />
      )}
      {preferencesOpen && (
        <CreatorSearchPreferences
          mode={searchMode}
          scheduledDay={scheduledDay}
          onClose={() => setPreferencesOpen(false)}
          onSearch={(prefs) => {
            setSearchPrefs(prefs);
            setPreferencesOpen(false);
            setMatchStage(0);
            void api
              .listCreators({
                query: "",
                category: "all",
                city: "All",
                niche: "For you",
                minFollowers: 0,
                maxFollowers: 10_000_000,
                availableOnly: searchMode === "instant",
                instantOnly: searchMode === "instant",
                savedOnly: false,
                sort: "distance",
                lat: prefs.location.lat,
                lon: prefs.location.lon,
                radiusKm: prefs.radiusKm,
              })
              .then((data) => setNearbyCreators(data.creators))
              .catch(() => setNearbyCreators([]));
          }}
        />
      )}
      {instantDeckOpen && (
        <InstantCreatorDeck
          creators={creators}
          searchRadiusKm={searchPrefs?.radiusKm}
          collaborationLocation={searchPrefs?.location}
          onClose={() => setInstantDeckOpen(false)}
          onOpenChat={() => {
            setInstantDeckOpen(false);
            onInbox?.();
          }}
          onBrowseAll={() => {
            setInstantDeckOpen(false);
            onExplore();
          }}
          onBook={(creator) => {
            setInstantDeckOpen(false);
            if (searchMode === "schedule") {
              onScheduleBook?.(creator, searchPrefs?.location ?? null, scheduledDay);
            } else {
              onBookInstant?.(creator, searchPrefs?.location ?? null);
            }
          }}
          onRadiusChange={(radiusKm) => {
            if (!searchPrefs) return;
            const next = { ...searchPrefs, radiusKm };
            setSearchPrefs(next);
            void api
              .listCreators({
                query: "",
                category: "all",
                city: "All",
                niche: "For you",
                minFollowers: 0,
                maxFollowers: 10_000_000,
                availableOnly: searchMode === "instant",
                instantOnly: searchMode === "instant",
                savedOnly: false,
                sort: "distance",
                lat: next.location.lat,
                lon: next.location.lon,
                radiusKm,
              })
              .then((data) => setNearbyCreators(data.creators))
              .catch(() => {});
          }}
        />
      )}
      {scheduleCartCount > 0 && onOpenScheduleCart ? (
        <button
          type="button"
          className="round-button dark"
          style={{ position: "fixed", right: 18, bottom: 96, zIndex: 40 }}
          onClick={onOpenScheduleCart}
          aria-label="Open schedule cart"
        >
          <Icon name="bookmark" size={18} />
          <i>{scheduleCartCount}</i>
        </button>
      ) : null}
    </div>
  );
}
