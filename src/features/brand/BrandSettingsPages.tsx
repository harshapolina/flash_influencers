import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../../lib/icons";
import type { ThemePreference } from "../../lib/preferences";
import { useAppStore } from "../../store/AppStore";
import { useSocialAccounts, type SocialPlatform } from "../../lib/useSocialAccounts";
import type { IconName } from "../../types";

/** Profile → inner pages for the Brand workspace. Every page uses the same blocks:
 *  blue summary hero → grouped section cards → pinned action bar. */
export const BRAND_SETTINGS_PAGES = [
  "Business profile",
  "Payments & billing",
  "Team management",
  "Subscription",
  "Security & password",
  "Notifications",
  "Language & region",
  "Connected integrations",
  "Appearance",
  "Help & support",
  "About Orbitly",
] as const;

export type BrandSettingsPageId = (typeof BRAND_SETTINGS_PAGES)[number];

export function isBrandSettingsPage(title: string): title is BrandSettingsPageId {
  return (BRAND_SETTINGS_PAGES as readonly string[]).includes(title);
}

const PAGE_META: Record<
  BrandSettingsPageId,
  { icon: IconName; kicker: string; description: string; action?: string }
> = {
  "Business profile": {
    icon: "user",
    kicker: "WORKSPACE",
    description: "How your brand appears to creators across Orbitly.",
    action: "Save profile",
  },
  "Payments & billing": {
    icon: "wallet",
    kicker: "WORKSPACE",
    description: "Payment methods, billing details and invoices for creator payouts.",
    action: "Save billing details",
  },
  "Team management": {
    icon: "user",
    kicker: "WORKSPACE",
    description: "Invite teammates and decide what each person can manage.",
    action: "Send invite",
  },
  Subscription: {
    icon: "sparkles",
    kicker: "WORKSPACE",
    description: "Your current plan, what it includes and how much you’ve used.",
    action: "Compare plans",
  },
  "Security & password": {
    icon: "shield",
    kicker: "ACCOUNT",
    description: "Protect your workspace and control where you’re signed in.",
    action: "Update security",
  },
  Notifications: {
    icon: "bell",
    kicker: "ACCOUNT",
    description: "Choose which updates Orbitly sends you.",
    action: "Save preferences",
  },
  "Language & region": {
    icon: "pin",
    kicker: "ACCOUNT",
    description: "Language, region, currency and time zone for your workspace.",
    action: "Save preferences",
  },
  "Connected integrations": {
    icon: "link",
    kicker: "ACCOUNT",
    description: "Accounts and tools connected to your Orbitly workspace.",
  },
  Appearance: {
    icon: "sparkles",
    kicker: "ACCOUNT",
    description: "How Orbitly looks and moves on this device.",
  },
  "Help & support": {
    icon: "message",
    kicker: "ACCOUNT",
    description: "Find quick answers or send a message to the Orbitly team.",
    action: "Submit request",
  },
  "About Orbitly": {
    icon: "sparkles",
    kicker: "ACCOUNT",
    description: "Product information, policies and app details.",
  },
};

/* ── Shared building blocks ─────────────────────────────────────────── */

