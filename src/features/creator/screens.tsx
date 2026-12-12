import { useEffect, useRef, useState } from "react";
import { HeaderArt, EmptyArt, CountUp } from "./creatorArt";
import { motion } from "motion/react";
import { haptic } from "../../lib/haptics";
import { Icon } from "../../lib/icons";
import type { Campaign, CreatorTab, IconName, WorkItem } from "../../types";
import { api, type SocialAccount, type TrackRecord } from "../../lib/api";
import { StatusBar } from "../../components/ui/StatusBar";
import { SectionTitle } from "../../components/ui/SectionTitle";
import { HomeBookings } from "../../components/HomeBookings";
import { istGreeting } from "../../lib/istDate";
import { useAppStore } from "../../store/AppStore";
import { PreciseLocationSheet } from "../bookings/PreciseLocationSheet";
import { LiveBookingCard } from "../bookings/LiveBookingCard";
import { VisibilityCard } from "./VisibilityCard";
import { CreatorHomeTop } from "./CreatorHomeTop";
import { BrandCardPreview } from "./BrandCardPreview";
import { PhotoCropSheet } from "./PhotoCropSheet";
import { CreatorDetail } from "../../components/sheets/CreatorDetail";
import type { Creator } from "../../types";
import "./creatorPreview.css";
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

/** Cover photos per creator (the server enforces the same limit). */
const MAX_COVERS = 3;

