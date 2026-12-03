import { useMemo, useState } from "react";
import type React from "react";
import { BookingProvider, useBookings } from "./booking/store";
import type { Booking } from "./booking/engine";
import * as BE from "./booking/engine";
import {
  isBusy,
  BookingCard,
  BookingComposer,
  BookingDetail,
  ChatScreen,
  needsAction,
  packagesFor,
} from "./booking/ui";
import {
  ArchivedThread,
  BriefSheet,
  DemoPanel,
  MenuSheet,
  NotificationsSheet,
  PushBanner,
  Toasts,
  useUnread,
  type Campaign,
} from "./booking/extras";

import { Icon, creators, campaigns, type Creator, type IconName } from "./shared";
import { usePlaces, campaignPlace, usePreciseLocate } from "./booking/location";
import * as Geo from "./location";

type Tab = "Home" | "Explore" | "Campaigns" | "Inbox" | "Profile";
type CreatorTab = "Home" | "Opportunities" | "Work" | "Earnings" | "Profile";

export default function App() {
  const demoRole = new URLSearchParams(window.location.search).get("as");
  return (
    <BookingProvider initialRole={demoRole === "creator" ? "creator" : "brand"}>
      <AppShell skipOnboarding={demoRole === "brand" || demoRole === "creator"} />
    </BookingProvider>
  );
}

type ComposerState = { creator: Creator; pkg: number; replacing?: Booking } | null;

function AppShell({ skipOnboarding }: { skipOnboarding: boolean }) {
  const { role: appRole, setRole: setAppRole, creatorId, state } = useBookings();
  const unread = useUnread();
  const [onboardingDone, setOnboardingDone] = useState(skipOnboarding);
  const [tab, setTab] = useState<Tab>("Home");
  const [creatorTab, setCreatorTab] = useState<CreatorTab>("Home");
  const [selected, setSelected] = useState<(typeof creators)[0] | null>(null);
  const [liked, setLiked] = useState<number[]>([2]);
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<ExploreFilters>(defaultFilters);
  const [composer, setComposer] = useState<ComposerState>(null);
  const [openBooking, setOpenBooking] = useState<string | null>(null);
  const [openChat, setOpenChat] = useState<string | null>(null);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [brief, setBrief] = useState<Campaign | null>(null);
  const [archived, setArchived] = useState<{ creator: Creator; text: string; campaign: string } | null>(null);
  const me = creators.find((c) => c.id === creatorId) ?? creators[0];
  const places = usePlaces();
  const brandPlace = places.brandPlace;
  const kmOf = (c: Creator) => places.creatorKm(c);

  const filtered = useMemo(
    () =>
      applyExploreFilters(
        creators.filter((c) =>
          `${c.name} ${c.city} ${c.area} ${c.niche}`.toLowerCase().includes(query.toLowerCase()),
        ),
        filters,
        liked,
        kmOf,
        brandPlace.radiusKm,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, filters, liked, brandPlace, state.places],
  );

  const toggleLike = (id: number) =>
    setLiked((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]));
  const go = (next: Tab) => {
    setTab(next);
    setSelected(null);
  };
  const showBooking = (id: string) => {
    setNoticesOpen(false);
    setOpenChat(null);
    setComposer(null);
    setSelected(null);
    setOpenBooking(id);
  };
  const book = (creator: Creator, pkg = 0) => setComposer({ creator, pkg });

  if (!onboardingDone) {
    return (
      <div className="stage">
        <div className="mobile-app">
          <FullOnboarding
            onFinish={(role) => {
              setAppRole(role);
              setOnboardingDone(true);
            }}
          />
        </div>
      </div>
    );
  }

  const overlays = (
    <>
      {openBooking && (
        <BookingDetail
          bookingId={openBooking}
          onClose={() => setOpenBooking(null)}
          onChat={(id) => setOpenChat(id)}
          onRebook={(id) => {
            const c = creators.find((x) => x.id === id);
            if (c) book(c);
          }}
          onReplace={(b, id) => {
            const c = creators.find((x) => x.id === id);
            if (c) setComposer({ creator: c, pkg: 0, replacing: b });
          }}
        />
      )}
      {openChat && (
        <ChatScreen
          bookingId={openChat}
          onClose={() => setOpenChat(null)}
          onOpenBooking={() => {
            const id = openChat;
            setOpenChat(null);
            setOpenBooking(id);
          }}
        />
      )}
      {composer && (
        <BookingComposer
          key={`${composer.creator.id}-${composer.replacing?.id ?? "new"}`}
          creator={composer.creator}
          initialPackage={composer.pkg}
          replacing={composer.replacing}
          onClose={() => setComposer(null)}
          onTrack={(id) => {
            setComposer(null);
            setSelected(null);
            setTab("Campaigns");
            setOpenBooking(id);
          }}
        />
      )}
      {noticesOpen && <NotificationsSheet onOpen={showBooking} onClose={() => setNoticesOpen(false)} />}
      {menu && <MenuSheet item={menu} onClose={() => setMenu(null)} />}
      {brief && <BriefSheet campaign={brief} onClose={() => setBrief(null)} />}
      {archived && <ArchivedThread {...archived} onClose={() => setArchived(null)} />}
      <PushBanner onOpen={showBooking} />
      <Toasts />
      <DemoPanel />
    </>
  );

  if (appRole === "creator") {
    return (
      <div className="stage">
        <div className="mobile-app creator-app">
          {creatorTab === "Home" && (
            <CreatorHomeScreen
              me={me}
              unread={unread}
              onExplore={() => setCreatorTab("Opportunities")}
              onBell={() => setNoticesOpen(true)}
              onOpenBooking={showBooking}
              onMenu={setMenu}
              onBrief={setBrief}
              onTab={setCreatorTab}
            />
          )}
          {creatorTab === "Opportunities" && <CreatorOpportunitiesScreen onBrief={setBrief} onLocation={() => setMenu("Location & radius")} />}
          {creatorTab === "Work" && <CreatorWorkScreen onOpenBooking={showBooking} onMenu={setMenu} onBrief={setBrief} />}
          {creatorTab === "Earnings" && <CreatorEarningsScreen onMenu={setMenu} onOpenBooking={showBooking} />}
          {creatorTab === "Profile" && (
            <CreatorAppProfile me={me} unread={unread} onBell={() => setNoticesOpen(true)} onMenu={setMenu} />
          )}
          <CreatorBottomNav
            active={creatorTab}
            onChange={setCreatorTab}
            badge={state.bookings.filter((b) => b.creatorId === me.id && needsAction(b, "creator", Date.now() + state.clockOffset)).length}
          />
        </div>
        {overlays}
      </div>
    );
  }

  return (
    <div className="stage">
      <div className="mobile-app">
        {tab === "Home" && (
          <HomeScreen
            onExplore={() => go("Explore")}
            onCreator={setSelected}
            onBell={() => setNoticesOpen(true)}
            unread={unread}
            onOpenBooking={showBooking}
            onCampaigns={() => go("Campaigns")}
          />
        )}
        {tab === "Explore" && (
          <ExploreScreen
            creators={filtered}
            query={query}
            setQuery={setQuery}
            liked={liked}
            onLike={toggleLike}
            onCreator={setSelected}
            onFilter={() => setFilterOpen(true)}
            filters={filters}
            setFilters={setFilters}
            kmOf={kmOf}
            near={brandPlace}
            onLocation={() => setMenu("Location & radius")}
          />
        )}
        {tab === "Campaigns" && (
          <CampaignScreen onOpenBooking={showBooking} onNew={() => go("Explore")} onMenu={setMenu} />
        )}
        {tab === "Inbox" && <InboxScreen onChat={setOpenChat} onArchived={setArchived} />}
        {tab === "Profile" && <ProfileScreen unread={unread} onBell={() => setNoticesOpen(true)} onMenu={setMenu} />}
        <BottomNav
          active={tab}
          onChange={go}
          badge={state.notices.filter((n) => n.to === "brand" && !n.read).length}
        />
      </div>

      {selected && (
        <CreatorDetail
          creator={selected}
          liked={liked.includes(selected.id)}
          onLike={() => toggleLike(selected.id)}
          onClose={() => setSelected(null)}
          onBook={(pkg) => book(selected, pkg)}
          onPortfolio={() => setMenu("Portfolio")}
          km={kmOf(selected)}
        />
      )}
      {filterOpen && (
        <FilterSheet
          filters={filters}
          setFilters={setFilters}
          count={filtered.length}
          onClose={() => setFilterOpen(false)}
          near={brandPlace}
          onRadius={(km) => places.save("brand", { ...brandPlace, radiusKm: km })}
          onLocation={() => {
            setFilterOpen(false);
            setMenu("Location & radius");
          }}
        />
      )}
      {overlays}
    </div>
  );
}

const brandSteps = [
  ["Welcome to Brand Onboarding", "Let’s build a profile creators will want to work with."],
  ["Business Information", "Tell us what your business is called and how it operates."],
  ["Business Details", "Add your digital presence, industry, and headquarters."],
  [
    "Face Verification",
    "Verify the authorised representative with a quick, private liveness check.",
  ],
  ["About Your Business", "Help creators understand your story and purpose."],
  ["Products & Services", "What do you offer, and what makes it different?"],
  ["Target Audience", "Describe the customers you want creators to reach."],
  ["Social Media Accounts", "Connect the official channels your brand uses."],
  ["Social Account Verification", "Confirm ownership to earn a verified business badge."],
  ["Marketing Goals", "Choose the outcomes that matter most right now."],
  ["Influencer Categories", "Select creator niches relevant to your business."],
  ["Creator Type Preferences", "Choose the audience sizes that fit your strategy."],
  ["Target Locations", "Where should your campaigns reach people?"],
  ["Preferred Languages", "Choose languages creators should communicate in."],
  ["Campaign Requirements", "Select your most common formats and collaboration needs."],
  ["Marketing Budget", "Set a comfortable campaign investment range."],
  ["Number of Creators", "How many creators do you usually need per campaign?"],
  ["Collaboration Preferences", "Choose the partnership models you support."],
  ["AI Business Analysis", "We’re turning your answers into a distribution profile."],
  ["Review Your Profile", "Check your information before creating your workspace."],
  ["Onboarding Complete", "Your brand workspace and recommendations are ready."],
] as const;

const creatorSteps = [
  ["Welcome to Creator Onboarding", "Let’s build a profile that helps the right brands find you."],
  ["Personal Information", "Add the name and identity your audience knows."],
  ["Face Verification", "Protect your profile and earn trust with a secure liveness check."],
  ["Location Details", "Tell brands where you create and can collaborate."],
  ["Creator Category", "Choose the niche that best represents your work."],
  ["Content Categories", "Add other topics you regularly create content about."],
  ["Social Media Accounts", "Connect the channels where you publish content."],
  ["Social Account Verification", "Confirm account ownership and import available metrics."],
  ["Audience Information", "Share the size and makeup of your community."],
  ["Content Performance", "Add metrics that help brands understand your impact."],
  ["Content Portfolio", "Showcase the work you are most proud of."],
  ["Previous Collaborations", "Add brands and campaigns you have worked with."],
  ["Content Formats", "Choose the deliverables you can create."],
  ["Collaboration Preferences", "Select the partnership models you accept."],
  ["Preferred Brand Categories", "Tell us which industries you want to work with."],
  ["Preferred Platforms", "Choose where you want to run collaborations."],
  ["Pricing Preferences", "Set starting prices for your key deliverables."],
  ["Availability", "Tell brands when you can take on new work."],
  ["Payment Information", "Add secure payout details for completed work."],
  ["AI Creator Profile Analysis", "We’re analysing your profile, audience, and content fit."],
  ["Onboarding Complete", "Your creator profile is ready to meet the right brands."],
] as const;

type OnboardingRole = "brand" | "creator";

function FullOnboarding({ onFinish }: { onFinish: (role: OnboardingRole) => void }) {
  const [phase, setPhase] = useState<"common" | "role">("common");
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<OnboardingRole>("brand");
  const [selected, setSelected] = useState<string[]>([]);
  const [otp, setOtp] = useState(["4", "8", "", "", "", ""]);
  const [showPassword, setShowPassword] = useState(false);
  const steps = role === "brand" ? brandSteps : creatorSteps;
  const current = steps[step];

  const toggle = (value: string) =>
    setSelected((items) =>
      items.includes(value) ? items.filter((item) => item !== value) : [...items, value],
    );

  const advanceCommon = () => {
    if (step === 6) {
      setPhase("role");
      setStep(0);
    } else {
      setStep((value) => value + 1);
    }
  };

  const advanceRole = () => {
    if (step === steps.length - 1) onFinish(role);
    else setStep((value) => value + 1);
  };

  const back = () => {
    if (step > 0) setStep((value) => value - 1);
    else if (phase === "role") {
      setPhase("common");
      setStep(6);
    }
  };

  if (phase === "common") {
    if (step === 0) {
      return (
        <div className="flow-screen splash-flow">
          <StatusBar />
          <div className="splash-orbit">
            <div className="orbit-ring ring-a" />
            <div className="orbit-ring ring-b" />
            <span className="splash-logo">
              <i />
              <i />
              <i />
            </span>
            <span className="orbit-dot dot-a" />
            <span className="orbit-dot dot-b" />
          </div>
          <div className="splash-name">Orbitly</div>
          <p>Creator-powered distribution</p>
          <button className="invisible-next" aria-label="Continue" onClick={advanceCommon} />
          <small>Tap anywhere to continue</small>
        </div>
      );
    }
    if (step === 1) {
      return (
        <div className="flow-screen intro-flow">
          <StatusBar />
          <button className="flow-skip" onClick={() => setStep(2)}>
            Skip
          </button>
          <div className="intro-images">
            <img src={creators[0].image} alt="Creator" />
            <img src={creators[1].image} alt="Creator" />
            <img src={creators[2].image} alt="Creator" />
            <span>
              <Icon name="sparkles" size={14} />
              96% match
            </span>
          </div>
          <div className="intro-copy">
            <span className="flow-kicker">DISCOVER · COLLABORATE · GROW</span>
            <h1>
              Turn influence into <em>real growth.</em>
            </h1>
            <p>
              One trusted platform for brands and creators to find each other, work together, and
              measure what matters.
            </p>
            <div className="flow-dots">
              <i className="active" />
              <i />
              <i />
            </div>
            <button className="flow-primary" onClick={advanceCommon}>
              Continue <Icon name="arrow" size={17} />
            </button>
            <button className="flow-login">
              Already have an account? <b>Log in</b>
            </button>
          </div>
        </div>
      );
    }
    if (step === 2) {
      return (
        <CommonShell
          title="Choose your path"
          subtitle="Select the account that best describes how you’ll use Orbitly."
          step={step}
          back={back}
        >
          <div className="role-cards">
            <button className={role === "brand" ? "active" : ""} onClick={() => setRole("brand")}>
              <span className="role-art brand">
                <Icon name="briefcase" size={29} />
                <i />
              </span>
              <span>
                <strong>Brand or business</strong>
                <small>Find creators, run campaigns, and grow your reach.</small>
              </span>
              <i className="flow-radio" />
            </button>
            <button
              className={role === "creator" ? "active" : ""}
              onClick={() => setRole("creator")}
            >
              <span className="role-art creator">
                <Icon name="camera" size={29} />
                <i />
              </span>
              <span>
                <strong>Creator or influencer</strong>
                <small>Find opportunities, build partnerships, and get paid.</small>
              </span>
              <i className="flow-radio" />
            </button>
          </div>
          <button className="flow-primary common-action" onClick={advanceCommon}>
            Continue as {role === "brand" ? "brand" : "creator"} <Icon name="arrow" size={17} />
          </button>
        </CommonShell>
      );
    }
    if (step === 3) {
      return (
        <CommonShell
          title="Create your account"
          subtitle={`Join Orbitly as a ${role === "brand" ? "brand" : "creator"}. It only takes a minute.`}
          step={step}
          back={back}
        >
          <div className="flow-form">
            <label>
              FULL NAME
              <div>
                <Icon name="user" size={17} />
                <input defaultValue="Neha Kapoor" placeholder="Your full name" />
              </div>
            </label>
            <label>
              EMAIL ADDRESS
              <div>
                <Icon name="message" size={17} />
                <input defaultValue="neha@theloom.in" placeholder="name@company.com" />
              </div>
            </label>
            <label>
              PASSWORD
              <div>
                <Icon name="shield" size={17} />
                <input type={showPassword ? "text" : "password"} defaultValue="orbitly2025" />
                <button onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            <label className="consent-check">
              <input type="checkbox" defaultChecked />
              <i>
                <Icon name="check" size={10} />
              </i>
              <span>
                I agree to the <b>Terms of Service</b> and <b>Privacy Policy</b>.
              </span>
            </label>
          </div>
          <button className="flow-primary common-action" onClick={advanceCommon}>
            Create account <Icon name="arrow" size={17} />
          </button>
          <div className="social-divider">
            <span>or continue with</span>
          </div>
          <div className="social-buttons">
            <button>G</button>
            <button>●</button>
          </div>
        </CommonShell>
      );
    }
    if (step === 4) {
      return (
        <CommonShell
          title="Verify your details"
          subtitle="Choose where you’d like us to send your secure verification code."
          step={step}
          back={back}
        >
          <AnimatedVerificationChoice />
          <button className="flow-primary common-action" onClick={advanceCommon}>
            Send verification code
          </button>
        </CommonShell>
      );
    }
    if (step === 5) {
      return (
        <CommonShell
          title="Enter verification code"
          subtitle="We sent a 6-digit code to neha@theloom.in"
          step={step}
          back={back}
        >
          <div className="otp-row">
            {otp.map((digit, index) => (
              <input
                key={index}
                value={digit}
                inputMode="numeric"
                maxLength={1}
                onChange={(event) => {
                  const next = [...otp];
                  next[index] = event.target.value;
                  setOtp(next);
                }}
              />
            ))}
          </div>
          <p className="otp-timer">
            <Icon name="clock" size={14} /> Code expires in <b>04:38</b>
          </p>
          <button className="flow-primary common-action" onClick={advanceCommon}>
            Verify account <Icon name="check" size={17} />
          </button>
          <button className="resend-code">
            Didn’t receive it? <b>Resend code</b>
          </button>
        </CommonShell>
      );
    }
    return <AnimatedAccountSuccess role={role} onContinue={advanceCommon} />;
  }

  if (step === steps.length - 1) {
    return (
      <div className="flow-screen role-complete">
        <StatusBar />
        <div className="complete-visual">
          <span className="complete-icon">
            <Icon name={role === "brand" ? "briefcase" : "user"} size={32} />
          </span>
          {creators.slice(0, 3).map((creator, index) => (
            <img
              className={`complete-face cf-${index}`}
              key={creator.id}
              src={creator.image}
              alt=""
            />
          ))}
          <i className="complete-ring" />
        </div>
        <span className="flow-kicker">ONBOARDING COMPLETE</span>
        <h1>
          {role === "brand" ? "Your brand is ready to grow." : "Your creator profile is live."}
        </h1>
        <p>{current[1]}</p>
        <div className="complete-stats">
          <div>
            <strong>{role === "brand" ? "24" : "12"}</strong>
            <span>{role === "brand" ? "Creator matches" : "Brand matches"}</span>
          </div>
          <div>
            <strong>{role === "brand" ? "8" : "18"}</strong>
            <span>Live opportunities</span>
          </div>
          <div>
            <strong>92%</strong>
            <span>Profile strength</span>
          </div>
        </div>
        <button className="flow-primary complete-action" onClick={() => onFinish(role)}>
          Go to {role === "brand" ? "Brand" : "Creator"} Dashboard <Icon name="arrow" size={17} />
        </button>
      </div>
    );
  }

  const isAI =
    current[0] === "AI Business Analysis" || current[0] === "AI Creator Profile Analysis";
  const isReview = current[0] === "Review Your Profile";
  return (
    <div className="flow-screen role-flow">
      <StatusBar />
      <header className="role-header">
        <button onClick={back}>‹</button>
        <div>
          <span>{role === "brand" ? "BRAND" : "CREATOR"} ONBOARDING</span>
          <div>
            <i style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
          </div>
        </div>
        <strong>
          {step + 1}
          <small>/{steps.length}</small>
        </strong>
      </header>
      <main className="role-content">
        <span className="role-step">
          STEP {step + 1} OF {steps.length}
        </span>
        <h1>{current[0]}</h1>
        <p>{current[1]}</p>
        {step === 0 ? (
          <RoleWelcome role={role} />
        ) : isAI ? (
          <AIAnalysis role={role} />
        ) : isReview ? (
          <ReviewProfile />
        ) : (
          <OnboardingFields role={role} title={current[0]} selected={selected} toggle={toggle} />
        )}
      </main>
      <div className="role-footer">
        <button className="flow-primary" onClick={advanceRole}>
          {step === 0
            ? "Let’s begin"
            : isAI
              ? "View my analysis"
              : isReview
                ? "Submit profile"
                : "Save & continue"}{" "}
          <Icon name="arrow" size={17} />
        </button>
        <span>Saved automatically</span>
      </div>
    </div>
  );
}

