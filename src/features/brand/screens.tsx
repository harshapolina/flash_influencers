import { motion } from "motion/react";
import { useState } from "react";
import { formatCompactInr } from "../../data";
import { CountUp } from "../creator/creatorArt";
import { haptic } from "../../lib/haptics";
import { Icon } from "../../lib/icons";
import type { AppFlow, BrandTab, IconName } from "../../types";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";

type RowTint = "blue" | "green" | "violet" | "amber" | "pink" | "slate";

function ProfileRow({ icon, tint, label, value, onClick }: { icon: IconName; tint: RowTint; label: string; value?: string; onClick?: () => void }) {
  return (
    <button type="button" className="cprof-row" onClick={onClick}>
      <span className={`cprof-row-icon tint-${tint}`} aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <span className="cprof-row-label">{label}</span>
      {value && <span className="cprof-row-value">{value}</span>}
      <Icon name="chevron" size={15} />
    </button>
  );
}

/** Brand profile, laid out like the creator Profile: lavender hero with the photo,
 * a stats strip from real bookings, grouped settings rows and a sign-out sheet. */
export function ProfileScreen({ onOpenFlow }: { onOpenFlow?: (flow: AppFlow) => void }) {
  const { state, resetSession, demoEnter } = useAppStore();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const profile = (state.user?.profile || {}) as Record<string, unknown>;
  const company = (typeof profile.company === "string" && profile.company) || "Brand account";
  const name = state.user?.name || "Brand";
  const city = state.location?.city || state.location?.label?.split(",")[0] || "";
  const logo = state.user?.avatarUrl || "";

  // Real numbers from this brand's bookings (money only from finished work).
  const bookings = state.bookings || [];
  const finished = bookings.filter((b) => ["completed", "delivered"].includes(b.status));
  const spent = finished.reduce((sum, b) => sum + (b.price || 0), 0);
  const creatorsWorked = new Set(bookings.filter((b) => b.status !== "declined").map((b) => b.creatorId)).size;

  const openSection = (label: string) => onOpenFlow?.({ name: "profile-section", role: "brand", title: label });

  return (
    <div className="screen cprof bprof">
      <header className="cprof-hero">
        <StatusBar />
        <div className="cprof-bar">
          <span />
          <button
            className="cprof-icon-btn"
            type="button"
            aria-label="Notifications"
            onClick={() => onOpenFlow?.({ name: "notifications", role: "brand" })}
          >
            <Icon name="bell" size={18} />
          </button>
        </div>
        <div className="cprof-identity">
          <div className="cprof-photo-wrap">
            <div className="cprof-photo">
              {logo ? <img src={logo} alt="" /> : <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
            </div>
          </div>
          <h1>
            {name}
            {state.user?.emailVerified && (
              <span className="cprof-verified" role="img" aria-label="Verified business">
                <Icon name="check" size={11} />
              </span>
            )}
          </h1>
          <p>{[company, city].filter(Boolean).join(" · ")}</p>
          <div className="cprof-edit-row">
            <button type="button" className="cprof-edit" onClick={() => openSection("Business profile")}>
              Edit business
            </button>
            <button type="button" className="cprof-edit" onClick={() => openSection("Payments & billing")}>
              Billing
            </button>
          </div>
        </div>
      </header>

      <section className="cprof-stats" aria-label="Your activity">
        <div>
          <strong>
            <CountUp value={bookings.length} />
          </strong>
          <span>Bookings</span>
        </div>
        <div>
          <strong>{spent ? <CountUp value={spent} format={(n) => formatCompactInr(Math.round(n))} /> : "—"}</strong>
          <span>Spent</span>
        </div>
        <div>
          <strong>
            <CountUp value={creatorsWorked} />
          </strong>
          <span>{creatorsWorked === 1 ? "Creator" : "Creators"}</span>
        </div>
      </section>

      <h2 className="cprof-group-title">Workspace</h2>
      <div className="cprof-group">
        <ProfileRow icon="user" tint="blue" label="Business profile" onClick={() => openSection("Business profile")} />
        <ProfileRow icon="wallet" tint="green" label="Payments & billing" onClick={() => openSection("Payments & billing")} />
        <ProfileRow icon="user" tint="violet" label="Team management" onClick={() => openSection("Team management")} />
        <ProfileRow icon="sparkles" tint="amber" label="Subscription" value="Growth" onClick={() => openSection("Subscription")} />
      </div>

      <h2 className="cprof-group-title">Preferences</h2>
      <div className="cprof-group">
        <ProfileRow icon="shield" tint="slate" label="Security & password" onClick={() => openSection("Security & password")} />
        <ProfileRow icon="bell" tint="slate" label="Notifications" onClick={() => openSection("Notifications")} />
        <ProfileRow icon="pin" tint="slate" label="Language & region" onClick={() => openSection("Language & region")} />
        <ProfileRow icon="link" tint="slate" label="Connected integrations" onClick={() => openSection("Connected integrations")} />
        <ProfileRow icon="sparkles" tint="slate" label="Appearance" onClick={() => openSection("Appearance")} />
      </div>

      <h2 className="cprof-group-title">Support</h2>
      <div className="cprof-group">
        <ProfileRow icon="message" tint="slate" label="Help & support" onClick={() => openSection("Help & support")} />
        <ProfileRow icon="user" tint="slate" label="About TheHype" onClick={() => openSection("About TheHype")} />
      </div>

      <h2 className="cprof-group-title">Testing</h2>
      <div className="cprof-group">
        <ProfileRow
          icon="briefcase"
          tint="slate"
          label={demoBusy ? "Starting Influencer demo…" : "Start Influencer demo"}
          onClick={() => {
            if (demoBusy) return;
            setDemoBusy(true);
            void demoEnter("creator").catch(() => setDemoBusy(false));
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
        <div className="cprof-sheet-layer" onPointerDown={(e) => e.target === e.currentTarget && setConfirmSignOut(false)}>
          <div className="cprof-sheet" role="alertdialog" aria-modal="true" aria-labelledby="bprof-signout-title">
            <div className="cprof-sheet-card">
              <p id="bprof-signout-title">Sign out of TheHype? You can sign back in any time.</p>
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

export function BottomNav({ active, onChange }: { active: BrandTab; onChange: (t: BrandTab) => void }) {
  const tabs: [BrandTab, IconName][] = [
    ["Home", "home"],
    ["Explore", "search"],
    ["Campaigns", "briefcase"],
    ["Inbox", "message"],
    ["Profile", "user"],
  ];
  return (
    <nav className="bottom-nav brand-bottom-nav tabbar" aria-label="Primary navigation">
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