/** An uploaded photo wins over the social-network picture (the server ranks them the same way). */
function creatorAvatar(accounts: SocialAccount[], avatarUrl?: string) {
  if (avatarUrl?.startsWith("/api/creators/avatar/")) return avatarUrl;
  return accounts.find((account) => account.avatar)?.avatar || avatarUrl || "";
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
  onSocials,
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
  onSocials?: () => void;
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
  const avatar = creatorAvatar(accounts, state.user?.avatarUrl);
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
    <div className="screen brand-v2 creator-home-screen creator-brand-home ch3-screen">
      <StatusBar />
      {exactOpen && (
        <PreciseLocationSheet
          current={state.location}
          subtitle="Brands see how far you are from their shoot, and instant bookings reach you by this spot."
          onSave={setExactLocation}
          onClose={() => setExactOpen(false)}
        />
      )}
      <CreatorHomeTop
        name={userName}
        avatar={avatar}
        location={location}
        hasAlerts={work.length > 0 || campaigns.length > 0}
        available={available}
        month={month}
        greeting={istGreeting()}
        instantOn={instantOn}
        instantBusy={availabilityBusy}
        instantError={instantError}
        socialsConnected={accounts.length}
        onProfile={onProfile}
        onLocation={() => setExactOpen(true)}
        onNotifications={onNotifications}
        onToggleInstant={() => void toggleInstant()}
        onAvailability={onAvailability}
        onSocials={onSocials}
        onWork={onWork}
        onEarnings={onEarnings}
      />
      <VisibilityCard />

      <SectionTitle title="Opportunities for you" action="See all" onClick={onExplore} />
      <div className="brand-market-deals">
        {matched.length === 0 && (
          <div className="real-empty">
            <EmptyArt kind="search" size={110} />
            <Icon name="briefcase" size={18} />
            <p>
              <strong>No open campaigns yet</strong>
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

      <SectionTitle title="At a glance" action="Analytics" onClick={onAnalytics} />
      <div className="brand-market-ready creator-market-tools">
        <button type="button" onClick={onProfile}>
          <span className="creator-market-tool-icon">
            <Icon name="user" size={18} />
          </span>
          <p>
            <strong>Profile</strong>
          </p>
          <span>{strength}%</span>
        </button>
        <button type="button" onClick={onEarnings}>
          <span className="creator-market-tool-icon">
            <Icon name="wallet" size={18} />
          </span>
          <p>
            <strong>This month</strong>
          </p>
          <span>{month >= 1000 ? `₹${(month / 1000).toFixed(1).replace(/\.0$/, "")}K` : `₹${month}`}</span>
        </button>
        <button type="button" onClick={onAnalytics}>
          <span className="creator-market-tool-icon">
            <Icon name="trending" size={18} />
          </span>
          <p>
            <strong>Reach</strong>
          </p>
          <span>{reachLabel}</span>
        </button>
      </div>
    </div>
  );
}

/** Campaign / collaboration cover: the real image when there is one, otherwise a clean initial tile. */
function CoverArt({ image, label }: { image?: string; label: string }) {
  if (image) return <img src={image} alt="" />;
  return (
    <span className="real-cover cfx-cover" aria-hidden="true">
      <span className="cfx-cover-mono">{label.trim().slice(0, 1).toUpperCase() || "O"}</span>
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
  const [card, setCard] = useState<Creator | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNote, setPhotoNote] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropKind, setCropKind] = useState<"avatar" | "cover">("avatar");
  const [coverBusy, setCoverBusy] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);
  const [record, setRecord] = useState<TrackRecord | null>(null);
  const [fullPreview, setFullPreview] = useState(false);
  const loadCard = () =>
    api
      .myCreatorProfile()
      .then((r) => {
        setCard(r.creator);
        return api.creatorTrackRecord(r.creator.id).then((t) => setRecord(t.trackRecord));
      })
      .catch(() => {});
  useEffect(() => {
    refreshSession().catch(() => {});
    void loadCard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSession]);
  const pickPhoto = () => photoInput.current?.click();
  const pickCover = () => coverInput.current?.click();
  const onPick = (file: File | undefined, kind: "avatar" | "cover") => {
    if (photoInput.current) photoInput.current.value = "";
    if (coverInput.current) coverInput.current.value = "";
    if (!file) return;
    setCropKind(kind);
    setCropFile(file);
  };
  const covers = card?.coverImages || [];
  const [heroSlide, setHeroSlide] = useState(0);
  const screenRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  // The pinned cover is as tall as the header; measured on resize only (nothing runs on scroll).
  useEffect(() => {
    const hero = heroRef.current;
    const screen = screenRef.current;
    if (!hero || !screen || !covers.length) return;
    const ro = new ResizeObserver(() => screen.style.setProperty("--cprof-hero-h", `${hero.offsetHeight}px`));
    ro.observe(hero);
    return () => ro.disconnect();
  }, [covers.length]);
  const coverAction = async (run: () => Promise<{ coverImages: string[] }>, done: string) => {
    setCoverBusy(true);
    setPhotoNote("");
    try {
      const r = await run();
      setCard((c) => (c ? { ...c, coverImages: r.coverImages, image: r.coverImages[0] || c.image } : c));
      setPhotoNote(done);
    } catch (error) {
      setPhotoNote(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setCoverBusy(false);
    }
  };
  const onCover = (file?: File) => {
    setCropFile(null);
    if (file) void coverAction(() => api.uploadCover(file), "Cover photo added");
  };
  const onPhoto = async (file?: File) => {
    setCropFile(null);
    if (!file) return;
    setPhotoBusy(true);
    setPhotoNote("");
    try {
      await api.uploadAvatar(file);
      await refreshSession();
      void loadCard();
      haptic.success();
      setPhotoNote("Photo updated");
    } catch (error) {
      setPhotoNote(error instanceof Error ? error.message : "Couldn't upload that photo");
    } finally {
      setPhotoBusy(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  };
  const accounts = socialAccounts(state.user?.profile);
  const fields = (state.user?.profile?.fields || {}) as Record<string, string>;
  const name = fields["Personal Information:DISPLAY NAME"] || state.user?.name || "Creator";
  const handle =
    accounts[0]?.handle || fields["Personal Information:CREATOR USERNAME"] || card?.handle || state.user?.email || "";
  const city = fields["Location Details:LOCATION"] || "";
  const avatar = creatorAvatar(accounts, state.user?.avatarUrl);
  const followers = accounts.reduce((sum, account) => sum + (account.followers || 0), 0);
  const strength = profileStrength(state.user?.profile);
  const gap = nextProfileGap(state.user?.profile);
  const verified = Boolean(state.user?.emailVerified);
  const open = (page: ProfilePage) => onOpenPage?.(page);

  return (
    <div className={`screen cprof${covers.length ? " has-cover" : ""}`} ref={screenRef}>
      {covers.length > 0 && (
        <div className="cprof-cover" aria-hidden="true">
          <div
            className="cprof-cover-slides"
            onScroll={(e) => setHeroSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          >
            {covers.map((url) => (
              <img key={url} src={url} alt="" draggable={false} />
            ))}
          </div>
          <i className="cprof-cover-scrim" />
          {covers.length > 1 && (
            <span className="cprof-cover-dots">
              {covers.map((url, i) => (
                <i key={url} className={i === heroSlide ? "on" : ""} />
              ))}
            </span>
          )}
        </div>
      )}
      {covers.length > 0 && <i className="cprof-cover-sheet" aria-hidden="true" />}
      <header className={`cprof-hero${covers.length ? " has-cover" : ""}`} ref={heroRef}>
        <StatusBar />
        <div className="cprof-bar">
          {onBack ? (
            <button className="cprof-icon-btn" type="button" aria-label="Back" onClick={onBack}>
              <Icon name="back" size={19} />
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
          <div className="cprof-photo-wrap">
            <svg className="cprof-ring" viewBox="0 0 112 112" aria-hidden="true">
              <circle cx="56" cy="56" r="52" className="track" />
              <circle cx="56" cy="56" r="52" className="fill" pathLength={100} style={{ strokeDasharray: `${strength} 100` }} />
            </svg>
            <button
              type="button"
              className={`cprof-photo cprof-photo-btn${photoBusy ? " is-busy" : ""}`}
              onClick={pickPhoto}
              disabled={photoBusy}
              aria-label={avatar ? "Change profile photo" : "Add profile photo"}
            >
              {avatar ? <img src={avatar} alt="" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
            </button>
            <span className="cprof-photo-cam" aria-hidden="true">
              <Icon name="camera" size={13} />
            </span>
            <b className="cprof-ring-badge">{strength}%</b>
            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(event) => onPick(event.target.files?.[0], "avatar")}
            />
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
          <div className="cprof-edit-row">
            <button type="button" className="cprof-edit" onClick={pickPhoto} disabled={photoBusy}>
              {photoBusy ? "Uploading…" : avatar ? "Change photo" : "Add photo"}
            </button>
            <button type="button" className="cprof-edit" onClick={() => open("Public profile")}>
              Edit profile
            </button>
          </div>
          {photoNote && <small className="cprof-photo-note" role="status">{photoNote}</small>}
        </div>
      </header>


      <section className="cprof-stats" aria-label="Audience">
        <div>
          <strong>{followers ? <CountUp value={followers} format={(n) => formatSocialCount(Math.round(n))} /> : "—"}</strong>
          <span>Followers</span>
        </div>
        <div>
          <strong>{averageViewRate(accounts)}</strong>
          <span>View rate</span>
        </div>
        <div>
          <strong>
            <CountUp value={accounts.length} />
          </strong>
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

      <section className="cbp-section" aria-label="How brands see you">
        <div className="cbp-head">
          <h2 className="cprof-group-title">How brands see you</h2>
          <button type="button" onClick={pickCover} disabled={coverBusy || !card || covers.length >= MAX_COVERS}>
            Add cover
          </button>
        </div>
        <BrandCardPreview creator={card} images={covers.length ? covers : [avatar || card?.image || ""].filter(Boolean)} avatar={avatar} name={name} />

        <div className="cbp-covers-head">
          <strong>Cover photos</strong>
          <small>
            {covers.length}/{MAX_COVERS} · tap one to make it first
          </small>
        </div>
        <div className="cbp-covers" aria-label="Cover photos">
          {covers.map((url, index) => (
            <div key={url} className={`cbp-cover${index === 0 ? " is-main" : ""}`}>
              <button
                type="button"
                className="cbp-cover-img"
                aria-label={index === 0 ? "Main cover photo" : "Make this the main cover photo"}
                disabled={coverBusy || index === 0}
                onClick={() => void coverAction(() => api.makeCoverPrimary(url), "Main cover photo changed")}
              >
                <img src={url} alt="" />
                {index === 0 && <em>Main</em>}
              </button>
              <button
                type="button"
                className="cbp-cover-x"
                aria-label="Remove cover photo"
                disabled={coverBusy}
                onClick={() => void coverAction(() => api.removeCover(url), "Cover photo removed")}
              >
                <Icon name="close" size={11} />
              </button>
            </div>
          ))}
          {covers.length < MAX_COVERS && (
            <button type="button" className="cbp-cover-add" onClick={pickCover} disabled={coverBusy || !card}>
              <Icon name="plus" size={18} />
              <span>{coverBusy ? "Saving…" : "Add cover"}</span>
            </button>
          )}
          <input
            ref={coverInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => onPick(event.target.files?.[0], "cover")}
          />
        </div>
        <div className="cbp-record" aria-label="Your track record">
          <span>
            <strong>{record ? <CountUp value={record.shootsDone} /> : "—"}</strong>
            <small>Shoots done</small>
          </span>
          <span>
            <strong>{record ? <CountUp value={record.brandsWorkedWith} /> : "—"}</strong>
            <small>Brands</small>
          </span>
          <span>
            <strong>{record ? <CountUp value={record.activeNow} /> : "—"}</strong>
            <small>Active now</small>
          </span>
        </div>
        {record && record.brands.length > 0 && (
          <div className="cbp-brands" aria-label="Brands you worked with">
            {record.brands.map((b) => (
              <span key={b.name}>
                {b.image ? <img src={b.image} alt="" /> : <b aria-hidden="true">{b.name.slice(0, 1).toUpperCase()}</b>}
                {b.name}
              </span>
            ))}
          </div>
        )}
        <button type="button" className="cbp-full" onClick={() => setFullPreview(true)} disabled={!card}>
          See your full profile as brands do
          <Icon name="arrow" size={15} />
        </button>
        <small className="cbp-note">Filled in automatically from your shoots on Orbitly.</small>
      </section>
      {cropFile && (
        <PhotoCropSheet
          file={cropFile}
          shape={cropKind === "avatar" ? "square" : "portrait"}
          onCancel={() => setCropFile(null)}
          onDone={(f) => (cropKind === "avatar" ? void onPhoto(f) : onCover(f))}
        />
      )}
      {fullPreview && card && (
        <CreatorDetail
          creator={{ ...card, name, avatar: avatar || card.avatar, image: covers[0] || avatar || card.image }}
          liked={false}
          onLike={() => {}}
          onClose={() => setFullPreview(false)}
          onBook={() => {}}
          preview
        />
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
    <nav className="bottom-nav creator-bottom-nav tabbar" aria-label="Creator navigation">
      {tabs.map(([label, icon]) => (
        <button
          key={label}
          className={active === label ? "active" : ""}
          onClick={() => {
            if (active !== label) haptic.selection();
            onChange(label);
          }}
          type="button"
          aria-label={label}
          aria-current={active === label ? "page" : undefined}
        >
          {active === label && (
            <motion.span
              className="tabbar-pill"
              layoutId="tabbar-pill"
              transition={{ type: "spring", bounce: 0.18, duration: 0.42 }}
              aria-hidden
            />
          )}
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