function AnimatedAccountSuccess({
  role,
  onContinue,
}: {
  role: OnboardingRole;
  onContinue: () => void;
}) {
  return (
    <div className={`flow-screen animated-account-success ${role}`}>
      <StatusBar />
      <div className="account-success-scene">
        <div className="success-glow glow-lime" />
        <div className="success-glow glow-purple" />
        <div className="account-orbit orbit-success-one" />
        <div className="account-orbit orbit-success-two" />
        <svg className="success-orbit-path" viewBox="0 0 430 330" aria-hidden>
          <path d="M62 166c38-112 248-142 307 1S177 350 62 166Z" />
        </svg>

        <div className="success-check-card">
          <span>
            <Icon name="check" size={31} />
          </span>
          <i className="check-shine" />
        </div>

        <div className="success-role-orb">
          <Icon name={role === "brand" ? "briefcase" : "camera"} size={18} />
        </div>
        <div className="success-shield-orb">
          <Icon name="shield" size={17} />
        </div>

        {Array.from({ length: 9 }).map((_, index) => (
          <i className={`success-particle particle-${index + 1}`} key={index} />
        ))}

        <span className="success-float-label label-secure">
          <Icon name="shield" size={11} /> Account secured
        </span>
        <span className="success-float-label label-ready">
          <i /> Ready to grow
        </span>
      </div>

      <div className="success-copy-block">
        <span className="flow-kicker">ACCOUNT CREATED</span>
        <h1>
          You’re in.
          <br />
          <em>Let’s build your impact.</em>
        </h1>
        <p>
          Your account is verified and secure. Next, we’ll personalise your{" "}
          {role === "brand" ? "brand workspace" : "creator profile"}.
        </p>
      </div>

      <div className="account-pass">
        <div className="account-pass-avatar">
          <strong>NK</strong>
          <i />
        </div>
        <div className="account-pass-copy">
          <span>WELCOME TO ORBITLY</span>
          <strong>Neha Kapoor</strong>
          <small>
            {role === "brand" ? "Brand account · The Loom" : "Creator account · @neha.creates"}
          </small>
        </div>
        <div className="verified-seal">
          <Icon name="shield" size={14} />
          <span>VERIFIED</span>
        </div>
      </div>

      <div className="account-ready-steps">
        <div>
          <span>
            <Icon name="check" size={11} />
          </span>
          <p>
            <strong>Identity confirmed</strong>
            <small>Secure account access enabled</small>
          </p>
        </div>
        <div>
          <span>
            <Icon name="sparkles" size={11} />
          </span>
          <p>
            <strong>Personalisation next</strong>
            <small>Usually takes about 5 minutes</small>
          </p>
        </div>
      </div>

      <button className="flow-primary animated-success-action" onClick={onContinue}>
        Personalise my {role === "brand" ? "workspace" : "profile"} <Icon name="arrow" size={17} />
      </button>
    </div>
  );
}

function AnimatedVerificationChoice() {
  const [channel, setChannel] = useState<"email" | "phone">("email");

  return (
    <div className={`animated-verification ${channel}`}>
      <div className="verification-stage">
        <div className="secure-orbit orbit-one" />
        <div className="secure-orbit orbit-two" />
        <div className="secure-orbit orbit-three" />
        <svg className="secure-paths" viewBox="0 0 380 220" aria-hidden>
          <path className="email-path" d="M56 62c63 8 65 50 134 50" />
          <path className="phone-path" d="M324 161c-64-7-65-49-134-49" />
        </svg>

        <div className="secure-core">
          <span>
            <Icon name="shield" size={29} />
          </span>
          <i className="core-scan" />
        </div>

        <button
          className={`channel-orb email-orb ${channel === "email" ? "active" : ""}`}
          onClick={() => setChannel("email")}
        >
          <span>
            <Icon name="message" size={19} />
          </span>
          <i>
            <Icon name="check" size={8} />
          </i>
        </button>
        <button
          className={`channel-orb phone-orb ${channel === "phone" ? "active" : ""}`}
          onClick={() => setChannel("phone")}
        >
          <span>
            <Icon name="user" size={19} />
          </span>
          <i>
            <Icon name="check" size={8} />
          </i>
        </button>

        <span className="secure-packet packet-one" />
        <span className="secure-packet packet-two" />
        <div className="encryption-badge">
          <i /> END-TO-END ENCRYPTED
        </div>
      </div>

      <div className="verification-channels">
        <button className={channel === "email" ? "active" : ""} onClick={() => setChannel("email")}>
          <span className="channel-icon">
            <Icon name="message" size={19} />
          </span>
          <p>
            <small>RECOMMENDED</small>
            <strong>Email address</strong>
            <em>n•••@theloom.in</em>
          </p>
          <div className="delivery-time">
            <span>Instant</span>
            <i className="verification-radio" />
          </div>
        </button>
        <button className={channel === "phone" ? "active" : ""} onClick={() => setChannel("phone")}>
          <span className="channel-icon phone">
            <Icon name="user" size={19} />
          </span>
          <p>
            <small>SMS CODE</small>
            <strong>Phone number</strong>
            <em>+91 ••••• 48210</em>
          </p>
          <div className="delivery-time">
            <span>~10 sec</span>
            <i className="verification-radio" />
          </div>
        </button>
      </div>

      <div className="verification-feedback">
        <span>
          <Icon name="check" size={12} />
        </span>
        <p>
          <strong>{channel === "email" ? "Email selected" : "SMS selected"}</strong>
          <small>Your one-time code will expire after 5 minutes.</small>
        </p>
        <div className="feedback-bars">
          <i />
          <i />
          <i />
        </div>
      </div>
    </div>
  );
}

function CommonShell({
  title,
  subtitle,
  step,
  back,
  children,
}: {
  title: string;
  subtitle: string;
  step: number;
  back: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flow-screen common-flow">
      <StatusBar />
      <header>
        <button onClick={back}>‹</button>
        <div>
          {[2, 3, 4, 5].map((value) => (
            <i className={step >= value ? "active" : ""} key={value} />
          ))}
        </div>
        <span>{step - 1}/4</span>
      </header>
      <main>
        <span className="flow-kicker">GETTING STARTED</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {children}
      </main>
    </div>
  );
}

function RoleWelcome({ role }: { role: OnboardingRole }) {
  const creatorMode = role === "creator";
  return (
    <div className={`animated-role-welcome ${role}`}>
      <div className="role-preview-stage">
        <div className="role-aurora aurora-one" />
        <div className="role-aurora aurora-two" />
        <svg className="role-orbit-paths" viewBox="0 0 390 285" aria-hidden>
          <ellipse cx="195" cy="137" rx="137" ry="92" />
          <path d="M44 190c77-105 230-114 304-21" />
        </svg>

        <div className="role-main-card">
          {creatorMode ? (
            <>
              <img src={creators[0].image} alt="Creator profile preview" />
              <div className="role-card-shade" />
              <span className="role-availability">
                <i /> Available
              </span>
              <div className="role-card-copy">
                <strong>
                  Aarohi Mehta{" "}
                  <b>
                    <Icon name="check" size={7} />
                  </b>
                </strong>
                <small>Fashion · Beauty · Mumbai</small>
              </div>
            </>
          ) : (
            <div className="brand-preview-card">
              <span>THE LOOM</span>
              <strong>
                Summer
                <br />
                in colour.
              </strong>
              <i />
              <b>Creator campaign</b>
            </div>
          )}
        </div>

        <div className="opportunity-card">
          <span className="opportunity-brand">{creatorMode ? "NB" : "AM"}</span>
          <p>
            <small>{creatorMode ? "NEW BRAND MATCH" : "TOP CREATOR MATCH"}</small>
            <strong>{creatorMode ? "Nura Beauty" : "Aarohi Mehta"}</strong>
            <em>{creatorMode ? "₹24K · 96% fit" : "5.8% engagement"}</em>
          </p>
          <i>
            <Icon name="sparkles" size={11} />
          </i>
        </div>

        <div className="welcome-metric-card">
          <Icon name="trending" size={15} />
          <p>
            <strong>{creatorMode ? "182K" : "2.8M"}</strong>
            <small>{creatorMode ? "Avg. views" : "Campaign reach"}</small>
          </p>
          <span>+18%</span>
        </div>

        <div className="welcome-avatar-stack">
          {creators.slice(1, 4).map((creator) => (
            <img key={creator.id} src={creator.image} alt="" />
          ))}
          <strong>+24</strong>
        </div>

        <span className="welcome-trust-chip">
          <Icon name="shield" size={12} /> Verified network
        </span>
        <span className="welcome-ai-chip">
          <i /> AI matching live
        </span>
      </div>

      <div className="role-benefit-strip">
        <div>
          <span>
            <Icon name={creatorMode ? "briefcase" : "search"} size={16} />
          </span>
          <strong>{creatorMode ? "Paid work" : "Find talent"}</strong>
          <small>{creatorMode ? "Matched to you" : "AI-powered"}</small>
        </div>
        <div>
          <span>
            <Icon name="message" size={16} />
          </span>
          <strong>One workspace</strong>
          <small>Brief to approval</small>
        </div>
        <div>
          <span>
            <Icon name="wallet" size={16} />
          </span>
          <strong>{creatorMode ? "Fast payouts" : "Clear pricing"}</strong>
          <small>Secure & tracked</small>
        </div>
      </div>

      <div className="role-setup-note">
        <span>
          <Icon name="sparkles" size={16} />
        </span>
        <p>
          <strong>Personalised in about 5 minutes</strong>
          <small>Your answers power better recommendations. Progress saves automatically.</small>
        </p>
        <div className="setup-time-ring">
          <strong>5</strong>
          <small>MIN</small>
        </div>
      </div>
    </div>
  );
}

function ChipPicker({
  options,
  selected,
  toggle,
}: {
  options: string[];
  selected: string[];
  toggle: (s: string) => void;
}) {
  return (
    <div className="choice-grid">
      {options.map((option) => (
        <button
          key={option}
          className={selected.includes(option) ? "active" : ""}
          onClick={() => toggle(option)}
        >
          {option}
          {selected.includes(option) && <Icon name="check" size={12} />}
        </button>
      ))}
    </div>
  );
}