function Section({
  kicker,
  title,
  aside,
  children,
}: {
  kicker: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="bs-card">
      <header className="bs-card-head">
        <div>
          <small>{kicker}</small>
          <strong>{title}</strong>
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

type Tone = "success" | "info" | "neutral" | "danger";

function Pill({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return <b className={`bs-pill ${tone}`}>{children}</b>;
}

function Row({
  icon,
  mark,
  title,
  detail,
  trailing,
  onClick,
  danger,
}: {
  icon?: IconName;
  mark?: string;
  title: string;
  detail?: string;
  trailing?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  const body = (
    <>
      <span className={`bs-row-icon${mark ? " mark" : ""}`}>
        {mark ?? (icon && <Icon name={icon} size={16} />)}
      </span>
      <p>
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </p>
      {trailing ?? (onClick && <Icon name="chevron" size={14} />)}
    </>
  );
  const className = `bs-row${danger ? " danger" : ""}`;
  return onClick ? (
    <button type="button" className={className} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`bs-switch${on ? " on" : ""}`}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

function ToggleItem({
  icon,
  title,
  detail,
  on,
  onChange,
}: {
  icon: IconName;
  title: string;
  detail: string;
  on: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <Row icon={icon} title={title} detail={detail} trailing={<Switch on={on} onChange={onChange} label={title} />} />
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="bs-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/* ── Real social connections (Instagram / YouTube) ──────────────────── */

function formatCount(value?: number) {
  if (value === undefined || value === null) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

function syncedLabel(iso?: string) {
  if (!iso) return "";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "Synced just now";
  if (minutes < 60) return `Synced ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Synced ${hours}h ago`;
  return `Synced ${Math.round(hours / 24)}d ago`;
}

const SOCIAL_PLATFORMS: { id: SocialPlatform; name: string; icon: IconName; audience: string; content: string }[] = [
  { id: "instagram", name: "Instagram", icon: "instagram", audience: "Followers", content: "Posts" },
  { id: "youtube", name: "YouTube", icon: "youtube", audience: "Subscribers", content: "Videos" },
];

function BrandSocialAccounts({
  social,
  flash,
}: {
  social: ReturnType<typeof useSocialAccounts>;
  flash: (message: string) => void;
}) {
  const { accounts, loaded, busy, error, setError, connectInstagram, connectYouTube, sync, disconnect } = social;
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeHandle, setYoutubeHandle] = useState("");

  return (
    <Section kicker="SOCIAL" title="Brand social accounts">
      <div className="bs-rows">
        {SOCIAL_PLATFORMS.map((platform) => {
          const account = accounts[platform.id];
          const isBusy = busy === platform.id;
          return (
            <div key={platform.id} className="bs-social">
              <Row
                icon={platform.icon}
                title={account ? account.name || platform.name : platform.name}
                detail={
                  !loaded
                    ? "Checking…"
                    : account
                      ? `${platform.name} · ${account.handle}`
                      : platform.id === "instagram"
                        ? "Not connected · Log in with Instagram to import stats"
                        : "Not connected · Add your public channel"
                }
                trailing={
                  <button
                    type="button"
                    className={`bs-connect${account ? " on" : ""}`}
                    disabled={isBusy || !loaded}
                    onClick={async () => {
                      setError("");
                      if (account) {
                        if (await sync(platform.id)) flash(`${platform.name} stats updated`);
                        return;
                      }
                      if (platform.id === "instagram") return void connectInstagram();
                      setYoutubeOpen((open) => !open);
                    }}
                  >
                    {isBusy ? (
                      "Working…"
                    ) : account ? (
                      <>
                        <Icon name="check" size={11} /> Sync
                      </>
                    ) : (
                      "Connect"
                    )}
                  </button>
                }
              />

              {platform.id === "youtube" && !account && youtubeOpen && (
                <form
                  className="bs-social-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (youtubeHandle.trim().length < 2) return setError("Enter your YouTube handle");
                    if (await connectYouTube(youtubeHandle)) {
                      setYoutubeOpen(false);
                      setYoutubeHandle("");
                      flash("YouTube connected");
                    }
                  }}
                >
                  <Field label="YOUTUBE HANDLE" hint="The @name from your channel link, e.g. youtube.com/@yourbrand">
                    <input
                      value={youtubeHandle}
                      placeholder="yourbrand"
                      autoCapitalize="none"
                      autoCorrect="off"
                      onChange={(event) => setYoutubeHandle(event.target.value)}
                    />
                  </Field>
                  <button type="submit" className="bs-connect" disabled={isBusy}>
                    {isBusy ? "Checking the channel…" : "Verify and connect"}
                  </button>
                </form>
              )}

              {account && (
                <div className="bs-social-body">
                  <div className="bs-social-stats">
                    <div>
                      <strong>{formatCount(account.followers)}</strong>
                      <span>{platform.audience}</span>
                    </div>
                    <div>
                      <strong>{formatCount(account.posts)}</strong>
                      <span>{platform.content}</span>
                    </div>
                    <div>
                      <strong>{account.views ? formatCount(account.views) : "—"}</strong>
                      <span>Avg views</span>
                    </div>
                    <div>
                      <strong>{account.viewRate ? `${account.viewRate}%` : "—"}</strong>
                      <span>View rate</span>
                    </div>
                  </div>
                  {account.topPosts?.length > 0 && (
                    <ul className="bs-social-posts">
                      {account.topPosts.slice(0, 3).map((post) => (
                        <li key={post.url}>
                          <a href={post.url} target="_blank" rel="noreferrer">
                            {post.thumbnail ? <img src={post.thumbnail} alt="" loading="lazy" /> : <i />}
                            <span>{post.title || "Post"}</span>
                            {post.views ? <b>{formatCount(post.views)} views</b> : null}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  <footer>
                    <small>{syncedLabel(account.syncedAt || account.connectedAt)}</small>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        if (await disconnect(platform.id)) flash(`${platform.name} disconnected`);
                      }}
                    >
                      Disconnect
                    </button>
                  </footer>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="bs-social-error">{error}</p>}
    </Section>
  );
}

/* ── Page ───────────────────────────────────────────────────────────── */

export function BrandSettingsPage({ page }: { page: BrandSettingsPageId }) {
  const {
    state,
    setTheme,
    setReduceMotion,
    setNotificationPref,
    setLocalePrefs,
    setTwoStepVerification,
  } = useAppStore();
  const prefs = state.preferences;
  const meta = PAGE_META[page];
  const userName = state.user?.name || "Brand";
  const company =
    (typeof state.user?.profile.company === "string" && state.user.profile.company) || "The Loom";
  const initials =
    userName
      .split(" ")
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "OR";

  const [toast, setToast] = useState("");
  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 1800);
  };

  // Business profile
  const [businessName, setBusinessName] = useState(company);
  const [category, setCategory] = useState("Fashion & lifestyle");
  const [bio, setBio] = useState("Modern Indian colour, crafted for everyday life.");
  const [location, setLocation] = useState(
    () => state.location?.label || "Mumbai, India",
  );
  useEffect(() => {
    if (state.location?.label) setLocation(state.location.label);
  }, [state.location?.label]);
  const [website, setWebsite] = useState("theloom.in");
  const [contactEmail, setContactEmail] = useState(state.user?.email || "hello@theloom.in");

  // Billing
  const [billingEmail, setBillingEmail] = useState("finance@theloom.in");
  const [gstin, setGstin] = useState("27AABCT1234F1Z5");

  // Team
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("Campaign manager");

  // Security
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Integrations
  const [connected, setConnected] = useState<Record<string, boolean>>({
    "Google Calendar": false,
    Shopify: false,
  });
  const social = useSocialAccounts(page === "Connected integrations");
  const socialCount = Object.values(social.accounts).filter(Boolean).length;

  // Support
  const [supportTopic, setSupportTopic] = useState("Account question");
  const [supportDetails, setSupportDetails] = useState("");

  // About
  const [aboutDoc, setAboutDoc] = useState<"privacy" | "terms" | null>(null);

  const openMail = (topic: string, details = "") => {
    const subject = encodeURIComponent(`Orbitly help · ${topic}`);
    const body = encodeURIComponent(
      `Hi Orbitly team,\n\nI need help with: ${topic}\nAccount: ${state.user?.email || "guest"}\nRole: brand\n\nDetails:\n${details}\n`,
    );
    window.location.href = `mailto:support@orbitly.app?subject=${subject}&body=${body}`;
  };

  const runAction = () => {
    switch (page) {
      case "Team management":
        if (!inviteEmail.includes("@")) return flash("Enter a teammate’s email first");
        setInviteEmail("");
        return flash(`Invite sent as ${inviteRole}`);
      case "Security & password":
        if (newPassword || confirmPassword || currentPassword) {
          if (!currentPassword) return flash("Enter your current password");
          if (newPassword.length < 8) return flash("New password needs 8+ characters");
          if (newPassword !== confirmPassword) return flash("New passwords don’t match");
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          return flash("Password updated");
        }
        return flash("Security settings saved");
      case "Subscription":
        return flash("Plan comparison coming soon");
      case "Help & support":
        openMail(supportTopic, supportDetails);
        return flash("Opening email to Orbitly support");
      default:
        return flash("Changes saved");
    }
  };

  const heroStats: [string, string][] =
    page === "Team management"
      ? [
          ["3 of 5", "Seats used"],
          ["1", "Pending invite"],
        ]
      : page === "Subscription"
        ? [
            ["Growth", "Current plan"],
            ["12 Jul", "Renews"],
          ]
        : page === "Payments & billing"
          ? [
              ["₹46,000", "Paid this month"],
              ["₹28,000", "Due tomorrow"],
            ]
          : page === "Connected integrations"
            ? [
                [`${socialCount + Object.values(connected).filter(Boolean).length}`, "Connected"],
                [`${2 - socialCount + Object.values(connected).filter((v) => !v).length}`, "Available"],
              ]
            : [];

  return (
    <div className="bs-page">
      <header className="bs-hero">
        <span className="bs-hero-icon">
          {page === "Business profile" ? <b>{initials}</b> : <Icon name={meta.icon} size={20} />}
        </span>
        <small>{meta.kicker}</small>
        <h1>{page === "Business profile" ? businessName || page : page}</h1>
        <p>{meta.description}</p>
        {heroStats.length > 0 && (
          <div className="bs-hero-stats">
            {heroStats.map(([value, label]) => (
              <div key={label}>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
        {page === "Business profile" && (
          <span className="bs-hero-badge">
            <Icon name="shield" size={12} /> Business verified
          </span>
        )}
      </header>

      {page === "Business profile" && (
        <>
          <Section kicker="BRAND IDENTITY" title="About the business">
            <div className="bs-fields">
              <Field label="Business name">
                <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
              </Field>
              <Field label="Category">
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option>Fashion & lifestyle</option>
                  <option>Beauty & personal care</option>
                  <option>Food & beverage</option>
                  <option>Technology</option>
                  <option>Travel & hospitality</option>
                </select>
              </Field>
              <Field label="Bio" hint={`${bio.length}/160 characters`}>
                <textarea maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} />
              </Field>
            </div>
          </Section>
          <Section kicker="CONTACT" title="Location & links">
            <div className="bs-fields">
              <Field label="Location">
                <input value={location} onChange={(e) => setLocation(e.target.value)} />
              </Field>
              <Field label="Website">
                <input value={website} onChange={(e) => setWebsite(e.target.value)} />
              </Field>
              <Field label="Contact email">
                <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
              </Field>
            </div>
          </Section>
        </>
      )}

      {page === "Payments & billing" && (
        <>
          <Section kicker="PAYMENT METHODS" title="How you pay creators">
            <div className="bs-rows">
              <Row icon="wallet" title="Visa ···· 9024" detail="Primary business card · Exp 08/28" trailing={<Pill tone="success">Default</Pill>} />
              <Row icon="link" title="UPI · theloom@hdfc" detail="Backup for instant bookings" trailing={<Pill tone="neutral">Backup</Pill>} />
              <Row icon="plus" title="Add payment method" detail="Card, UPI or net banking" onClick={() => flash("Payment methods open on the next release")} />
            </div>
          </Section>
          <Section kicker="BILLING DETAILS" title="Invoices are issued to">
            <div className="bs-fields">
              <Field label="Billing email">
                <input type="email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} />
              </Field>
              <Field label="GSTIN" hint="Added to every invoice for input tax credit">
                <input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
              </Field>
            </div>
          </Section>
          <Section kicker="INVOICES" title="Recent payments">
            <div className="bs-rows">
              {[
                ["Summer Edit 2025 · Aarohi", "18 Jun · ₹18,000", "Paid", "success"],
                ["Monsoon Stories · Rhea", "12 Jun · ₹28,000", "Paid", "success"],
                ["Summer Edit 2025 · Kabir", "Due 03 Jul · ₹28,000", "Due", "info"],
              ].map(([title, detail, status, tone]) => (
                <Row
                  key={title}
                  icon="wallet"
                  title={title}
                  detail={detail}
                  trailing={<Pill tone={tone as Tone}>{status}</Pill>}
                />
              ))}
            </div>
          </Section>
        </>
      )}

      {page === "Team management" && (
        <>
          <Section kicker="MEMBERS" title="People in this workspace" aside={<Pill tone="neutral">3 / 5 seats</Pill>}>
            <div className="bs-rows">
              {[
                [initials, userName, state.user?.email || "Owner", "Owner", "info"],
                ["AS", "Anika Shah", "anika@theloom.in", "Campaigns", "neutral"],
                ["RP", "Rohan Patel", "rohan@theloom.in", "Finance", "neutral"],
                ["MJ", "Meera Joshi", "Invite sent 2 days ago", "Pending", "danger"],
              ].map(([mark, name, detail, roleName, tone]) => (
                <Row key={name} mark={mark} title={name} detail={detail} trailing={<Pill tone={tone as Tone}>{roleName}</Pill>} />
              ))}
            </div>
          </Section>
          <Section kicker="INVITE" title="Add a teammate">
            <div className="bs-fields">
              <Field label="Work email">
                <input
                  type="email"
                  placeholder="teammate@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </Field>
              <Field label="Role" hint="Campaign managers can book creators and approve content.">
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                  <option>Campaign manager</option>
                  <option>Finance</option>
                  <option>Viewer</option>
                </select>
              </Field>
            </div>
          </Section>
        </>
      )}

      {page === "Subscription" && (
        <>
          <Section kicker="CURRENT PLAN" title="Growth" aside={<Pill tone="info">Active</Pill>}>
            <div className="bs-plan">
              <strong>
                ₹4,999<small>/month</small>
              </strong>
              <p>Billed monthly to Visa ···· 9024. Renews on 12 Jul.</p>
            </div>
          </Section>
          <Section kicker="USAGE" title="This billing cycle">
            <div className="bs-usage">
              {[
                ["Active campaigns", 3, 12],
                ["Team seats", 3, 5],
                ["Instant bookings", 18, 40],
              ].map(([label, used, total]) => (
                <div key={label as string}>
                  <p>
                    <strong>{label}</strong>
                    <span>
                      {used} of {total}
                    </span>
                  </p>
                  <i>
                    <b style={{ width: `${Math.round(((used as number) / (total as number)) * 100)}%` }} />
                  </i>
                </div>
              ))}
            </div>
          </Section>
          <Section kicker="INCLUDED" title="What you get">
            <div className="bs-rows">
              {[
                ["search", "Unlimited creator discovery"],
                ["briefcase", "12 active campaigns"],
                ["trending", "Advanced performance reports"],
                ["user", "5 team seats"],
              ].map(([icon, label]) => (
                <Row key={label} icon={icon as IconName} title={label} trailing={<span className="bs-check"><Icon name="check" size={12} /></span>} />
              ))}
            </div>
          </Section>
        </>
      )}

      {page === "Security & password" && (
        <>
          <Section kicker="PASSWORD" title="Change password">
            <div className="bs-fields">
              <Field label="Current password">
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </Field>
              <Field label="New password" hint="At least 8 characters">
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="New password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </Field>
              <Field label="Confirm new password">
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder="Repeat new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </Field>
            </div>
          </Section>
          <Section kicker="PROTECTION" title="Sign-in security">
            <div className="bs-rows">
              <ToggleItem
                icon="shield"
                title="Two-step verification"
                detail="Ask for a mobile code when signing in"
                on={prefs.twoStepVerification}
                onChange={setTwoStepVerification}
              />
            </div>
          </Section>
          <Section kicker="SESSIONS" title="Where you’re signed in">
            <div className="bs-rows">
              <Row icon="user" title="This device" detail={`${state.user?.email || "Signed in"} · Active now`} trailing={<Pill tone="success">Current</Pill>} />
              <Row icon="close" title="Sign out other sessions" detail="Ends every session except this one" danger onClick={() => flash("Other sessions signed out")} />
            </div>
          </Section>
        </>
      )}

      {page === "Notifications" && (
        <>
          <Section kicker="CAMPAIGNS" title="Activity updates">
            <div className="bs-rows">
              <ToggleItem
                icon="briefcase"
                title="Campaign updates"
                detail="Applications, submissions and approvals"
                on={prefs.notifications.campaignUpdates}
                onChange={(next) => setNotificationPref("campaignUpdates", next)}
              />
              <ToggleItem
                icon="message"
                title="New messages"
                detail="Replies and offers from creators"
                on={prefs.notifications.newMessages}
                onChange={(next) => setNotificationPref("newMessages", next)}
              />
              <ToggleItem
                icon="wallet"
                title="Payment activity"
                detail="Due dates, receipts and refunds"
                on={prefs.notifications.paymentActivity}
                onChange={(next) => setNotificationPref("paymentActivity", next)}
              />
            </div>
          </Section>
          <Section kicker="GROWTH" title="Insights">
            <div className="bs-rows">
              <ToggleItem
                icon="trending"
                title="Marketing insights"
                detail="Weekly performance summaries"
                on={prefs.notifications.marketingInsights}
                onChange={(next) => setNotificationPref("marketingInsights", next)}
              />
              <ToggleItem
                icon="search"
                title="Creator recommendations"
                detail="New creators that match your brief"
                on={prefs.notifications.profileDiscovery}
                onChange={(next) => setNotificationPref("profileDiscovery", next)}
              />
            </div>
          </Section>
        </>
      )}

      {page === "Language & region" && (
        <>
          <Section kicker="LANGUAGE" title="App language">
            <div className="bs-fields">
              <Field label="Language">
                <select value={prefs.locale.language} onChange={(e) => setLocalePrefs({ language: e.target.value })}>
                  <option>English</option>
                  <option>Hindi</option>
                  <option>Marathi</option>
                  <option>Tamil</option>
                  <option>Telugu</option>
                </select>
              </Field>
            </div>
          </Section>
          <Section kicker="REGION" title="Region, currency & time">
            <div className="bs-fields">
              <Field label="Region">
                <select value={prefs.locale.region} onChange={(e) => setLocalePrefs({ region: e.target.value })}>
                  <option>India</option>
                  <option>Singapore</option>
                  <option>United Arab Emirates</option>
                </select>
              </Field>
              <Field label="Currency" hint="Used for budgets, rates and invoices">
                <select value={prefs.locale.currency} onChange={(e) => setLocalePrefs({ currency: e.target.value })}>
                  <option value="INR">INR · Indian Rupee</option>
                  <option value="USD">USD · US Dollar</option>
                </select>
              </Field>
              <Field label="Time zone">
                <select value={prefs.locale.timeZone} onChange={(e) => setLocalePrefs({ timeZone: e.target.value })}>
                  <option value="IST">IST · Kolkata</option>
                  <option value="GST">GST · Dubai</option>
                </select>
              </Field>
            </div>
          </Section>
        </>
      )}

      {page === "Connected integrations" && (
        <>
          <BrandSocialAccounts social={social} flash={flash} />
          {(
            [
              ["TOOLS", "Workspace tools", [
                ["calendar", "Google Calendar", "Sync campaign deadlines"],
                ["link", "Shopify", "Track creator conversions"],
              ]],
            ] as const
          ).map(([kicker, title, items]) => (
            <Section key={kicker} kicker={kicker} title={title}>
              <div className="bs-rows">
                {items.map(([icon, name, detail]) => {
                  const isOn = connected[name];
                  return (
                    <Row
                      key={name}
                      icon={icon}
                      title={name}
                      detail={isOn ? detail : `Not connected · ${detail}`}
                      trailing={
                        <button
                          type="button"
                          className={`bs-connect${isOn ? " on" : ""}`}
                          onClick={() => {
                            setConnected((current) => ({ ...current, [name]: !isOn }));
                            flash(isOn ? `${name} disconnected` : `${name} connected`);
                          }}
                        >
                          {isOn ? (
                            <>
                              <Icon name="check" size={11} /> Connected
                            </>
                          ) : (
                            "Connect"
                          )}
                        </button>
                      }
                    />
                  );
                })}
              </div>
            </Section>
          ))}
        </>
      )}

      {page === "Appearance" && (
        <>
          <Section kicker="THEME" title="Choose a look">
            <div className="bs-theme-grid">
              {(["Light", "System", "Dark"] as ThemePreference[]).map((theme) => (
                <button
                  key={theme}
                  type="button"
                  className={prefs.theme === theme ? "active" : ""}
                  onClick={() => {
                    setTheme(theme);
                    flash(`${theme} theme applied`);
                  }}
                >
                  <i className={`bs-theme-preview ${theme.toLowerCase()}`}>
                    <b />
                    <span />
                  </i>
                  <strong>{theme}</strong>
                  <small>{theme === "System" ? "Match device" : `${theme} interface`}</small>
                </button>
              ))}
            </div>
          </Section>
          <Section kicker="MOTION" title="Animation">
            <div className="bs-rows">
              <ToggleItem
                icon="sparkles"
                title="Reduce motion"
                detail="Minimise non-essential animation"
                on={prefs.reduceMotion}
                onChange={setReduceMotion}
              />
            </div>
          </Section>
        </>
      )}

      {page === "Help & support" && (
        <>
          <Section kicker="QUICK HELP" title="Common topics">
            <div className="bs-rows">
              {[
                ["wallet", "Payments & refunds", "Creator payouts, invoices and GST"],
                ["briefcase", "Running a campaign", "Briefs, approvals and deadlines"],
                ["shield", "Safety & reporting", "Report a creator or a message"],
              ].map(([icon, title, detail]) => (
                <Row key={title} icon={icon as IconName} title={title} detail={detail} onClick={() => openMail(title)} />
              ))}
            </div>
          </Section>
          <Section kicker="CONTACT" title="Message the Orbitly team">
            <div className="bs-fields">
              <Field label="Topic">
                <select value={supportTopic} onChange={(e) => setSupportTopic(e.target.value)}>
                  <option>Account question</option>
                  <option>Payment support</option>
                  <option>Campaign help</option>
                  <option>Report a safety issue</option>
                </select>
              </Field>
              <Field label="Details" hint="We usually reply within 4 working hours.">
                <textarea
                  placeholder="Tell us what happened…"
                  value={supportDetails}
                  onChange={(e) => setSupportDetails(e.target.value)}
                />
              </Field>
            </div>
          </Section>
        </>
      )}

      {page === "About Orbitly" && (
        <>
          <Section kicker="ORBITLY FOR INDIA" title="Creators and brands, in better orbit.">
            <p className="bs-copy">
              Orbitly helps trusted creators and ambitious brands discover each other, collaborate and grow
              with clarity.
            </p>
            <div className="bs-rows">
              <Row icon="sparkles" title="Version" trailing={<Pill tone="neutral">1.0.0</Pill>} />
            </div>
          </Section>
          <Section kicker="LEGAL" title="Policies">
            <div className="bs-rows">
              {(
                [
                  ["privacy", "Privacy policy", "How we store and use your data"],
                  ["terms", "Terms of service", "Rules for using Orbitly"],
                ] as const
              ).map(([id, title, detail]) => (
                <div key={id}>
                  <Row
                    icon="shield"
                    title={title}
                    detail={detail}
                    onClick={() => setAboutDoc(aboutDoc === id ? null : id)}
                  />
                  {aboutDoc === id && (
                    <p className="bs-copy bs-doc">
                      {id === "privacy"
                        ? "Orbitly stores account, campaign and messaging data to run collaborations. We do not sell personal data. You can request export or deletion by contacting support@orbitly.app."
                        : "By using Orbitly you agree to use the platform for legitimate creator–brand collaborations, respect payment and content terms, and follow local advertising disclosure rules."}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Section>
          <Section kicker="CONTACT" title="Get in touch">
            <div className="bs-rows">
              <Row icon="message" title="Contact support" detail="support@orbitly.app" onClick={() => openMail("About Orbitly")} />
            </div>
          </Section>
        </>
      )}

      <p className="bs-note">
        <Icon name="shield" size={12} />
        Your workspace information is stored securely.
      </p>

      {meta.action && (
        <div className="bs-actionbar">
          <button type="button" onClick={runAction}>
            {meta.action}
          </button>
        </div>
      )}

      {toast && <div className="bs-toast">{toast}</div>}
    </div>
  );
}
