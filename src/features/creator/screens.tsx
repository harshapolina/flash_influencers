import { useEffect, useRef, useState } from "react";
import { Icon } from "../../lib/icons";
import type { Campaign, CreatorTab, IconName, WorkItem } from "../../types";
import { api, type SocialAccount } from "../../lib/api";
import { StatusBar } from "../../components/ui/StatusBar";
import { SectionTitle } from "../../components/ui/SectionTitle";
import { HomeBookings } from "../../components/HomeBookings";
import { istGreeting } from "../../lib/istDate";
import { useAppStore } from "../../store/AppStore";
import { PreciseLocationSheet } from "../bookings/PreciseLocationSheet";
import { LiveBookingCard } from "../bookings/LiveBookingCard";
import { VisibilityCard } from "./VisibilityCard";
import { ensureMotionPermission, useGyroWater } from "../../lib/useGyroWater";

function socialAccounts(profile?: Record<string, unknown>) {
  const social = profile?.social;
  if (!social || typeof social !== "object") return [];
  return Object.values(social as Record<string, SocialAccount>);
}

function averageViewRate(accounts: SocialAccount[]) {
  const rates = accounts.map((account) => account.viewRate || 0).filter(Boolean);
  if (!rates.length) return "—";
  return `${Math.round((rates.reduce((sum, value) => sum + value, 0) / rates.length) * 10) / 10}%`;
}