function OnboardingFields({
  role,
  title,
  selected,
  toggle,
}: {
  role: OnboardingRole;
  title: string;
  selected: string[];
  toggle: (s: string) => void;
}) {
  const pickerMap: Record<string, string[]> = {
    "Marketing Goals": [
      "Brand awareness",
      "Drive sales",
      "Generate leads",
      "Create UGC",
      "Store visits",
      "App installs",
    ],
    "Influencer Categories": [
      "Fashion",
      "Beauty",
      "Technology",
      "Food",
      "Travel",
      "Fitness",
      "Finance",
      "Lifestyle",
    ],
    "Creator Type Preferences": [
      "Nano · 1K–10K",
      "Micro · 10K–100K",
      "Mid-tier · 100K–500K",
      "Macro · 500K+",
    ],
    "Preferred Languages": [
      "English",
      "Hindi",
      "Marathi",
      "Tamil",
      "Telugu",
      "Bengali",
      "Kannada",
      "Gujarati",
    ],
    "Campaign Requirements": [
      "Instagram Reels",
      "Stories",
      "YouTube videos",
      "UGC videos",
      "Product reviews",
      "Store visits",
    ],
    "Collaboration Preferences": [
      "Paid collaboration",
      "Product barter",
      "Affiliate commission",
      "Long-term ambassador",
    ],
    "Creator Category": [
      "Fashion",
      "Beauty",
      "Technology",
      "Food",
      "Travel",
      "Fitness",
      "Finance",
      "Lifestyle",
    ],
    "Content Categories": [
      "Fashion",
      "Beauty",
      "Technology",
      "Food",
      "Travel",
      "Fitness",
      "Wellness",
      "Education",
    ],
    "Content Formats": [
      "Reels",
      "Stories",
      "Posts",
      "YouTube videos",
      "Shorts",
      "UGC videos",
      "Photography",
    ],
    "Preferred Brand Categories": [
      "Fashion",
      "Beauty",
      "Technology",
      "Food & beverage",
      "Travel",
      "Fitness",
      "Finance",
    ],
    "Preferred Platforms": ["Instagram", "YouTube", "Facebook", "LinkedIn", "X / Twitter"],
  };
  if (pickerMap[title])
    return <ChipPicker options={pickerMap[title]} selected={selected} toggle={toggle} />;
  if (title === "Face Verification") return <FaceVerification representative={role === "brand"} />;
  if (title === "Social Media Accounts")
    return <SocialConnections creatorMode={role === "creator"} />;
  if (title === "Social Account Verification")
    return (
      <div className="verify-card">
        <span>
          <Icon name="instagram" size={29} />
        </span>
        <h3>@theloom.in</h3>
        <p>We’ll open a secure authorisation window. Orbitly never receives your password.</p>
        <div>
          <Icon name="shield" size={15} /> Secure OAuth connection
        </div>
        <button>Verify ownership</button>
      </div>
    );
  if (title === "Content Portfolio")
    return (
      <div className="upload-zone">
        <Icon name="camera" size={30} />
        <strong>Add your best work</strong>
        <span>Upload photos, videos, or paste social links</span>
        <button>
          <Icon name="plus" size={15} /> Add portfolio item
        </button>
      </div>
    );
  if (title === "AI Business Analysis" || title === "AI Creator Profile Analysis")
    return <AIAnalysis role={role} />;
  if (
    title === "Marketing Budget" ||
    title === "Number of Creators" ||
    title === "Pricing Preferences"
  )
    return (
      <div className="range-card">
        <div>
          <span>{title === "Number of Creators" ? "2" : "₹10K"}</span>
          <span>{title === "Number of Creators" ? "50+" : "₹5L+"}</span>
        </div>
        <div className="flow-range">
          <i />
          <i />
        </div>
        <strong>{title === "Number of Creators" ? "8–15 creators" : "₹50K – ₹1L"}</strong>
        <small>Typical {title.toLowerCase()} per campaign</small>
      </div>
    );
  if (title === "Availability") return <AvailabilityScheduler />;
  if (title === "Payment Information")
    return (
      <div className="field-stack">
        <label>
          ACCOUNT HOLDER
          <input defaultValue="Aarohi Mehta" />
        </label>
        <label>
          UPI ID
          <input defaultValue="aarohi@okaxis" />
        </label>
        <label>
          PAN NUMBER
          <input placeholder="ABCDE1234F" />
        </label>
        <div className="secure-inline">
          <Icon name="shield" size={14} /> Encrypted and securely stored
        </div>
      </div>
    );
  if (title === "Target Locations" || title === "Location Details")
    return (
      <AnimatedLocationMap creatorMode={role === "creator"} onSelect={toggle} selected={selected} />
    );
  if (title === "Audience Information" || title === "Target Audience")
    return (
      <AudienceInformation creatorMode={role === "creator"} selected={selected} toggle={toggle} />
    );
  const fields: Record<string, [string, string][]> = {
    "Business Information": [
      ["COMPANY NAME", "The Loom"],
      ["BUSINESS TYPE", "D2C brand"],
    ],
    "Business Details": [
      ["WEBSITE", "theloom.in"],
      ["INDUSTRY", "Fashion & apparel"],
      ["HEADQUARTERS", "Mumbai, India"],
    ],
    "About Your Business": [
      [
        "COMPANY DESCRIPTION",
        "The Loom creates modern, responsibly made clothing for everyday India.",
      ],
    ],
    "Personal Information": [
      ["LEGAL NAME", "Aarohi Mehta"],
      ["CREATOR USERNAME", "@aarohi.edits"],
      ["DISPLAY NAME", "Aarohi"],
    ],
    "Content Performance": [
      ["AVERAGE REEL VIEWS", "182,000"],
      ["ENGAGEMENT RATE", "5.8%"],
      ["AVERAGE STORY VIEWS", "42,000"],
    ],
    "Previous Collaborations": [
      ["BRANDS WORKED WITH", "Myntra, Nykaa, Plum"],
      ["HIGHLIGHT", "Summer launch generated 1.2M views"],
    ],
    "Products & Services": [
      ["PRODUCTS OR SERVICES", "Contemporary clothing and accessories"],
      ["WHAT MAKES YOU DIFFERENT", "Responsibly made essentials for modern India"],
    ],
  };
  const currentFields = fields[title] || [["ADD INFORMATION", "Type your answer here"]];
  return (
    <div className="field-stack">
      {currentFields.map(([label, value]) => (
        <label key={label}>
          {label}
          {title === "About Your Business" ? (
            <textarea defaultValue={value} />
          ) : (
            <input defaultValue={value} />
          )}
        </label>
      ))}
    </div>
  );
}

