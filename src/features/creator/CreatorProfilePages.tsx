import { useEffect, useState } from "react";
import { api, type SocialAccount } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { CREATOR_DARK_READY, type ThemePreference } from "../../lib/preferences";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";
import type { Creator } from "../../types";
import { CreatorAvailabilityStudio } from "./CreatorAvailabilityStudio";
import { SocialConnect } from "../onboarding/SocialConnect";
import "../bookings/bookings.css";
import "./creatorPreview.css";

export type CreatorProfilePageId =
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
  | "Creator support"
  | "Analytics";

function socialAccounts(profile?: Record<string, unknown>) {
  const social = profile?.social;
  if (!social || typeof social !== "object") return [];
  return Object.values(social as Record<string, SocialAccount>);
}

function formatCount(value?: number) {
  if (!value) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

export function CreatorProfilePage({
  page,
  onBack,
  onOpenEarnings,
  onOpenWork,
  onOpenPage,
}: {
  page: CreatorProfilePageId;
  onBack: () => void;
  onOpenEarnings?: () => void;
  onOpenWork?: () => void;
  onOpenPage?: (page: CreatorProfilePageId) => void;
}) {
  const { state, setUser, resetSession, setTheme, setReduceMotion, setLocalePrefs, setTwoStepVerification } =
    useAppStore();
  const fields = (state.user?.profile?.fields || {}) as Record<string, string>;
  const answers = (state.user?.profile?.answers || {}) as Record<string, string[]>;
  const supportEmail = "support@orbitly.app";
  const prefs = state.preferences;
  const openSupport = (topic: string) => {
    const subject = encodeURIComponent(`Orbitly creator help · ${topic}`);
    const body = encodeURIComponent(
      `Hi Orbitly team,\n\nI need help with: ${topic}\nCreator: ${state.user?.name || ""}\nEmail: ${state.user?.email || ""}\n\nDetails:\n`,
    );
    window.location.href = `mailto:${supportEmail}?subject=${subject}&body=${body}`;
  };
  const [aboutDoc, setAboutDoc] = useState<"privacy" | "terms" | null>(null);
  const [creatorProfile, setCreatorProfile] = useState<Creator | null>(null);
  const [appsBusy, setAppsBusy] = useState(false);
  const accounts = socialAccounts(state.user?.profile);
  const [publicCard, setPublicCard] = useState<Creator | null>(null);
  useEffect(() => {
    if (page !== "Public profile") return;
    api.myCreatorProfile().then((r) => setPublicCard(r.creator)).catch(() => {});
  }, [page]);
  useEffect(() => {
    if (page !== "Connected apps") return;
    api
      .myCreatorProfile()
      .then((data) => setCreatorProfile(data.creator))
      .catch(() => {});
  }, [page]);
  const name =
    fields["Personal Information:DISPLAY NAME"] || state.user?.name || "Creator";
  const handle =
    accounts[0]?.handle ||
    fields["Personal Information:CREATOR USERNAME"] ||
    publicCard?.handle ||
    state.user?.email ||
    "";
  const city = fields["Location Details:LOCATION"] || "Location not added";
  // An uploaded photo wins over the social-network picture (same rule as the server).
  const uploadedAvatar = state.user?.avatarUrl?.startsWith("/api/creators/avatar/") ? state.user.avatarUrl : "";
  const avatar =
    uploadedAvatar || accounts.find((account) => account.avatar)?.avatar || state.user?.avatarUrl || "";
  const price = fields["Pricing Preferences:AMOUNT"];
  const portfolio = fields["Content Portfolio:LINK"];
  const tags = Array.from(
    new Set([...(answers["Creator Category"] || []), ...(answers["Content Categories"] || [])]),
  ).slice(0, 4);

  return (
    <div className="screen creator-overlay-screen creator-profile-page">
      <StatusBar />
      <header className="creator-overlay-head">
        <button className="round-button" type="button" onClick={onBack} aria-label="Back">
          <Icon name="back" size={18} />
        </button>
        <div>
          <small>PROFILE</small>
          <h1>{page}</h1>
        </div>
        <span className="earnings-ledger-spacer" />
      </header>

      {page === "Public profile" && (
        <section className="pp-card" aria-label="Your public profile">
          <div className="pp-banner">
            {publicCard?.coverImages?.[0] ? (
              <img src={publicCard.coverImages[0]} alt="" />
            ) : (
              <span className="pp-banner-empty">Add a cover photo from Profile</span>
            )}
          </div>
          <div className="pp-avatar">
            {avatar ? <img src={avatar} alt={name} /> : <Icon name="user" size={28} />}
            {state.user?.emailVerified && (
              <span aria-label="Verified">
                <Icon name="check" size={10} />
              </span>
            )}
          </div>
          <div className="pp-body">
            <h2>{name}</h2>
            <p>{[handle, city].filter(Boolean).join(" · ")}</p>
            <div className="pp-tags">
              {(tags.length ? tags : ["Creator"]).map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
            <div className="pp-stats">
              <div>
                <strong>{formatCount(accounts.reduce((sum, a) => sum + (a.followers || 0), 0))}</strong>
                <span>Followers</span>
              </div>
              <div>
                <strong>{accounts.length}</strong>
                <span>Connected</span>
              </div>
              <div>
                <strong>{price ? `₹${Number(price).toLocaleString("en-IN")}` : "—"}</strong>
                <span>Starting at</span>
              </div>
            </div>
            <p className="pp-note">This is how brands see you when they open your profile from a brief.</p>
          </div>
        </section>
      )}
      {page === "Public profile" && publicCard && (
        <EditProfileCard
          initial={{
            name: fields["Personal Information:DISPLAY NAME"] || state.user?.name || "",
            handle: fields["Personal Information:CREATOR USERNAME"] || publicCard?.handle || "",
            city: fields["Location Details:LOCATION"] || "",
            portfolio: fields["Content Portfolio:LINK"] || "",
          }}
          onSaved={(user, creator) => {
            setUser(user);
            setPublicCard(creator);
          }}
        />
      )}
      {page === "Public profile" && <MatchDetailsCard />}

      {page === "Portfolio" && (
        <section className="creator-page-card">
          <h2>Featured work</h2>
          <p>Links and samples brands can review before booking you.</p>
          {portfolio ? (
            <a className="portfolio-link" href={portfolio} target="_blank" rel="noreferrer">
              <Icon name="link" size={16} />
              <strong>{portfolio}</strong>
              <Icon name="chevron" size={14} />
            </a>
          ) : (
            <div className="empty-inline">
              <h3>No portfolio yet</h3>
              <p>Add a Drive, Behance or website link so brands can see your work.</p>
            </div>
          )}
          <EditProfileCard
            only="portfolio"
            initial={{ portfolio: portfolio || "" }}
            onSaved={(user) => setUser(user)}
          />
        </section>
      )}

      {page === "Social accounts" && (
        <section className="creator-page-card creator-social-connect">
          <h2>Connected channels</h2>
          <p className="page-note">Connect Instagram or YouTube so brands see your real followers and views.</p>
          <SocialConnect onUser={(user) => setUser(user)} />
        </section>
      )}

      {page === "Pricing & packages" && <PricingStudio />}

      {page === "Availability" && <CreatorAvailabilityStudio />}

      {page === "Verification" && (
        <section className="creator-page-card">
          <h2>Trust & safety</h2>
          <div className="verify-rows">
            <div>
              <Icon name="shield" size={16} />
              <div>
                <strong>Email</strong>
                <small>{state.user?.email}</small>
              </div>
              <b>{state.user?.emailVerified ? "Verified" : "Pending"}</b>
            </div>
            <div>
              <Icon name="instagram" size={16} />
              <div>
                <strong>Social ownership</strong>
                <small>{accounts.length ? `${accounts.length} connected` : "Not connected"}</small>
              </div>
              {accounts.length ? (
                <b>Linked</b>
              ) : (
                <button type="button" className="verify-open" onClick={() => onOpenPage?.("Social accounts")}>
                  Connect
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {page === "Settings & privacy" && (
        <section className="creator-page-card">
          <h2>Account</h2>
          <div className="settings-rows">
            <div>
              <span>Signed in as</span>
              <strong>{state.user?.email}</strong>
            </div>
            <div>
              <span>Role</span>
              <strong>Creator</strong>
            </div>
            <div>
              <span>Auth</span>
              <strong>{state.user?.authProvider || "password"}</strong>
            </div>
          </div>
          <button className="flow-primary" type="button" onClick={resetSession}>
            Sign out <Icon name="arrow" size={15} />
          </button>
        </section>
      )}

      {page === "Creator support" && (
        <section className="creator-page-card">
          <h2>Need help?</h2>
          <p className="page-note">
            Write to the address on your account email and include your creator handle. Typical reply
            window is one business day.
          </p>
          <div className="support-actions">
            <button type="button" onClick={() => openSupport("Campaign issues")}>
              <Icon name="message" size={16} />
              Campaign issues
            </button>
            <button
              type="button"
              onClick={() => {
                if (onOpenEarnings) onOpenEarnings();
                else openSupport("Payout help");
              }}
            >
              <Icon name="wallet" size={16} />
              Payout help
            </button>
            <button type="button" onClick={() => openSupport("Safety report")}>
              <Icon name="shield" size={16} />
              Safety report
            </button>
            <button type="button" onClick={() => onOpenWork?.()}>
              <Icon name="briefcase" size={16} />
              Open my work
            </button>
          </div>
        </section>
      )}

      {page === "Analytics" && (
        <section className="creator-page-card">
          <h2>This month</h2>
          <div className="creator-performance-card stacked">
            {accounts.length === 0 && <p>Connect Instagram or YouTube to see analytics.</p>}
            {accounts.map((account) => (
              <div key={account.platform}>
                <span>{account.platform.toUpperCase()}</span>
                <strong>{formatCount(account.followers)} followers</strong>
                <small>
                  {account.views ? `${formatCount(account.views)} avg views` : "No view count yet"}
                  {"viewRate" in account && account.viewRate
                    ? ` · ${account.viewRate}% view rate`
                    : ""}
                </small>
              </div>
            ))}
          </div>
        </section>
      )}

      {page === "Security & password" && (
        <section className="creator-page-card">
          <h2>Sign-in security</h2>
          <div className="settings-rows">
            <div>
              <span>Email</span>
              <strong>{state.user?.email || "—"}</strong>
            </div>
            <div>
              <span>Password</span>
              <strong>{state.user?.authProvider === "password" ? "Set" : "Managed by provider"}</strong>
            </div>
            <div>
              <span>Email verified</span>
              <strong>{state.user?.emailVerified ? "Yes" : "Pending"}</strong>
            </div>
          </div>
          <button
            type="button"
            className={`creator-motion-toggle ${prefs.twoStepVerification ? "on" : ""}`}
            onClick={() => setTwoStepVerification(!prefs.twoStepVerification)}
          >
            <div>
              <strong>Two-step verification</strong>
              <small>Require a mobile code when signing in</small>
            </div>
            <i>
              <b />
            </i>
          </button>
          <div className="support-actions">
            <button type="button" onClick={() => openSupport("Password reset")}>
              <Icon name="shield" size={16} />
              Request password reset
            </button>
          </div>
        </section>
      )}

      {page === "Language & region" && (
        <section className="creator-page-card">
          <h2>Locale</h2>
          <div className="flow-form-card locale-form-card">
            <label>
              Language
              <select
                value={prefs.locale.language}
                onChange={(e) => setLocalePrefs({ language: e.target.value })}
              >
                <option>English</option>
                <option>Hindi</option>
                <option>Marathi</option>
                <option>Tamil</option>
                <option>Telugu</option>
              </select>
            </label>
            <label>
              Region
              <select
                value={prefs.locale.region}
                onChange={(e) => setLocalePrefs({ region: e.target.value })}
              >
                <option>India</option>
                <option>Singapore</option>
                <option>United Arab Emirates</option>
              </select>
            </label>
            <label>
              Currency
              <select
                value={prefs.locale.currency}
                onChange={(e) => setLocalePrefs({ currency: e.target.value })}
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </label>
          </div>
          <p className="page-note">
            Location on your public profile: {city}. Locale choices are saved on this device.
          </p>
        </section>
      )}

      {page === "Connected apps" && (
        <section className="creator-page-card">
          <h2>Integrations</h2>
          <div className="creator-profile-menu flat profile-social-list">
            {accounts.map((account) => (
              <a key={account.platform} href={account.url} target="_blank" rel="noreferrer">
                <span>
                  <Icon
                    name={account.platform === "youtube" ? "youtube" : "instagram"}
                    size={17}
                  />
                </span>
                <div className="profile-social-copy">
                  <strong>{account.name || account.handle || account.platform}</strong>
                  <small>
                    {account.platform === "youtube" ? "YouTube" : "Instagram"} connected
                  </small>
                </div>
                <Icon name="chevron" size={15} />
              </a>
            ))}
            <button
              type="button"
              disabled={appsBusy}
              onClick={async () => {
                setAppsBusy(true);
                try {
                  const connected = creatorProfile?.availability?.googleCalendar?.connected;
                  const { creator } = await api.updateMyAvailability({
                    googleCalendarAction: connected ? "disconnect" : "connect",
                  });
                  setCreatorProfile(creator);
                } finally {
                  setAppsBusy(false);
                }
              }}
            >
              <span>
                <Icon name="calendar" size={17} />
              </span>
              <div className="profile-social-copy">
                <strong>Google Calendar</strong>
                <small>
                  {creatorProfile?.availability?.googleCalendar?.connected
                    ? `${creatorProfile.availability.googleCalendar.email || "Connected"} · tap to disconnect`
                    : "Connect to block busy days automatically"}
                </small>
              </div>
              <b>{creatorProfile?.availability?.googleCalendar?.connected ? "ON" : "ADD"}</b>
            </button>
            {!accounts.length && (
              <div className="empty-inline">
                <h3>Social apps</h3>
                <p>Connect Instagram or YouTube from Social accounts. Calendar sync lives here too.</p>
                <button type="button" className="verify-open" onClick={() => onOpenPage?.("Social accounts")}>
                  Open Social accounts
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {page === "Appearance" && (
        <section className="creator-page-card">
          <h2>Display</h2>
          <div className="appearance-options creator-appearance-options">
            {(["Light", "Dark"] as ThemePreference[]).map((theme) => {
              const soon = theme === "Dark" && !CREATOR_DARK_READY;
              const active = soon ? false : CREATOR_DARK_READY ? prefs.theme === theme : theme === "Light";
              return (
                <button
                  key={theme}
                  type="button"
                  className={`${active ? "active" : ""}${soon ? " soon" : ""}`}
                  disabled={soon}
                  aria-disabled={soon}
                  onClick={() => setTheme(theme)}
                >
                  <strong>{theme}</strong>
                  <small>{theme === "Light" ? "Orbitly default" : soon ? "Coming soon" : "Dim for night"}</small>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`creator-motion-toggle ${prefs.reduceMotion ? "on" : ""}`}
            onClick={() => setReduceMotion(!prefs.reduceMotion)}
          >
            <div>
              <strong>Reduce motion</strong>
              <small>Minimize non-essential animation</small>
            </div>
            <i>
              <b />
            </i>
          </button>
          <p className="page-note">{CREATOR_DARK_READY ? "Theme applies across Orbitly on this device and is saved locally." : "Dark mode for creators is on its way. Reduce motion is saved on this device."}</p>
        </section>
      )}

      {page === "About Orbitly" && (
        <section className="creator-page-card about-orbitly-card">
          <h2>Orbitly for creators</h2>
          <p className="page-note">
            Discover brand briefs, manage bookings, chat with partners, and track payouts in one place.
          </p>
          <div className="settings-rows">
            <div>
              <span>Product</span>
              <strong>Orbitly Creator</strong>
            </div>
            <div>
              <span>Version</span>
              <strong>1.0.0</strong>
            </div>
            <div>
              <span>Support</span>
              <strong>{supportEmail}</strong>
            </div>
          </div>
          <div className="support-actions">
            <button
              type="button"
              onClick={() => setAboutDoc(aboutDoc === "privacy" ? null : "privacy")}
            >
              <Icon name="shield" size={16} />
              Privacy policy
            </button>
            <button
              type="button"
              onClick={() => setAboutDoc(aboutDoc === "terms" ? null : "terms")}
            >
              <Icon name="link" size={16} />
              Terms of service
            </button>
            <button type="button" onClick={() => openSupport("About Orbitly")}>
              <Icon name="message" size={16} />
              Contact support
            </button>
          </div>
          {aboutDoc && (
            <article className="about-policy-panel creator-about-policy">
              <h3>{aboutDoc === "privacy" ? "Privacy policy" : "Terms of service"}</h3>
              <p>
                {aboutDoc === "privacy"
                  ? "Orbitly stores account, campaign, and messaging data to run collaborations. We do not sell personal data. Request export or deletion via support@orbitly.app."
                  : "By using Orbitly you agree to use the platform for legitimate creator–brand collaborations, respect payment and content terms, and follow local advertising disclosure rules."}
              </p>
            </article>
          )}
        </section>
      )}
    </div>
  );
}

/** The lowest price the creator accepts. Brands can't offer less than this. */
function MinimumPriceCard({ creator, onSaved }: { creator: Creator; onSaved: (c: Creator) => void }) {
  const [value, setValue] = useState(creator.minPrice ? String(creator.minPrice) : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  // The reel price can pull the minimum down; show what the server keeps.
  useEffect(() => setValue(creator.minPrice ? String(creator.minPrice) : ""), [creator.minPrice]);
  const list = creator.priceValue;
  const defaultMin = Math.ceil(list * 0.5);
  const typed = Number(value.replace(/\D/g, "")) || 0;
  const invalid = value !== "" && (typed < 100 || typed > list);
  const changed = (creator.minPrice ?? 0) !== typed;
  const presets = [0.25, 0.4, 0.6].map((r) => Math.round((list * r) / 100) * 100);
  const save = async (next: number | null) => {
    setBusy(true);
    setMessage(null);
    try {
      const { creator: c } = await api.updateMyPricing({ minPrice: next });
      onSaved(c);
      setValue(c.minPrice ? String(c.minPrice) : "");
      setMessage({ tone: "ok", text: next ? `Saved. Brands can offer from ₹${next.toLocaleString("en-IN")}.` : "Reset to half your listed price." });
    } catch (err) {
      setMessage({ tone: "bad", text: err instanceof Error ? err.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="creator-page-card min-price-card">
      <div className="min-price-head">
        <div>
          <h2>Minimum price</h2>
          <small>The lowest offer a brand can send you for a reel.</small>
        </div>
        <span className="min-price-list">
          Listed <b>₹{list.toLocaleString("en-IN")}</b>
        </span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!invalid && changed && !busy) void save(typed || null);
        }}
      >
        <label className="min-price-input">
          <span aria-hidden>₹</span>
          <input
            inputMode="numeric"
            aria-label="Minimum price"
            placeholder={defaultMin.toLocaleString("en-IN")}
            value={typed ? typed.toLocaleString("en-IN") : ""}
            onChange={(e) => {
              setMessage(null);
              setValue(e.target.value.replace(/\D/g, "").slice(0, 8));
            }}
          />
        </label>
        <div className="min-price-chips">
          {presets.map((v) => (
            <button key={v} type="button" className={typed === v ? "on" : ""} onClick={() => setValue(String(v))}>
              ₹{v.toLocaleString("en-IN")}
            </button>
          ))}
        </div>
        <p className={`min-price-note${invalid || message?.tone === "bad" ? " bad" : message?.tone === "ok" ? " ok" : ""}`}>
          {invalid
            ? `Choose between ₹100 and your listed ₹${list.toLocaleString("en-IN")}.`
            : message?.text ??
              (creator.minPrice
                ? "Bundles scale with your price. You can still accept anything in chat."
                : `Not set: brands can offer from ₹${defaultMin.toLocaleString("en-IN")} (half your listed price).`)}
        </p>
        <div className="min-price-actions">
          {creator.minPrice ? (
            <button type="button" className="min-price-reset" disabled={busy} onClick={() => void save(null)}>
              Reset
            </button>
          ) : null}
          <button type="submit" className="min-price-save" disabled={busy || invalid || !changed || !typed}>
            {busy ? "Saving…" : "Save minimum"}
          </button>
        </div>
      </form>
    </section>
  );
}

/** Pricing & packages: the creator's package prices and their minimum, all editable here. */
function PricingStudio() {
  const [creator, setCreator] = useState<Creator | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api
      .myCreatorProfile()
      .then(({ creator: c }) => setCreator(c))
      .catch(() => setFailed(true));
  }, []);
  if (failed) return <p className="page-note">Couldn't load your pricing. Go back and try again.</p>;
  if (!creator) return <p className="page-note">Loading your prices…</p>;
  return (
    <>
      <PackagePricesCard creator={creator} onSaved={setCreator} />
      <MinimumPriceCard creator={creator} onSaved={setCreator} />
    </>
  );
}

type PackageKey = "priceValue" | "storyPrice" | "ugcPrice";
const PACKAGES: { key: PackageKey; label: string; hint: string; ratio: number }[] = [
  { key: "priceValue", label: "Reel", hint: "Your booking price", ratio: 1 },
  { key: "storyPrice", label: "Story set", hint: "3 stories", ratio: 0.45 },
  { key: "ugcPrice", label: "UGC video", hint: "For their channels", ratio: 1.2 },
];

function PackagePricesCard({ creator, onSaved }: { creator: Creator; onSaved: (c: Creator) => void }) {
  const initial = (c: Creator) =>
    Object.fromEntries(PACKAGES.map((p) => [p.key, c[p.key] ? String(c[p.key]) : ""])) as Record<PackageKey, string>;
  const [values, setValues] = useState(() => initial(creator));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const num = (key: PackageKey) => Number(values[key].replace(/\D/g, "")) || 0;
  const reel = num("priceValue");
  const reelBad = reel < 500;
  const otherBad = (["storyPrice", "ugcPrice"] as const).some((k) => values[k] !== "" && num(k) < 100);
  const changed = PACKAGES.some((p) => num(p.key) !== (creator[p.key] ?? 0));
  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { creator: c } = await api.updateMyPricing({
        priceValue: reel,
        storyPrice: num("storyPrice") || null,
        ugcPrice: num("ugcPrice") || null,
      });
      onSaved(c);
      setValues(initial(c));
      setMessage({ tone: "ok", text: "Prices saved. Brands see the new reel price right away." });
    } catch (err) {
      setMessage({ tone: "bad", text: err instanceof Error ? err.message : "Couldn't save your prices" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="creator-page-card price-card">
      <h2>Your prices</h2>
      <small className="price-card-sub">Tap a price to change it. Final fees stay negotiable per brief.</small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (changed && !reelBad && !otherBad && !busy) void save();
        }}
      >
        {PACKAGES.map((p) => {
          const suggested = Math.round((reel * p.ratio) / 100) * 100;
          return (
            <label key={p.key} className={`price-row${p.key === "priceValue" && reelBad && values.priceValue ? " bad" : ""}`}>
              <span className="price-row-text">
                <b>{p.label}</b>
                <small>{p.hint}</small>
              </span>
              <span className="price-row-input">
                <i aria-hidden>₹</i>
                <input
                  inputMode="numeric"
                  enterKeyHint="done"
                  aria-label={`${p.label} price`}
                  placeholder={p.key === "priceValue" ? "Set" : suggested ? suggested.toLocaleString("en-IN") : "Set"}
                  value={num(p.key) ? num(p.key).toLocaleString("en-IN") : ""}
                  onChange={(e) => {
                    setMessage(null);
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                    setValues((v) => ({ ...v, [p.key]: digits }));
                  }}
                />
              </span>
            </label>
          );
        })}
        <p className={`min-price-note${reelBad || otherBad || message?.tone === "bad" ? " bad" : message?.tone === "ok" ? " ok" : ""}`}>
          {reelBad
            ? "Set a reel price of at least ₹500."
            : otherBad
              ? "Package prices start at ₹100, or leave them empty."
              : message?.text ?? "Empty packages show the suggested price to brands."}
        </p>
        <div className="min-price-actions">
          <button type="submit" className="min-price-save" disabled={busy || !changed || reelBad || otherBad}>
            {busy ? "Saving…" : "Save prices"}
          </button>
        </div>
      </form>
    </section>
  );
}

const DETAIL_LANGUAGES = ["English", "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati"];

/** Gender, languages and audience cities: what brands filter by on the Find Creators form. */
function MatchDetailsCard() {
  const [creator, setCreator] = useState<Creator | null>(null);
  const [gender, setGender] = useState<Creator["gender"] | null>(null);
  const [languages, setLanguages] = useState<string[]>([]);
  const [cities, setCities] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  useEffect(() => {
    api
      .myCreatorProfile()
      .then(({ creator: c }) => {
        setCreator(c);
        setGender(c.gender ?? null);
        setLanguages(c.languages || []);
        setCities((c.audienceCities || []).join(", "));
      })
      .catch(() => setMessage({ tone: "bad", text: "Couldn't load your details" }));
  }, []);
  if (!creator) return message ? <p className="page-note">{message.text}</p> : null;
  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const audienceCities = cities
        .split(",")
        .map((c) => c.trim())
        .filter((c) => c.length >= 2)
        .slice(0, 5);
      const { creator: c } = await api.updateMyDetails({ gender, languages, audienceCities });
      setCreator(c);
      setMessage({ tone: "ok", text: "Saved. Brands filtering by these will find you." });
    } catch (err) {
      setMessage({ tone: "bad", text: err instanceof Error ? err.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="creator-page-card md-card">
      <h2>Details brands filter by</h2>
      <small className="price-card-sub">Brands can search by gender, language and where your audience is.</small>
      <span className="md-label">GENDER</span>
      <div className="bk2-chips">
        {([[null, "Prefer not to say"], ["female", "Female"], ["male", "Male"], ["other", "Other"]] as const).map(([g, label]) => (
          <button type="button" key={label} className={gender === g ? "on" : ""} onClick={() => setGender(g)}>
            {label}
          </button>
        ))}
      </div>
      <span className="md-label">LANGUAGES YOU CREATE IN</span>
      <div className="bk2-chips">
        {DETAIL_LANGUAGES.map((l) => (
          <button
            type="button"
            key={l}
            className={languages.includes(l) ? "on" : ""}
            onClick={() => setLanguages((list) => (list.includes(l) ? list.filter((x) => x !== l) : [...list, l]))}
          >
            {l}
          </button>
        ))}
      </div>
      <label className="bf-input">
        <span>Where most of your audience is</span>
        <input value={cities} maxLength={200} onChange={(e) => setCities(e.target.value)} placeholder="Hyderabad, Bengaluru" />
      </label>
      {message && <p className={`md-msg ${message.tone}`}>{message.text}</p>}
      <button type="button" className="md-save" disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Save details"}
      </button>
    </section>
  );
}

type ProfileDraft = { name?: string; handle?: string; city?: string; portfolio?: string };

/** Edit profile: name, handle, city and portfolio link, saved to the account and the brand card.
 * With only="portfolio" it is just the link field (used on the Portfolio page). */
function EditProfileCard({
  initial,
  only,
  onSaved,
}: {
  initial: ProfileDraft;
  only?: "portfolio";
  onSaved: (user: import("../../lib/api").ApiUser, creator: Creator) => void;
}) {
  const [draft, setDraft] = useState<ProfileDraft>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const keys: (keyof ProfileDraft)[] = only ? ["portfolio"] : ["name", "handle", "city", "portfolio"];
  const changed = keys.some((k) => (draft[k] || "").trim() !== (initial[k] || "").trim());
  const labels: Record<keyof ProfileDraft, { label: string; placeholder: string; type?: string }> = {
    name: { label: "Display name", placeholder: "Your name" },
    handle: { label: "Handle", placeholder: "@yourname" },
    city: { label: "City", placeholder: "Hyderabad, Telangana" },
    portfolio: { label: "Portfolio link", placeholder: "https://behance.net/you", type: "url" },
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    setMessage(null);
    const handle = (draft.handle || "").trim();
    if (keys.includes("handle") && handle && !/^@?[a-zA-Z0-9._]{2,30}$/.test(handle)) {
      setBusy(false);
      setMessage({ tone: "bad", text: "Handles use letters, numbers, dots and underscores (2–30)." });
      return;
    }
    const body: ProfileDraft = {};
    for (const k of keys) {
      const value = (draft[k] || "").trim();
      if (value !== (initial[k] || "").trim()) body[k] = value;
    }
    try {
      const { user, creator } = await api.updateMyProfile(body);
      onSaved(user, creator);
      setMessage({ tone: "ok", text: "Saved. Brands see the change right away." });
    } catch (err) {
      setMessage({ tone: "bad", text: err instanceof Error ? err.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`creator-page-card edit-profile-card${only ? " compact" : ""}`} onSubmit={save}>
      {!only && <h2>Edit profile</h2>}
      {keys.map((k) => (
        <label key={k} className="edit-profile-field">
          <span>{labels[k].label}</span>
          <input
            type={labels[k].type || "text"}
            inputMode={k === "portfolio" ? "url" : undefined}
            autoComplete="off"
            placeholder={labels[k].placeholder}
            value={draft[k] || ""}
            onChange={(e) => {
              setMessage(null);
              setDraft((d) => ({ ...d, [k]: e.target.value }));
            }}
          />
        </label>
      ))}
      {message && <p className={`edit-profile-note ${message.tone}`} role="status">{message.text}</p>}
      <button type="submit" className="edit-profile-save" disabled={!changed || busy}>
        {busy ? "Saving…" : only ? "Save link" : "Save changes"}
      </button>
    </form>
  );
}
