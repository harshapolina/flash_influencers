import { motion } from "motion/react";
import { brandCampaigns } from "../../data";
import { haptic } from "../../lib/haptics";
import { Icon } from "../../lib/icons";
import type { AppFlow, BrandTab, IconName } from "../../types";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";

export function ProfileScreen({ onOpenFlow }: { onOpenFlow?: (flow: AppFlow) => void }) {
  const { state, resetSession } = useAppStore();
  const company =
    (typeof state.user?.profile.company === "string" && state.user.profile.company) ||
    state.user?.email ||
    "Brand account";
  const initials = (state.user?.name || "OR")
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  const openSection = (label: string) =>
    onOpenFlow?.({
      name: "profile-section",
      role: "brand",
      title: label,
    });

  return (
    <div className="screen profile-screen brand-profile-screen">
      <StatusBar />
      <header className="profile-top brand-profile-hero">
        <button
          className="round-button"
          type="button"
          aria-label="Open notifications"
          onClick={() => onOpenFlow?.({ name: "notifications", role: "brand" })}
        >
          <Icon name="bell" size={18} />
        </button>
        <div className="profile-photo">
          <span>{initials}</span>
        </div>
        <h1>{state.user?.name || "Brand"}</h1>
        <p>{company}</p>
        <span className="verified-account">
          <Icon name="shield" size={13} /> Business verified
        </span>
        <button
          type="button"
          className="brand-profile-edit"
          onClick={() => openSection("Business profile")}
        >
          Edit business profile
        </button>
      </header>

      <div className="profile-numbers brand-profile-stats">
        <div>
          <strong>{Math.max(state.bookings.length, brandCampaigns.length)}</strong>
          <span>Campaigns</span>
        </div>
        <div>
          <strong>{state.likedIds.length + state.savedIds.length}</strong>
          <span>Saved</span>
        </div>
        <div>
          <strong>{state.creatorsCache.length || 4}</strong>
          <span>Creators</span>
        </div>
      </div>

      <section className="brand-profile-section">
        <header className="brand-profile-section-head">
          <div>
            <small>WORKSPACE</small>
            <strong>Business & billing</strong>
          </div>
        </header>
        <div className="profile-menu brand-profile-menu">
          {(
            [
              ["Business profile", "user"],
              ["Payments & billing", "wallet"],
              ["Team management", "user"],
              ["Subscription", "sparkles"],
            ] as const
          ).map(([label, icon]) => (
            <button key={label} type="button" onClick={() => openSection(label)}>
              <span>
                <Icon name={icon} size={17} />
              </span>
              <strong>{label}</strong>
              {label === "Subscription" && <b>GROWTH</b>}
              <Icon name="chevron" size={15} />
            </button>
          ))}
        </div>
      </section>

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
              ["Security & password", "shield"],
              ["Notifications", "bell"],
              ["Language & region", "pin"],
              ["Connected integrations", "link"],
              ["Appearance", "sparkles"],
              ["Help & support", "message"],
              ["About Orbitly", "user"],
            ] as const
          ).map(([label, icon]) => (
            <button key={label} type="button" onClick={() => openSection(label)}>
              <span>
                <Icon name={icon} size={17} />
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

export function BottomNav({ active, onChange }: { active: BrandTab; onChange: (t: BrandTab) => void }) {
  const tabs: [BrandTab, IconName][] = [
    ["Home", "home"],
    ["Explore", "search"],
    ["Campaigns", "briefcase"],
    ["Inbox", "message"],
    ["Profile", "user"],
  ];
  return (
    <nav className="bottom-nav tabbar" aria-label="Primary navigation">
      {tabs.map(([label, icon]) => (
        <button
          className={active === label ? "active" : ""}
          onClick={() => {
            if (active !== label) haptic.selection();
            onChange(label);
          }}
          key={label}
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
            {label === "Inbox" && <i>3</i>}
          </span>
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}