function AvailabilityScheduler() {
  const weekDays = [
    ["M", "Mon"],
    ["T", "Tue"],
    ["W", "Wed"],
    ["T", "Thu"],
    ["F", "Fri"],
    ["S", "Sat"],
    ["S", "Sun"],
  ];
  const [workingDays, setWorkingDays] = useState([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [leadTime, setLeadTime] = useState("3 days");
  const [sameDay, setSameDay] = useState(false);
  const defaultDates = Array.from({ length: 30 }, (_, index) => index + 1).filter((date) => {
    const day = new Date(2025, 5, date).getDay();
    return day !== 0 && day !== 6;
  });
  const [availableDates, setAvailableDates] = useState(defaultDates);

  const toggleWorkingDay = (day: number) =>
    setWorkingDays((days) =>
      days.includes(day) ? days.filter((item) => item !== day) : [...days, day],
    );
  const toggleDate = (date: number) =>
    setAvailableDates((dates) =>
      dates.includes(date) ? dates.filter((item) => item !== date) : [...dates, date],
    );
  const applyWeekToCalendar = () => {
    setAvailableDates(
      Array.from({ length: 30 }, (_, index) => index + 1).filter((date) =>
        workingDays.includes(new Date(2025, 5, date).getDay() || 7),
      ),
    );
  };

  return (
    <div className="availability-scheduler">
      <section className="availability-status-card">
        <div className="availability-pulse">
          <i />
          <span>
            <Icon name="calendar" size={19} />
          </span>
        </div>
        <p>
          <small>DEFAULT AVAILABILITY</small>
          <strong>{workingDays.length} days per week</strong>
          <em>
            {startTime} – {endTime} · Asia/Kolkata
          </em>
        </p>
        <div className="availability-live">
          <i /> ACTIVE
        </div>
      </section>

      <section className="weekly-schedule">
        <header>
          <div>
            <span>WEEKLY SCHEDULE</span>
            <strong>Choose your working days</strong>
          </div>
          <button onClick={applyWeekToCalendar}>Apply to month</button>
        </header>
        <div className="weekday-picker">
          {weekDays.map(([letter, name], index) => {
            const dayNumber = index + 1;
            return (
              <button
                className={workingDays.includes(dayNumber) ? "active" : ""}
                onClick={() => toggleWorkingDay(dayNumber)}
                key={name}
              >
                <span>{letter}</span>
                <small>{name}</small>
              </button>
            );
          })}
        </div>
        <div className="default-time-row">
          <label>
            <span>START TIME</span>
            <div>
              <Icon name="clock" size={15} />
              <input
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </div>
          </label>
          <i className="time-connector" />
          <label>
            <span>END TIME</span>
            <div>
              <Icon name="clock" size={15} />
              <input
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
              />
            </div>
          </label>
        </div>
        <div className="schedule-summary">
          <Icon name="sparkles" size={14} />
          <span>
            <strong>{workingDays.length * 9} hours available weekly</strong> based on your default
            schedule
          </span>
        </div>
      </section>

      <section className="availability-calendar">
        <header>
          <button aria-label="Previous month">‹</button>
          <div>
            <span>YOUR AVAILABILITY</span>
            <strong>June 2025</strong>
          </div>
          <button aria-label="Next month">›</button>
        </header>
        <div className="calendar-week-labels">
          {["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {Array.from({ length: 30 }, (_, index) => index + 1).map((date) => (
            <button
              className={`${availableDates.includes(date) ? "available" : ""} ${date === 18 ? "today" : ""}`}
              onClick={() => toggleDate(date)}
              key={date}
            >
              <span>{date}</span>
              {availableDates.includes(date) && <i />}
            </button>
          ))}
        </div>
        <footer>
          <div>
            <i className="selected-dot" />
            <span>
              <strong>{availableDates.length} available days</strong>
              <small>Tap a date to change it</small>
            </span>
          </div>
          <button onClick={() => setAvailableDates(defaultDates)}>Reset</button>
        </footer>
      </section>

      <section className="booking-preferences">
        <label>
          <span>
            <Icon name="clock" size={16} />
          </span>
          <p>
            <strong>Minimum booking notice</strong>
            <small>How early should brands book?</small>
          </p>
          <select value={leadTime} onChange={(event) => setLeadTime(event.target.value)}>
            <option>1 day</option>
            <option>3 days</option>
            <option>7 days</option>
            <option>14 days</option>
          </select>
        </label>
        <label>
          <span>
            <Icon name="trending" size={16} />
          </span>
          <p>
            <strong>Same-day bookings</strong>
            <small>Allow urgent collaboration requests</small>
          </p>
          <button
            className={`schedule-toggle ${sameDay ? "on" : ""}`}
            onClick={() => setSameDay(!sameDay)}
          >
            <i />
          </button>
        </label>
      </section>

      <div className="calendar-note">
        <Icon name="shield" size={15} />
        <p>
          <strong>You stay in control</strong>
          <small>Availability helps matching. Every booking still needs your approval.</small>
        </p>
      </div>
    </div>
  );
}

function FaceVerification({ representative }: { representative: boolean }) {
  const [stage, setStage] = useState<"intro" | "camera" | "processing" | "verified">("intro");
  const startProcessing = () => {
    setStage("processing");
    window.setTimeout(() => setStage("verified"), 1900);
  };

  if (stage === "intro") {
    return (
      <div className="face-verification face-intro">
        <div className="face-trust-visual">
          <div className="face-halo halo-one" />
          <div className="face-halo halo-two" />
          <div className="face-outline">
            <svg viewBox="0 0 100 120" aria-hidden>
              <path d="M23 101c2-19 13-29 27-29s25 10 27 29M31 37c0-20 9-31 19-31s19 11 19 31c0 22-8 36-19 36S31 59 31 37Z" />
              <circle cx="42" cy="39" r="2" />
              <circle cx="58" cy="39" r="2" />
              <path d="M43 55c5 4 9 4 14 0" />
            </svg>
            <i className="face-scan-preview" />
          </div>
          <span className="face-lock">
            <Icon name="shield" size={15} />
          </span>
          <span className="face-live-chip">
            <i /> PRIVATE & SECURE
          </span>
          <span className="face-time-chip">
            <Icon name="clock" size={12} /> Under 30 sec
          </span>
        </div>
        <div className="face-intro-copy">
          <h3>Verify it’s really you</h3>
          <p>
            {representative
              ? "We’ll compare a live selfie with the authorised representative’s identity details."
              : "A quick liveness check protects your identity and gives brands confidence in your profile."}
          </p>
        </div>
        <div className="face-benefits">
          <div>
            <span>
              <Icon name="camera" size={15} />
            </span>
            <p>
              <strong>One live selfie</strong>
              <small>No video is stored</small>
            </p>
          </div>
          <div>
            <span>
              <Icon name="shield" size={15} />
            </span>
            <p>
              <strong>Encrypted processing</strong>
              <small>Deleted after verification</small>
            </p>
          </div>
          <div>
            <span>
              <Icon name="check" size={15} />
            </span>
            <p>
              <strong>Verified badge</strong>
              <small>Build trust instantly</small>
            </p>
          </div>
        </div>
        <button className="face-action" onClick={() => setStage("camera")}>
          <Icon name="camera" size={17} /> Enable camera
        </button>
        <small className="face-consent">
          By continuing, you consent to biometric processing for identity verification.
        </small>
      </div>
    );
  }

  if (stage === "camera") {
    return (
      <div className="face-verification face-camera">
        <div className="camera-preview">
          <img src={creators[0].image} alt="Live camera preview" />
          <div className="camera-vignette" />
          <div className="face-guide">
            {Array.from({ length: 10 }).map((_, index) => (
              <i className={`landmark lm-${index + 1}`} key={index} />
            ))}
            <span className="live-scan-line" />
          </div>
          <span className="camera-status">
            <i /> CAMERA LIVE
          </span>
          <span className="camera-secure">
            <Icon name="shield" size={12} /> Encrypted
          </span>
          <div className="pose-instruction">
            <strong>Position your face in the oval</strong>
            <small>Look straight ahead and keep still</small>
          </div>
        </div>
        <div className="capture-guides">
          <span className="done">
            <Icon name="check" size={11} /> Good lighting
          </span>
          <span>
            <Icon name="user" size={11} /> One face
          </span>
          <span>
            <Icon name="camera" size={11} /> No glasses
          </span>
        </div>
        <button className="capture-button" onClick={startProcessing}>
          <span>
            <i />
          </span>
          Capture & verify
        </button>
        <button className="face-back-action" onClick={() => setStage("intro")}>
          Not ready? Go back
        </button>
      </div>
    );
  }

  if (stage === "processing") {
    return (
      <div className="face-verification face-processing">
        <div className="processing-face">
          <div className="processing-ring pr-one" />
          <div className="processing-ring pr-two" />
          <img src={creators[0].image} alt="Captured face" />
          <span className="processing-scan" />
          {Array.from({ length: 8 }).map((_, index) => (
            <i className={`process-point pp-${index + 1}`} key={index} />
          ))}
        </div>
        <span className="processing-kicker">
          <i /> ANALYSING LIVE CAPTURE
        </span>
        <h3>Checking your identity…</h3>
        <p>Keep this screen open. This usually takes only a few seconds.</p>
        <div className="processing-checks">
          <div className="complete">
            <span>
              <Icon name="check" size={11} />
            </span>
            <p>
              <strong>Face detected</strong>
              <small>Capture quality looks good</small>
            </p>
          </div>
          <div className="complete">
            <span>
              <Icon name="check" size={11} />
            </span>
            <p>
              <strong>Liveness check</strong>
              <small>Natural movement confirmed</small>
            </p>
          </div>
          <div className="working">
            <span>
              <i />
            </span>
            <p>
              <strong>Identity match</strong>
              <small>Comparing facial markers…</small>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="face-verification face-verified">
      <div className="verified-face-scene">
        <div className="verified-burst vb-one" />
        <div className="verified-burst vb-two" />
        <img src={creators[0].image} alt="Verified profile" />
        <span className="face-verified-check">
          <Icon name="check" size={23} />
        </span>
        <i className="verified-particle vp-one" />
        <i className="verified-particle vp-two" />
        <i className="verified-particle vp-three" />
      </div>
      <span className="verified-label">
        <Icon name="shield" size={12} /> FACE VERIFIED
      </span>
      <h3>Identity confirmed</h3>
      <p>Your liveness check passed and your face was successfully matched.</p>
      <div className="verification-score">
        <div>
          <strong>98.6%</strong>
          <span>Face match</span>
        </div>
        <div>
          <strong>Passed</strong>
          <span>Liveness</span>
        </div>
        <div>
          <strong>High</strong>
          <span>Quality</span>
        </div>
      </div>
      <div className="privacy-confirmation">
        <Icon name="shield" size={16} />
        <p>
          <strong>Your live capture is protected</strong>
          <small>Temporary biometric data has been deleted.</small>
        </p>
      </div>
      <button className="face-retry" onClick={() => setStage("camera")}>
        Retake verification
      </button>
    </div>
  );
}

function SocialConnections({ creatorMode }: { creatorMode: boolean }) {
  const [connected, setConnected] = useState(["Instagram"]);
  const [syncing, setSyncing] = useState<string | null>(null);
  const accounts = [
    {
      name: "Instagram",
      icon: "instagram" as IconName,
      handle: creatorMode ? "@aarohi.edits" : "@theloom.in",
      metric: creatorMode ? "248K followers" : "84K followers",
      color: "instagram",
    },
    {
      name: "YouTube",
      icon: "youtube" as IconName,
      handle: creatorMode ? "@AarohiCreates" : "@TheLoomIndia",
      metric: creatorMode ? "92K subscribers" : "12K subscribers",
      color: "youtube",
    },
    {
      name: "Facebook",
      icon: "facebook" as IconName,
      handle: creatorMode ? "Aarohi Mehta" : "The Loom India",
      metric: creatorMode ? "36K followers" : "51K followers",
      color: "facebook",
    },
  ];

  const connect = (name: string) => {
    if (connected.includes(name)) {
      setConnected((items) => items.filter((item) => item !== name));
      return;
    }
    setSyncing(name);
    window.setTimeout(() => {
      setConnected((items) => [...items, name]);
      setSyncing(null);
    }, 1100);
  };

  return (
    <div className="social-connections">
      <div className="social-network-visual">
        <div className="network-ring outer-ring" />
        <div className="network-ring inner-ring" />
        <svg className="network-lines" viewBox="0 0 390 240" preserveAspectRatio="none" aria-hidden>
          <path className="network-spoke spoke-instagram" d="M195 112 72 60" />
          <path className="network-spoke spoke-youtube" d="M195 112 318 60" />
          <path className="network-spoke spoke-facebook" d="M195 112 307 182" />
          <circle className="network-junction" cx="195" cy="112" r="4" />
        </svg>
        <div className="network-profile connection-hub" aria-label="Secure social connection hub">
          <span>
            <Icon name="link" size={25} />
          </span>
          <b className="hub-pulse" />
          <i>
            <Icon name="check" size={8} />
          </i>
        </div>
        {accounts.map((account, index) => (
          <button
            className={`network-platform np-${index} ${connected.includes(account.name) ? "connected" : ""}`}
            key={account.name}
            onClick={() => connect(account.name)}
          >
            <span className={account.color}>
              <Icon name={account.icon} size={19} />
            </span>
            {connected.includes(account.name) && (
              <i>
                <Icon name="check" size={9} />
              </i>
            )}
          </button>
        ))}
        <div className="network-status">
          <span>
            <i /> LIVE SYNC
          </span>
          <strong>{connected.length} of 3 connected</strong>
        </div>
      </div>

      <div className="social-account-list">
        {accounts.map((account) => {
          const isConnected = connected.includes(account.name);
          const isSyncing = syncing === account.name;
          return (
            <article className={isConnected ? "connected" : ""} key={account.name}>
              <span className={`social-app-icon ${account.color}`}>
                <Icon name={account.icon} size={21} />
                {isConnected && (
                  <i>
                    <Icon name="check" size={8} />
                  </i>
                )}
              </span>
              <div>
                <strong>{account.name}</strong>
                <small>{isConnected ? account.handle : "Connect your account"}</small>
                {isConnected && <em>{account.metric}</em>}
              </div>
              <button
                className={isSyncing ? "syncing" : ""}
                onClick={() => connect(account.name)}
                disabled={isSyncing}
              >
                {isSyncing ? (
                  <>
                    <i /> Syncing
                  </>
                ) : isConnected ? (
                  "Manage"
                ) : (
                  <>
                    <Icon name="link" size={12} /> Connect
                  </>
                )}
              </button>
              {isSyncing && (
                <div className="sync-progress">
                  <i />
                </div>
              )}
            </article>
          );
        })}
      </div>

      {connected.length > 0 && (
        <div className="social-data-preview">
          <header>
            <div>
              <span>LIVE DATA PREVIEW</span>
              <strong>{creatorMode ? "Audience intelligence" : "Brand social reach"}</strong>
            </div>
            <i>
              <Icon name="sparkles" size={15} />
            </i>
          </header>
          <div className="sync-metrics">
            <div>
              <strong>{creatorMode ? "248K" : "147K"}</strong>
              <span>Total audience</span>
              <i>
                <b style={{ width: "82%" }} />
              </i>
            </div>
            <div>
              <strong>{creatorMode ? "5.8%" : "4.2%"}</strong>
              <span>Engagement</span>
              <i>
                <b style={{ width: "64%" }} />
              </i>
            </div>
            <div>
              <strong>{creatorMode ? "182K" : "96K"}</strong>
              <span>Avg. reach</span>
              <i>
                <b style={{ width: "73%" }} />
              </i>
            </div>
          </div>
          <p>
            <Icon name="clock" size={12} /> Metrics refresh automatically every 24 hours
          </p>
        </div>
      )}

      <div className="oauth-note">
        <span>
          <Icon name="shield" size={17} />
        </span>
        <p>
          <strong>Secure, read-only connection</strong>
          <small>We never post without permission or store your passwords.</small>
        </p>
      </div>
    </div>
  );
}

function AudienceInformation({
  creatorMode,
  selected,
  toggle,
}: {
  creatorMode: boolean;
  selected: string[];
  toggle: (value: string) => void;
}) {
  const [gender, setGender] = useState("Women");
  const [age, setAge] = useState("18–24");
  const ages = [
    { label: "13–17", value: 9 },
    { label: "18–24", value: 78 },
    { label: "25–34", value: 54 },
    { label: "35–44", value: 28 },
    { label: "45+", value: 12 },
  ];

  return (
    <div className="audience-builder">
      <div className="audience-overview">
        <div className="audience-total">
          <span>
            <Icon name="user" size={19} />
          </span>
          <p>
            <small>{creatorMode ? "TOTAL AUDIENCE" : "ESTIMATED MARKET"}</small>
            <strong>{creatorMode ? "248K" : "2.4M"}</strong>
          </p>
          <b>
            <Icon name="trending" size={12} /> 12.4%
          </b>
        </div>
        <div className="audience-source">
          <span className="source-instagram">
            <Icon name="instagram" size={14} />
          </span>
          <p>
            <strong>
              {creatorMode ? "Instagram insights connected" : "India market intelligence"}
            </strong>
            <small>{creatorMode ? "Updated 2 hours ago" : "Estimated from your selections"}</small>
          </p>
          <Icon name="check" size={14} />
        </div>
      </div>

      <section className="demographic-card">
        <header>
          <div>
            <span>AGE DISTRIBUTION</span>
            <strong>{creatorMode ? "Your audience" : "Target age groups"}</strong>
          </div>
          <button>View details</button>
        </header>
        <div className="age-chart">
          {ages.map((item, index) => (
            <button
              className={age === item.label ? "active" : ""}
              onClick={() => setAge(item.label)}
              key={item.label}
            >
              <span className="age-value">{age === item.label ? `${item.value}%` : ""}</span>
              <i>
                <b
                  className={`age-bar age-bar-${index}`}
                  style={{ height: `${Math.max(item.value, 18)}%` }}
                />
              </i>
              <small>{item.label}</small>
            </button>
          ))}
        </div>
        <p className="chart-insight">
          <Icon name="sparkles" size={14} />
          <span>
            <strong>Strongest segment</strong> · {age} accounts for the highest engagement.
          </span>
        </p>
      </section>

      <section className="gender-card">
        <div className="gender-donut">
          <svg viewBox="0 0 44 44">
            <circle className="donut-track" cx="22" cy="22" r="17" />
            <circle className="donut-women" cx="22" cy="22" r="17" />
            <circle className="donut-men" cx="22" cy="22" r="17" />
          </svg>
          <span>
            <strong>68%</strong>
            <small>Women</small>
          </span>
        </div>
        <div className="gender-copy">
          <span>PRIMARY GENDER</span>
          <strong>{gender}</strong>
          <div>
            {["Women", "Men", "All"].map((item) => (
              <button
                className={gender === item ? "active" : ""}
                onClick={() => setGender(item)}
                key={item}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="audience-locations">
        <header>
          <span>TOP LOCATIONS</span>
          <button>
            <Icon name="plus" size={14} /> Add
          </button>
        </header>
        <div>
          {[
            ["Mumbai", "34%", "#dfff4f"],
            ["Delhi NCR", "22%", "#b9a8ff"],
            ["Bengaluru", "16%", "#ffbe7b"],
          ].map(([city, value, color]) => (
            <button key={city}>
              <i style={{ background: color }}>
                <Icon name="pin" size={13} />
              </i>
              <span>
                <strong>{city}</strong>
                <small>India</small>
              </span>
              <b>{value}</b>
              <Icon name="chevron" size={13} />
            </button>
          ))}
        </div>
      </section>

      <label className="audience-traits-label">AUDIENCE TRAITS</label>
      <div className="audience-traits">
        {["Urban", "Gen Z", "Premium buyers", "Professionals", "High intent"].map((trait) => (
          <button
            className={selected.includes(trait) ? "active" : ""}
            onClick={() => toggle(trait)}
            key={trait}
          >
            {trait}
            {selected.includes(trait) ? (
              <Icon name="check" size={11} />
            ) : (
              <Icon name="plus" size={11} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function AnimatedLocationMap({
  creatorMode,
  onSelect,
  selected,
}: {
  creatorMode: boolean;
  onSelect: (city: string) => void;
  selected: string[];
}) {
  const cities = [
    {
      name: "Mumbai",
      state: "Maharashtra",
      count: "1.2K",
      districts: ["Bandra", "Andheri", "Lower Parel"],
    },
    { name: "Delhi NCR", state: "Delhi", count: "980", districts: ["Gurugram", "Saket", "Noida"] },
    {
      name: "Bengaluru",
      state: "Karnataka",
      count: "840",
      districts: ["Indiranagar", "Koramangala", "HSR"],
    },
    {
      name: "Pune",
      state: "Maharashtra",
      count: "420",
      districts: ["Koregaon Park", "Baner", "Viman Nagar"],
    },
  ];
  const [activeCity, setActiveCity] = useState(cities[0]);
  const { toast } = useBookings();
  const places = usePlaces();
  const party = creatorMode ? "creator" : "brand";
  const saved = places.placeFor(party);
  const gps = usePreciseLocate();
  const [exact, setExact] = useState<Geo.SavedPlace | null>(places.isSet(party) ? saved : null);
  const radius = exact?.radiusKm ?? saved.radiusKm;
  const store = (p: Geo.SavedPlace) => {
    setExact(p);
    places.save(party, p);
  };
  const chooseCity = (city: (typeof cities)[0]) => {
    setActiveCity(city);
    onSelect(city.name);
  };
  const locateMe = async () => {
    const p = await gps.locate();
    if (!p) return;
    store({ ...p, radiusKm: radius });
    const match = cities.find((c) => p.city.toLowerCase().includes(c.name.split(" ")[0].toLowerCase()));
    if (match) chooseCity(match);
    toast(`Located · ${p.area || p.city}${p.accuracy ? ` · ${Geo.formatAccuracy(p.accuracy)}` : ""}`, "success");
  };
  const setRadius = (km: number) => store({ ...(exact ?? saved), radiusKm: km });

  return (
    <div className="animated-location">
      <label className="map-field-label">COUNTRY</label>
      <button className="map-country">
        <span className="india-flag">IN</span>
        <strong>India</strong>
        <Icon name="chevron" size={15} />
      </button>

      <div className="live-map">
        <svg className="map-canvas" viewBox="0 0 390 290" preserveAspectRatio="none" aria-hidden>
          <path className="map-block b1" d="M-20 38 85 10l52 62-82 63-74-32Z" />
          <path className="map-block b2" d="m155-20 110 12 15 85-93 38-47-58Z" />
          <path className="map-block b3" d="m288 23 122-10 14 112-112 28-37-69Z" />
          <path className="map-block b4" d="m-15 164 111-35 61 55-30 110H-20Z" />
          <path className="map-block b5" d="m174 124 86-35 65 68-22 129-124 20-38-84Z" />
          <path className="map-block b6" d="m326 171 92-34 12 168-119-8Z" />
          <path className="map-road-wide" d="M-20 225C75 177 101 211 171 167s140-26 239-95" />
          <path
            className="map-road-thin"
            d="M47-20c17 85 68 101 81 166s-9 94-2 167M281-20c-19 62 19 98 6 154s-57 89-42 178"
          />
          <path
            className="animated-route-shadow"
            d="M46 247C92 215 117 237 151 201s52-18 75-53 56-38 94-69"
          />
          <path
            className="animated-route"
            pathLength="1"
            d="M46 247C92 215 117 237 151 201s52-18 75-53 56-38 94-69"
          />
        </svg>

        <div className="map-live-badge">
          <i /> LIVE CREATOR MAP
        </div>
        <button className="map-locate" aria-label="Use my precise location" onClick={locateMe} disabled={gps.busy}>
          {gps.busy ? <i className="bk-spin" /> : <Icon name="pin" size={17} />}
        </button>

        <span className="district-label district-one">{activeCity.districts[0]}</span>
        <span className="district-label district-two">{activeCity.districts[1]}</span>
        <span className="district-label district-three">{activeCity.districts[2]}</span>

        <div className="selected-map-pin">
          <i className="pin-wave wave-one" />
          <i className="pin-wave wave-two" />
          <span>
            <Icon name="pin" size={20} />
          </span>
        </div>

        <div className="creator-map-dot md-one">
          <img src={creators[0].image} alt="" />
          <i />
        </div>
        <div className="creator-map-dot md-two">
          <img src={creators[1].image} alt="" />
          <i />
        </div>
        <div className="creator-map-dot md-three">
          <img src={creators[2].image} alt="" />
          <i />
        </div>
        <div className="creator-map-dot md-four">
          <img src={creators[3].image} alt="" />
          <i />
        </div>

        <span className="moving-signal signal-one" />
        <span className="moving-signal signal-two" />

        <div className="map-summary">
          <div className="summary-faces">
            {creators.slice(0, 3).map((creator) => (
              <img key={creator.id} src={creator.image} alt="" />
            ))}
            <strong>+{activeCity.count}</strong>
          </div>
          <p>
            <strong>
              {creatorMode ? "340 brands can find you" : `${activeCity.count} creators nearby`}
            </strong>
            <small>{activeCity.name} · Updated live</small>
          </p>
          <Icon name="sparkles" size={17} />
        </div>
      </div>

      <div className="active-location-row">
        <span>
          <Icon name="pin" size={16} />
        </span>
        <p>
          <small>
            {gps.status === "locating"
              ? `LOCATING${gps.fix ? ` · ${Geo.formatAccuracy(gps.fix.accuracy)}` : "…"}`
              : exact
                ? `EXACT LOCATION${exact.accuracy ? ` · ${Geo.formatAccuracy(exact.accuracy)}` : ""}`
                : "SELECTED LOCATION"}
          </small>
          <strong>
            {exact ? `${exact.label}${exact.area && exact.area !== exact.label ? `, ${exact.area}` : ""}` : `${activeCity.name}, ${activeCity.state}`}
          </strong>
        </p>
        <b>
          <Icon name="check" size={13} />
        </b>
      </div>

      <label className="map-field-label">POPULAR MARKETS</label>
      <div className="animated-city-pills">
        {cities.map((city) => (
          <button
            className={activeCity.name === city.name ? "active" : ""}
            key={city.name}
            onClick={() => chooseCity(city)}
          >
            {city.name}
            {selected.includes(city.name) && <Icon name="check" size={11} />}
          </button>
        ))}
      </div>

      <div className="radius-control">
        <div>
          <span>DISCOVERY RADIUS</span>
          <strong>{radius} km</strong>
        </div>
        <input
          type="range"
          min={1}
          max={Geo.MAX_RADIUS_KM}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          style={{ "--p": `${((radius - 1) / (Geo.MAX_RADIUS_KM - 1)) * 100}%` } as React.CSSProperties}
          aria-label="Discovery radius in kilometres"
        />
        <div className="option-pills bk-radius-pills">
          {Geo.RADIUS_CHOICES.map((km) => (
            <button key={km} className={radius === km ? "active" : ""} onClick={() => setRadius(km)}>
              {km} km
            </button>
          ))}
        </div>
        <small>
          {gps.error
            ? gps.error
            : creatorMode
              ? "Brands within this radius can discover your profile. Tap the pin on the map for your exact GPS location."
              : "We’ll prioritise creators within this campaign area. Tap the pin on the map for your exact GPS location."}
        </small>
      </div>
    </div>
  );
}

function AIAnalysis({ role }: { role: OnboardingRole }) {
  return (
    <div className="ai-analysis">
      <div className="analysis-orb">
        <Icon name="sparkles" size={30} />
        <i />
        <i />
      </div>
      <h3>
        Building your {role === "brand" ? "distribution strategy" : "creator intelligence profile"}
      </h3>
      <div className="analysis-lines">
        {["Understanding your profile", "Mapping audience fit", "Finding growth opportunities"].map(
          (x, i) => (
            <div key={x}>
              <span>
                <Icon name="check" size={12} />
              </span>
              <p>
                {x}
                <small>{i === 2 ? "Analysing…" : "Complete"}</small>
              </p>
            </div>
          ),
        )}
      </div>
      <div className="ai-disclaimer">
        AI recommendations are directional and not guaranteed results.
      </div>
    </div>
  );
}

function ReviewProfile() {
  return (
    <div className="review-sections">
      {[
        ["Business", "The Loom · D2C fashion"],
        ["Goals", "Awareness, sales, UGC"],
        ["Creator preferences", "Micro and mid-tier creators"],
        ["Markets", "Mumbai, Delhi NCR, Bengaluru"],
        ["Budget", "₹50K – ₹1L per campaign"],
      ].map(([label, value]) => (
        <button key={label}>
          <span>
            <small>{label}</small>
            <strong>{value}</strong>
          </span>
          <b>Edit</b>
        </button>
      ))}
      <label className="consent-check">
        <input type="checkbox" defaultChecked />
        <i>
          <Icon name="check" size={10} />
        </i>
        <span>I confirm these details are accurate.</span>
      </label>
    </div>
  );
}

function Onboarding({ onFinish }: { onFinish: () => void }) {
  const [step, setStep] = useState(0);
  const [account, setAccount] = useState<"brand" | "creator">("brand");
  const [goals, setGoals] = useState(["Creator discovery", "Campaign management"]);
  const [city, setCity] = useState("Mumbai");

  const next = () => (step < 4 ? setStep(step + 1) : onFinish());
  const back = () => setStep(Math.max(0, step - 1));
  const toggleGoal = (goal: string) =>
    setGoals((current) =>
      current.includes(goal) ? current.filter((item) => item !== goal) : [...current, goal],
    );

  if (step === 0) {
    return (
      <div className="onboarding-screen welcome-screen">
        <StatusBar />
        <div className="welcome-brand">
          <span className="welcome-mark">
            <i />
            <i />
            <i />
          </span>
          Orbitly
        </div>
        <button className="onboard-skip" onClick={onFinish}>
          Skip
        </button>
        <div className="welcome-collage">
          <img
            className="welcome-main"
            src="https://images.unsplash.com/photo-1747264464985-2bc2e20c739e?crop=faces&fit=crop&w=800&h=1000&q=90"
            alt="Fashion creator"
          />
          <img
            className="welcome-side one"
            src="https://images.unsplash.com/photo-1612130536441-95ece5dcbb86?crop=faces&fit=crop&w=500&h=650&q=90"
            alt="Creator filming content"
          />
          <img
            className="welcome-side two"
            src="https://images.unsplash.com/photo-1582797536372-862bb193b69a?crop=faces&fit=crop&w=500&h=650&q=90"
            alt="Lifestyle creator"
          />
          <span className="floating-stat creators">
            <Icon name="user" size={13} />
            12K+ creators
          </span>
          <span className="floating-stat reach">
            <Icon name="trending" size={13} />
            48M reach
          </span>
        </div>
        <div className="welcome-panel">
          <span className="onboard-kicker">CREATOR-POWERED GROWTH</span>
          <h1>
            Distribution that
            <br />
            <em>moves people.</em>
          </h1>
          <p>Discover, book, and grow with creators your audience already trusts.</p>
          <div className="onboard-dots">
            <i className="active" />
            <i />
            <i />
            <i />
          </div>
          <button className="onboard-primary" onClick={next}>
            Get started <Icon name="arrow" size={17} />
          </button>
          <button className="login-link">
            Already have an account? <strong>Log in</strong>
          </button>
        </div>
      </div>
    );
  }

  if (step === 4) {
    return (
      <div className="onboarding-screen ready-screen">
        <StatusBar />
        <div className="ready-visual">
          <div className="ready-ring ring-one" />
          <div className="ready-ring ring-two" />
          <img src={creators[0].image} alt="" />
          <img src={creators[1].image} alt="" />
          <img src={creators[2].image} alt="" />
          <span className="ready-check">
            <Icon name="check" size={28} />
          </span>
          <span className="ready-chip chip-one">96% match</span>
          <span className="ready-chip chip-two">Mumbai</span>
        </div>
        <div className="ready-copy">
          <span className="onboard-kicker">YOU'RE ALL SET</span>
          <h1>Your creator network is ready.</h1>
          <p>We found 24 high-fit creators and 8 live opportunities for The Loom.</p>
        </div>
        <div className="setup-summary">
          <div>
            <span>
              <Icon name="shield" size={17} />
            </span>
            <p>
              <strong>Business profile created</strong>
              <small>Verification can be completed later</small>
            </p>
            <Icon name="check" size={16} />
          </div>
          <div>
            <span>
              <Icon name="sparkles" size={17} />
            </span>
            <p>
              <strong>Recommendations personalised</strong>
              <small>Based on your goals and location</small>
            </p>
            <Icon name="check" size={16} />
          </div>
        </div>
        <div className="onboard-footer">
          <button className="onboard-primary" onClick={onFinish}>
            Explore your matches <Icon name="arrow" size={17} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="onboarding-screen setup-screen">
      <StatusBar />
      <header className="setup-header">
        <button onClick={back}>‹</button>
        <div className="setup-progress">
          {[1, 2, 3].map((item) => (
            <i key={item} className={step >= item ? "active" : ""} />
          ))}
        </div>
        <button className="text-skip" onClick={onFinish}>
          Skip
        </button>
      </header>

      {step === 1 && (
        <div className="setup-content">
          <span className="step-count">STEP 1 OF 3</span>
          <h1>How will you use Orbitly?</h1>
          <p className="setup-intro">Choose your account type. You can invite teammates later.</p>
          <div className="account-options">
            <button
              className={account === "brand" ? "active" : ""}
              onClick={() => setAccount("brand")}
            >
              <span className="account-art brand-art">
                <Icon name="briefcase" size={26} />
                <i />
              </span>
              <span>
                <strong>I'm a brand or business</strong>
                <small>Discover creators, run campaigns, and measure results.</small>
              </span>
              <i className="select-radio">
                <b />
              </i>
            </button>
            <button
              className={account === "creator" ? "active" : ""}
              onClick={() => setAccount("creator")}
            >
              <span className="account-art creator-art">
                <Icon name="camera" size={26} />
                <i />
              </span>
              <span>
                <strong>I'm a creator</strong>
                <small>Find paid opportunities, manage work, and get paid.</small>
              </span>
              <i className="select-radio">
                <b />
              </i>
            </button>
          </div>
          <div className="trust-note">
            <Icon name="shield" size={17} />
            <p>
              <strong>Your information stays private</strong>
              <small>We only use it to personalise your experience.</small>
            </p>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="setup-content">
          <span className="step-count">STEP 2 OF 3</span>
          <h1>What do you want to achieve?</h1>
          <p className="setup-intro">
            Select all that apply. We'll tailor your workspace around them.
          </p>
          <div className="goal-grid">
            {[
              ["Creator discovery", "search", "Find the right voices"],
              ["Campaign management", "briefcase", "Run work in one place"],
              ["UGC production", "camera", "Order ready-to-use content"],
              ["Affiliate growth", "trending", "Drive trackable sales"],
              ["Local awareness", "pin", "Reach nearby audiences"],
              ["Performance insights", "sparkles", "Measure and optimise"],
            ].map(([label, icon, description]) => (
              <button
                key={label}
                className={goals.includes(label) ? "active" : ""}
                onClick={() => toggleGoal(label)}
              >
                <span>
                  <Icon name={icon as IconName} size={21} />
                </span>
                <strong>{label}</strong>
                <small>{description}</small>
                <i>
                  <Icon name="check" size={11} />
                </i>
              </button>
            ))}
          </div>
          <p className="selection-count">{goals.length} selected</p>
        </div>
      )}

      {step === 3 && (
        <div className="setup-content location-step">
          <span className="step-count">STEP 3 OF 3</span>
          <h1>Where do you want to grow?</h1>
          <p className="setup-intro">
            Choose your primary market. You can add more locations at any time.
          </p>
          <div className="location-search">
            <Icon name="search" size={18} />
            <span>{city}, India</span>
          </div>
          <div className="city-map">
            <div className="map-road r1" />
            <div className="map-road r2" />
            <div className="map-road r3" />
            <span className="map-label l1">Bandra</span>
            <span className="map-label l2">Andheri</span>
            <span className="map-label l3">Lower Parel</span>
            <span className="map-pin">
              <Icon name="pin" size={19} />
            </span>
            <div className="map-creators">
              {creators.slice(0, 3).map((creator) => (
                <img key={creator.id} src={creator.image} alt="" />
              ))}
              <strong>+1.2K</strong>
            </div>
          </div>
          <label className="city-label">POPULAR MARKETS</label>
          <div className="city-pills">
            {["Mumbai", "Delhi NCR", "Bengaluru", "Pune"].map((item) => (
              <button
                className={city === item ? "active" : ""}
                onClick={() => setCity(item)}
                key={item}
              >
                {item}
                {city === item && <Icon name="check" size={12} />}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="onboard-footer">
        <button
          className="onboard-primary"
          onClick={next}
          disabled={step === 2 && goals.length === 0}
        >
          Continue <Icon name="arrow" size={17} />
        </button>
        <p>Your progress is saved automatically</p>
      </div>
    </div>
  );
}

function StatusBar() {
  return (
    <div className="status-bar">
      <strong>9:41</strong>
      <div>
        <span className="signal">▮▮▮</span>
        <span>⌁</span>
        <span className="battery" />
      </div>
    </div>
  );
}

function CreatorHomeScreen({
  me,
  unread,
  onExplore,
  onBell,
  onOpenBooking,
  onMenu,
  onBrief,
  onTab,
}: {
  me: Creator;
  unread: number;
  onExplore: () => void;
  onBell: () => void;
  onOpenBooking: (id: string) => void;
  onMenu: (item: string) => void;
  onBrief: (c: Campaign) => void;
  onTab: (t: CreatorTab) => void;
}) {
  const { state, now, creatorBalance } = useBookings();
  const t = now();
  const mine = state.bookings.filter((b) => b.creatorId === me.id);
  const urgent = mine.filter((b) => needsAction(b, "creator", t));
  const active = mine.filter((b) => BE.isActive(b.status));
  const monthEarned = mine.reduce((sum, b) => sum + BE.sum(b, "payout"), 0);
  const places = usePlaces();
  const place = places.creatorPlace(me.id);
  const placeSet = places.isSet("creator", me.id);
  const greeting = new Date(t).getHours() < 12 ? "GOOD MORNING" : new Date(t).getHours() < 17 ? "GOOD AFTERNOON" : "GOOD EVENING";
  return (
    <div className="screen creator-home-screen">
      <StatusBar />
      <header className="creator-home-head">
        <div className="creator-head-avatar">
          <img src={me.image} alt={me.name} />
          <i />
        </div>
        <div>
          <small>{greeting}</small>
          <strong>
            {me.name}{" "}
            <span>
              <Icon name="check" size={8} />
            </span>
          </strong>
        </div>
        <button className="round-button" onClick={onBell} aria-label="Notifications">
          <Icon name="bell" size={19} />
          {unread > 0 && <i />}
        </button>
      </header>

      <button className={`bk-workarea ${placeSet ? "" : "unset"}`} onClick={() => onMenu("Location & radius")}>
        <span>
          <Icon name="pin" size={16} />
        </span>
        <p>
          <small>{placeSet ? "YOUR EXACT WORK LOCATION" : "SET YOUR EXACT LOCATION"}</small>
          <strong>
            {placeSet
              ? `${place.label}${place.label.includes(place.area) ? "" : `, ${place.area}`}`
              : "Brands nearby can find & book you faster"}
          </strong>
        </p>
        <b>{placeSet ? `${place.radiusKm} km` : "Set"}</b>
      </button>

      {urgent.length > 0 && (
        <section className="bk-creator-alerts">
          <header>
            <span className="bk-pulse" />
            <strong>{urgent.length === 1 ? "1 booking needs you" : `${urgent.length} bookings need you`}</strong>
          </header>
          {urgent.map((b) => (
            <BookingCard key={b.id} b={b} onOpen={() => onOpenBooking(b.id)} />
          ))}
        </section>
      )}

      <section className="creator-wallet-hero">
        <div className="wallet-copy">
          <span>
            <Icon name="wallet" size={14} /> AVAILABLE BALANCE
          </span>
          <strong>{BE.formatINR(creatorBalance(me.id))}</strong>
          <p>
            <b>+{BE.formatINR(21400 + monthEarned)}</b> earned this month
          </p>
          <button onClick={() => onMenu("Withdraw")}>
            Withdraw earnings <Icon name="arrow" size={14} />
          </button>
        </div>
        <div className="wallet-visual">
          <img src={me.image} alt="" />
          <span className="wallet-float wf-one">
            <Icon name="trending" size={11} /> +18%
          </span>
          <span className="wallet-float wf-two">
            <Icon name="check" size={10} /> Paid
          </span>
          <i className="wallet-orbit" />
        </div>
      </section>

      <section className="creator-profile-strength">
        <div className="strength-ring">
          <strong>92</strong>
          <small>%</small>
        </div>
        <div>
          <span>PROFILE STRENGTH</span>
          <strong>Your profile stands out</strong>
          <small>Add one more portfolio sample to reach 100%.</small>
        </div>
        <button onClick={() => onTab("Profile")} aria-label="Open profile">
          <Icon name="chevron" size={15} />
        </button>
      </section>

      <div className="creator-kpis">
        <div>
          <span className="kpi-icon lime">
            <Icon name="briefcase" size={16} />
          </span>
          <strong>{active.length + 3}</strong>
          <small>Active work</small>
        </div>
        <div>
          <span className="kpi-icon purple">
            <Icon name="search" size={16} />
          </span>
          <strong>18</strong>
          <small>New matches</small>
        </div>
        <div>
          <span className="kpi-icon peach">
            <Icon name="trending" size={16} />
          </span>
          <strong>6.8%</strong>
          <small>Engagement</small>
        </div>
      </div>

      <SectionTitle title="Matched for you" action="See all" onClick={onExplore} />
      <div className="opportunity-carousel">
        {campaigns.map((campaign, index) => (
          <button
            className={`opportunity-tile ot-${index}`}
            onClick={() => onBrief(campaign)}
            key={campaign.title}
          >
            <div className="opportunity-tile-top">
              <span className="brand-glyph">{campaign.icon}</span>
              <span className="match-score">
                <Icon name="sparkles" size={10} />
                {96 - index * 3}% match
              </span>
            </div>
            <div className="opportunity-art">
              {index === 0 ? (
                <img
                  src="https://images.unsplash.com/photo-1695408247109-3bf125ad0538?crop=faces&fit=crop&w=500&h=360&q=85"
                  alt="Creator campaign"
                />
              ) : (
                <>
                  <i />
                  <i />
                  <strong>{campaign.icon}</strong>
                </>
              )}
            </div>
            <div className="opportunity-tile-copy">
              <small>{campaign.brand}</small>
              <strong>{campaign.title}</strong>
              <span>{campaign.type}</span>
              <footer>
                <b>{campaign.pay}</b>
                <i>
                  <Icon name="arrow" size={13} />
                </i>
              </footer>
            </div>
          </button>
        ))}
      </div>

      <SectionTitle title="Active campaign" action="View work" onClick={() => onTab("Work")} />
      {active[0] ? (
        <section
          className="creator-active-work"
          role="button"
          tabIndex={0}
          onClick={() => onOpenBooking(active[0].id)}
        >
          <div className="active-work-brand">TL</div>
          <div className="active-work-copy">
            <span>
              {active[0].brandName.toUpperCase()} · #{active[0].id}
            </span>
            <strong>{BE.STATUS_LABEL[active[0].status]} · {active[0].packageName}</strong>
            <div className="work-progress">
              <i style={{ width: `${(BE.stageIndex(active[0].status) / 4) * 100}%` }} />
            </div>
            <small>{BE.stageIndex(active[0].status)} of 4 milestones complete</small>
          </div>
          <button aria-label="Open booking">
            <Icon name="chevron" size={15} />
          </button>
        </section>
      ) : (
        <section className="creator-active-work" role="button" tabIndex={0} onClick={() => onTab("Work")}>
          <div className="active-work-brand">TL</div>
          <div className="active-work-copy">
            <span>THE LOOM · SUMMER EDIT</span>
            <strong>Final reel due tomorrow</strong>
            <div className="work-progress">
              <i />
            </div>
            <small>3 of 4 milestones complete</small>
          </div>
          <button aria-label="Open work">
            <Icon name="chevron" size={15} />
          </button>
        </section>
      )}

      <SectionTitle title="This month" action="Analytics" onClick={() => onMenu("Analytics")} />
      <section className="creator-performance-card">
        <div>
          <span>CONTENT REACH</span>
          <strong>1.84M</strong>
          <small>
            <b>+24%</b> vs last month
          </small>
        </div>
        <div className="creator-mini-chart">
          {[32, 48, 40, 66, 52, 81, 74, 92].map((height, index) => (
            <i
              style={{ height: `${height}%` }}
              className={index === 7 ? "active" : ""}
              key={index}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

const allOpportunities: Campaign[] = campaigns.concat([
  {
    title: "Glow From Within",
    brand: "Plum",
    pay: "₹32K",
    type: "1 Reel + 2 Stories",
    color: "#ffd8df",
    icon: "P",
  },
]);

const opportunityTags: Record<string, string[]> = {
  "Monsoon Skin Reset": ["Fashion", "Nearby"],
  "Everyday Active": ["UGC", "Affiliate"],
  "Mumbai Food Trail": ["Nearby"],
  "Glow From Within": ["UGC", "Fashion"],
};

function CreatorOpportunitiesScreen({ onBrief, onLocation }: { onBrief: (c: Campaign) => void; onLocation: () => void }) {
  const { state, update, creatorId, toast } = useBookings();
  const [pill, setPill] = useState("For you");
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [byPay, setByPay] = useState(false);
  const [remoteOnly, setRemoteOnly] = useState(false);
  const isSaved = (title: string) =>
    state.savedCampaigns.some((x) => x.creatorId === creatorId && x.campaign === title);
  const isApplied = (title: string) =>
    state.applications.some((x) => x.creatorId === creatorId && x.campaign === title);
  const toggleSave = (title: string) => {
    const on = isSaved(title);
    update((st) => ({
      ...st,
      savedCampaigns: on
        ? st.savedCampaigns.filter((x) => !(x.creatorId === creatorId && x.campaign === title))
        : [...st.savedCampaigns, { creatorId, campaign: title }],
    }));
    toast(on ? "Removed from saved" : "Saved for later", "success");
  };
  const places = usePlaces();
  const home = places.creatorPlace(creatorId);
  const kmTo = (c: Campaign) => {
    const p = campaignPlace(c);
    return p ? Geo.distanceKm(home, p) : null;
  };
  const feed = allOpportunities
    .map((c, index) => ({ c, index }))
    .filter(({ c }) =>
      pill === "Nearby"
        ? (kmTo(c) ?? Infinity) <= home.radiusKm
        : pill === "For you" || (opportunityTags[c.title] ?? []).includes(pill),
    )
    .filter(({ c }) => `${c.title} ${c.brand}`.toLowerCase().includes(query.toLowerCase()))
    .filter(({ c }) => !savedOnly || isSaved(c.title))
    .filter(({ c }) => !remoteOnly || !c.area)
    .sort((a, b) =>
      byPay
        ? BE.parsePrice(b.c.pay) - BE.parsePrice(a.c.pay)
        : pill === "Nearby"
          ? (kmTo(a.c) ?? 0) - (kmTo(b.c) ?? 0)
          : a.index - b.index,
    );
  return (
    <div className="screen creator-opportunities-screen">
      <StatusBar />
      <header className="creator-section-head">
        <div>
          <small>DISCOVER</small>
          <h1>Opportunities</h1>
        </div>
        <button
          className={`round-button ${savedOnly ? "dark" : ""}`}
          onClick={() => setSavedOnly(!savedOnly)}
          aria-pressed={savedOnly}
          aria-label="Show saved"
        >
          <Icon name="bookmark" size={18} fill={savedOnly} />
        </button>
      </header>
      <div className="mobile-search creator-search">
        <Icon name="search" size={18} />
        <input
          placeholder="Search brands or campaigns"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          onClick={() => {
            setRemoteOnly(!remoteOnly);
            toast(remoteOnly ? "Showing all campaigns" : "Showing remote campaigns only", "info");
          }}
          aria-pressed={remoteOnly}
          aria-label="Remote only filter"
        >
          <Icon name="filter" size={17} />
          {remoteOnly && <i>1</i>}
        </button>
      </div>
      <div className="pills creator-pills">
        {["For you", "UGC", "Fashion", "Affiliate", "Nearby"].map((p) => (
          <button key={p} className={pill === p ? "active" : ""} onClick={() => setPill(p)}>
            {p}
          </button>
        ))}
      </div>
      {pill === "Nearby" && (
        <button className="bk-near-chip" onClick={onLocation}>
          <Icon name="pin" size={13} />
          <span>
            Within <b>{home.radiusKm} km</b> of {home.area || home.label}
          </span>
          <em>Change</em>
        </button>
      )}
      <section className="creator-ai-match-banner">
        <span>
          <Icon name="sparkles" size={20} />
        </span>
        <div>
          <small>ORBITLY AI</small>
          <strong>18 new matches</strong>
          <p>Based on your audience and content style</p>
        </div>
        <button
          onClick={() => {
            setPill("For you");
            setQuery("");
            setSavedOnly(false);
          }}
          aria-label="Show all matches"
        >
          <Icon name="arrow" size={16} />
        </button>
      </section>
      <div className="creator-results-line">
        <strong>{feed.length ? "Best matches" : "No campaigns match"}</strong>
        <button onClick={() => setByPay(!byPay)}>
          {byPay ? "Highest pay" : "Recommended"} <Icon name="chevron" size={12} />
        </button>
      </div>
      <div className="opportunity-feed">
        {feed.map(({ c: campaign, index }) => (
            <article key={`${campaign.title}-${index}`}>
              <div className={`campaign-art ca-${index}`}>
                <span className="campaign-brand-mark">{campaign.icon}</span>
                <span className="feed-match">
                  <Icon name="sparkles" size={10} />
                  {95 - index * 2}%
                </span>
                <button
                  onClick={() => toggleSave(campaign.title)}
                  aria-pressed={isSaved(campaign.title)}
                  aria-label="Save campaign"
                >
                  <Icon name="bookmark" size={16} fill={isSaved(campaign.title)} />
                </button>
                <div className="campaign-shape s-one" />
                <div className="campaign-shape s-two" />
                <strong>{campaign.brand}</strong>
              </div>
              <div className="campaign-feed-copy">
                <span>{campaign.brand} · VERIFIED</span>
                <h3>{campaign.title}</h3>
                <p>
                  <Icon name="camera" size={12} />
                  {campaign.type}
                  <i />
                  <Icon name="calendar" size={12} />
                  Apply by 26 Jun
                </p>
                <div className="campaign-tags">
                  <b>Paid</b>
                  <b>Usage: 3 months</b>
                  {campaign.area ? (
                    <b>
                      On-site · {campaign.area} · {Geo.formatDistance(kmTo(campaign) ?? 0)}
                    </b>
                  ) : (
                    <b>Remote</b>
                  )}
                </div>
                <footer>
                  <div>
                    <small>CREATOR PAY</small>
                    <strong>{campaign.pay}</strong>
                  </div>
                  <button onClick={() => onBrief(campaign)}>
                    {isApplied(campaign.title) ? (
                      <>
                        Applied <Icon name="check" size={14} />
                      </>
                    ) : (
                      <>
                        View brief <Icon name="arrow" size={14} />
                      </>
                    )}
                  </button>
                </footer>
              </div>
            </article>
          ))}
      </div>
    </div>
  );
}

const legacyWork: [string, string, string, string, string][] = [
  ["The Loom", "Summer Edit 2025", "Content review", "75%", "#dfff4f"],
  ["Nura Beauty", "Monsoon Skin Reset", "Draft in progress", "45%", "#c9bcff"],
  ["Flex Society", "Everyday Active", "Product shipped", "25%", "#ffcf91"],
];

function CreatorWorkScreen({
  onOpenBooking,
  onMenu,
  onBrief,
}: {
  onOpenBooking: (id: string) => void;
  onMenu: (item: string) => void;
  onBrief: (c: Campaign) => void;
}) {
  const { state, creatorId, now } = useBookings();
  const [view, setView] = useState<"Active" | "Requests" | "Completed">("Active");
  const mine = state.bookings.filter((b) => b.creatorId === creatorId);
  const groups = {
    Active: mine.filter((b) => BE.isActive(b.status) || b.status === "disputed"),
    Requests: mine.filter((b) => b.status === "requested" || b.status === "negotiating"),
    Completed: mine.filter((b) => BE.isClosed(b.status)),
  };
  const apps = state.applications.filter((a) => a.creatorId === creatorId);
  const nextUp = groups.Active
    .filter((b) => b.status !== "disputed")
    .sort((a, b) => a.shootDate.localeCompare(b.shootDate))[0];
  const nextDate = nextUp ? new Date(`${nextUp.shootDate}T00:00:00`) : null;
  const t = now();
  return (
    <div className="screen creator-work-screen">
      <StatusBar />
      <header className="creator-section-head">
        <div>
          <small>MY WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button className="round-button" onClick={() => onMenu("Schedule")} aria-label="Schedule">
          <Icon name="calendar" size={18} />
        </button>
      </header>
      <div className="campaign-tabs creator-work-tabs" role="tablist">
        {(["Active", "Requests", "Completed"] as const).map((v) => {
          const n = v === "Active" ? groups.Active.length + legacyWork.length : v === "Requests" ? groups.Requests.length + apps.length : groups.Completed.length;
          return (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? "active" : ""} onClick={() => setView(v)}>
              {v} {n > 0 && <span>{n}</span>}
            </button>
          );
        })}
      </div>
      {view === "Active" && (
        <section
          className="next-deadline"
          role="button"
          tabIndex={0}
          onClick={() => (nextUp ? onOpenBooking(nextUp.id) : onMenu("Schedule"))}
        >
          <div className="deadline-date">
            <strong>{nextDate ? nextDate.getDate() : 28}</strong>
            <span>{nextDate ? nextDate.toLocaleDateString("en-IN", { month: "short" }).toUpperCase() : "JUN"}</span>
          </div>
          <div>
            <span>
              NEXT UP ·{" "}
              {nextUp ? (BE.isShootDay(nextUp, t) ? "TODAY" : BE.STATUS_LABEL[nextUp.status].toUpperCase()) : "TOMORROW"}
            </span>
            <strong>{nextUp ? (needsAction(nextUp, "creator", t) ?? nextUp.packageName) : "Submit final reel"}</strong>
            <small>{nextUp ? `${nextUp.brandName} · #${nextUp.id}` : "The Loom · Summer Edit 2025"}</small>
          </div>
          <button aria-label="Open">
            <Icon name="chevron" size={15} />
          </button>
        </section>
      )}
      {groups[view].length > 0 && (
        <div className="bk-list">
          {groups[view].map((b) => (
            <BookingCard key={b.id} b={b} onOpen={() => onOpenBooking(b.id)} />
          ))}
        </div>
      )}
      {view === "Requests" && apps.length > 0 && (
        <div className="task-list bk-apps">
          {apps.map((a) => {
            const c = allOpportunities.find((x) => x.title === a.campaign);
            return (
              <div key={a.campaign} role="button" tabIndex={0} onClick={() => c && onBrief(c)}>
                <span className="task-icon">
                  <Icon name="send" />
                </span>
                <p>
                  <strong>{a.campaign}</strong>
                  <small>{c?.brand} · Application sent · brand reviewing</small>
                </p>
                <Icon name="chevron" />
              </div>
            );
          })}
        </div>
      )}
      {view !== "Active" && groups[view].length === 0 && (view !== "Requests" || apps.length === 0) && (
        <div className="bk-empty inline">
          <strong>{view === "Requests" ? "No requests right now" : "Nothing completed yet"}</strong>
          <p>{view === "Requests" ? "Booking requests from brands and your applications show up here." : "Finished bookings and payouts will appear here."}</p>
        </div>
      )}
      {view === "Active" && (
      <div className="creator-work-list">
        {legacyWork.map(([brand, title, status, progress, color], index) => (
          <article key={title}>
            <div className="work-card-top" style={{ background: color }}>
              <span>{brand.slice(0, 2).toUpperCase()}</span>
              <b>IN PROGRESS</b>
              <i>{index + 1}</i>
            </div>
            <div className="work-card-body">
              <span>{brand}</span>
              <h3>{title}</h3>
              <p>
                <i />
                <strong>{status}</strong>
                <b>{progress}</b>
              </p>
              <div>
                <i style={{ width: progress }} />
              </div>
              <footer>
                <span>
                  <Icon name="calendar" size={12} />
                  Due {28 + index * 3} Jun
                </span>
                <button onClick={() => onMenu(title)}>
                  Open campaign <Icon name="arrow" size={13} />
                </button>
              </footer>
            </div>
          </article>
        ))}
      </div>
      )}
    </div>
  );
}

function CreatorEarningsScreen({
  onMenu,
  onOpenBooking,
}: {
  onMenu: (item: string) => void;
  onOpenBooking: (id: string) => void;
}) {
  const { state, creatorId, creatorBalance } = useBookings();
  const [range, setRange] = useState<"2025" | "6M">("2025");
  const [showAll, setShowAll] = useState(false);
  const mine = state.bookings.filter((b) => b.creatorId === creatorId);
  const pending = mine
    .filter((b) => BE.isOpen(b.status) || b.status === "disputed")
    .reduce((sum, b) => sum + BE.creatorPayout(b), 0);
  const paid = mine.reduce((sum, b) => sum + BE.sum(b, "payout") + BE.sum(b, "cancellation_fee"), 0);
  const live: { key: string; name: string; desc: string; amount: string; status: string; at: number; bookingId?: string }[] = [
    ...mine.flatMap((b) =>
      b.payments
        .filter((p) => p.kind === "payout" || p.kind === "cancellation_fee")
        .map((p) => ({
          key: p.id,
          name: b.brandName,
          desc: `${b.packageName} · #${b.id}`,
          amount: `+${BE.formatINR(p.amount)}`,
          status: "Paid",
          at: p.at,
          bookingId: b.id,
        })),
    ),
    ...state.withdrawals
      .filter((w) => w.creatorId === creatorId)
      .map((w) => ({ key: w.id, name: "Bank transfer", desc: "Withdrawal to HDFC ••4821", amount: `−${BE.formatINR(w.amount)}`, status: "Sent", at: w.at })),
  ].sort((a, b) => b.at - a.at);
  const rows = [
    ...live.map((x) => ({ ...x, when: new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) })),
    ...[
      ["The Loom", "Summer Edit milestone", "+₹18,000", "Paid"],
      ["Nura Beauty", "Monsoon campaign", "+₹24,000", "Processing"],
      ["Orbitly", "Platform fee", "−₹1,920", "Fee"],
    ].map(([name, desc, amount, status]) => ({ key: desc, name, desc, amount, status, at: 0, when: "18 Jun", bookingId: undefined as string | undefined })),
  ];
  return (
    <div className="screen creator-earnings-screen">
      <StatusBar />
      <header className="creator-section-head">
        <div>
          <small>FINANCES</small>
          <h1>Earnings</h1>
        </div>
        <button className="round-button" onClick={() => onMenu("Schedule")} aria-label="Schedule">
          <Icon name="calendar" size={18} />
        </button>
      </header>
      <section className="earnings-balance">
        <span>AVAILABLE TO WITHDRAW</span>
        <strong>{BE.formatINR(creatorBalance(creatorId))}</strong>
        <p>
          <b>{BE.formatINR(21400 + paid)}</b> earned this month
        </p>
        <button onClick={() => onMenu("Withdraw")}>
          Withdraw now <Icon name="arrow" size={15} />
        </button>
        <div className="earnings-orb eo-one" />
        <div className="earnings-orb eo-two" />
      </section>
      <div className="earnings-kpis">
        <div>
          <span>
            <Icon name="clock" size={15} />
          </span>
          <p>
            <strong>{BE.formatINR(18000 + pending)}</strong>
            <small>Pending</small>
          </p>
        </div>
        <div>
          <span>
            <Icon name="check" size={15} />
          </span>
          <p>
            <strong>{BE.formatINR(142000 + paid)}</strong>
            <small>Paid to date</small>
          </p>
        </div>
      </div>
      <section className="earnings-chart-card">
        <header>
          <div>
            <span>6 MONTH EARNINGS</span>
            <strong>₹2.14L</strong>
          </div>
          <button onClick={() => setRange(range === "2025" ? "6M" : "2025")}>
            {range === "2025" ? "2025" : "Last 6M"} <Icon name="chevron" size={11} />
          </button>
        </header>
        <div className="earnings-chart">
          {[35, 48, 41, 67, 58, 92].map((h, i) => (
            <div key={i}>
              <span className={i === 5 ? "active" : ""} style={{ height: `${h}%` }}>
                {i === 5 && <b>₹48K</b>}
              </span>
              <small>{["Jan", "Feb", "Mar", "Apr", "May", "Jun"][i]}</small>
            </div>
          ))}
        </div>
      </section>
      <div className="earnings-title">
        <strong>Recent transactions</strong>
        <button onClick={() => setShowAll(!showAll)}>{showAll ? "Show less" : "View all"}</button>
      </div>
      <div className="transaction-list">
        {rows.slice(0, showAll ? rows.length : 3).map(({ key, name, desc, amount, status, when, bookingId }, i) => (
          <div
            key={key}
            role={bookingId ? "button" : undefined}
            tabIndex={bookingId ? 0 : undefined}
            onClick={() => bookingId && onOpenBooking(bookingId)}
          >
            <span className={`tx-icon tx-${i % 3}`}>
              <Icon name={amount.startsWith("−") ? "wallet" : "briefcase"} size={16} />
            </span>
            <p>
              <strong>{name}</strong>
              <small>
                {desc} · {when}
              </small>
            </p>
            <div>
              <strong>{amount}</strong>
              <small>{status}</small>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CreatorAppProfile({
  me,
  unread,
  onBell,
  onMenu,
}: {
  me: Creator;
  unread: number;
  onBell: () => void;
  onMenu: (item: string) => void;
}) {
  const { state } = useBookings();
  const place = usePlaces().creatorPlace(me.id);
  const done = state.bookings.filter((b) => b.creatorId === me.id && b.status === "completed").length;
  return (
    <div className="screen creator-app-profile">
      <StatusBar />
      <header className="creator-profile-hero">
        <button className="round-button" onClick={onBell} aria-label="Notifications">
          <Icon name="bell" size={18} />
          {unread > 0 && <i />}
        </button>
        <div className="creator-profile-image">
          <img src={me.image} alt={me.name} />
          <span>
            <Icon name="check" size={10} />
          </span>
        </div>
        <h1>{me.name}</h1>
        <p>
          {me.handle} · <Icon name="pin" size={11} /> {place.area}, {place.city} · {place.radiusKm} km
        </p>
        <div className="creator-profile-tags">
          <span>Fashion</span>
          <span>Beauty</span>
          <span>Lifestyle</span>
        </div>
        <button className="edit-creator-profile" onClick={() => onMenu("Edit profile")}>
          Edit profile
        </button>
      </header>
      <div className="creator-profile-stats">
        <div>
          <strong>{me.followers}</strong>
          <span>Followers</span>
        </div>
        <div>
          <strong>{me.engagement}</strong>
          <span>Engagement</span>
        </div>
        <div>
          <strong>4.9</strong>
          <span>{done ? `Rating · ${done} on Orbitly` : "Rating"}</span>
        </div>
      </div>
      <div className="profile-strength-card">
        <span>PROFILE COMPLETION</span>
        <div>
          <i style={{ width: "92%" }} />
        </div>
        <p>
          <strong>92% complete</strong>
          <small>Add a new portfolio sample</small>
        </p>
      </div>
      <div className="creator-profile-menu">
        {[
          ["Public profile", "user"],
          ["Portfolio", "camera"],
          ["Location & radius", "pin"],
          ["Social accounts", "instagram"],
          ["Pricing & packages", "wallet"],
          ["Availability", "calendar"],
          ["Verification", "shield"],
          ["Settings & privacy", "filter"],
          ["Creator support", "message"],
        ].map(([label, icon]) => (
          <button key={label} onClick={() => onMenu(label)}>
            <span>
              <Icon name={icon as IconName} size={17} />
            </span>
            <strong>{label}</strong>
            {label === "Verification" && <b>VERIFIED</b>}
            <Icon name="chevron" size={15} />
          </button>
        ))}
      </div>
    </div>
  );
}

function CreatorBottomNav({
  active,
  onChange,
  badge,
}: {
  active: CreatorTab;
  onChange: (tab: CreatorTab) => void;
  badge: number;
}) {
  const tabs: [CreatorTab, IconName][] = [
    ["Home", "home"],
    ["Opportunities", "search"],
    ["Work", "briefcase"],
    ["Earnings", "wallet"],
    ["Profile", "user"],
  ];
  return (
    <nav className="bottom-nav creator-bottom-nav" aria-label="Creator navigation">
      <span className="nav-liquid-glow" aria-hidden />
      {tabs.map(([label, icon]) => (
        <button
          key={label}
          className={active === label ? "active" : ""}
          onClick={() => onChange(label)}
          aria-current={active === label ? "page" : undefined}
        >
          <span className="nav-icon-wrap">
            <Icon name={icon} size={20} fill={active === label} />
            {label === "Opportunities" && <i>4</i>}
            {label === "Work" && badge > 0 && <i>{badge}</i>}
            <b className="nav-reflection" />
          </span>
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}

function HomeScreen({
  onExplore,
  onCreator,
  onBell,
  unread,
  onOpenBooking,
  onCampaigns,
}: {
  onExplore: () => void;
  onCreator: (c: (typeof creators)[0]) => void;
  onBell: () => void;
  unread: number;
  onOpenBooking: (id: string) => void;
  onCampaigns: () => void;
}) {
  const { state, now } = useBookings();
  const live = state.bookings
    .filter((b) => BE.isOpen(b.status) || BE.awaitingReplacement(b) || b.status === "disputed")
    .sort((a, z) => Number(Boolean(needsAction(z, "brand", now()))) - Number(Boolean(needsAction(a, "brand", now()))))
    .slice(0, 2);
  return (
    <div className="screen home-screen">
      <StatusBar />
      <header className="app-head">
        <div className="avatar">
          NK
          <span />
        </div>
        <div className="greeting">
          <small>Good morning</small>
          <strong>Neha Kapoor</strong>
        </div>
        <button className="round-button" onClick={onBell} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
          <Icon name="bell" size={19} />
          {unread > 0 && <i />}
        </button>
      </header>

      <section className="hero-card">
        <div className="hero-copy">
          <span className="eyebrow">
            <Icon name="sparkles" size={13} /> AI DISTRIBUTION
          </span>
          <h1>
            Your next campaign,
            <br />
            <em>better matched.</em>
          </h1>
          <p>We found 24 creators aligned with The Loom.</p>
          <button onClick={onExplore}>
            View matches <Icon name="arrow" size={16} />
          </button>
        </div>
        <div className="hero-collage">
          {creators.slice(0, 3).map((c, i) => (
            <img key={c.id} className={`face f${i}`} src={c.image} alt="" />
          ))}
          <div className="match-float">
            <Icon name="sparkles" size={11} /> 96%
          </div>
        </div>
      </section>

      <section className="quick-stats">
        <div>
          <span className="stat-symbol lime">
            <Icon name="trending" size={17} />
          </span>
          <strong>2.8M</strong>
          <small>Campaign reach</small>
        </div>
        <div>
          <span className="stat-symbol lilac">
            <Icon name="briefcase" size={17} />
          </span>
          <strong>12</strong>
          <small>Active campaigns</small>
        </div>
        <div>
          <span className="stat-symbol peach">
            <Icon name="wallet" size={17} />
          </span>
          <strong>₹4.2L</strong>
          <small>Total spend</small>
        </div>
      </section>

      {live.length > 0 && (
        <>
          <SectionTitle title="Your bookings" action="View all" onClick={onCampaigns} />
          <div className="bk-home-list">
            {live.map((b) => (
              <BookingCard key={b.id} b={b} onOpen={() => onOpenBooking(b.id)} />
            ))}
          </div>
        </>
      )}

      <SectionTitle title="Top matches for you" action="See all" onClick={onExplore} />
      <div className="creator-carousel">
        {creators.slice(0, 3).map((c) => (
          <button className="mini-creator" key={c.id} onClick={() => onCreator(c)}>
            <img src={c.image} alt={c.name} />
            <div className="mini-shade" />
            <span className="mini-match">{c.match}% match</span>
            <div className="mini-copy">
              <strong>
                {c.name}
                <b>
                  <Icon name="check" size={8} />
                </b>
              </strong>
              <small>{c.niche}</small>
              <span>{c.followers} followers</span>
            </div>
          </button>
        ))}
      </div>

      <SectionTitle title="Campaigns for you" action="Explore" onClick={onCampaigns} />
      <div className="campaign-list">
        {campaigns.slice(0, 2).map((c) => (
          <div className="campaign-row" key={c.title} role="button" tabIndex={0} onClick={onCampaigns} onKeyDown={(e) => e.key === "Enter" && onCampaigns()}>
            <div className="campaign-logo" style={{ background: c.color }}>
              {c.icon}
            </div>
            <div>
              <strong>{c.title}</strong>
              <span>
                {c.brand} · {c.type}
              </span>
            </div>
            <b>{c.pay}</b>
            <Icon name="chevron" size={15} />
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({
  title,
  action,
  onClick,
}: {
  title: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      <button onClick={onClick}>
        {action} <Icon name="arrow" size={14} />
      </button>
    </div>
  );
}

type ExploreFilters = {
  pill: string;
  sort: "Best match" | "Nearest" | "Lowest price" | "Engagement";
  savedOnly: boolean;
  category: string;
  city: string;
  availableOnly: boolean;
};

const defaultFilters: ExploreFilters = {
  pill: "For you",
  sort: "Best match",
  savedOnly: false,
  category: "All creators",
  city: "All India",
  availableOnly: false,
};

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function applyExploreFilters(
  list: Creator[],
  f: ExploreFilters,
  liked: number[],
  kmOf: (c: Creator) => number,
  radiusKm: number,
) {
  const today = todayIso();
  const out = list.filter((c) => {
    if (f.savedOnly && !liked.includes(c.id)) return false;
    if (f.pill === "Fashion" && !c.niche.includes("Fashion")) return false;
    if (f.pill === "UGC" && !c.niche.includes("UGC")) return false;
    if (f.pill === "Nearby" && kmOf(c) > radiusKm) return false;
    if ((f.pill === "Available now" || f.availableOnly) && isBusy(c.id, today)) return false;
    if (f.category === "UGC creator" && !c.niche.includes("UGC")) return false;
    if (f.category === "Influencer" && c.niche.includes("UGC")) return false;
    if (f.city !== "All India" && c.city !== f.city) return false;
    return true;
  });
  const num = (v: string) => parseFloat(v);
  if (f.sort === "Nearest" || (f.pill === "Nearby" && f.sort === "Best match")) out.sort((a, b) => kmOf(a) - kmOf(b));
  else if (f.sort === "Lowest price") out.sort((a, b) => BE.parsePrice(a.price) - BE.parsePrice(b.price));
  else if (f.sort === "Engagement") out.sort((a, b) => num(b.engagement) - num(a.engagement));
  else out.sort((a, b) => b.match - a.match);
  return out;
}

const activeFilterCount = (f: ExploreFilters) =>
  Number(f.category !== "All creators") + Number(f.city !== "All India") + Number(f.availableOnly);

function ExploreScreen({
  creators: list,
  query,
  setQuery,
  liked,
  onLike,
  onCreator,
  onFilter,
  filters,
  setFilters,
  kmOf,
  near,
  onLocation,
}: {
  creators: typeof creators;
  query: string;
  setQuery: (s: string) => void;
  liked: number[];
  onLike: (id: number) => void;
  onCreator: (c: (typeof creators)[0]) => void;
  onFilter: () => void;
  filters: ExploreFilters;
  setFilters: (f: ExploreFilters) => void;
  kmOf: (c: Creator) => number;
  near: Geo.SavedPlace;
  onLocation: () => void;
}) {
  const sorts: ExploreFilters["sort"][] = ["Best match", "Nearest", "Lowest price", "Engagement"];
  const today = todayIso();
  const count = activeFilterCount(filters);
  return (
    <div className="screen explore-screen">
      <StatusBar />
      <header className="explore-head">
        <div>
          <small>CREATOR MARKETPLACE</small>
          <h1>
            Discover <em>talent.</em>
          </h1>
        </div>
        <button
          className={`round-button ${filters.savedOnly ? "dark" : ""}`}
          onClick={() => setFilters({ ...filters, savedOnly: !filters.savedOnly })}
          aria-pressed={filters.savedOnly}
          aria-label="Show saved creators"
        >
          <Icon name="bookmark" size={19} fill={filters.savedOnly} />
        </button>
      </header>
      <div className="mobile-search">
        <Icon name="search" size={19} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search creators or niches"
        />
        <button onClick={onFilter} aria-label="Filters">
          <Icon name="filter" size={18} />
          {count > 0 && <i>{count}</i>}
        </button>
      </div>
      <div className="pills">
        {["For you", "Fashion", "UGC", "Nearby", "Available now"].map((p) => (
          <button
            key={p}
            className={filters.pill === p ? "active" : ""}
            aria-pressed={filters.pill === p}
            onClick={() => setFilters({ ...filters, pill: p })}
          >
            {p}
          </button>
        ))}
      </div>
      {filters.pill === "Nearby" && (
        <button className="bk-near-chip" onClick={onLocation}>
          <Icon name="pin" size={13} />
          <span>
            Within <b>{near.radiusKm} km</b> of {near.area || near.label}
          </span>
          <em>Change</em>
        </button>
      )}
      <div className="result-line">
        <span>
          {list.length ? `${list.length} creator${list.length === 1 ? "" : "s"}` : "No creators"}
          {filters.savedOnly ? " · saved" : ""}
        </span>
        <button onClick={() => setFilters({ ...filters, sort: sorts[(sorts.indexOf(filters.sort) + 1) % sorts.length] })}>
          {filters.sort} <Icon name="chevron" size={12} />
        </button>
      </div>
      <div className="explore-grid">
        {list.map((c) => (
          <article className="explore-card" key={c.id}>
            <div className="explore-image" onClick={() => onCreator(c)}>
              <img src={c.image} alt={c.name} />
              <span className="match-pill">
                <Icon name="sparkles" size={10} />
                {c.match}%
              </span>
              <button
                className={liked.includes(c.id) ? "active" : ""}
                onClick={(e) => {
                  e.stopPropagation();
                  onLike(c.id);
                }}
              >
                <Icon name="heart" size={17} fill={liked.includes(c.id)} />
              </button>
              <small className={isBusy(c.id, today) ? "bk-busy" : ""}>
                <i />
                {isBusy(c.id, today) ? "Booked today" : "Available now"}
              </small>
            </div>
            <div className="explore-info" onClick={() => onCreator(c)}>
              <h3>
                {c.name}
                <b>
                  <Icon name="check" size={8} />
                </b>
              </h3>
              <p>
                <Icon name="pin" size={11} />
                <b className="bk-dist">{Geo.formatDistance(kmOf(c))}</b> · {c.niche}
              </p>
              <div>
                <span>
                  <strong>{c.followers}</strong> followers
                </span>
                <span>
                  <strong>{c.engagement}</strong> engagement
                </span>
              </div>
              <footer>
                <span>
                  From <b>{c.price}</b>
                </span>
                <Icon name="arrow" size={15} />
              </footer>
            </div>
          </article>
        ))}
      </div>
      {!list.length && (
        <div className="empty">
          <span>
            <Icon name="search" size={26} />
          </span>
          <h3>No creators found</h3>
          <p>{filters.savedOnly ? "You haven't saved anyone that matches." : "Try another name, niche, or city."}</p>
          <button
            onClick={() => {
              setQuery("");
              setFilters(defaultFilters);
            }}
          >
            Clear search & filters
          </button>
        </div>
      )}
    </div>
  );
}

function CampaignScreen({
  onOpenBooking,
  onNew,
  onMenu,
}: {
  onOpenBooking: (id: string) => void;
  onNew: () => void;
  onMenu: (item: string) => void;
}) {
  const { state, now } = useBookings();
  const [view, setView] = useState<"Active" | "Requests" | "Completed">("Active");
  const t = now();
  const groups = {
    Active: state.bookings.filter((b) => BE.isActive(b.status) || b.status === "disputed"),
    Requests: state.bookings.filter(
      (b) => b.status === "requested" || b.status === "negotiating" || BE.awaitingReplacement(b),
    ),
    Completed: state.bookings.filter(
      (b) => BE.isClosed(b.status) && !BE.awaitingReplacement(b),
    ),
  };
  const attention = state.bookings
    .map((b) => ({ b, text: needsAction(b, "brand", t) }))
    .filter((x): x is { b: Booking; text: string } => Boolean(x.text));
  const list = groups[view];
  return (
    <div className="screen simple-screen">
      <StatusBar />
      <header className="simple-head">
        <div>
          <small>YOUR WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button className="round-button dark" onClick={onNew} aria-label="Book a new creator">
          <Icon name="plus" />
        </button>
      </header>
      <div className="campaign-tabs" role="tablist">
        {(["Active", "Requests", "Completed"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            className={view === v ? "active" : ""}
            onClick={() => setView(v)}
          >
            {v} {groups[v].length > 0 && <span>{groups[v].length}</span>}
          </button>
        ))}
      </div>

      {list.length > 0 ? (
        <div className="bk-list">
          {list.map((b) => (
            <BookingCard key={b.id} b={b} onOpen={() => onOpenBooking(b.id)} />
          ))}
        </div>
      ) : (
        <div className="bk-empty inline">
          <span>
            <Icon name={view === "Completed" ? "check" : "briefcase"} size={20} />
          </span>
          <strong>
            {view === "Active" ? "No active bookings" : view === "Requests" ? "No pending requests" : "Nothing completed yet"}
          </strong>
          <p>Book a creator — pay just 20% to reserve, the rest after you approve.</p>
          <button onClick={onNew}>Find creators</button>
        </div>
      )}

      {view === "Active" && (
        <div className="active-campaign" role="button" tabIndex={0} onClick={() => onMenu("Summer Edit 2025")}>
          <div className="campaign-cover">
            <div>
              <span>THE LOOM</span>
              <h2>
                Summer
                <br />
                in colour.
              </h2>
            </div>
            <span className="status-chip">IN PROGRESS</span>
          </div>
          <div className="campaign-body">
            <div>
              <strong>Summer Edit 2025</strong>
              <span>6 of 8 creators confirmed</span>
            </div>
            <button aria-label="Open campaign">
              <Icon name="chevron" size={16} />
            </button>
            <div className="progress">
              <span style={{ width: "72%" }} />
            </div>
            <footer>
              <span>
                <Icon name="calendar" size={14} /> Due 28 Jun
              </span>
              <span>
                <Icon name="camera" size={14} /> 12 deliverables
              </span>
            </footer>
          </div>
        </div>
      )}
      {attention.length > 0 && (
        <>
          <h3 className="small-title">Needs attention</h3>
          <div className="task-list">
            {attention.map(({ b, text }) => (
              <div key={b.id} role="button" tabIndex={0} onClick={() => onOpenBooking(b.id)}>
                <span className={`task-icon ${b.status === "checked_in" ? "yellow" : ""}`}>
                  <Icon name={b.status === "checked_in" ? "key" : b.status === "delivered" ? "camera" : "clock"} />
                </span>
                <p>
                  <strong>{text}</strong>
                  <small>
                    {creators.find((c) => c.id === b.creatorId)?.name} · #{b.id}
                  </small>
                </p>
                <Icon name="chevron" />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const archivedThreads = [
  { id: 1, text: "I’ve uploaded the revised cut for review.", campaign: "Summer Edit 2025", time: "2m" },
  { id: 2, text: "Thanks! The 28th works perfectly.", campaign: "Monsoon Stories", time: "1h" },
  { id: 3, text: "Your payment has been processed.", campaign: "Monsoon Stories", time: "Yesterday" },
];

function InboxScreen({
  onChat,
  onArchived,
}: {
  onChat: (bookingId: string) => void;
  onArchived: (t: { creator: Creator; text: string; campaign: string }) => void;
}) {
  const { state, now } = useBookings();
  const [view, setView] = useState<"All" | "Unread" | "Bookings">("All");
  const [search, setSearch] = useState<string | null>(null);
  const q = (search ?? "").toLowerCase();
  const threads = state.bookings
    .map((b) => {
      const last = [...b.messages].reverse()[0];
      const unread = state.notices.filter((n) => n.to === "brand" && n.bookingId === b.id && !n.read).length;
      const c = creators.find((x) => x.id === b.creatorId) ?? creators[0];
      return { b, last, unread, c };
    })
    .filter((x) => (view === "Unread" ? x.unread > 0 : true))
    .filter((x) => `${x.c.name} ${x.b.packageName}`.toLowerCase().includes(q))
    .sort((a, z) => (z.last?.at ?? 0) - (a.last?.at ?? 0));
  const legacy = archivedThreads
    .map((t) => ({ ...t, c: creators.find((c) => c.id === t.id) ?? creators[0] }))
    .filter(() => view === "All")
    .filter((t) => t.c.name.toLowerCase().includes(q));
  const unreadTotal = state.bookings.reduce(
    (n, b) => n + state.notices.filter((x) => x.to === "brand" && x.bookingId === b.id && !x.read).length,
    0,
  );
  return (
    <div className="screen simple-screen">
      <StatusBar />
      <header className="simple-head">
        <div>
          <small>CONVERSATIONS</small>
          <h1>Inbox</h1>
        </div>
        <button
          className={`round-button ${search !== null ? "dark" : ""}`}
          onClick={() => setSearch(search === null ? "" : null)}
          aria-label="Search conversations"
        >
          <Icon name={search !== null ? "close" : "search"} />
        </button>
      </header>
      {search !== null && (
        <div className="mobile-search bk-inbox-search">
          <Icon name="search" size={17} />
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by creator" />
        </div>
      )}
      <div className="pills inbox-pills">
        {(["All", "Unread", "Bookings"] as const).map((v) => (
          <button key={v} className={view === v ? "active" : ""} onClick={() => setView(v)}>
            {v}
            {v === "Unread" && unreadTotal > 0 ? ` ${unreadTotal}` : ""}
          </button>
        ))}
      </div>
      <div className="messages">
        {threads.map(({ b, last, unread, c }) => (
          <div className="message-row" key={b.id} role="button" tabIndex={0} onClick={() => onChat(b.id)}>
            <div className="message-avatar">
              <img src={c.image} alt="" />
              {BE.isOpen(b.status) && <i />}
            </div>
            <div>
              <strong>{c.name}</strong>
              <p>{last?.text ?? "Booking created"}</p>
              <small>
                {b.packageName} · {BE.STATUS_LABEL[b.status]}
              </small>
            </div>
            <span>{last ? agoShort(last.at, now()) : ""}</span>
            {unread > 0 && <b>{unread}</b>}
          </div>
        ))}
        {legacy.map((t) => (
          <div
            className="message-row"
            key={`legacy-${t.id}`}
            role="button"
            tabIndex={0}
            onClick={() => onArchived({ creator: t.c, text: t.text, campaign: t.campaign })}
          >
            <div className="message-avatar">
              <img src={t.c.image} alt="" />
            </div>
            <div>
              <strong>{t.c.name}</strong>
              <p>{t.text}</p>
              <small>{t.campaign}</small>
            </div>
            <span>{t.time}</span>
          </div>
        ))}
        {threads.length === 0 && legacy.length === 0 && (
          <div className="bk-empty inline">
            <strong>No conversations</strong>
            <p>Chats open automatically when you book a creator.</p>
          </div>
        )}
      </div>
    </div>
  );
}

const agoShort = (at: number, now: number) => {
  const m = Math.round((now - at) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
};

function ProfileScreen({
  unread,
  onBell,
  onMenu,
}: {
  unread: number;
  onBell: () => void;
  onMenu: (item: string) => void;
}) {
  const { state } = useBookings();
  return (
    <div className="screen profile-screen">
      <StatusBar />
      <header className="profile-top">
        <button className="round-button" onClick={onBell} aria-label="Notifications">
          <Icon name="bell" />
          {unread > 0 && <i />}
        </button>
        <div className="profile-photo">
          <span>NK</span>
        </div>
        <h1>Neha Kapoor</h1>
        <p>The Loom · Brand account</p>
        <span className="verified-account">
          <Icon name="shield" size={14} /> Business verified
        </span>
      </header>
      <div className="profile-numbers">
        <div>
          <strong>{12 + state.bookings.length}</strong>
          <span>Campaigns</span>
        </div>
        <div>
          <strong>38</strong>
          <span>Saved</span>
        </div>
        <div>
          <strong>8</strong>
          <span>Team</span>
        </div>
      </div>
      <div className="profile-menu">
        {[
          ["Business profile", "user"],
          ["Location & radius", "pin"],
          ["Payments & billing", "wallet"],
          ["Team management", "user"],
          ["Subscription", "sparkles"],
          ["Notifications", "bell"],
          ["Help & support", "message"],
        ].map(([label, icon]) => (
          <button key={label} onClick={() => onMenu(label)}>
            <span>
              <Icon name={icon as IconName} />
            </span>
            <strong>{label}</strong>
            {label === "Subscription" && <b>{state.brand.subscription.toUpperCase()}</b>}
            <Icon name="chevron" size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}

function BottomNav({
  active,
  onChange,
  badge,
}: {
  active: Tab;
  onChange: (t: Tab) => void;
  badge: number;
}) {
  const tabs: [Tab, IconName][] = [
    ["Home", "home"],
    ["Explore", "search"],
    ["Campaigns", "briefcase"],
    ["Inbox", "message"],
    ["Profile", "user"],
  ];
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      <span className="nav-liquid-glow" aria-hidden />
      {tabs.map(([label, icon]) => (
        <button
          className={active === label ? "active" : ""}
          onClick={() => onChange(label)}
          key={label}
          aria-label={label}
          aria-current={active === label ? "page" : undefined}
        >
          <span className="nav-icon-wrap">
            <Icon name={icon} size={20} fill={active === label} />
            {label === "Inbox" && badge > 0 && <i>{badge > 9 ? "9+" : badge}</i>}
            <b className="nav-reflection" />
          </span>
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}

function CreatorDetail({
  creator,
  liked,
  onLike,
  onClose,
  onBook,
  onPortfolio,
  km,
}: {
  km: number;
  creator: (typeof creators)[0];
  liked: boolean;
  onLike: () => void;
  onClose: () => void;
  onBook: (pkg: number) => void;
  onPortfolio: () => void;
}) {
  const pkgs = packagesFor(creator);
  const busyToday = isBusy(creator.id, todayIso());
  return (
    <div className="detail-layer">
      <div className="detail-screen">
        <div className="detail-photo">
          <img src={creator.image} alt={creator.name} />
          <div className="detail-gradient" />
          <StatusBar />
          <button className="detail-back" onClick={onClose} aria-label="Back">
            ‹
          </button>
          <button className={`detail-like ${liked ? "active" : ""}`} onClick={onLike} aria-label={liked ? "Unsave" : "Save"}>
            <Icon name="heart" fill={liked} />
          </button>
          <div className="detail-name">
            <span>
              <Icon name="sparkles" size={11} />
              {creator.match}% BRAND MATCH
            </span>
            <h1>
              {creator.name}
              <b>
                <Icon name="check" size={9} />
              </b>
            </h1>
            <p>
              {creator.handle} · <Icon name="pin" size={12} />
              {creator.area}, {creator.city} · {Geo.formatDistance(km)} away
            </p>
          </div>
        </div>
        <div className="detail-body">
          <div className="detail-stats">
            <div>
              <strong>{creator.followers}</strong>
              <span>Followers</span>
            </div>
            <div>
              <strong>{creator.engagement}</strong>
              <span>Engagement</span>
            </div>
            <div>
              <strong>{creator.views}</strong>
              <span>Avg. views</span>
            </div>
            <div>
              <strong>4.9</strong>
              <span>
                <Icon name="star" fill size={10} /> Rating
              </span>
            </div>
          </div>
          <div className="trust-line">
            <span>
              <Icon name="shield" size={15} /> ID verified
            </span>
            <span>
              <Icon name="instagram" size={15} /> Social connected
            </span>
            <span>
              <i /> {busyToday ? "Booked today" : "Available"}
            </span>
          </div>
          <h3>Why Aarohi fits your brand</h3>
          <div className="ai-note">
            <Icon name="sparkles" />
            <p>
              Strong audience overlap with urban women 18–34 and <strong>2.1× higher</strong>{" "}
              engagement than your category average.
              <small>AI insight · Results are estimates</small>
            </p>
          </div>
          <div className="detail-title">
            <h3>Recent work</h3>
            <button onClick={onPortfolio}>View all</button>
          </div>
          <div className="work-grid">
            {creators.slice(1, 4).map((c) => (
              <img key={c.id} src={c.image} alt="Portfolio sample" />
            ))}
          </div>
          <h3>Popular packages</h3>
          {pkgs.map((p, idx) => (
            <button className="package-row bk-package-btn" key={p.name} onClick={() => onBook(idx)}>
              <div>
                <span className={`package-icon ${idx === 1 ? "purple" : ""}`}>
                  <Icon name={idx === 0 ? "camera" : idx === 1 ? "sparkles" : "star"} />
                </span>
                <p>
                  <strong>{p.name}</strong>
                  <small>{p.detail}</small>
                </p>
              </div>
              <b>{BE.formatINR(p.price)}</b>
            </button>
          ))}
          <div className="bk-trust-note">
            <Icon name="shield" size={14} />
            <p>
              <strong>Pay 20% to reserve.</strong> The rest only after you approve the content. Full refund
              if {creator.name.split(" ")[0]} declines or doesn't show up.
            </p>
          </div>
        </div>
        <div className="detail-action">
          <div>
            <small>STARTING FROM</small>
            <strong>
              {creator.price}
              <span> / reel</span>
            </strong>
          </div>
          <button onClick={() => onBook(0)}>
            Book creator <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function FilterSheet({
  filters,
  setFilters,
  count,
  onClose,
  near,
  onRadius,
  onLocation,
}: {
  filters: ExploreFilters;
  setFilters: (f: ExploreFilters) => void;
  count: number;
  onClose: () => void;
  near: Geo.SavedPlace;
  onRadius: (km: number) => void;
  onLocation: () => void;
}) {
  const cities = ["All India", "Mumbai", "Delhi", "Bengaluru", "Pune"];
  return (
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <h2>Filters</h2>
          <button onClick={onClose} aria-label="Close filters">
            <Icon name="close" />
          </button>
        </header>
        <label>CREATOR CATEGORY</label>
        <div className="option-pills">
          {["All creators", "Influencer", "UGC creator", "Affiliate"].map((c) => (
            <button
              key={c}
              className={filters.category === c ? "active" : ""}
              onClick={() => setFilters({ ...filters, category: c })}
            >
              {c}
            </button>
          ))}
        </div>
        <label>LOCATION</label>
        <div className="location-input">
          <Icon name="pin" />
          <span>{filters.city}</span>
          <button
            onClick={() =>
              setFilters({ ...filters, city: cities[(cities.indexOf(filters.city) + 1) % cities.length] })
            }
          >
            Change
          </button>
        </div>
        <label>DISTANCE FROM {(near.area || near.label).toUpperCase()}</label>
        <div className="option-pills">
          {Geo.RADIUS_CHOICES.map((km) => (
            <button
              key={km}
              className={near.radiusKm === km && filters.pill === "Nearby" ? "active" : ""}
              onClick={() => {
                onRadius(km);
                setFilters({ ...filters, pill: "Nearby" });
              }}
            >
              {km} km
            </button>
          ))}
          <button onClick={onLocation}>
            <Icon name="pin" size={11} /> Set exact location
          </button>
        </div>
        <label>FOLLOWER RANGE</label>
        <div className="range-values">
          <strong>10K</strong>
          <strong>500K+</strong>
        </div>
        <div className="range-track">
          <span />
          <i />
          <i />
        </div>
        <label>AVAILABILITY</label>
        <button
          className="toggle-row"
          role="switch"
          aria-checked={filters.availableOnly}
          onClick={() => setFilters({ ...filters, availableOnly: !filters.availableOnly })}
        >
          <span>
            <strong>Available today</strong>
            <small>Hide creators already booked today</small>
          </span>
          <i className={`toggle ${filters.availableOnly ? "active" : ""}`}>
            <b />
          </i>
        </button>
        <button className="apply-button" onClick={onClose}>
          Show {count} creator{count === 1 ? "" : "s"}
        </button>
        {activeFilterCount(filters) > 0 && (
          <button
            className="bk-ghost"
            onClick={() =>
              setFilters({ ...filters, category: "All creators", city: "All India", availableOnly: false })
            }
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