function profileStrength(profile?: Record<string, unknown>) {
  const fields = (profile?.fields || {}) as Record<string, string>;
  const checks = [
    Boolean(fields["Personal Information:LEGAL NAME"] || fields["Personal Information:DISPLAY NAME"]),
    Boolean(fields["Location Details:LOCATION"]),
    socialAccounts(profile).length > 0,
    Boolean(fields["Content Portfolio:LINK"]),
    Boolean(fields["Payment Information:UPI ID"]),
    Boolean(fields["Pricing Preferences:AMOUNT"]),
    Boolean(fields["Availability:SCHEDULE"]),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function brandGlyph(campaign: Campaign & { icon?: string }) {
  if (campaign.icon) return campaign.icon;
  const brand = String(campaign.brand || "OR").trim();
  return brand.slice(0, 2).toUpperCase();
}

export function CreatorHomeScreen({
  onExplore,
  onOpenCampaign,
  onWork,
  onEarnings,
  onNotifications,
  onInbox,
  onAnalytics,
  onProfile,
  onAvailability,
}: {
  onExplore: () => void;
  onOpenCampaign?: (campaignId: string) => void;
  onWork?: () => void;
  onEarnings?: () => void;
  onNotifications?: () => void;
  onInbox?: () => void;
  onAnalytics?: () => void;
  onProfile?: () => void;
  onAvailability?: () => void;
}) {
  const { state, refreshSession, setExactLocation, refreshCreatorInstant, setCreatorInstant } =
    useAppStore();
  const [exactOpen, setExactOpen] = useState(false);
  const [campaigns, setCampaigns] = useState<
    Array<Campaign & { icon?: string; type?: string; pay?: string; match?: number; image?: string }>
  >([]);
  const [work, setWork] = useState<WorkItem[]>([]);
  const [earnings, setEarnings] = useState<{ available: number; earnedThisMonth: number } | null>(
    null,
  );
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [instantError, setInstantError] = useState("");
  const instantOn = state.creatorInstantOn;
  const instantFillRef = useRef<HTMLSpanElement>(null);
  useGyroWater(instantOn, instantFillRef);

  useEffect(() => {
    api.listCampaigns({}).then((data) => setCampaigns(data.campaigns || [])).catch(() => {});
    api.myWork().then((data) => setWork(data.items || [])).catch(() => {});
    api.earnings().then((data) => setEarnings(data)).catch(() => {});
    void refreshCreatorInstant();
    refreshSession().catch(() => {});
  }, [refreshSession, refreshCreatorInstant]);

  const toggleInstant = async () => {
    if (availabilityBusy) return;
    setAvailabilityBusy(true);
    setInstantError("");
    try {
      if (!instantOn) {
        // Must run in the tap gesture so iOS allows gyro / motion access.
        await ensureMotionPermission();
      }
      await setCreatorInstant(!instantOn);
    } catch (error) {
      setInstantError(error instanceof Error ? error.message : "Couldn’t update availability");
    } finally {
      setAvailabilityBusy(false);
    }
  };

  const accounts = socialAccounts(state.user?.profile);
  const userName = state.user?.name || "Creator";
  const avatar = accounts.find((account) => account.avatar)?.avatar || state.user?.avatarUrl || "";
  const active = work.find((item) => item.bucket === "active");
  const activeCount = work.filter((item) => item.bucket === "active").length;
  const available = earnings?.available ?? 0;
  const month = earnings?.earnedThisMonth ?? 0;
  const strength = profileStrength(state.user?.profile);
  const engagement = averageViewRate(accounts);
  const totalViews = accounts.reduce((sum, account) => sum + (account.views || 0), 0);
  const matched = campaigns.slice(0, 8);

  const location =
    state.location?.label ||
    ((state.user?.profile?.fields || {}) as Record<string, string>)["Location Details:LOCATION"] ||
    (state.locationStatus === "loading" ? "Detecting location…" : "Set your location");
  const activeItems = work.filter((item) => item.bucket === "active").slice(0, 3);
  const reachLabel = totalViews ? formatSocialCount(totalViews) : "—";

  return (
    <div className="screen brand-v2 creator-home-screen creator-brand-home brand-home-enter">
      <div className="brand-market-sticky">
        <StatusBar />
        <section className="brand-market-top">
          <header>
            <button
              className="brand-market-avatar creator-market-avatar"
              type="button"
              onClick={onProfile}
              aria-label="Open profile"
            >
              {avatar ? <img src={avatar} alt="" /> : userName.slice(0, 1)}
            </button>
            {exactOpen && (
              <PreciseLocationSheet
                current={state.location}
                subtitle="Brands see how far you are from their shoot, and instant bookings reach you by this spot."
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
                <Icon name="pin" size={12} /> CREATOR WORKSPACE
              </small>
              <strong>
                {userName} <span>· {location}</span> <Icon name="chevron" size={13} />
              </strong>
            </button>
            <button
              className="brand-market-bell"
              type="button"
              onClick={onNotifications}
              aria-label="Open notifications"
            >
              <Icon name="bell" size={19} />
              {(work.length > 0 || campaigns.length > 0) && <i />}
            </button>
          </header>
        </section>
      </div>

      <div className="brand-market-search">
        <Icon name="search" size={20} />
        <input
          placeholder="Search opportunities, brands or campaigns"
          onKeyDown={(event) => {
            if (event.key === "Enter") onExplore();
          }}
        />
        <button type="button" onClick={onExplore} aria-label="Opportunity filters">
          <Icon name="filter" size={17} />
        </button>
      </div>

      <section className="brand-market-banner creator-market-banner">
        <div className="brand-market-banner-copy">
          <span>CREATOR COMMAND CENTRE</span>
          <h1>
            Be the one
            <br />
            they book next.
          </h1>
          <p>
            {istGreeting()} · Available balance · <b>₹{available.toLocaleString("en-IN")}</b>
            {month > 0 ? ` · +₹${month.toLocaleString("en-IN")} this month` : ""}
          </p>
          <div className="brand-market-mode-actions">
            <button type="button" onClick={onAvailability}>
              <Icon name="calendar" size={14} />
              Availability
            </button>
            <button
              type="button"
              className={`instant-avail-btn${instantOn ? " on" : ""}${availabilityBusy ? " busy" : ""}`}
              onClick={() => void toggleInstant()}
              disabled={availabilityBusy}
              aria-pressed={instantOn}
              aria-label={instantOn ? "Turn Instant off" : "Turn Instant on"}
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
              <i className={`avail-switch${instantOn ? " on" : ""}`} aria-hidden="true">
                <b />
              </i>
            </button>
          </div>
          {instantError ? <p className="instant-avail-error">{instantError}</p> : null}
        </div>
      </section>

      <VisibilityCard />
      <LiveBookingCard role="creator" />

      <SectionTitle title="Opportunities for you" action="See all" onClick={onExplore} />
      <div className="brand-market-deals">
        {matched.length === 0 && (
          <div className="real-empty">
            <Icon name="briefcase" size={18} />
            <p>
              <strong>No open campaigns yet</strong>
              <small>When a brand posts a campaign that fits you, it shows up here.</small>
            </p>
          </div>
        )}
        {matched.map((campaign) => (
          <button
            key={campaign.id}
            type="button"
            onClick={() => (onOpenCampaign ? onOpenCampaign(campaign.id) : onExplore())}
          >
            <CoverArt image={campaign.image} label={campaign.brand || campaign.title} />
            <div className="brand-market-deal-shade" />
            <span>{typeof campaign.match === "number" ? `${campaign.match}% match` : "Open campaign"}</span>
            <strong>{campaign.title}</strong>
            <small>
              {campaign.brand} · {campaign.type}
            </small>
            <b>{campaign.pay}</b>
          </button>
        ))}
      </div>

      <SectionTitle title="Creator workspace" action="View work" onClick={onWork} />
      <div className="brand-market-ready creator-market-tools">
        <button type="button" onClick={onProfile}>
          <span className="creator-market-tool-icon">
            <Icon name="user" size={18} />
          </span>
          <p>
            <strong>Profile strength</strong>
            <small>{strength >= 100 ? "Profile complete" : `${strength}% complete · finish it to rank higher`}</small>
          </p>
          <span>{strength}%</span>
        </button>
        <button type="button" onClick={onWork}>
          <span className="creator-market-tool-icon">
            <Icon name="briefcase" size={18} />
          </span>
          <p>
            <strong>Active work</strong>
            <small>
              {activeCount ? `${activeCount} campaign${activeCount === 1 ? "" : "s"} in progress` : "No active campaigns yet"}
            </small>
          </p>
          <span>{activeCount}</span>
        </button>
        <button type="button" onClick={onAnalytics}>
          <span className="creator-market-tool-icon">
            <Icon name="trending" size={18} />
          </span>
          <p>
            <strong>Performance</strong>
            <small>{engagement} view rate · {reachLabel} reach</small>
          </p>
          <span>{engagement}</span>
        </button>
      </div>

      <SectionTitle title="Active collaborations" action="View work" onClick={onWork} />
      <div className="brand-market-deals creator-active-collaborations">
        {activeItems.length === 0 && (
          <div className="real-empty">
            <Icon name="camera" size={18} />
            <p>
              <strong>No active collaborations</strong>
              <small>Accepted bookings and campaigns you're working on appear here.</small>
            </p>
          </div>
        )}
        {activeItems.map((item) => (
          <button key={item.id} type="button" onClick={() => onWork?.()}>
            <CoverArt label={item.brand || item.title} />
            <div className="brand-market-deal-shade" />
            <span>ACTIVE COLLABORATION</span>
            <strong>{item.title}</strong>
            <small>{item.brand}</small>
            <b>{item.status || "Open"}</b>
          </button>
        ))}
      </div>

      <SectionTitle title="This month" action="Analytics" onClick={onAnalytics} />
      <div className="brand-market-ready creator-market-tools creator-market-insights">
        <button type="button" onClick={onAnalytics}>
          <span className="creator-market-tool-icon">
            <Icon name="trending" size={18} />
          </span>
          <p>
            <strong>Content reach</strong>
            <small>{reachLabel} views across your content</small>
          </p>
          <span>{reachLabel}</span>
        </button>
        <button type="button" onClick={onEarnings}>
          <span className="creator-market-tool-icon">
            <Icon name="wallet" size={18} />
          </span>
          <p>
            <strong>Creator earnings</strong>
            <small>₹{month.toLocaleString("en-IN")} earned this month</small>
          </p>
          <span>{month >= 1000 ? `₹${(month / 1000).toFixed(1).replace(/\.0$/, "")}K` : `₹${month}`}</span>
        </button>
        <button type="button" onClick={onInbox}>
          <span className="creator-market-tool-icon">
            <Icon name="message" size={18} />
          </span>
          <p>
            <strong>Inbox</strong>
            <small>{campaigns.length ? `${campaigns.length} open ${campaigns.length === 1 ? "opportunity" : "opportunities"}` : "Messages from brands"}</small>
          </p>
          <span>{campaigns.length}</span>
        </button>
      </div>

      <div className="brand-market-mode-actions" style={{ margin: "8px 18px 28px" }}>
        <button type="button" onClick={onAvailability}>
          <Icon name="calendar" size={14} />
          Availability
        </button>
        <button type="button" onClick={onInbox}>
          <Icon name="message" size={14} />
          Inbox
        </button>
      </div>
    </div>
  );
}

/** Campaign / collaboration cover: the real image when there is one, otherwise a clean initial tile. */
function CoverArt({ image, label }: { image?: string; label: string }) {
  if (image) return <img src={image} alt="" />;
  return (
    <span className="real-cover" aria-hidden="true">
      {label.trim().slice(0, 1).toUpperCase() || "O"}
    </span>
  );
}

function formatSocialCount(value?: number) {
  if (!value) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

function nextProfileGap(profile?: Record<string, unknown>) {
  const fields = (profile?.fields || {}) as Record<string, string>;
  if (!fields["Personal Information:DISPLAY NAME"] && !fields["Personal Information:LEGAL NAME"]) {
    return "Public profile" as const;
  }
  if (!fields["Location Details:LOCATION"]) return "Public profile" as const;
  if (!socialAccounts(profile).length) return "Social accounts" as const;
  if (!fields["Content Portfolio:LINK"]) return "Portfolio" as const;
  if (!fields["Pricing Preferences:AMOUNT"]) return "Pricing & packages" as const;
  if (!fields["Availability:SCHEDULE"]) return "Availability" as const;
  if (!fields["Payment Information:UPI ID"]) return "Settings & privacy" as const;
  return "Public profile" as const;
}

const GAP_HINT: Record<ReturnType<typeof nextProfileGap>, string> = {
  "Public profile": "Add your name and location",
  "Social accounts": "Connect Instagram or YouTube",
  Portfolio: "Add a portfolio link",
  "Pricing & packages": "Set your starting price",
  Availability: "Set your weekly schedule",
  "Settings & privacy": "Add your UPI ID for payouts",
};

type ProfilePage =
  | "Public profile"
  | "Portfolio"
  | "Social accounts"
  | "Pricing & packages"
  | "Availability"
  | "Verification"
  | "Settings & privacy"
  | "Security & password"
  | "Language & region"
  | "Connected apps"
  | "Appearance"
  | "About Orbitly"
  | "Creator support";

function ProfileRow({
  icon,
  tint,
  label,
  value,
  valueTone,
  onClick,
}: {
  icon: IconName;
  tint: "blue" | "green" | "violet" | "amber" | "pink" | "slate";
  label: string;
  value?: string;
  valueTone?: "ok" | "muted";
  onClick?: () => void;
}) {
  return (
    <button type="button" className="cprof-row" onClick={onClick}>
      <span className={`cprof-row-icon tint-${tint}`} aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <span className="cprof-row-label">{label}</span>
      {value && <span className={`cprof-row-value ${valueTone === "ok" ? "is-ok" : ""}`}>{value}</span>}
      <Icon name="chevron" size={15} />
    </button>
  );
}

export function CreatorAppProfile({
  onNotifications,
  onOpenPage,
  onBack,
}: {
  onNotifications?: () => void;
  onBack?: () => void;
  onOpenPage?: (page: ProfilePage) => void;
}) {
  const { state, resetSession, refreshSession, demoEnter } = useAppStore();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  useEffect(() => {
    refreshSession().catch(() => {});
  }, [refreshSession]);
  const accounts = socialAccounts(state.user?.profile);
  const fields = (state.user?.profile?.fields || {}) as Record<string, string>;
  const name = fields["Personal Information:DISPLAY NAME"] || state.user?.name || "Creator";
  const handle =
    accounts[0]?.handle || fields["Personal Information:CREATOR USERNAME"] || state.user?.email || "";
  const city = fields["Location Details:LOCATION"] || "";
  const avatar = accounts.find((account) => account.avatar)?.avatar || state.user?.avatarUrl || "";
  const followers = accounts.reduce((sum, account) => sum + (account.followers || 0), 0);
  const strength = profileStrength(state.user?.profile);
  const gap = nextProfileGap(state.user?.profile);
  const verified = Boolean(state.user?.emailVerified);
  const open = (page: ProfilePage) => onOpenPage?.(page);

  return (
    <div className="screen cprof">
      <header className="cprof-hero">
        <StatusBar />
        <div className="cprof-bar">
          {onBack ? (
            <button className="cprof-icon-btn" type="button" aria-label="Back" onClick={onBack}>
              <Icon name="chevron" size={19} />
            </button>
          ) : (
            <span />
          )}
          <button
            className="cprof-icon-btn"
            type="button"
            aria-label="Notifications"
            onClick={onNotifications}
          >
            <Icon name="bell" size={18} />
          </button>
        </div>
        <div className="cprof-identity">
          <div className="cprof-photo">
            {avatar ? <img src={avatar} alt="" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
          </div>
          <h1>
            {name}
            {verified && (
              <span className="cprof-verified" role="img" aria-label="Verified creator">
                <Icon name="check" size={11} />
              </span>
            )}
          </h1>
          <p>{[handle, city].filter(Boolean).join(" · ") || "Creator account"}</p>
          <button type="button" className="cprof-edit" onClick={() => open("Public profile")}>
            Edit profile
          </button>
        </div>
      </header>

      <section className="cprof-stats" aria-label="Audience">
        <div>
          <strong>{formatSocialCount(followers)}</strong>
          <span>Followers</span>
        </div>
        <div>
          <strong>{averageViewRate(accounts)}</strong>
          <span>View rate</span>
        </div>
        <div>
          <strong>{accounts.length}</strong>
          <span>{accounts.length === 1 ? "Account" : "Accounts"}</span>
        </div>
      </section>

      {strength < 100 ? (
        <section className="cprof-complete">
          <div className="cprof-complete-head">
            <div>
              <strong>Profile {strength}% complete</strong>
              <small>Complete profiles get matched with brands more often.</small>
            </div>
            <b>{strength}%</b>
          </div>
          <div
            className="cprof-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={strength}
            aria-label="Profile completion"
          >
            <i style={{ width: `${strength}%` }} />
          </div>
          <button type="button" className="cprof-next" onClick={() => open(gap)}>
            <span>
              <small>NEXT STEP</small>
              {GAP_HINT[gap]}
            </span>
            <Icon name="arrow" size={15} />
          </button>
        </section>
      ) : (
        <section className="cprof-complete is-done">
          <div className="cprof-complete-head">
            <div>
              <strong>Profile complete</strong>
              <small>Brands see everything they need to book you.</small>
            </div>
            <b>
              <Icon name="check" size={13} />
            </b>
          </div>
        </section>
      )}

      <h2 className="cprof-group-title">Creator profile</h2>
      <div className="cprof-group">
        <ProfileRow icon="user" tint="blue" label="Public profile" onClick={() => open("Public profile")} />
        <ProfileRow icon="camera" tint="violet" label="Portfolio" onClick={() => open("Portfolio")} />
        <ProfileRow
          icon="instagram"
          tint="pink"
          label="Social accounts"
          value={accounts.length ? `${accounts.length} connected` : "Not connected"}
          onClick={() => open("Social accounts")}
        />
        <ProfileRow
          icon="wallet"
          tint="green"
          label="Pricing & packages"
          value={fields["Pricing Preferences:AMOUNT"] ? `₹${fields["Pricing Preferences:AMOUNT"]}` : undefined}
          onClick={() => open("Pricing & packages")}
        />
        <ProfileRow icon="calendar" tint="amber" label="Availability" onClick={() => open("Availability")} />
        <ProfileRow
          icon="shield"
          tint="blue"
          label="Verification"
          value={verified ? "Verified" : "Pending"}
          valueTone={verified ? "ok" : "muted"}
          onClick={() => open("Verification")}
        />
      </div>

      {accounts.length > 0 && (
        <>
          <div className="cprof-group-head">
            <h2 className="cprof-group-title">Connected accounts</h2>
            <button type="button" onClick={() => open("Social accounts")}>
              Manage
            </button>
          </div>
          <div className="cprof-group">
            {accounts.map((account) => (
              <a key={account.platform} className="cprof-row" href={account.url} target="_blank" rel="noreferrer">
                <span
                  className={`cprof-row-icon ${account.platform === "youtube" ? "tint-red" : "tint-pink"}`}
                  aria-hidden="true"
                >
                  <Icon name={account.platform === "youtube" ? "youtube" : "instagram"} size={16} />
                </span>
                <span className="cprof-row-label">
                  {account.name || account.handle}
                  <small>
                    {account.platform === "youtube" ? "YouTube" : "Instagram"}
                    {account.handle ? ` · ${account.handle}` : ""}
                  </small>
                </span>
                <span className="cprof-row-value">
                  {formatSocialCount(account.followers)}
                  <small>{account.platform === "youtube" ? "subscribers" : "followers"}</small>
                </span>
                <Icon name="chevron" size={15} />
              </a>
            ))}
          </div>
        </>
      )}

      <h2 className="cprof-group-title">Preferences</h2>
      <div className="cprof-group">
        <ProfileRow icon="filter" tint="slate" label="Settings & privacy" onClick={() => open("Settings & privacy")} />
        <ProfileRow icon="shield" tint="slate" label="Security & password" onClick={() => open("Security & password")} />
        <ProfileRow icon="pin" tint="slate" label="Language & region" onClick={() => open("Language & region")} />
        <ProfileRow icon="link" tint="slate" label="Connected apps" onClick={() => open("Connected apps")} />
        <ProfileRow icon="sparkles" tint="slate" label="Appearance" onClick={() => open("Appearance")} />
      </div>

      <h2 className="cprof-group-title">Support</h2>
      <div className="cprof-group">
        <ProfileRow icon="message" tint="slate" label="Creator support" onClick={() => open("Creator support")} />
        <ProfileRow icon="user" tint="slate" label="About Orbitly" onClick={() => open("About Orbitly")} />
      </div>

      <h2 className="cprof-group-title">Testing</h2>
      <div className="cprof-group">
        <ProfileRow
          icon="briefcase"
          tint="slate"
          label={demoBusy ? "Starting Brand demo…" : "Start Brand demo"}
          onClick={() => {
            if (demoBusy) return;
            setDemoBusy(true);
            void demoEnter("brand").catch(() => setDemoBusy(false));
          }}
        />
      </div>

      <div className="cprof-group">
        <button type="button" className="cprof-signout" onClick={() => setConfirmSignOut(true)}>
          Sign out
        </button>
      </div>
      <p className="cprof-foot">{state.user?.email}</p>

      {confirmSignOut && (
        <div
          className="cprof-sheet-layer"
          onPointerDown={(e) => e.target === e.currentTarget && setConfirmSignOut(false)}
        >
          <div className="cprof-sheet" role="alertdialog" aria-modal="true" aria-labelledby="cprof-signout-title">
            <div className="cprof-sheet-card">
              <p id="cprof-signout-title">Sign out of Orbitly? You can sign back in any time.</p>
              <button type="button" className="danger" onClick={resetSession} autoFocus>
                Sign out
              </button>
            </div>
            <button type="button" className="cprof-sheet-cancel" onClick={() => setConfirmSignOut(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function OpportunityCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    api
      .listCampaigns({})
      .then((data) => setCount(data.campaigns?.length || 0))
      .catch(() => {});
  }, []);
  if (!count) return null;
  return <i>{count}</i>;
}

export function CreatorBottomNav({
  active,
  onChange,
}: {
  active: CreatorTab;
  onChange: (tab: CreatorTab) => void;
}) {
  const tabs: [CreatorTab, IconName][] = [
    ["Home", "home"],
    ["Opportunities", "search"],
    ["Work", "briefcase"],
    ["Earnings", "wallet"],
    ["Inbox", "message"],
  ];
  const captions: Record<CreatorTab, string> = {
    Home: "Home",
    Opportunities: "Discover",
    Work: "Work",
    Earnings: "Earn",
    Inbox: "Inbox",
  };

  return (
    <nav className="bottom-nav creator-bottom-nav" aria-label="Creator navigation">
      <span className="nav-liquid-glow" aria-hidden />
      {tabs.map(([label, icon]) => (
        <button
          key={label}
          className={active === label ? "active" : ""}
          onClick={() => onChange(label)}
          type="button"
          aria-label={label}
          aria-current={active === label ? "page" : undefined}
        >
          <span className="nav-icon-wrap">
            <Icon name={icon} size={22} fill={active === label} />
            {label === "Opportunities" && <OpportunityCount />}
          </span>
          <small>{captions[label]}</small>
        </button>
      ))}
    </nav>
  );
}
