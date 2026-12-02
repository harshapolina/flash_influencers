import { useEffect, useState } from "react";
import { Icon } from "../../lib/icons";
import type { Campaign, CreatorTab, IconName, WorkItem } from "../../types";
import { api, type SocialAccount } from "../../lib/api";
import { StatusBar } from "../../components/ui/StatusBar";
import { SectionTitle } from "../../components/ui/SectionTitle";
import { istGreeting, toIstIsoDate } from "../../lib/istDate";
import { creators as portraitCreators } from "../../data";
import { useAppStore } from "../../store/AppStore";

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
  const { state, refreshSession } = useAppStore();
  const [campaigns, setCampaigns] = useState<
    Array<Campaign & { icon?: string; type?: string; pay?: string; match?: number }>
  >([]);
  const [work, setWork] = useState<WorkItem[]>([]);
  const [earnings, setEarnings] = useState<{ available: number; earnedThisMonth: number } | null>(
    null,
  );
  const [instantOn, setInstantOn] = useState(false);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [openDays, setOpenDays] = useState(0);
  const [busyDays, setBusyDays] = useState(0);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [todayBusy, setTodayBusy] = useState(false);
  const [instantError, setInstantError] = useState("");

  const refreshAvailability = async () => {
    try {
      const [{ creator }, calendar] = await Promise.all([
        api.myCreatorProfile(),
        api.myAvailabilityCalendar(),
      ]);
      setInstantOn(Boolean(creator.available && creator.availability?.sameDay));
      setGoogleConnected(
        Boolean(
          creator.availability?.googleCalendar?.connected || calendar.summary.googleConnected,
        ),
      );
      setOpenDays(calendar.summary.openDays);
      setBusyDays(calendar.summary.busyDays);
      const key = toIstIsoDate();
      const today = calendar.days.find((d) => d.date === key);
      setTodayBusy(Boolean(today && today.status !== "open" && today.status !== "closed"));
    } catch {
      /* keep last known */
    }
  };

  useEffect(() => {
    api.listCampaigns({}).then((data) => setCampaigns(data.campaigns || [])).catch(() => {});
    api.myWork().then((data) => setWork(data.items || [])).catch(() => {});
    api.earnings().then((data) => setEarnings(data)).catch(() => {});
    void refreshAvailability();
    refreshSession().catch(() => {});
  }, [refreshSession]);

  const toggleInstant = async () => {
    if (availabilityBusy) return;
    const next = !instantOn;
    setInstantOn(next);
    setAvailabilityBusy(true);
    setInstantError("");
    try {
      await api.updateMyAvailability({ available: next, sameDay: next });
      await refreshAvailability();
    } catch (error) {
      setInstantOn(!next);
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
    ((state.user?.profile?.fields || {}) as Record<string, string>)["Location Details:LOCATION"] ||
    "Mumbai, India";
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
            <div>
              <small>
                <Icon name="pin" size={12} /> CREATOR WORKSPACE
              </small>
              <strong>
                {userName} <span>· {location}</span> <Icon name="chevron" size={13} />
              </strong>
            </div>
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
          <button type="button" className="brand-online-status" onClick={() => void toggleInstant()} disabled={availabilityBusy}>
            <span>
              <i />
              <strong>{instantOn ? "Available for brand requests" : "Hidden from Available now"}</strong>
            </span>
            <small>
              {googleConnected ? `${openDays} open · ${busyDays} busy` : todayBusy ? "Busy today" : "Average response · 12 min"}
            </small>
          </button>
          {instantError ? <p>{instantError}</p> : null}
          <div className="brand-market-mode-actions">
            <button type="button" onClick={onEarnings}>
              <Icon name="wallet" size={14} />
              {available > 0 ? "Withdraw" : "Earnings"}
            </button>
            <button type="button" className="active" onClick={onEarnings}>
              <Icon name="trending" size={14} />
              Transactions
            </button>
          </div>
        </div>
      </section>

      <SectionTitle title="Opportunities for you" action="See all" onClick={onExplore} />
      <div className="brand-market-deals">
        {(matched.length ? matched : []).map((campaign, index) => (
          <button
            key={campaign.id}
            type="button"
            onClick={() => (onOpenCampaign ? onOpenCampaign(campaign.id) : onExplore())}
          >
            <img src={portraitCreators[index % portraitCreators.length].image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>{campaign.match ?? 96 - index * 3}% match</span>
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
            <small>{strength}% · Add one portfolio sample</small>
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
        {(activeItems.length
          ? activeItems
          : [
              {
                id: "empty-work",
                title: "No active collaboration",
                brand: "Orbitly",
                status: "Browse opportunities",
              },
            ]
        ).map((item, index) => (
          <button key={item.id} type="button" onClick={() => (item.id === "empty-work" ? onExplore() : onWork?.())}>
            <img src={portraitCreators[index % portraitCreators.length].image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>ACTIVE COLLABORATION</span>
            <strong>{item.title}</strong>
            <small>{item.brand}</small>
            <b>{"status" in item ? item.status : "Open"}</b>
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
            <small>{campaigns.length} opportunities · best fit {matched[0]?.match ?? 96}%</small>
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

function formatSocialCount(value?: number) {
  if (!value) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

function ConnectedAccounts({
  social,
  onManage,
}: {
  social: unknown;
  onManage?: () => void;
}) {
  const accounts = social && typeof social === "object" ? (Object.values(social) as SocialAccount[]) : [];
  if (!accounts.length) return null;
  return (
    <section className="brand-profile-section">
      <header className="brand-profile-section-head">
        <div>
          <small>CONNECTED</small>
          <strong>Social accounts</strong>
        </div>
        {onManage ? (
          <button type="button" className="brand-profile-section-action" onClick={onManage}>
            Manage
          </button>
        ) : null}
      </header>
      <div className="profile-menu brand-profile-menu profile-social-list">
        {accounts.map((account) => (
          <a key={account.platform} href={account.url} target="_blank" rel="noreferrer">
            <span>
              <Icon name={account.platform === "youtube" ? "youtube" : "instagram"} size={17} />
            </span>
            <div className="profile-social-copy">
              <strong>{account.name || account.handle || account.platform}</strong>
              <small>
                {account.platform === "youtube" ? "YouTube" : "Instagram"}
                {account.handle ? ` · ${account.handle}` : ""}
                {" · "}
                {formatSocialCount(account.followers)}{" "}
                {(account.followers || 0) === 1 ? "follower" : "followers"}
                {account.viewRate ? ` · ${account.viewRate}% views` : ""}
              </small>
            </div>
            <Icon name="chevron" size={15} />
          </a>
        ))}
      </div>
    </section>
  );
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

export function CreatorAppProfile({
  onNotifications,
  onOpenPage,
  onBack,
}: {
  onNotifications?: () => void;
  onBack?: () => void;
  onOpenPage?: (
    page:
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
      | "Creator support",
  ) => void;
}) {
  const { state, resetSession, refreshSession } = useAppStore();
  useEffect(() => {
    refreshSession().catch(() => {});
  }, [refreshSession]);
  const accounts = socialAccounts(state.user?.profile);
  const fields = (state.user?.profile?.fields || {}) as Record<string, string>;
  const name = fields["Personal Information:DISPLAY NAME"] || state.user?.name || "Creator";
  const handle =
    accounts[0]?.handle ||
    fields["Personal Information:CREATOR USERNAME"] ||
    state.user?.email ||
    "";
  const city = fields["Location Details:LOCATION"] || "Location not added";
  const avatar = accounts.find((account) => account.avatar)?.avatar || state.user?.avatarUrl || "";
  const followers = accounts.reduce((sum, account) => sum + (account.followers || 0), 0);
  const strength = profileStrength(state.user?.profile);
  const gap = nextProfileGap(state.user?.profile);

  return (
    <div className="screen profile-screen brand-profile-screen creator-app-profile">
      <StatusBar />
      <header className="profile-top brand-profile-hero">
        {onBack ? (
          <button
            className="round-button profile-back"
            type="button"
            aria-label="Back"
            onClick={onBack}
          >
            <Icon name="chevron" size={18} />
          </button>
        ) : null}
        <button
          className="round-button"
          type="button"
          aria-label="Notifications"
          onClick={onNotifications}
        >
          <Icon name="bell" size={18} />
        </button>
        <div className="profile-photo">
          {avatar ? <img src={avatar} alt={name} /> : <span>{name.slice(0, 1)}</span>}
        </div>
        <h1>{name}</h1>
        <p>
          {handle || "Creator account"}
          {city ? ` · ${city}` : ""}
        </p>
        <span className="verified-account">
          <Icon name="shield" size={13} />
          {state.user?.emailVerified ? "Creator verified" : "Complete verification"}
        </span>
        <button
          type="button"
          className="brand-profile-edit"
          onClick={() => onOpenPage?.("Public profile")}
        >
          Edit public profile
        </button>
      </header>

      <div className="profile-numbers brand-profile-stats">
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
          <span>Connected</span>
        </div>
      </div>

      <section className="brand-profile-section">
        <header className="brand-profile-section-head">
          <div>
            <small>WORKSPACE</small>
            <strong>Creator profile</strong>
          </div>
        </header>
        <div className="profile-menu brand-profile-menu">
          <button type="button" onClick={() => onOpenPage?.(gap)}>
            <span>
              <Icon name="trending" size={17} />
            </span>
            <strong>Profile completion</strong>
            <b>{strength}%</b>
            <Icon name="chevron" size={15} />
          </button>
          {(
            [
              ["Public profile", "user"],
              ["Portfolio", "camera"],
              ["Social accounts", "instagram"],
              ["Pricing & packages", "wallet"],
              ["Availability", "calendar"],
              ["Verification", "shield"],
            ] as const
          ).map(([label, icon]) => (
            <button key={label} type="button" onClick={() => onOpenPage?.(label)}>
              <span>
                <Icon name={icon as IconName} size={17} />
              </span>
              <strong>{label}</strong>
              {label === "Verification" && state.user?.emailVerified && <b>VERIFIED</b>}
              <Icon name="chevron" size={15} />
            </button>
          ))}
        </div>
      </section>

      <ConnectedAccounts
        social={state.user?.profile?.social}
        onManage={() => onOpenPage?.("Social accounts")}
      />

      <section className="brand-profile-section">
        <header className="brand-profile-section-head">
          <div>
            <small>ACCOUNT</small>
            <strong>Preferences</strong>
          </div>
        </header>
        <div className="profile-menu brand-profile-menu">
          {(
            [
              ["Settings & privacy", "filter"],
              ["Security & password", "shield"],
              ["Language & region", "pin"],
              ["Connected apps", "link"],
              ["Appearance", "sparkles"],
              ["About Orbitly", "user"],
              ["Creator support", "message"],
            ] as const
          ).map(([label, icon]) => (
            <button key={label} type="button" onClick={() => onOpenPage?.(label)}>
              <span>
                <Icon name={icon as IconName} size={17} />
              </span>
              <strong>{label}</strong>
              <Icon name="chevron" size={15} />
            </button>
          ))}
          <button type="button" className="brand-profile-signout" onClick={resetSession}>
            <span>
              <Icon name="close" size={17} />
            </span>
            <strong>Sign out</strong>
            <Icon name="chevron" size={15} />
          </button>
        </div>
      </section>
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
