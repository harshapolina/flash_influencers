import { useEffect, useMemo, useState } from "react";
import loginHeroImage from "./assets/orbitly-login-hero.webp";

type IconName =
  | "home"
  | "search"
  | "briefcase"
  | "message"
  | "mail"
  | "phone"
  | "user"
  | "bell"
  | "heart"
  | "arrow"
  | "chevron"
  | "pin"
  | "star"
  | "sparkles"
  | "filter"
  | "check"
  | "instagram"
  | "youtube"
  | "facebook"
  | "link"
  | "close"
  | "calendar"
  | "shield"
  | "wallet"
  | "trending"
  | "clock"
  | "camera"
  | "bookmark"
  | "plus";

const iconPaths: Record<IconName, React.ReactNode> = {
  home: (
    <>
      <path d="m3 11 9-8 9 8" />
      <path d="M5 10v11h14V10M9 21v-7h6v7" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="3" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" />
    </>
  ),
  message: (
    <path d="M21 15a4 4 0 0 1-4 4H8l-5 3 1.5-5A7 7 0 0 1 3 13V8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7Z" />
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="3" />
      <path d="M10 5h4M11 19h2" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M14 21h-4" />
    </>
  ),
  heart: (
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
  ),
  arrow: (
    <>
      <path d="M5 12h14M14 7l5 5-5 5" />
    </>
  ),
  chevron: <path d="m9 18 6-6-6-6" />,
  pin: (
    <>
      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  star: (
    <path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9L12 2.8Z" />
  ),
  sparkles: (
    <>
      <path d="m12 3-1.2 3.2a4 4 0 0 1-2.4 2.4L5 10l3.4 1.3a4 4 0 0 1 2.4 2.4L12 17l1.2-3.3a4 4 0 0 1 2.4-2.4L19 10l-3.4-1.4a4 4 0 0 1-2.4-2.4L12 3Z" />
      <path d="m5 17-.5 1.5L3 19l1.5.5L5 21l.5-1.5L7 19l-1.5-.5L5 17Z" />
    </>
  ),
  filter: (
    <>
      <path d="M4 6h16M7 12h10M10 18h4" />
      <circle cx="8" cy="6" r="1" />
      <circle cx="14" cy="12" r="1" />
      <circle cx="12" cy="18" r="1" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r=".5" fill="currentColor" />
    </>
  ),
  youtube: (
    <>
      <path d="M22 12s0-4-1-5-4-1-9-1-8 0-9 1-1 5-1 5 0 4 1 5 4 1 9 1 8 0 9-1 1-5 1-5Z" />
      <path d="m10 9 5 3-5 3V9Z" />
    </>
  ),
  facebook: <path d="M14 8h3V4h-3c-3 0-5 2-5 5v3H6v4h3v6h4v-6h3l1-4h-4V9c0-.6.4-1 1-1Z" />,
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="5" width="18" height="15" rx="3" />
      <path d="M16 10h6v5h-6a2.5 2.5 0 0 1 0-5Z" />
    </>
  ),
  trending: (
    <>
      <path d="m3 17 6-6 4 4 8-9" />
      <path d="M15 6h6v6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  camera: (
    <>
      <path d="M14.5 4 16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-3h5Z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  bookmark: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
};

function Icon({
  name,
  size = 20,
  fill = false,
}: {
  name: IconName;
  size?: number;
  fill?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  );
}

const creators = [
  {
    id: 1,
    name: "Aarohi Mehta",
    handle: "@aarohi.edits",
    city: "Mumbai",
    niche: "Fashion · Beauty",
    followers: "248K",
    engagement: "5.8%",
    views: "182K",
    price: "₹28K",
    match: 96,
    image:
      "https://images.unsplash.com/photo-1747264464985-2bc2e20c739e?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
  {
    id: 2,
    name: "Rhea Kapoor",
    handle: "@rheatravels",
    city: "Delhi",
    niche: "Travel · Lifestyle",
    followers: "186K",
    engagement: "7.2%",
    views: "156K",
    price: "₹22K",
    match: 93,
    image:
      "https://images.unsplash.com/photo-1747205894500-7ca9b76fed0e?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
  {
    id: 3,
    name: "Maya Sharma",
    handle: "@mayamakes",
    city: "Bengaluru",
    niche: "UGC · Wellness",
    followers: "92K",
    engagement: "8.4%",
    views: "104K",
    price: "₹16K",
    match: 91,
    image:
      "https://images.unsplash.com/photo-1582797536372-862bb193b69a?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
  {
    id: 4,
    name: "Kiara Rao",
    handle: "@kiaraonfilm",
    city: "Pune",
    niche: "Beauty · Video",
    followers: "312K",
    engagement: "4.9%",
    views: "224K",
    price: "₹34K",
    match: 88,
    image:
      "https://images.unsplash.com/photo-1716504628204-47f2df8d2634?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
];

const campaigns = [
  {
    title: "Monsoon Skin Reset",
    brand: "Nura Beauty",
    pay: "₹24K",
    type: "2 Reels + Stories",
    color: "#e9d7ff",
    icon: "N",
  },
  {
    title: "Everyday Active",
    brand: "Flex Society",
    pay: "₹18K",
    type: "UGC video",
    color: "#d7f28f",
    icon: "F",
  },
  {
    title: "Mumbai Food Trail",
    brand: "Zesty",
    pay: "₹16K",
    type: "1 Reel + Visit",
    color: "#ffd66b",
    icon: "Z",
  },
];

type Tab = "Home" | "Explore" | "Campaigns" | "Inbox" | "Profile";
type CreatorTab = "Home" | "Opportunities" | "Work" | "Earnings" | "Profile";
type FlowName =
  | "notifications"
  | "saved-creators"
  | "saved-opportunities"
  | "campaign-create"
  | "brand-campaign"
  | "creator-campaign"
  | "submissions"
  | "applications"
  | "payment"
  | "brand-analytics"
  | "creator-analytics"
  | "invite"
  | "ai-assistant"
  | "opportunity"
  | "withdraw"
  | "transactions"
  | "brief-preview"
  | "profile-section";
type AppFlow = {
  name: FlowName;
  title?: string;
  context?: string;
  role?: OnboardingRole;
};

export default function App() {
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [appRole, setAppRole] = useState<OnboardingRole>("brand");
  const [tab, setTab] = useState<Tab>("Home");
  const [creatorTab, setCreatorTab] = useState<CreatorTab>("Home");
  const [selected, setSelected] = useState<(typeof creators)[0] | null>(null);
  const [liked, setLiked] = useState<number[]>([2]);
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [booking, setBooking] = useState(false);
  const [success, setSuccess] = useState(false);
  const [inboxChat, setInboxChat] = useState<number | null>(null);
  const [activeFlow, setActiveFlow] = useState<AppFlow | null>(null);
  const [creatorBalance, setCreatorBalance] = useState(84320);
  const [applicationSubmitted, setApplicationSubmitted] = useState(false);
  const [campaignPublished, setCampaignPublished] = useState(false);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const filtered = useMemo(
    () =>
      creators.filter((c) =>
        `${c.name} ${c.city} ${c.niche}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [query],
  );

  const toggleLike = (id: number) =>
    setLiked((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]));
  const go = (next: Tab) => {
    setTab(next);
    setSelected(null);
  };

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

  if (appRole === "creator") {
    return (
      <div className="stage">
        <div className="mobile-app creator-app">
          {creatorTab === "Home" && (
            <CreatorHomeScreen
              onExplore={() => setCreatorTab("Opportunities")}
              onWork={() => setCreatorTab("Work")}
              onOpen={setActiveFlow}
              balance={creatorBalance}
            />
          )}
          {creatorTab === "Opportunities" && (
            <CreatorOpportunitiesScreen
              onOpen={setActiveFlow}
              applicationSubmitted={applicationSubmitted}
            />
          )}
          {creatorTab === "Work" && (
            <CreatorWorkScreen onOpen={setActiveFlow} applicationSubmitted={applicationSubmitted} />
          )}
          {creatorTab === "Earnings" && (
            <CreatorEarningsScreen onOpen={setActiveFlow} balance={creatorBalance} />
          )}
          {creatorTab === "Profile" && <CreatorAppProfile onOpen={setActiveFlow} />}
          <CreatorBottomNav active={creatorTab} onChange={setCreatorTab} />
        </div>
        {activeFlow && (
          <PrototypeFlowScreen
            flow={activeFlow}
            onClose={() => setActiveFlow(null)}
            balance={creatorBalance}
            applicationSubmitted={applicationSubmitted}
            campaignPublished={campaignPublished}
            paymentComplete={paymentComplete}
            notificationsRead={notificationsRead}
            onMarkNotificationsRead={() => setNotificationsRead(true)}
            onApply={() => setApplicationSubmitted(true)}
            onPublishCampaign={() => setCampaignPublished(true)}
            onCompletePayment={() => setPaymentComplete(true)}
            onWithdraw={(amount) => setCreatorBalance((current) => current - amount)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="stage">
      <div className="mobile-app brand-app">
        {tab === "Home" && (
          <BrandHomeV2
            onExplore={() => go("Explore")}
            onCampaigns={() => go("Campaigns")}
            onProfile={() => go("Profile")}
            onInbox={() => {
              setInboxChat(1);
              go("Inbox");
            }}
            onCreator={setSelected}
            onOpen={setActiveFlow}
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
            onOpen={setActiveFlow}
          />
        )}
        {tab === "Campaigns" && (
          <CampaignScreen
            onOpen={setActiveFlow}
            campaignPublished={campaignPublished}
            paymentComplete={paymentComplete}
          />
        )}
        {tab === "Inbox" && (
          <InboxScreen
            initialCreatorId={inboxChat}
            onCloseChat={() => setInboxChat(null)}
            onOpen={setActiveFlow}
          />
        )}
        {tab === "Profile" && <ProfileScreen onOpen={setActiveFlow} />}
        <BottomNav active={tab} onChange={go} />
      </div>

      {selected && (
        <CreatorDetail
          creator={selected}
          liked={liked.includes(selected.id)}
          onLike={() => toggleLike(selected.id)}
          onClose={() => setSelected(null)}
          onBook={() => setBooking(true)}
        />
      )}
      {filterOpen && <FilterSheet onClose={() => setFilterOpen(false)} />}
      {booking && selected && (
        <BookingSheet
          creator={selected}
          success={success}
          onSuccess={() => setSuccess(true)}
          onClose={() => {
            setBooking(false);
            setSuccess(false);
          }}
        />
      )}
      {activeFlow && (
        <PrototypeFlowScreen
          flow={activeFlow}
          onClose={() => setActiveFlow(null)}
          balance={creatorBalance}
          applicationSubmitted={applicationSubmitted}
          campaignPublished={campaignPublished}
          paymentComplete={paymentComplete}
          notificationsRead={notificationsRead}
          onMarkNotificationsRead={() => setNotificationsRead(true)}
          onApply={() => setApplicationSubmitted(true)}
          onPublishCampaign={() => setCampaignPublished(true)}
          onCompletePayment={() => setPaymentComplete(true)}
          onWithdraw={(amount) => setCreatorBalance((current) => current - amount)}
        />
      )}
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
  const [showLogin, setShowLogin] = useState(false);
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

  if (showLogin) {
    return (
      <OrbitlyLogin
        onBack={() => {
          setShowLogin(false);
          setStep(1);
        }}
        onLogin={() => onFinish(role)}
      />
    );
  }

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
          <p>Partnerships, powered by people</p>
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
            <button className="flow-login" onClick={() => setShowLogin(true)}>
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
      <div className={`flow-screen role-complete ${role}`}>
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
    <div className={`flow-screen role-flow ${role}`}>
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

function OrbitlyLogin({ onBack, onLogin }: { onBack: () => void; onLogin: () => void }) {
  const [email, setEmail] = useState("neha@theloom.in");
  const [password, setPassword] = useState("orbitly2025");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [notice, setNotice] = useState("");

  return (
    <div className="flow-screen orbitly-login-screen">
      <section className="orbitly-login-hero">
        <StatusBar />
        <img src={loginHeroImage} alt="Creator preparing content in a studio" />
        <div className="orbitly-login-hero-copy">
          <strong>Orbitly.</strong>
          <p>
            Partnerships that move.
            <br />
            Built around people.
          </p>
        </div>
        <button onClick={onBack} aria-label="Return to onboarding">
          ‹
        </button>
      </section>

      <form
        className="orbitly-login-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!email.trim() || !password.trim()) {
            setNotice("Enter your email and password to continue.");
            return;
          }
          onLogin();
        }}
      >
        <header>
          <span>WELCOME BACK</span>
          <h1>Sign in to Orbitly</h1>
          <p>Continue managing your campaigns, creators, and collaborations.</p>
        </header>

        <label className="orbitly-login-field">
          <Icon name="mail" size={19} />
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email address"
            autoComplete="email"
          />
        </label>
        <label className="orbitly-login-field">
          <Icon name="shield" size={19} />
          <input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            autoComplete="current-password"
          />
          <button type="button" onClick={() => setShowPassword((visible) => !visible)}>
            {showPassword ? "Hide" : "Show"}
          </button>
        </label>

        <div className="orbitly-login-options">
          <button
            type="button"
            className={remember ? "selected" : ""}
            onClick={() => setRemember((value) => !value)}
          >
            <i>{remember && <Icon name="check" size={11} />}</i>
            Keep me signed in
          </button>
          <button
            type="button"
            onClick={() => setNotice("Password reset instructions are ready to send.")}
          >
            Forgot password?
          </button>
        </div>

        {notice && <div className="orbitly-login-notice">{notice}</div>}

        <button className="orbitly-login-submit" type="submit">
          Log in <Icon name="arrow" size={17} />
        </button>

        <div className="orbitly-login-divider">
          <i />
          <span>Or continue with</span>
          <i />
        </div>

        <div className="orbitly-login-socials">
          <button type="button" onClick={() => setNotice("Google sign-in selected.")}>
            <span className="google">G</span> Google
          </button>
          <button type="button" onClick={() => setNotice("Apple sign-in selected.")}>
            <span className="apple">A</span> Apple
          </button>
        </div>

        <button className="orbitly-login-signup" type="button" onClick={onBack}>
          Don’t have an account? <b>Sign up</b>
        </button>
      </form>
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
          aria-label="Use email verification"
          aria-pressed={channel === "email"}
          onClick={() => setChannel("email")}
        >
          <span>
            <Icon name="mail" size={19} />
          </span>
          <i>
            <Icon name="check" size={8} />
          </i>
        </button>
        <button
          className={`channel-orb phone-orb ${channel === "phone" ? "active" : ""}`}
          aria-label="Use SMS verification"
          aria-pressed={channel === "phone"}
          onClick={() => setChannel("phone")}
        >
          <span>
            <Icon name="phone" size={19} />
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
            <Icon name="mail" size={19} />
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
            <Icon name="phone" size={19} />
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
    "Products & Services": [
      ["PRIMARY PRODUCTS", "Contemporary clothing, accessories"],
      ["UNIQUE SELLING POINT", "Responsibly made, modern Indian essentials"],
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
            <svg className="face-id-symbol" viewBox="0 0 120 120" aria-label="Face ID symbol">
              <path d="M39 15H28c-7.2 0-13 5.8-13 13v11M81 15h11c7.2 0 13 5.8 13 13v11M15 81v11c0 7.2 5.8 13 13 13h11M105 81v11c0 7.2-5.8 13-13 13H81" />
              <path d="M44 46v4M76 46v4M60 42v24c0 4-2.4 6-6.5 6" />
              <path d="M42 78c4.7 6.7 10.8 10 18 10s13.3-3.3 18-10" />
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
  const chooseCity = (city: (typeof cities)[0]) => {
    setActiveCity(city);
    onSelect(city.name);
  };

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
        <button className="map-locate" aria-label="Use current location">
          <Icon name="pin" size={17} />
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
          <small>SELECTED LOCATION</small>
          <strong>
            {activeCity.name}, {activeCity.state}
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
          <strong>25 km</strong>
        </div>
        <div className="radius-track">
          <i />
        </div>
        <small>
          {creatorMode
            ? "Brands within this radius can discover your profile."
            : "We’ll prioritise creators within this campaign area."}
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
  onExplore,
  onWork,
  onOpen,
  balance,
}: {
  onExplore: () => void;
  onWork: () => void;
  onOpen: (flow: AppFlow) => void;
  balance: number;
}) {
  return (
    <div className="screen brand-v2 creator-home-screen creator-brand-home">
      <div className="brand-market-sticky">
        <StatusBar />
        <section className="brand-market-top">
          <header>
            <button
              className="brand-market-avatar creator-market-avatar"
              onClick={() =>
                onOpen({ name: "profile-section", role: "creator", title: "Edit profile" })
              }
              aria-label="Open profile"
            >
              <img src={creators[0].image} alt="" />
            </button>
            <div>
              <small>
                <Icon name="pin" size={12} /> CREATOR WORKSPACE
              </small>
              <strong>
                Aarohi Mehta <span>· Mumbai, India</span> <Icon name="chevron" size={13} />
              </strong>
            </div>
            <button
              className="brand-market-bell"
              onClick={() => onOpen({ name: "notifications", role: "creator" })}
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
        <input placeholder="Search opportunities, brands or campaigns" />
        <button
          onClick={() =>
            onOpen({ name: "profile-section", role: "creator", title: "Opportunity filters" })
          }
          aria-label="Opportunity filters"
        >
          <Icon name="filter" size={17} />
        </button>
      </div>

      <section className="brand-market-banner creator-market-banner">
        <div className="brand-market-banner-copy">
          <span>CREATOR COMMAND CENTRE</span>
          <h1>
            Turn your next
            <br />
            opportunity into impact.
          </h1>
          <p>
            Available balance · <b>₹{balance.toLocaleString("en-IN")}</b> · +₹21,400 this month
          </p>
          <div className="brand-online-status">
            <span>
              <i />
              <strong>Available for brand requests</strong>
            </span>
            <small>Average response · 12 min</small>
          </div>
          <div className="brand-market-mode-actions">
            <button onClick={() => onOpen({ name: "withdraw", role: "creator" })}>
              <Icon name="wallet" size={14} />
              Withdraw
            </button>
            <button
              className="active"
              onClick={() => onOpen({ name: "transactions", role: "creator" })}
            >
              <Icon name="trending" size={14} />
              Transactions
            </button>
          </div>
        </div>
      </section>

      <SectionTitle title="Opportunities for you" action="See all" onClick={onExplore} />
      <div className="brand-market-deals">
        {campaigns.map((campaign, index) => (
          <button key={campaign.title} onClick={onExplore}>
            <img src={creators[index % creators.length].image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>{96 - index * 3}% match</span>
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
        {[
          ["Profile strength", "92% · Add one portfolio sample", "user"],
          ["Active work", "4 campaigns · 1 due tomorrow", "briefcase"],
          ["Performance", "6.8% engagement · +24% reach", "trending"],
        ].map(([title, detail, icon], index) => (
          <button
            key={title}
            onClick={() => {
              if (index === 0)
                onOpen({ name: "profile-section", role: "creator", title: "Edit profile" });
              else if (index === 1)
                onOpen({ name: "creator-campaign", role: "creator", title: "Active campaign" });
              else onOpen({ name: "creator-analytics", role: "creator" });
            }}
          >
            <span className="creator-market-tool-icon">
              <Icon name={icon as IconName} size={18} />
            </span>
            <p>
              <strong>{title}</strong>
              <small>{detail}</small>
            </p>
            <span>{index === 0 ? "92%" : index === 1 ? "4" : "+24%"}</span>
          </button>
        ))}
      </div>

      <SectionTitle title="Active collaborations" action="View work" onClick={onWork} />
      <div className="brand-market-deals creator-active-collaborations">
        {[
          [
            "Final reel due tomorrow",
            "The Loom · Summer Edit",
            "3 of 4 milestones",
            creators[2].image,
          ],
          ["Draft ready for review", "Nura Beauty · Skin Reset", "Due Friday", creators[0].image],
          [
            "Brief approved",
            "Flex Society · Everyday Active",
            "Production starts today",
            creators[3].image,
          ],
        ].map(([title, brand, detail, image]) => (
          <button
            key={title}
            onClick={() => onOpen({ name: "creator-campaign", role: "creator", title: `${brand}` })}
          >
            <img src={image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>ACTIVE COLLABORATION</span>
            <strong>{title}</strong>
            <small>{brand}</small>
            <b>{detail}</b>
          </button>
        ))}
      </div>

      <SectionTitle
        title="This month"
        action="Analytics"
        onClick={() => onOpen({ name: "creator-analytics", role: "creator" })}
      />
      <div className="brand-market-ready creator-market-tools creator-market-insights">
        {[
          ["Content reach", "1.84M views across your content", "trending", "+24%"],
          ["Creator earnings", "₹21,400 earned · 3 processing", "wallet", "₹21.4K"],
          ["New matches", "18 opportunities · best fit 96%", "search", "18"],
        ].map(([title, detail, icon, value], index) => (
          <button
            key={title}
            onClick={() => {
              if (index === 0) onOpen({ name: "creator-analytics", role: "creator" });
              else if (index === 1) onOpen({ name: "transactions", role: "creator" });
              else onExplore();
            }}
          >
            <span className="creator-market-tool-icon">
              <Icon name={icon as IconName} size={18} />
            </span>
            <p>
              <strong>{title}</strong>
              <small>{detail}</small>
            </p>
            <span>{value}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CreatorOpportunitiesScreen({
  onOpen,
  applicationSubmitted,
}: {
  onOpen: (flow: AppFlow) => void;
  applicationSubmitted: boolean;
}) {
  const [requestStatus, setRequestStatus] = useState<"pending" | "accepted" | "declined">(
    "pending",
  );
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Spam or repeated requests");
  const [reportSent, setReportSent] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("For you");
  const [saved, setSaved] = useState<number[]>([1]);
  const [chatMessage, setChatMessage] = useState("");
  const [sentMessages, setSentMessages] = useState<string[]>([]);

  return (
    <div className="screen creator-opportunities-screen">
      <StatusBar />
      <header className="creator-section-head">
        <div>
          <small>DISCOVER</small>
          <h1>Opportunities</h1>
        </div>
        <button
          className="round-button"
          onClick={() => onOpen({ name: "saved-opportunities", role: "creator" })}
          aria-label="Saved opportunities"
        >
          <Icon name="bookmark" size={18} />
        </button>
      </header>
      <div className="mobile-search creator-search">
        <Icon name="search" size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search brands or campaigns"
        />
        <button
          onClick={() =>
            onOpen({
              name: "profile-section",
              role: "creator",
              title: "Opportunity filters",
            })
          }
          aria-label="Opportunity filters"
        >
          <Icon name="filter" size={17} />
          <i>3</i>
        </button>
      </div>
      <div className="pills creator-pills">
        {["For you", "UGC", "Fashion", "Affiliate", "Nearby"].map((item) => (
          <button
            className={category === item ? "active" : ""}
            onClick={() => setCategory(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>
      <section className="creator-ai-match-banner">
        <span>
          <Icon name="sparkles" size={20} />
        </span>
        <div>
          <small>ORBITLY AI</small>
          <strong>18 new matches</strong>
          <p>Based on your audience and content style</p>
        </div>
        <button onClick={() => setCategory("For you")} aria-label="Show AI matches">
          <Icon name="arrow" size={16} />
        </button>
      </section>
      <article className={`creator-incoming-request ${requestStatus}`}>
        <header>
          <span>NEW BRAND REQUEST</span>
          <button onClick={() => setReportOpen(true)}>
            <Icon name="shield" size={13} /> Report brand
          </button>
        </header>
        <div className="incoming-brand-row">
          <div className="incoming-brand-mark">TL</div>
          <div>
            <h3>
              The Loom
              <b>
                <Icon name="check" size={8} />
              </b>
            </h3>
            <p>Summer Edit · Paid collaboration</p>
          </div>
          <strong>₹28K</strong>
        </div>
        <p className="incoming-request-copy">
          The Loom invited you to create 1 Reel and 2 Stories for their new summer collection.
        </p>
        {requestStatus === "pending" && (
          <footer>
            <button className="incoming-decline" onClick={() => setRequestStatus("declined")}>
              Decline
            </button>
            <button className="incoming-accept" onClick={() => setRequestStatus("accepted")}>
              Accept request <Icon name="check" size={13} />
            </button>
          </footer>
        )}
        {requestStatus === "accepted" && (
          <div className="incoming-accepted">
            <span>
              <Icon name="check" size={14} />
            </span>
            <div>
              <strong>Request accepted</strong>
              <small>Chat access is now available to you and the brand.</small>
            </div>
            <button onClick={() => setChatOpen(true)}>
              <Icon name="message" size={14} /> Chat
            </button>
          </div>
        )}
        {requestStatus === "declined" && (
          <div className="incoming-declined">
            Request declined
            <button onClick={() => setRequestStatus("pending")}>Undo</button>
          </div>
        )}
      </article>
      <div className="creator-results-line">
        <strong>{applicationSubmitted ? "Application sent · Best matches" : "Best matches"}</strong>
        <button
          onClick={() =>
            onOpen({ name: "profile-section", role: "creator", title: "Sort opportunities" })
          }
        >
          Recommended <Icon name="chevron" size={12} />
        </button>
      </div>
      <div className="opportunity-feed">
        {campaigns
          .concat([
            {
              title: "Glow From Within",
              brand: "Plum",
              pay: "₹32K",
              type: "1 Reel + 2 Stories",
              color: "#ffd8df",
              icon: "P",
            },
          ])
          .filter((campaign) =>
            `${campaign.brand} ${campaign.title} ${campaign.type}`
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .map((campaign, index) => (
            <article key={`${campaign.title}-${index}`}>
              <div className={`campaign-art ca-${index}`}>
                <span className="campaign-brand-mark">{campaign.icon}</span>
                <span className="feed-match">
                  <Icon name="sparkles" size={10} />
                  {95 - index * 2}%
                </span>
                <button
                  className={saved.includes(index) ? "saved" : ""}
                  onClick={() =>
                    setSaved((items) =>
                      items.includes(index)
                        ? items.filter((item) => item !== index)
                        : [...items, index],
                    )
                  }
                  aria-label={
                    saved.includes(index) ? "Remove saved opportunity" : "Save opportunity"
                  }
                >
                  <Icon name="bookmark" size={16} />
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
                  <b>Remote</b>
                </div>
                <footer>
                  <div>
                    <small>CREATOR PAY</small>
                    <strong>{campaign.pay}</strong>
                  </div>
                  <button
                    onClick={() =>
                      onOpen({
                        name: "opportunity",
                        role: "creator",
                        title: campaign.title,
                        context: campaign.brand,
                      })
                    }
                  >
                    View brief <Icon name="arrow" size={14} />
                  </button>
                </footer>
              </div>
            </article>
          ))}
      </div>
      {reportOpen && (
        <div className="report-brand-layer" onClick={() => setReportOpen(false)}>
          <section className="report-brand-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            {!reportSent ? (
              <>
                <header>
                  <span>
                    <Icon name="shield" size={18} />
                  </span>
                  <div>
                    <small>SAFETY & TRUST</small>
                    <h2>Report The Loom</h2>
                    <p>The brand won’t be notified that you submitted a report.</p>
                  </div>
                  <button onClick={() => setReportOpen(false)}>
                    <Icon name="close" size={16} />
                  </button>
                </header>
                <div className="report-reasons">
                  {[
                    "Spam or repeated requests",
                    "Fake brand or identity",
                    "Inappropriate content or behavior",
                    "Scam or suspicious payment request",
                    "Something else",
                  ].map((reason) => (
                    <button
                      className={reportReason === reason ? "active" : ""}
                      key={reason}
                      onClick={() => setReportReason(reason)}
                    >
                      <i />
                      {reason}
                    </button>
                  ))}
                </div>
                <textarea placeholder="Add details (optional)" />
                <button className="submit-brand-report" onClick={() => setReportSent(true)}>
                  Submit report
                </button>
              </>
            ) : (
              <div className="report-sent-state">
                <span>
                  <Icon name="check" size={23} />
                </span>
                <small>REPORT RECEIVED</small>
                <h2>Thank you for letting us know.</h2>
                <p>Our safety team will review this brand and take action if needed.</p>
                <button
                  onClick={() => {
                    setReportOpen(false);
                    setReportSent(false);
                  }}
                >
                  Done
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {chatOpen && (
        <div className="creator-chat-layer">
          <section className="creator-chat-sheet">
            <header>
              <button onClick={() => setChatOpen(false)}>‹</button>
              <div className="incoming-brand-mark">TL</div>
              <div>
                <strong>The Loom</strong>
                <small>
                  <i /> Collaboration accepted
                </small>
              </div>
              <button
                onClick={() =>
                  onOpen({ name: "profile-section", role: "creator", title: "Safety & reporting" })
                }
                aria-label="Chat safety"
              >
                <Icon name="shield" size={16} />
              </button>
            </header>
            <div className="creator-chat-body">
              <small>TODAY</small>
              <p>Hi Aarohi, thank you for accepting our Summer Edit collaboration.</p>
              <p>We’d love to align on the first content concept when you’re ready.</p>
              {sentMessages.map((sentMessage, index) => (
                <p className="creator-sent-message" key={`${sentMessage}-${index}`}>
                  {sentMessage}
                </p>
              ))}
            </div>
            <footer>
              <button
                onClick={() =>
                  onOpen({ name: "profile-section", role: "creator", title: "Add attachment" })
                }
                aria-label="Add attachment"
              >
                <Icon name="plus" size={17} />
              </button>
              <input
                value={chatMessage}
                onChange={(event) => setChatMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && chatMessage.trim()) {
                    setSentMessages((items) => [...items, chatMessage.trim()]);
                    setChatMessage("");
                  }
                }}
                placeholder="Message The Loom…"
              />
              <button
                onClick={() => {
                  if (!chatMessage.trim()) return;
                  setSentMessages((items) => [...items, chatMessage.trim()]);
                  setChatMessage("");
                }}
                aria-label="Send message"
              >
                <Icon name="arrow" size={16} />
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}

function CreatorWorkScreen({
  onOpen,
  applicationSubmitted,
}: {
  onOpen: (flow: AppFlow) => void;
  applicationSubmitted: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"Active" | "Applications" | "Completed">("Active");
  return (
    <div className="screen creator-work-screen">
      <StatusBar />
      <header className="creator-section-head">
        <div>
          <small>MY WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button
          className="round-button"
          onClick={() =>
            onOpen({ name: "profile-section", role: "creator", title: "Campaign calendar" })
          }
          aria-label="Campaign calendar"
        >
          <Icon name="calendar" size={18} />
        </button>
      </header>
      <div className="campaign-tabs creator-work-tabs">
        {(["Active", "Applications", "Completed"] as const).map((tab) => (
          <button
            className={activeTab === tab ? "active" : ""}
            onClick={() => setActiveTab(tab)}
            key={tab}
          >
            {tab}
            {tab === "Active" && <span>4</span>}
            {tab === "Applications" && applicationSubmitted && <span>1</span>}
          </button>
        ))}
      </div>
      {activeTab === "Active" && (
        <>
          <section
            className="next-deadline"
            onClick={() => onOpen({ name: "creator-campaign", role: "creator" })}
          >
            <div className="deadline-date">
              <strong>28</strong>
              <span>JUN</span>
            </div>
            <div>
              <span>NEXT DEADLINE · TOMORROW</span>
              <strong>Submit final reel</strong>
              <small>The Loom · Summer Edit 2025</small>
            </div>
            <button
              onClick={(event) => {
                event.stopPropagation();
                onOpen({ name: "creator-campaign", role: "creator" });
              }}
              aria-label="Open next deadline"
            >
              <Icon name="chevron" size={15} />
            </button>
          </section>
          <div className="creator-work-list">
            {[
              ["The Loom", "Summer Edit 2025", "Content review", "75%", "#dfff4f"],
              ["Nura Beauty", "Monsoon Skin Reset", "Draft in progress", "45%", "#c9bcff"],
              ["Flex Society", "Everyday Active", "Product shipped", "25%", "#ffcf91"],
            ].map(([brand, title, status, progress, color], index) => (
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
                    <button onClick={() => onOpen({ name: "creator-campaign", role: "creator" })}>
                      Open campaign <Icon name="arrow" size={13} />
                    </button>
                  </footer>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {activeTab === "Applications" && (
        <div className="flow-inline-list">
          {applicationSubmitted ? (
            <button
              className="flow-inline-card"
              onClick={() =>
                onOpen({
                  name: "opportunity",
                  role: "creator",
                  title: "Monsoon Skin Reset",
                  context: "Nura Beauty",
                })
              }
            >
              <span className="flow-brand-mark">NB</span>
              <p>
                <small>APPLICATION SUBMITTED</small>
                <strong>Monsoon Skin Reset</strong>
                <span>Nura Beauty · Under review</span>
              </p>
              <Icon name="chevron" size={14} />
            </button>
          ) : (
            <div className="empty">
              <span>
                <Icon name="briefcase" size={24} />
              </span>
              <h3>No applications yet</h3>
              <p>Apply to an opportunity and track it here.</p>
            </div>
          )}
        </div>
      )}
      {activeTab === "Completed" && (
        <div className="flow-inline-list">
          {["Winter Layers", "Festive Edit"].map((title, index) => (
            <button
              className="flow-inline-card"
              onClick={() => onOpen({ name: "creator-campaign", role: "creator", title })}
              key={title}
            >
              <span className="flow-brand-mark">{index ? "NB" : "TL"}</span>
              <p>
                <small>COMPLETED · PAID</small>
                <strong>{title}</strong>
                <span>₹{index ? "24,000" : "32,000"} · 4.9 rating</span>
              </p>
              <Icon name="chevron" size={14} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CreatorEarningsScreen({
  onOpen,
  balance,
}: {
  onOpen: (flow: AppFlow) => void;
  balance: number;
}) {
  const [year, setYear] = useState(2025);
  return (
    <div className="screen creator-earnings-screen">
      <StatusBar />
      <header className="creator-section-head">
        <div>
          <small>FINANCES</small>
          <h1>Earnings</h1>
        </div>
        <button
          className="round-button"
          onClick={() =>
            onOpen({ name: "profile-section", role: "creator", title: "Earnings date range" })
          }
          aria-label="Choose earnings date range"
        >
          <Icon name="calendar" size={18} />
        </button>
      </header>
      <section className="earnings-balance">
        <span>AVAILABLE TO WITHDRAW</span>
        <strong>₹{balance.toLocaleString("en-IN")}</strong>
        <p>
          <b>₹21,400</b> earned in June
        </p>
        <button onClick={() => onOpen({ name: "withdraw", role: "creator" })}>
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
            <strong>₹18,000</strong>
            <small>Pending</small>
          </p>
        </div>
        <div>
          <span>
            <Icon name="check" size={15} />
          </span>
          <p>
            <strong>₹1.42L</strong>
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
          <button onClick={() => setYear((current) => (current === 2025 ? 2024 : 2025))}>
            {year} <Icon name="chevron" size={11} />
          </button>
        </header>
        <div className="earnings-chart">
          {(year === 2025 ? [35, 48, 41, 67, 58, 92] : [24, 39, 52, 46, 63, 71]).map((h, i) => (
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
        <button onClick={() => onOpen({ name: "transactions", role: "creator" })}>View all</button>
      </div>
      <div className="transaction-list">
        {[
          ["The Loom", "Summer Edit milestone", "+₹18,000", "Paid"],
          ["Nura Beauty", "Monsoon campaign", "+₹24,000", "Processing"],
          ["Orbitly", "Platform fee", "−₹1,920", "Fee"],
        ].map(([name, desc, amount, status], i) => (
          <button
            onClick={() =>
              onOpen({
                name: "profile-section",
                role: "creator",
                title: "Transaction receipt",
                context: desc,
              })
            }
            key={desc}
          >
            <span className={`tx-icon tx-${i}`}>
              <Icon name={i === 2 ? "wallet" : "briefcase"} size={16} />
            </span>
            <p>
              <strong>{name}</strong>
              <small>{desc} · 18 Jun</small>
            </p>
            <div>
              <strong>{amount}</strong>
              <small>{status}</small>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function CreatorAppProfile({ onOpen }: { onOpen: (flow: AppFlow) => void }) {
  return (
    <div className="screen creator-app-profile">
      <StatusBar />
      <header className="creator-profile-hero">
        <span className="profile-role-kicker">CREATOR PROFILE</span>
        <button
          className="round-button"
          onClick={() => onOpen({ name: "notifications", role: "creator" })}
          aria-label="Open notifications"
        >
          <Icon name="bell" size={18} />
        </button>
        <div className="creator-profile-image">
          <img src={creators[0].image} alt="Aarohi Mehta" />
          <span>
            <Icon name="check" size={10} />
          </span>
        </div>
        <h1>Aarohi Mehta</h1>
        <p>@aarohi.edits · Mumbai</p>
        <div className="creator-profile-tags">
          <span>Fashion</span>
          <span>Beauty</span>
          <span>Lifestyle</span>
        </div>
        <div className="creator-profile-actions">
          <button
            className="edit-creator-profile"
            onClick={() =>
              onOpen({ name: "profile-section", role: "creator", title: "Edit profile" })
            }
          >
            <Icon name="user" size={14} /> Edit profile
          </button>
          <button
            onClick={() =>
              onOpen({ name: "profile-section", role: "creator", title: "Public profile" })
            }
          >
            <Icon name="link" size={14} /> View public
          </button>
        </div>
      </header>
      <div className="creator-profile-stats">
        <div>
          <strong>248K</strong>
          <span>Followers</span>
        </div>
        <div>
          <strong>5.8%</strong>
          <span>Engagement</span>
        </div>
        <div>
          <strong>4.9</strong>
          <span>Rating</span>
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
      <div className="profile-settings-groups creator-settings-groups">
        {[
          {
            title: "Creator toolkit",
            items: [
              ["Public profile", "user"],
              ["Portfolio", "camera"],
              ["Social accounts", "instagram"],
              ["Pricing & packages", "wallet"],
              ["Availability", "calendar"],
              ["Verification", "shield"],
            ],
          },
          {
            title: "Account preferences",
            items: [
              ["Security & password", "shield"],
              ["Notifications", "bell"],
              ["Settings & privacy", "filter"],
              ["Language & region", "pin"],
              ["Connected apps", "link"],
              ["Appearance", "sparkles"],
            ],
          },
          {
            title: "Support",
            items: [
              ["Creator support", "message"],
              ["About Orbitly", "user"],
            ],
          },
        ].map((group) => (
          <section className="profile-settings-group" key={group.title}>
            <h2>{group.title}</h2>
            <div className="creator-profile-menu">
              {group.items.map(([label, icon]) => (
                <button
                  key={label}
                  onClick={() => onOpen({ name: "profile-section", role: "creator", title: label })}
                >
                  <span>
                    <Icon name={icon as IconName} size={17} />
                  </span>
                  <strong>{label}</strong>
                  {label === "Verification" && <b>VERIFIED</b>}
                  <Icon name="chevron" size={15} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function CreatorBottomNav({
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
            {label === "Opportunities" && <i>18</i>}
            <b className="nav-reflection" />
          </span>
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}

function BrandHomeV2({
  onExplore,
  onCampaigns,
  onProfile,
  onInbox,
  onCreator,
  onOpen,
}: {
  onExplore: () => void;
  onCampaigns: () => void;
  onProfile: () => void;
  onInbox: () => void;
  onCreator: (creator: (typeof creators)[0]) => void;
  onOpen: (flow: AppFlow) => void;
}) {
  const [saved, setSaved] = useState<number[]>([2]);
  const [prompt, setPrompt] = useState("");
  const [searchMode, setSearchMode] = useState<"instant" | "schedule">("instant");
  const [scheduledDay, setScheduledDay] = useState("Tomorrow");
  const [matchStage, setMatchStage] = useState<number | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [instantDeckOpen, setInstantDeckOpen] = useState(false);
  const toggleSave = (id: number) =>
    setSaved((items) =>
      items.includes(id) ? items.filter((item) => item !== id) : [...items, id],
    );

  useEffect(() => {
    if (matchStage === null || matchStage >= 4) return;
    const timer = window.setTimeout(() => setMatchStage((stage) => (stage ?? 0) + 1), 1050);
    return () => window.clearTimeout(timer);
  }, [matchStage]);

  return (
    <div className="screen brand-v2">
      <div className="brand-market-sticky">
        <StatusBar />
        <section className="brand-market-top">
          <header>
            <button className="brand-market-avatar" onClick={onProfile} aria-label="Open profile">
              NK
            </button>
            <div>
              <small>
                <Icon name="pin" size={12} /> BRAND WORKSPACE
              </small>
              <strong>
                The Loom <span>· Mumbai, India</span> <Icon name="chevron" size={13} />
              </strong>
            </div>
            <button
              className="brand-market-bell"
              onClick={() => onOpen({ name: "notifications", role: "brand" })}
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
        <input placeholder="Search creators, campaigns or niches" />
        <button onClick={() => setPreferencesOpen(true)} aria-label="Search filters">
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
              <strong>24 creators online</strong>
            </span>
            <small>Average response · 15 min</small>
          </div>
          <div className="brand-market-mode-actions">
            <button
              className={searchMode === "instant" ? "active" : ""}
              onClick={() => {
                setSearchMode("instant");
                setPreferencesOpen(true);
              }}
            >
              <Icon name="trending" size={14} />
              Instant
            </button>
            <button
              className={searchMode === "schedule" ? "active" : ""}
              onClick={() => {
                setSearchMode("schedule");
                setPreferencesOpen(true);
              }}
            >
              <Icon name="calendar" size={14} />
              Schedule
            </button>
          </div>
        </div>
      </section>

      <SectionTitle title="Campaigns for you" action="See all" onClick={onCampaigns} />
      <div className="brand-market-deals">
        {[
          ["Summer Edit", "72% complete", "8 creators", creators[0].image],
          ["Monsoon Stories", "8 applications", "Closes Friday", creators[2].image],
          ["Everyday Active", "₹42K budget", "4 creators", creators[3].image],
        ].map(([title, detail, meta, image], index) => (
          <button
            key={title}
            onClick={() =>
              onOpen({
                name: index === 0 ? "brand-campaign" : index === 1 ? "applications" : "payment",
                role: "brand",
                title,
              })
            }
          >
            <img src={image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>{detail}</span>
            <strong>{title}</strong>
            <small>{meta}</small>
            <b>Open</b>
          </button>
        ))}
      </div>

      <SectionTitle title="Creators ready now" action="Explore" onClick={onExplore} />
      <div className="brand-market-ready">
        {creators.slice(0, 3).map((creator, index) => (
          <button key={creator.id} onClick={() => onCreator(creator)}>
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
        <div className="bv2-location">
          <small>WORKSPACE</small>
          <strong>
            The Loom <Icon name="chevron" size={13} />
          </strong>
        </div>
        <button
          className="bv2-icon-button"
          onClick={() => onOpen({ name: "notifications", role: "brand" })}
          aria-label="Open notifications"
        >
          <Icon name="bell" size={18} />
          <i />
        </button>
        <button className="bv2-avatar" onClick={onProfile} aria-label="Open profile">
          NK
        </button>
      </header>

      <div className="bv2-search">
        <Icon name="search" size={19} />
        <input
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
              <strong>+21</strong>
            </div>
            <p>
              <strong>24 matching creators online</strong>
              <small>Average response in 15 minutes</small>
            </p>
            <button onClick={() => setPreferencesOpen(true)}>
              Search now <Icon name="arrow" size={13} />
            </button>
          </div>
        ) : (
          <div className="bv2-schedule-state">
            <div className="schedule-days">
              {[
                ["Today", "19"],
                ["Tomorrow", "20"],
                ["Saturday", "21"],
                ["Sunday", "22"],
              ].map(([label, date]) => (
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
        <span>Good morning, Neha</span>
        <h1>
          Grow your brand
          <br />
          with the right <em>voices.</em>
        </h1>
        <p>Three items need your attention today.</p>
      </section>

      <div className="bv2-chips">
        <span className="active">Overview</span>
        <button onClick={() => onOpen({ name: "submissions", role: "brand" })}>
          Approvals <b>3</b>
        </button>
        <button onClick={() => onOpen({ name: "applications", role: "brand" })}>
          Applications <b>8</b>
        </button>
        <button onClick={() => onOpen({ name: "brand-analytics", role: "brand" })}>Reports</button>
      </div>

      <section className="bv2-featured">
        <img
          src="https://images.unsplash.com/photo-1723218624898-2089a034fd36?crop=faces&fit=crop&w=850&h=600&q=88"
          alt="Summer Edit fashion campaign"
        />
        <div className="bv2-featured-shade" />
        <span className="bv2-live">
          <i /> ACTIVE CAMPAIGN
        </span>
        <button className="bv2-save" onClick={() => toggleSave(1)} aria-label="Save campaign">
          <Icon name="bookmark" size={17} />
        </button>
        <div className="bv2-featured-copy">
          <small>SUMMER EDIT 2025</small>
          <h2>
            Colour made
            <br />
            for every day.
          </h2>
          <div>
            <span>
              <Icon name="user" size={13} /> 8 creators
            </span>
            <span>
              <Icon name="calendar" size={13} /> Due 28 Jun
            </span>
          </div>
        </div>
        <div className="bv2-campaign-progress">
          <div>
            <span>Campaign progress</span>
            <strong>72%</strong>
          </div>
          <i>
            <b />
          </i>
          <button onClick={() => onOpen({ name: "brand-campaign", role: "brand" })}>
            Manage campaign <Icon name="arrow" size={14} />
          </button>
        </div>
      </section>

      <div className="bv2-stat-scroll">
        {[
          ["12", "Active campaigns", "briefcase"],
          ["38", "Creators", "user"],
          ["₹4.2L", "Total spend", "wallet"],
          ["3", "Pending approval", "clock"],
        ].map(([value, label, icon], index) => (
          <button
            className={index === 3 ? "attention" : ""}
            key={label}
            onClick={() => {
              if (index === 0) onCampaigns();
              else if (index === 1) onExplore();
              else if (index === 2) onOpen({ name: "brand-analytics", role: "brand" });
              else onOpen({ name: "submissions", role: "brand" });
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
        onClick={() => onOpen({ name: "profile-section", role: "brand", title: "Quick actions" })}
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
              if (label === "Create campaign") onOpen({ name: "campaign-create", role: "brand" });
              else if (label === "Find creators") onExplore();
              else if (label === "Invite") onOpen({ name: "invite", role: "brand" });
              else onOpen({ name: "ai-assistant", role: "brand" });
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
        {creators.slice(0, 3).map((creator) => (
          <article key={creator.id}>
            <div className="bv2-creator-image" onClick={() => onCreator(creator)}>
              <img src={creator.image} alt={creator.name} />
              <span>
                <Icon name="sparkles" size={10} /> {creator.match}% fit
              </span>
              <button
                className={saved.includes(creator.id) ? "saved" : ""}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleSave(creator.id);
                }}
              >
                <Icon name="heart" size={17} fill={saved.includes(creator.id)} />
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
              <div>
                <span>
                  <strong>{creator.followers}</strong>Followers
                </span>
                <span>
                  <strong>{creator.engagement}</strong>Engagement
                </span>
                <span>
                  <strong>{creator.views}</strong>Avg. views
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
      </div>

      <SectionTitle
        title="Needs your attention"
        action="See all"
        onClick={() => onOpen({ name: "submissions", role: "brand" })}
      />
      <div className="bv2-list">
        {[
          ["camera", "Review 3 submissions", "Summer Edit · received today", "Review", "lavender"],
          ["user", "8 creator applications", "Monsoon Stories · closes Friday", "View", "green"],
          ["wallet", "Payment due tomorrow", "Everyday Active · ₹42,000", "Pay", "orange"],
        ].map(([icon, title, detail, action, tone], index) => (
          <button
            key={title}
            onClick={() =>
              onOpen({
                name: index === 0 ? "submissions" : index === 1 ? "applications" : "payment",
                role: "brand",
              })
            }
          >
            <span className={tone}>
              <Icon name={icon as IconName} size={17} />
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
        onClick={() => onOpen({ name: "brand-analytics", role: "brand" })}
      />
      <section
        className="bv2-performance"
        onClick={() => onOpen({ name: "brand-analytics", role: "brand" })}
      >
        <header>
          <div>
            <small>TOTAL REACH</small>
            <strong>8.42M</strong>
          </div>
          <span>
            <Icon name="trending" size={13} /> 18.6%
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
            <b>2.1M</b> Jun 18
          </span>
        </div>
        <div className="bv2-performance-grid">
          {[
            ["6.8M", "Views"],
            ["412K", "Engagement"],
            ["28.4K", "Clicks"],
            ["1,842", "Conversions"],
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
        action="8 new"
        onClick={() => onOpen({ name: "applications", role: "brand" })}
      />
      <div className="bv2-applications">
        {creators.slice(0, 2).map((creator, index) => (
          <article key={creator.id}>
            <img src={creator.image} alt={creator.name} />
            <div>
              <span>{95 - index * 3}% MATCH</span>
              <strong>{creator.name}</strong>
              <small>
                {creator.niche} · {creator.followers}
              </small>
              <p>Summer Edit 2025</p>
            </div>
            <aside>
              <strong>{creator.price}</strong>
              <button onClick={() => onOpen({ name: "applications", role: "brand" })}>
                Review
              </button>
            </aside>
          </article>
        ))}
      </div>

      <SectionTitle title="Collaborating creators" action="View all" onClick={onExplore} />
      <div className="bv2-collaborators">
        {creators.map((creator, index) => (
          <button key={creator.id} onClick={() => onCreator(creator)}>
            <div>
              <img src={creator.image} alt={creator.name} />
              <i className={index === 2 ? "away" : ""} />
            </div>
            <strong>{creator.name.split(" ")[0]}</strong>
            <small>{["Submitted", "Creating", "Awaiting", "Approved"][index]}</small>
          </button>
        ))}
      </div>

      <section className="bv2-insight">
        <header>
          <span>
            <Icon name="sparkles" size={18} />
          </span>
          <div>
            <small>AI INSIGHT</small>
            <strong>A regional opportunity</strong>
          </div>
        </header>
        <h3>Telugu lifestyle creators are outperforming your category by 1.8×.</h3>
        <p>Based on audience overlap and 42 recent fashion campaigns.</p>
        <div>
          <button onClick={onExplore}>Explore creators</button>
          <button onClick={() => onOpen({ name: "ai-assistant", role: "brand" })}>
            Ask AI <Icon name="arrow" size={13} />
          </button>
        </div>
      </section>

      <SectionTitle
        title="Recent activity"
        action="All activity"
        onClick={() => onOpen({ name: "notifications", role: "brand" })}
      />
      <div className="bv2-activity">
        {[
          ["check", "Aarohi accepted your invitation", "Summer Edit 2025", "12m"],
          ["camera", "Rhea submitted a final reel", "Monsoon Stories", "1h"],
          ["wallet", "Payment processed", "Everyday Active · ₹18K", "1d"],
        ].map(([icon, title, detail, time], index) => (
          <button
            key={title}
            onClick={() =>
              onOpen({
                name: index === 0 ? "applications" : index === 1 ? "submissions" : "payment",
                role: "brand",
              })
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
          <button onClick={() => onOpen({ name: "ai-assistant", role: "brand", context: prompt })}>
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
            if (searchMode === "instant") setInstantDeckOpen(true);
            else onExplore();
          }}
        />
      )}
      {preferencesOpen && (
        <CreatorSearchPreferences
          mode={searchMode}
          scheduledDay={scheduledDay}
          onClose={() => setPreferencesOpen(false)}
          onSearch={() => {
            setPreferencesOpen(false);
            setMatchStage(0);
          }}
        />
      )}
      {instantDeckOpen && (
        <InstantCreatorDeck
          onClose={() => setInstantDeckOpen(false)}
          onOpenChat={() => {
            setInstantDeckOpen(false);
            onInbox();
          }}
          onBrowseAll={() => {
            setInstantDeckOpen(false);
            onExplore();
          }}
        />
      )}
    </div>
  );
}

function InstantCreatorDeck({
  onClose,
  onBrowseAll,
  onOpenChat,
}: {
  onClose: () => void;
  onBrowseAll: () => void;
  onOpenChat: () => void;
}) {
  const allProfiles = [
    ...creators.map((creator, index) => ({
      ...creator,
      distance: [2.4, 5.8, 8.1, 12.5][index],
      response: ["8 min", "12 min", "6 min", "15 min"][index],
      reliability: [98, 96, 99, 94][index],
    })),
    {
      id: 11,
      name: "Kabir Singh",
      handle: "@kabirframes",
      city: "Bandra",
      niche: "Fitness · Lifestyle",
      followers: "74K",
      engagement: "8.1%",
      views: "96K",
      price: "₹14K",
      match: 89,
      image:
        "https://images.unsplash.com/photo-1746193690262-74fc471aa616?crop=faces&fit=crop&w=800&h=1050&q=88",
      distance: 18.2,
      response: "11 min",
      reliability: 97,
    },
    {
      id: 12,
      name: "Anika Reddy",
      handle: "@anikastyles",
      city: "Thane",
      niche: "Fashion · Travel",
      followers: "128K",
      engagement: "6.4%",
      views: "117K",
      price: "₹19K",
      match: 87,
      image:
        "https://images.unsplash.com/photo-1760086626205-d7dcf45c0a4c?crop=faces&fit=crop&w=800&h=1050&q=88",
      distance: 29.4,
      response: "18 min",
      reliability: 95,
    },
    {
      id: 13,
      name: "Sana Kapoor",
      handle: "@sanawanders",
      city: "Navi Mumbai",
      niche: "Travel · Wellness",
      followers: "88K",
      engagement: "7.7%",
      views: "103K",
      price: "₹16K",
      match: 85,
      image:
        "https://images.unsplash.com/photo-1675995832602-caf2726a07aa?crop=faces&fit=crop&w=800&h=1050&q=88",
      distance: 43.8,
      response: "22 min",
      reliability: 93,
    },
    {
      id: 14,
      name: "Meera Shah",
      handle: "@meeramakes",
      city: "Pune",
      niche: "Beauty · UGC",
      followers: "61K",
      engagement: "9.2%",
      views: "89K",
      price: "₹12K",
      match: 82,
      image:
        "https://images.unsplash.com/photo-1759873821337-792aa4ece229?crop=faces&fit=crop&w=800&h=1050&q=88",
      distance: 76.1,
      response: "28 min",
      reliability: 96,
    },
  ];
  const [radius, setRadius] = useState(25);
  const [index, setIndex] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [start, setStart] = useState({ x: 0, y: 0 });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [requestsSent, setRequestsSent] = useState(0);
  const [toast, setToast] = useState("");
  const [requestProfile, setRequestProfile] = useState<(typeof allProfiles)[number] | null>(null);
  const [requestStatus, setRequestStatus] = useState<"pending" | "accepted">("pending");
  const [requestPopupOpen, setRequestPopupOpen] = useState(false);
  const profiles = allProfiles.filter((profile) => profile.distance <= radius);
  const current = profiles[index];
  const completed = index >= profiles.length;

  const act = (action: "skip" | "request" | "details") => {
    if (!current) return;
    if (action === "details") {
      setOffset({ x: 0, y: 0 });
      setDetailsOpen(true);
      return;
    }
    const x = action === "request" ? 520 : -520;
    setOffset({ x, y: 20 });
    if (action === "request") {
      setRequestsSent((count) => count + 1);
      setRequestProfile(current);
      setRequestStatus("pending");
      setRequestPopupOpen(true);
      setToast(`Request sent to ${current.name.split(" ")[0]}`);
      window.setTimeout(() => setToast(""), 1800);
      window.setTimeout(() => setRequestStatus("accepted"), 3200);
    }
    window.setTimeout(() => {
      setIndex((value) => value + 1);
      setOffset({ x: 0, y: 0 });
    }, 240);
  };

  const changeRadius = (value: number) => {
    setRadius(value);
    setIndex(0);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <div className="instant-deck-layer">
      <div className={`instant-deck ${detailsOpen ? "detail-mode" : ""}`}>
        <StatusBar />
        {detailsOpen && current && (
          <article className="inline-creator-detail">
            <div className="inline-detail-hero">
              <img src={current.image} alt={current.name} />
              <div className="inline-detail-shade" />
              <button className="inline-detail-back" onClick={() => setDetailsOpen(false)}>
                ‹
              </button>
              <div className="inline-detail-status">
                <span>
                  <Icon name="pin" size={12} /> {current.distance} km away
                </span>
                <span>
                  <i /> Available now
                </span>
              </div>
              <div className="inline-detail-identity">
                <span>
                  <Icon name="sparkles" size={11} /> {current.match}% brand match
                </span>
                <h1>
                  {current.name}
                  <b>
                    <Icon name="check" size={9} />
                  </b>
                </h1>
                <p>
                  <Icon name="pin" size={10} /> {current.city} · {current.handle}
                </p>
                <div>
                  {current.niche.split(" · ").map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                  <span>Available today</span>
                </div>
              </div>
              <div className="inline-scroll-cue">
                <span>Scroll for full profile</span>
                <i>⌄</i>
              </div>
            </div>

            <div className="inline-detail-content">
              <div className="inline-detail-stats">
                <div>
                  <strong>{current.followers}</strong>
                  <span>Followers</span>
                </div>
                <div>
                  <strong>{current.views}</strong>
                  <span>Avg. views</span>
                </div>
                <div>
                  <strong>{current.engagement}</strong>
                  <span>Engagement</span>
                </div>
                <div>
                  <strong>{current.reliability}%</strong>
                  <span>Reliability</span>
                </div>
              </div>

              <section className="inline-fit-section">
                <span>
                  <Icon name="sparkles" size={17} />
                </span>
                <div>
                  <small>AI FIT SUMMARY</small>
                  <h2>Why {current.name.split(" ")[0]} fits your brand</h2>
                  <p>
                    Strong audience overlap with urban lifestyle buyers, consistently high content
                    quality, and pricing within your preferred campaign range.
                  </p>
                </div>
              </section>

              <section className="inline-performance">
                <header>
                  <div>
                    <small>LAST 6 POSTS</small>
                    <h2>Recent performance</h2>
                  </div>
                  <strong>
                    +18% <span>vs. average</span>
                  </strong>
                </header>
                <div className="inline-performance-bars">
                  {[58, 82, 67, 91, 76, 88].map((value, barIndex) => (
                    <div key={barIndex}>
                      <i style={{ height: `${value}%` }} />
                      <span>{barIndex + 1}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="inline-audience-section">
                <header>
                  <small>AUDIENCE SNAPSHOT</small>
                  <h2>Built for your target market</h2>
                </header>
                <div>
                  <article>
                    <span>68%</span>
                    <strong>Women</strong>
                    <small>Primary audience</small>
                  </article>
                  <article>
                    <span>24–34</span>
                    <strong>Core age</strong>
                    <small>Highest reach</small>
                  </article>
                  <article>
                    <span>61%</span>
                    <strong>Metro cities</strong>
                    <small>Top locations</small>
                  </article>
                </div>
              </section>

              <section className="inline-content-tags">
                <h2>Content and languages</h2>
                <div>
                  {[...current.niche.split(" · "), "Reels", "Stories", "English", "Hindi"].map(
                    (tag) => (
                      <span key={tag}>{tag}</span>
                    ),
                  )}
                </div>
              </section>

              <section className="inline-collab-facts">
                <div>
                  <small>STARTING FROM</small>
                  <strong>{current.price}</strong>
                  <span>per collaboration</span>
                </div>
                <div>
                  <small>AVG. RESPONSE</small>
                  <strong>{current.response}</strong>
                  <span>usually same day</span>
                </div>
              </section>

              <button
                className="inline-detail-request"
                onClick={() => {
                  setDetailsOpen(false);
                  act("request");
                }}
              >
                Send collaboration request <Icon name="arrow" size={15} />
              </button>
              <button className="inline-back-to-deck" onClick={() => setDetailsOpen(false)}>
                Back to nearby creators
              </button>
            </div>
          </article>
        )}
        <header className="instant-deck-head">
          <button onClick={onClose}>‹</button>
          <div>
            <small>INSTANT MATCHES</small>
            <strong>Nearby creators</strong>
          </div>
          <button onClick={onBrowseAll}>
            <Icon name="search" size={18} />
          </button>
        </header>

        <nav className="deck-view-switch" aria-label="Creator discovery views">
          <span className="active">For you</span>
          <button onClick={onBrowseAll}>All nearby</button>
          <button onClick={() => (requestProfile ? setRequestPopupOpen(true) : onBrowseAll())}>
            Requests
            {requestsSent > 0 && <span>{requestsSent}</span>}
          </button>
        </nav>

        <section className="deck-radius">
          <div>
            <span>
              <Icon name="pin" size={15} /> SEARCH RADIUS
            </span>
            <strong>{radius} km</strong>
          </div>
          <input
            type="range"
            min="5"
            max="100"
            step="5"
            value={radius}
            onChange={(event) => changeRadius(Number(event.target.value))}
          />
          <footer>
            <span>
              <i /> {profiles.length - Math.min(index, profiles.length)} available nearby
            </span>
            <span>Drag to load more profiles</span>
          </footer>
        </section>

        {toast && (
          <div className="deck-toast">
            <span>
              <Icon name="check" size={12} />
            </span>
            {toast}
          </div>
        )}

        {!completed && current ? (
          <>
            <div className="swipe-deck">
              {profiles[index + 2] && <div className="swipe-card card-back-two" />}
              {profiles[index + 1] && (
                <div className="swipe-card card-back-one">
                  <img src={profiles[index + 1].image} alt="" />
                </div>
              )}
              <article
                className="swipe-card active-swipe-card"
                style={{
                  transform: `translate(${offset.x}px, ${offset.y}px) rotate(${offset.x / 18}deg)`,
                  transition: dragging ? "none" : "transform 220ms ease",
                }}
                onPointerDown={(event) => {
                  setDragging(true);
                  setStart({ x: event.clientX, y: event.clientY });
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  if (!dragging) return;
                  setOffset({ x: event.clientX - start.x, y: event.clientY - start.y });
                }}
                onPointerUp={() => {
                  setDragging(false);
                  if (offset.x > 75) act("request");
                  else if (offset.x < -75) act("skip");
                  else if (offset.y < -70) act("details");
                  else setOffset({ x: 0, y: 0 });
                }}
              >
                <img src={current.image} alt={current.name} draggable={false} />
                <div className="swipe-card-shade" />
                <div className="swipe-card-top">
                  <span className="creator-distance">
                    <Icon name="pin" size={12} /> {current.distance} km away
                  </span>
                  <span className="creator-online">
                    <i /> Available now
                  </span>
                </div>
                <div className={`swipe-stamp request ${offset.x > 30 ? "visible" : ""}`}>
                  SEND REQUEST
                </div>
                <div className={`swipe-stamp skip ${offset.x < -30 ? "visible" : ""}`}>SKIP</div>
                <div className={`swipe-stamp details ${offset.y < -30 ? "visible" : ""}`}>
                  VIEW DETAILS
                </div>
                <div className="swipe-profile-copy">
                  <span className="swipe-match">
                    <Icon name="sparkles" size={11} /> {current.match}% brand match
                  </span>
                  <h2>
                    {current.name}
                    <b>
                      <Icon name="check" size={9} />
                    </b>
                  </h2>
                  <p>
                    <Icon name="pin" size={10} /> {current.city} · {current.handle}
                  </p>
                  <div className="swipe-creator-tags">
                    {current.niche.split(" · ").map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                    <span>Available today</span>
                  </div>
                  <div className="swipe-stats">
                    <div>
                      <strong>{current.followers}</strong>
                      <span>Followers</span>
                    </div>
                    <div>
                      <strong>{current.views}</strong>
                      <span>Avg. views</span>
                    </div>
                    <div>
                      <strong>{current.engagement}</strong>
                      <span>Engagement</span>
                    </div>
                  </div>
                  <footer>
                    <div>
                      <small>STARTING FROM</small>
                      <strong>{current.price}</strong>
                    </div>
                    <div>
                      <small>AVG. RESPONSE</small>
                      <strong>{current.response}</strong>
                    </div>
                  </footer>
                </div>
              </article>
            </div>
          </>
        ) : (
          <div className="deck-complete">
            <div className="deck-complete-visual">
              <span>
                <Icon name="check" size={27} />
              </span>
              <i />
              <i />
            </div>
            <small>YOU’RE ALL CAUGHT UP</small>
            <h2>
              You viewed everyone
              <br />
              within {radius} km.
            </h2>
            <p>
              {requestsSent} collaboration {requestsSent === 1 ? "request was" : "requests were"}{" "}
              sent.
            </p>
            <div className="complete-radius-control">
              <header>
                <span>INCREASE RADIUS</span>
                <strong>{radius} km</strong>
              </header>
              <input
                type="range"
                min="5"
                max="100"
                step="5"
                value={radius}
                onChange={(event) => setRadius(Number(event.target.value))}
              />
              <footer>
                <span>5 km</span>
                <span>100 km</span>
              </footer>
            </div>
            <button
              className="load-more-profiles"
              onClick={() => {
                setRadius(Math.min(100, radius + 25));
                setIndex(0);
              }}
            >
              Load more profiles <Icon name="arrow" size={15} />
            </button>
            <button className="browse-all-creators" onClick={onBrowseAll}>
              Browse all creators
            </button>
          </div>
        )}

        {requestProfile && requestPopupOpen && (
          <div className="request-status-layer">
            <section className={`request-status-popup ${requestStatus}`}>
              <button className="request-popup-close" onClick={() => setRequestPopupOpen(false)}>
                <Icon name="close" size={15} />
              </button>
              <div className="request-popup-person">
                <img src={requestProfile.image} alt={requestProfile.name} />
                <span>
                  <Icon name={requestStatus === "accepted" ? "check" : "clock"} size={18} />
                </span>
              </div>
              <small>{requestStatus === "accepted" ? "REQUEST ACCEPTED" : "REQUEST SENT"}</small>
              <h2>
                {requestStatus === "accepted"
                  ? `${requestProfile.name.split(" ")[0]} accepted your request.`
                  : `Your request is with ${requestProfile.name.split(" ")[0]}.`}
              </h2>
              <p>
                {requestStatus === "accepted"
                  ? "You can now chat, share the brief, and align on campaign details."
                  : "We’ll notify you when they respond. Chat stays private and locked until they accept."}
              </p>
              <div className="request-progress">
                <div className="done">
                  <span>
                    <Icon name="check" size={10} />
                  </span>
                  <small>Sent</small>
                </div>
                <i className={requestStatus === "accepted" ? "done" : ""} />
                <div className={requestStatus === "accepted" ? "done" : "waiting"}>
                  <span>
                    <Icon name={requestStatus === "accepted" ? "check" : "clock"} size={10} />
                  </span>
                  <small>{requestStatus === "accepted" ? "Accepted" : "Waiting"}</small>
                </div>
                <i className={requestStatus === "accepted" ? "done" : ""} />
                <div className={requestStatus === "accepted" ? "done" : "locked"}>
                  <span>
                    <Icon name="message" size={10} />
                  </span>
                  <small>Chat</small>
                </div>
              </div>
              <button
                className="request-chat-button"
                disabled={requestStatus !== "accepted"}
                onClick={onOpenChat}
              >
                <Icon name={requestStatus === "accepted" ? "message" : "shield"} size={15} />
                {requestStatus === "accepted" ? "Start chatting" : "Chat unlocks after acceptance"}
              </button>
              <button className="request-keep-swiping" onClick={() => setRequestPopupOpen(false)}>
                Keep swiping
              </button>
              {requestStatus === "pending" && (
                <small className="request-demo-note">
                  Creator response preview updates shortly
                </small>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function CreatorSearchPreferences({
  mode,
  scheduledDay,
  onClose,
  onSearch,
}: {
  mode: "instant" | "schedule";
  scheduledDay: string;
  onClose: () => void;
  onSearch: () => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const [purpose, setPurpose] = useState("Brand awareness");
  const [categories, setCategories] = useState(["Fashion"]);
  const [platforms, setPlatforms] = useState(["Instagram"]);
  const [creatorTypes, setCreatorTypes] = useState(["Micro"]);
  const [deliverables, setDeliverables] = useState(["Reel"]);
  const [radius, setRadius] = useState(25);
  const [budget, setBudget] = useState(50000);
  const [count, setCount] = useState(5);
  const [collaboration, setCollaboration] = useState("Paid");
  const toggle = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
  ) =>
    setter((items) =>
      items.includes(value) ? items.filter((item) => item !== value) : [...items, value],
    );

  return (
    <div className="preference-layer" role="dialog" aria-modal="true">
      <div className="preference-sheet">
        <div className="preference-handle" />
        <header>
          <div>
            <span>OPTIONAL PREFERENCES</span>
            <h2>Find the right creators, faster.</h2>
            <p>
              {mode === "instant"
                ? "Available now · smart defaults are already applied"
                : `Scheduled for ${scheduledDay} · refine only what matters`}
            </p>
          </div>
          <button onClick={onClose}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <div className="preference-tabs">
          <button className={!advanced ? "active" : ""} onClick={() => setAdvanced(false)}>
            Quick <small>6 essentials</small>
          </button>
          <button className={advanced ? "active" : ""} onClick={() => setAdvanced(true)}>
            Advanced <small>More control</small>
          </button>
        </div>

        {!advanced ? (
          <div className="quick-preferences">
            <label className="preference-field">
              <span>
                CAMPAIGN PURPOSE <b>Optional</b>
              </span>
              <select value={purpose} onChange={(event) => setPurpose(event.target.value)}>
                <option>Brand awareness</option>
                <option>Product launch</option>
                <option>Drive sales</option>
                <option>Generate leads</option>
                <option>Create UGC</option>
                <option>Store visits</option>
              </select>
            </label>

            <div className="preference-field">
              <span>
                INFLUENCER CATEGORY <b>Select multiple</b>
              </span>
              <div className="compact-chips">
                {["Fashion", "Beauty", "Lifestyle", "Food", "Tech", "Fitness"].map((item) => (
                  <button
                    className={categories.includes(item) ? "active" : ""}
                    onClick={() => toggle(item, categories, setCategories)}
                    key={item}
                  >
                    {item}
                    {categories.includes(item) && <Icon name="check" size={10} />}
                  </button>
                ))}
              </div>
            </div>

            <div className="preference-location-row">
              <label>
                <span>LOCATION</span>
                <div>
                  <Icon name="pin" size={15} />
                  <strong>Mumbai</strong>
                  <Icon name="chevron" size={12} />
                </div>
              </label>
              <label>
                <span>SEARCH RADIUS</span>
                <div>
                  <Icon name="trending" size={15} />
                  <strong>{radius} km</strong>
                </div>
              </label>
            </div>
            <div className="preference-slider radius-slider">
              <input
                type="range"
                min="5"
                max="100"
                step="5"
                value={radius}
                onChange={(event) => setRadius(Number(event.target.value))}
              />
              <div>
                <span>5 km</span>
                <span>100 km</span>
              </div>
            </div>

            <div className="preference-budget">
              <div>
                <span>
                  TOTAL BUDGET <b>Optional</b>
                </span>
                <strong>₹{budget.toLocaleString("en-IN")}</strong>
              </div>
              <input
                type="range"
                min="10000"
                max="500000"
                step="10000"
                value={budget}
                onChange={(event) => setBudget(Number(event.target.value))}
              />
              <footer>
                <span>₹10K</span>
                <span>₹5L+</span>
              </footer>
            </div>

            <div className="creator-count-row">
              <div>
                <span>NUMBER OF INFLUENCERS</span>
                <small>How many creators do you need?</small>
              </div>
              <div className="count-stepper">
                <button onClick={() => setCount(Math.max(1, count - 1))}>−</button>
                <strong>{count}</strong>
                <button onClick={() => setCount(Math.min(50, count + 1))}>+</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="advanced-preferences">
            <div className="preference-field">
              <span>
                PLATFORMS <b>Select multiple</b>
              </span>
              <div className="platform-preference-grid">
                {[
                  ["Instagram", "instagram"],
                  ["YouTube", "youtube"],
                  ["Facebook", "facebook"],
                ].map(([item, icon]) => (
                  <button
                    className={platforms.includes(item) ? "active" : ""}
                    onClick={() => toggle(item, platforms, setPlatforms)}
                    key={item}
                  >
                    <Icon name={icon as IconName} size={17} />
                    {item}
                    {platforms.includes(item) && <Icon name="check" size={10} />}
                  </button>
                ))}
              </div>
            </div>

            <div className="preference-field">
              <span>
                CREATOR TYPE <b>Select multiple</b>
              </span>
              <div className="tier-grid">
                {[
                  ["Nano", "1K–10K"],
                  ["Micro", "10K–100K"],
                  ["Mid-tier", "100K–500K"],
                  ["Macro", "500K+"],
                ].map(([item, range]) => (
                  <button
                    className={creatorTypes.includes(item) ? "active" : ""}
                    onClick={() => toggle(item, creatorTypes, setCreatorTypes)}
                    key={item}
                  >
                    <strong>{item}</strong>
                    <small>{range}</small>
                  </button>
                ))}
              </div>
            </div>

            <label className="preference-field">
              <span>COLLABORATION TYPE</span>
              <select
                value={collaboration}
                onChange={(event) => setCollaboration(event.target.value)}
              >
                <option>Paid</option>
                <option>Barter</option>
                <option>Product exchange</option>
                <option>Affiliate commission</option>
              </select>
            </label>

            <div className="preference-field">
              <span>
                DELIVERABLES <b>Select multiple</b>
              </span>
              <div className="compact-chips">
                {["Reel", "Story", "Post", "YouTube video", "Shorts", "UGC"].map((item) => (
                  <button
                    className={deliverables.includes(item) ? "active" : ""}
                    onClick={() => toggle(item, deliverables, setDeliverables)}
                    key={item}
                  >
                    {item}
                    {deliverables.includes(item) && <Icon name="check" size={10} />}
                  </button>
                ))}
              </div>
            </div>

            <label className="preference-field">
              <span>
                ADDITIONAL REQUIREMENTS <b>Optional</b>
              </span>
              <textarea placeholder="Example: Telugu-speaking creators comfortable with store visits…" />
            </label>
          </div>
        )}

        <div className="preference-summary">
          <Icon name="sparkles" size={15} />
          <p>
            <strong>
              {categories.length || 1} niches · {radius} km · ₹{Math.round(budget / 1000)}K ·{" "}
              {count} creators
            </strong>
            <small>You can adjust filters again on the results page.</small>
          </p>
        </div>

        <footer className="preference-actions">
          <button className="smart-defaults" onClick={onSearch}>
            Use smart defaults
          </button>
          <button className="apply-preferences" onClick={onSearch}>
            Find matching creators <Icon name="arrow" size={15} />
          </button>
        </footer>
      </div>
    </div>
  );
}

function CreatorMatchLoader({
  stage,
  mode,
  scheduledDay,
  onClose,
  onResults,
}: {
  stage: number;
  mode: "instant" | "schedule";
  scheduledDay: string;
  onClose: () => void;
  onResults: () => void;
}) {
  const searchRadii = [100, 200, 300, 500, 750, 1000];
  const [radiusIndex, setRadiusIndex] = useState(0);
  const isSearching = stage < 4;
  const steps = [
    ["Understanding your request", "Reading your brand, audience, location and budget"],
    ["Curating creator profiles", "Scanning verified profiles across your preferred niches"],
    [
      mode === "instant" ? "Checking live availability" : `Checking ${scheduledDay} availability`,
      mode === "instant"
        ? "Confirming creators who can respond right now"
        : "Comparing creator calendars and campaign capacity",
    ],
    ["Ranking your best matches", "Balancing audience fit, engagement, pricing and reliability"],
    ["Your matches are ready", "24 creators fit this request"],
  ];
  const progress = ((stage + 1) / steps.length) * 100;

  useEffect(() => {
    if (!isSearching) return;
    setRadiusIndex(0);
    const radiusTimer = window.setInterval(
      () => setRadiusIndex((current) => (current + 1) % searchRadii.length),
      620,
    );
    return () => window.clearInterval(radiusTimer);
  }, [isSearching, searchRadii.length]);

  return (
    <div className="match-loader-layer" role="dialog" aria-modal="true" aria-live="polite">
      <div className={`match-loader-card stage-${stage}`}>
        <header>
          <div>
            <span>ORBITLY MATCHING</span>
            <strong>{mode === "instant" ? "Available now" : `Scheduled · ${scheduledDay}`}</strong>
          </div>
          <button onClick={onClose}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <div className="match-progress">
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="match-step-count">STEP {Math.min(stage + 1, 5)} OF 5</div>

        {stage < 4 ? (
          <>
            <div className="matching-visual matching-map">
              <svg className="matching-map-art" viewBox="0 0 360 250" aria-hidden="true">
                <path className="match-map-block block-a" d="M-12 14 96-8l41 73-56 58-93-31Z" />
                <path className="match-map-block block-b" d="m139-18 106 8 30 65-57 63-91-44Z" />
                <path className="match-map-block block-c" d="m277-12 97 12v103l-76 29-53-67Z" />
                <path className="match-map-block block-d" d="m-20 126 96-25 63 50-19 110H-20Z" />
                <path className="match-map-block block-e" d="m147 112 82-21 66 62-20 108-135 4Z" />
                <path className="match-map-block block-f" d="m301 123 75-33v176h-88l-18-91Z" />
                <path
                  className="match-map-road main"
                  d="M-18 221C64 177 92 202 159 158S276 150 378 67"
                />
                <path className="match-map-road" d="M32-15c27 62 67 91 128 111s109 76 132 170" />
                <path className="match-map-road" d="M-10 76c88 30 129 20 190-12S288 31 372 49" />
                <path
                  className="match-map-road minor"
                  d="M76 251c15-76 44-112 95-144S253 38 263-11"
                />
                <path
                  className="match-map-route"
                  d="M38 219c50-26 76-13 111-49 29-30 52-24 77-42 27-20 43-44 88-69"
                />
                <circle className="match-map-route-head" r="3.5">
                  <animateMotion
                    dur="3.8s"
                    repeatCount="indefinite"
                    path="M38 219c50-26 76-13 111-49 29-30 52-24 77-42 27-20 43-44 88-69"
                  />
                </circle>
              </svg>

              <div className="matching-radius-label" key={searchRadii[radiusIndex]}>
                <span>AREA SCANNED</span>
                <strong>
                  {searchRadii[radiusIndex] < 1000 ? `${searchRadii[radiusIndex]} m` : "1 km"}
                </strong>
              </div>

              <div className="matching-search-radius" key={`radius-${searchRadii[radiusIndex]}`}>
                <i />
                <i />
                <i />
              </div>
              <div className="matching-map-sweep" />

              <div className="matching-core matching-you">
                <Icon name="pin" size={19} />
                <i />
                <small>You</small>
              </div>
              {creators.slice(0, 4).map((creator, index) => (
                <div className={`matching-face map-person mp-${index + 1}`} key={creator.id}>
                  <img src={creator.image} alt={creator.name} />
                  <span>
                    <i />
                    <b>{creator.name.split(" ")[0]}</b>
                    <small>
                      {index === 0 ? "120m" : index === 1 ? "240m" : index === 2 ? "410m" : "680m"}
                    </small>
                  </span>
                </div>
              ))}
            </div>
            <div className="matching-copy">
              <h2>{steps[stage][0]}</h2>
              <p>{steps[stage][1]}</p>
            </div>
            <div className="matching-checklist">
              {steps.slice(0, 4).map(([label], index) => (
                <div
                  className={index < stage ? "done" : index === stage ? "working" : ""}
                  key={label}
                >
                  <span>
                    {index < stage ? (
                      <Icon name="check" size={11} />
                    ) : index === stage ? (
                      <i />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <strong>{label}</strong>
                  <small>
                    {index < stage ? "Complete" : index === stage ? "In progress" : "Waiting"}
                  </small>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="matches-ready">
            <div className="ready-match-stack">
              {creators.map((creator, index) => (
                <div className={`ready-match-card rmc-${index + 1}`} key={creator.id}>
                  <img src={creator.image} alt={creator.name} />
                  <span>{creator.match}%</span>
                </div>
              ))}
              <div className="ready-match-check">
                <Icon name="check" size={25} />
              </div>
            </div>
            <span className="ready-result-kicker">
              <Icon name="sparkles" size={12} /> MATCHING COMPLETE
            </span>
            <h2>24 creators are ready.</h2>
            <p>
              We ranked them by brand fit, audience quality, availability and budget compatibility.
            </p>
            <div className="ready-result-stats">
              <div>
                <strong>96%</strong>
                <span>Top match</span>
              </div>
              <div>
                <strong>18</strong>
                <span>Verified</span>
              </div>
              <div>
                <strong>15 min</strong>
                <span>Avg. reply</span>
              </div>
            </div>
            <button className="view-match-results" onClick={onResults}>
              View matched creators <Icon name="arrow" size={16} />
            </button>
            <button className="refine-results" onClick={onClose}>
              Refine search
            </button>
          </div>
        )}
        {stage < 4 && (
          <small className="matching-disclaimer">
            AI recommendations are estimates. You approve every invitation.
          </small>
        )}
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

function ExploreScreen({
  creators: list,
  query,
  setQuery,
  liked,
  onLike,
  onCreator,
  onFilter,
  onOpen,
}: {
  creators: typeof creators;
  query: string;
  setQuery: (s: string) => void;
  liked: number[];
  onLike: (id: number) => void;
  onCreator: (c: (typeof creators)[0]) => void;
  onFilter: () => void;
  onOpen: (flow: AppFlow) => void;
}) {
  const [activePill, setActivePill] = useState("For you");
  const [sort, setSort] = useState("Best match");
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
          className="round-button"
          onClick={() => onOpen({ name: "saved-creators", role: "brand" })}
          aria-label="Saved creators"
        >
          <Icon name="bookmark" size={19} />
        </button>
      </header>
      <div className="mobile-search">
        <Icon name="search" size={19} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search creators or niches"
        />
        <button onClick={onFilter}>
          <Icon name="filter" size={18} />
          <i>3</i>
        </button>
      </div>
      <div className="pills">
        {["For you", "Fashion", "UGC", "Nearby", "Available now"].map((item) => (
          <button
            className={activePill === item ? "active" : ""}
            onClick={() => setActivePill(item)}
            key={item}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="result-line">
        <span>{list.length ? "1,248 creators" : "No creators"}</span>
        <button
          onClick={() =>
            setSort((current) =>
              current === "Best match"
                ? "Engagement"
                : current === "Engagement"
                  ? "Price low–high"
                  : "Best match",
            )
          }
        >
          {sort} <Icon name="chevron" size={12} />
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
              <small>
                <i />
                Available now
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
                {c.city} · {c.niche}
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
          <p>Try another name, niche, or city.</p>
          <button onClick={() => setQuery("")}>Clear search</button>
        </div>
      )}
    </div>
  );
}

function CampaignScreen({
  onOpen,
  campaignPublished,
  paymentComplete,
}: {
  onOpen: (flow: AppFlow) => void;
  campaignPublished: boolean;
  paymentComplete: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"Active" | "Applications" | "Completed">("Active");
  return (
    <div className="screen simple-screen">
      <StatusBar />
      <header className="simple-head">
        <div>
          <small>YOUR WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button
          className="round-button dark"
          onClick={() => onOpen({ name: "campaign-create", role: "brand" })}
          aria-label="Create campaign"
        >
          <Icon name="plus" />
        </button>
      </header>
      <div className="campaign-tabs">
        {(["Active", "Applications", "Completed"] as const).map((tab) => (
          <button
            className={activeTab === tab ? "active" : ""}
            onClick={() => setActiveTab(tab)}
            key={tab}
          >
            {tab}
            {tab === "Active" && <span>{campaignPublished ? 5 : 4}</span>}
          </button>
        ))}
      </div>
      {activeTab === "Active" && (
        <>
          <div className="active-campaign">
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
              <button
                onClick={() => onOpen({ name: "brand-campaign", role: "brand" })}
                aria-label="Open campaign"
              >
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
          <h3 className="small-title">Needs attention</h3>
          <div className="task-list">
            <button onClick={() => onOpen({ name: "submissions", role: "brand" })}>
              <span className="task-icon">
                <Icon name="camera" />
              </span>
              <p>
                <strong>3 submissions to review</strong>
                <small>Summer Edit 2025</small>
              </p>
              <Icon name="chevron" />
            </button>
            <button onClick={() => onOpen({ name: "applications", role: "brand" })}>
              <span className="task-icon yellow">
                <Icon name="clock" />
              </span>
              <p>
                <strong>2 responses expiring soon</strong>
                <small>Monsoon Stories</small>
              </p>
              <Icon name="chevron" />
            </button>
          </div>
          {campaignPublished && (
            <button
              className="flow-inline-card campaign-added-card"
              onClick={() =>
                onOpen({ name: "brand-campaign", role: "brand", title: "New campaign" })
              }
            >
              <span className="flow-brand-mark">TL</span>
              <p>
                <small>JUST PUBLISHED</small>
                <strong>New creator campaign</strong>
                <span>Recruiting creators now</span>
              </p>
              <Icon name="chevron" size={14} />
            </button>
          )}
          {paymentComplete && (
            <p className="campaign-paid-note">
              <Icon name="check" size={12} /> Latest creator payment completed
            </p>
          )}
        </>
      )}
      {activeTab === "Applications" && (
        <div className="flow-inline-list">
          {creators.slice(0, 3).map((creator) => (
            <button
              className="flow-inline-card"
              onClick={() => onOpen({ name: "applications", role: "brand", context: creator.name })}
              key={creator.id}
            >
              <img src={creator.image} alt={creator.name} />
              <p>
                <small>{creator.match}% MATCH</small>
                <strong>{creator.name}</strong>
                <span>
                  {creator.niche} · {creator.price}
                </span>
              </p>
              <Icon name="chevron" size={14} />
            </button>
          ))}
        </div>
      )}
      {activeTab === "Completed" && (
        <div className="flow-inline-list">
          {["Festive Stories", "Winter Essentials"].map((title, index) => (
            <button
              className="flow-inline-card"
              onClick={() => onOpen({ name: "brand-analytics", role: "brand", title })}
              key={title}
            >
              <span className="flow-brand-mark">{index ? "WE" : "FS"}</span>
              <p>
                <small>COMPLETED</small>
                <strong>{title}</strong>
                <span>{index ? "2.4M reach" : "3.8M reach"} · View report</span>
              </p>
              <Icon name="chevron" size={14} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function InboxScreen({
  initialCreatorId,
  onCloseChat,
  onOpen,
}: {
  initialCreatorId: number | null;
  onCloseChat: () => void;
  onOpen: (flow: AppFlow) => void;
}) {
  const [activeCreator, setActiveCreator] = useState<(typeof creators)[0] | null>(
    creators.find((creator) => creator.id === initialCreatorId) ?? null,
  );
  const [message, setMessage] = useState("");
  const [sentMessages, setSentMessages] = useState<string[]>([]);
  const [contextOpen, setContextOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [conversationFilter, setConversationFilter] = useState("All");

  useEffect(() => {
    if (initialCreatorId) {
      setActiveCreator(creators.find((creator) => creator.id === initialCreatorId) ?? creators[0]);
    }
  }, [initialCreatorId]);

  const closeChat = () => {
    setActiveCreator(null);
    onCloseChat();
  };

  const sendMessage = () => {
    const cleanMessage = message.trim();
    if (!cleanMessage) return;
    setSentMessages((items) => [...items, cleanMessage]);
    setMessage("");
  };

  return (
    <div className="screen simple-screen">
      <StatusBar />
      <header className="simple-head">
        <div>
          <small>CONVERSATIONS</small>
          <h1>Inbox</h1>
        </div>
        <button
          className="round-button"
          onClick={() => setSearchOpen((open) => !open)}
          aria-label="Search conversations"
        >
          <Icon name="search" />
        </button>
      </header>
      {searchOpen && (
        <div className="mobile-search inbox-search-field">
          <Icon name="search" size={17} />
          <input autoFocus placeholder="Search conversations" />
        </div>
      )}
      <div className="pills inbox-pills">
        {["All", "Unread 3", "Campaigns"].map((filter) => (
          <button
            className={conversationFilter === filter ? "active" : ""}
            onClick={() => setConversationFilter(filter)}
            key={filter}
          >
            {filter}
          </button>
        ))}
      </div>
      <div className="messages">
        {creators.slice(0, 3).map((c, i) => (
          <button className="message-row" key={c.id} onClick={() => setActiveCreator(c)}>
            <div className="message-avatar">
              <img src={c.image} alt="" />
              {i < 2 && <i />}
            </div>
            <div>
              <strong>{c.name}</strong>
              <p>
                {i === 0
                  ? "I’ve uploaded the revised cut for review."
                  : i === 1
                    ? "Thanks! The 28th works perfectly."
                    : "Your payment has been processed."}
              </p>
              <small>{i === 0 ? "Summer Edit 2025" : "Monsoon Stories"}</small>
            </div>
            <span>{i === 0 ? "2m" : i === 1 ? "1h" : "Yesterday"}</span>
            {i === 0 && <b>2</b>}
          </button>
        ))}
      </div>
      {activeCreator && (
        <section className="brand-chat-screen">
          <StatusBar />
          <header className="brand-chat-head">
            <button onClick={closeChat}>‹</button>
            <div className="brand-chat-person">
              <img src={activeCreator.image} alt={activeCreator.name} />
              <i />
            </div>
            <div>
              <strong>
                {activeCreator.name}
                <span>
                  <Icon name="check" size={8} />
                </span>
              </strong>
              <small>Active now · Collaboration accepted</small>
            </div>
            <button
              onClick={() =>
                onOpen({ name: "profile-section", role: "brand", title: "Search conversation" })
              }
              aria-label="Search conversation"
            >
              <Icon name="search" size={16} />
            </button>
            <button
              onClick={() =>
                onOpen({ name: "profile-section", role: "brand", title: "Safety & reporting" })
              }
              aria-label="Safety and reporting"
            >
              <Icon name="shield" size={16} />
            </button>
          </header>

          <div className="brand-chat-body">
            {contextOpen && (
              <aside className="chat-campaign-context">
                <span className="chat-context-mark">TL</span>
                <div>
                  <small>ACTIVE COLLABORATION</small>
                  <strong>Summer Edit 2025</strong>
                  <p>1 Reel + 2 Stories · {activeCreator.price}</p>
                </div>
                <button onClick={() => setContextOpen(false)}>
                  <Icon name="close" size={13} />
                </button>
              </aside>
            )}

            <div className="chat-date-divider">
              <span>Today</span>
            </div>
            <div className="chat-safety-note">
              <Icon name="shield" size={13} />
              <p>
                This chat opened after the collaboration was accepted. Keep payments and project
                details on-platform.
              </p>
            </div>

            <div className="chat-message incoming">
              <img src={activeCreator.image} alt="" />
              <div>
                <p>Hi! Thanks for reaching out. I’d love to work on the Summer Edit campaign.</p>
                <small>10:24 AM</small>
              </div>
            </div>
            <div className="chat-message outgoing">
              <div>
                <p>
                  Great to have you, {activeCreator.name.split(" ")[0]}. I’m sharing the creative
                  direction and first review date here.
                </p>
                <small>
                  10:26 AM <Icon name="check" size={9} />
                </small>
              </div>
            </div>

            <div className="chat-brief-card">
              <div className="chat-brief-preview">
                <span>THE LOOM</span>
                <strong>
                  SUMMER
                  <br />
                  EDIT
                </strong>
              </div>
              <div>
                <small>CAMPAIGN BRIEF · PDF</small>
                <strong>Summer Edit — Creator Brief</strong>
                <p>4.8 MB · Shared by you</p>
              </div>
              <button
                onClick={() => onOpen({ name: "brief-preview", role: "brand" })}
                aria-label="Open campaign brief"
              >
                <Icon name="arrow" size={14} />
              </button>
            </div>

            <div className="chat-message incoming">
              <img src={activeCreator.image} alt="" />
              <div>
                <p>
                  I’ve reviewed the brief. The natural-light direction fits my content perfectly.
                </p>
                <small>10:31 AM</small>
              </div>
            </div>

            <div className="chat-quick-actions">
              <button onClick={() => setMessage("Can you share your first concept by Friday?")}>
                Set a deadline
              </button>
              <button onClick={() => setMessage("Would you like us to ship the products?")}>
                Discuss products
              </button>
            </div>

            {sentMessages.map((sentMessage, index) => (
              <div className="chat-message outgoing" key={`${sentMessage}-${index}`}>
                <div>
                  <p>{sentMessage}</p>
                  <small>
                    Now <Icon name="check" size={9} />
                  </small>
                </div>
              </div>
            ))}
            <div className="chat-typing">
              <img src={activeCreator.image} alt="" />
              <span>
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>

          <footer className="brand-chat-composer">
            <button
              aria-label="Add attachment"
              onClick={() =>
                onOpen({ name: "profile-section", role: "brand", title: "Add attachment" })
              }
            >
              <Icon name="plus" size={18} />
            </button>
            <div>
              <input
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") sendMessage();
                }}
                placeholder={`Message ${activeCreator.name.split(" ")[0]}…`}
              />
              <button
                aria-label="Add media"
                onClick={() =>
                  onOpen({ name: "profile-section", role: "brand", title: "Add media" })
                }
              >
                <Icon name="camera" size={16} />
              </button>
            </div>
            <button
              className={message.trim() ? "ready" : ""}
              aria-label="Send message"
              onClick={sendMessage}
            >
              <Icon name="arrow" size={16} />
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}

function ProfileScreen({ onOpen }: { onOpen: (flow: AppFlow) => void }) {
  return (
    <div className="screen profile-screen">
      <StatusBar />
      <header className="profile-top">
        <span className="profile-role-kicker">BRAND PROFILE</span>
        <button
          className="round-button"
          onClick={() => onOpen({ name: "notifications", role: "brand" })}
          aria-label="Open notifications"
        >
          <Icon name="bell" />
        </button>
        <div className="profile-photo">
          <span>NK</span>
        </div>
        <h1>Neha Kapoor</h1>
        <p>The Loom · Brand account</p>
        <span className="verified-account">
          <Icon name="shield" size={14} /> Business verified
        </span>
        <div className="brand-profile-actions">
          <button
            onClick={() =>
              onOpen({ name: "profile-section", role: "brand", title: "Business profile" })
            }
          >
            <Icon name="user" size={14} /> Edit profile
          </button>
          <button onClick={() => onOpen({ name: "invite", role: "brand" })}>
            <Icon name="user" size={14} /> Invite team
          </button>
        </div>
      </header>
      <div className="profile-numbers">
        <div>
          <strong>12</strong>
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
      <div className="profile-settings-groups brand-settings-groups">
        {[
          {
            title: "Workspace",
            items: [
              ["Business profile", "user"],
              ["Payments & billing", "wallet"],
              ["Team management", "user"],
              ["Subscription", "sparkles"],
            ],
          },
          {
            title: "Preferences",
            items: [
              ["Security & password", "shield"],
              ["Notifications", "bell"],
              ["Language & region", "pin"],
              ["Connected integrations", "link"],
              ["Appearance", "sparkles"],
            ],
          },
          {
            title: "Support",
            items: [
              ["Help & support", "message"],
              ["About Orbitly", "user"],
            ],
          },
        ].map((group) => (
          <section className="profile-settings-group" key={group.title}>
            <h2>{group.title}</h2>
            <div className="profile-menu">
              {group.items.map(([label, icon]) => (
                <button
                  key={label}
                  onClick={() => onOpen({ name: "profile-section", role: "brand", title: label })}
                >
                  <span>
                    <Icon name={icon as IconName} />
                  </span>
                  <strong>{label}</strong>
                  {label === "Subscription" && <b>GROWTH</b>}
                  <Icon name="chevron" size={16} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function BottomNav({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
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
            {label === "Inbox" && <i>3</i>}
            <b className="nav-reflection" />
          </span>
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}

function PrototypeFlowScreen({
  flow,
  onClose,
  balance,
  applicationSubmitted,
  campaignPublished,
  paymentComplete,
  notificationsRead,
  onMarkNotificationsRead,
  onApply,
  onPublishCampaign,
  onCompletePayment,
  onWithdraw,
}: {
  flow: AppFlow;
  onClose: () => void;
  balance: number;
  applicationSubmitted: boolean;
  campaignPublished: boolean;
  paymentComplete: boolean;
  notificationsRead: boolean;
  onMarkNotificationsRead: () => void;
  onApply: () => void;
  onPublishCampaign: () => void;
  onCompletePayment: () => void;
  onWithdraw: (amount: number) => void;
}) {
  const [step, setStep] = useState(0);
  const [complete, setComplete] = useState(false);
  const [amount, setAmount] = useState("20000");
  const [campaignName, setCampaignName] = useState("");
  const [note, setNote] = useState("");
  const [aiMessage, setAiMessage] = useState(flow.context ?? "");
  const [aiReply, setAiReply] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const toggleSelected = (item: string) =>
    setSelected((items) =>
      items.includes(item) ? items.filter((current) => current !== item) : [...items, item],
    );

  const titles: Record<FlowName, string> = {
    notifications: "Notifications",
    "saved-creators": "Saved creators",
    "saved-opportunities": "Saved opportunities",
    "campaign-create": "Create campaign",
    "brand-campaign": flow.title ?? "Summer Edit 2025",
    "creator-campaign": flow.title ?? "Summer Edit 2025",
    submissions: "Review submissions",
    applications: "Creator applications",
    payment: "Creator payment",
    "brand-analytics": flow.title ?? "Campaign performance",
    "creator-analytics": "Creator analytics",
    invite: "Invite creators",
    "ai-assistant": "Orbitly AI",
    opportunity: flow.title ?? "Campaign brief",
    withdraw: "Withdraw earnings",
    transactions: "Transactions",
    "brief-preview": "Campaign brief",
    "profile-section": flow.title ?? "Settings",
  };
  const kicker = flow.role === "creator" ? "CREATOR WORKSPACE" : "BRAND WORKSPACE";

  const finish = (callback?: () => void) => {
    callback?.();
    setComplete(true);
  };

  return (
    <div
      className={`prototype-flow-layer ${
        flow.role === "brand" ? "brand-flow-theme" : "creator-flow-theme"
      }`}
      role="dialog"
      aria-modal="true"
    >
      <section className="prototype-flow-screen">
        <StatusBar />
        <header className="flow-header">
          <button onClick={onClose} aria-label="Go back">
            ‹
          </button>
          <div>
            <small>{kicker}</small>
            <strong>{titles[flow.name]}</strong>
          </div>
          <span />
        </header>

        <div className="flow-scroll">
          {flow.name === "notifications" && (
            <>
              <div className="flow-heading split">
                <div>
                  <span>ACTIVITY</span>
                  <h1>Stay in the loop.</h1>
                </div>
                <button onClick={onMarkNotificationsRead}>Mark all read</button>
              </div>
              <div className="flow-segment">
                <button
                  className={selected.includes("Unread only") ? "" : "active"}
                  onClick={() => setSelected([])}
                >
                  All
                </button>
                <button
                  className={selected.includes("Unread only") ? "active" : ""}
                  onClick={() => setSelected(["Unread only"])}
                >
                  Unread
                </button>
              </div>
              <div className="notification-feed">
                {[
                  [
                    "check",
                    flow.role === "creator"
                      ? "The Loom accepted your concept"
                      : "Aarohi accepted your invitation",
                    "Summer Edit 2025 · 12 minutes ago",
                  ],
                  [
                    "camera",
                    flow.role === "creator"
                      ? "Your reel is ready for review"
                      : "Rhea uploaded a revised reel",
                    "Monsoon Stories · 1 hour ago",
                  ],
                  [
                    "wallet",
                    flow.role === "creator" ? "₹18,000 payment received" : "Payment due tomorrow",
                    "Everyday Active · Yesterday",
                  ],
                  ["shield", "Your profile remains verified", "Account trust · 3 days ago"],
                ].map(([icon, title, detail], index) => (
                  <button
                    className={notificationsRead ? "" : index < 2 ? "unread" : ""}
                    onClick={() => setComplete(true)}
                    key={title}
                  >
                    <span>
                      <Icon name={icon as IconName} size={16} />
                    </span>
                    <p>
                      <strong>{title}</strong>
                      <small>{detail}</small>
                    </p>
                    <Icon name="chevron" size={13} />
                  </button>
                ))}
              </div>
              {complete && <div className="flow-toast">Notification opened</div>}
            </>
          )}

          {(flow.name === "saved-creators" || flow.name === "saved-opportunities") && (
            <>
              <div className="flow-heading">
                <span>SAVED FOR LATER</span>
                <h1>{flow.name === "saved-creators" ? "Creators you love." : "Your shortlist."}</h1>
                <p>Everything you saved is ready when you are.</p>
              </div>
              <div className="saved-flow-grid">
                {flow.name === "saved-creators"
                  ? creators.slice(0, 3).map((creator) => (
                      <article key={creator.id}>
                        <img src={creator.image} alt={creator.name} />
                        <span>{creator.match}% FIT</span>
                        <h3>{creator.name}</h3>
                        <p>{creator.niche}</p>
                        <button onClick={() => setComplete(true)}>Invite creator</button>
                      </article>
                    ))
                  : campaigns.map((campaign, index) => (
                      <article className={`saved-opportunity so-${index}`} key={campaign.title}>
                        <div className="saved-brand-mark">{campaign.icon}</div>
                        <span>{96 - index * 3}% MATCH</span>
                        <h3>{campaign.title}</h3>
                        <p>
                          {campaign.brand} · {campaign.pay}
                        </p>
                        <button onClick={() => setStep(index + 1)}>View brief</button>
                      </article>
                    ))}
              </div>
              {complete && <div className="flow-toast">Invitation ready to send</div>}
            </>
          )}

          {flow.name === "campaign-create" && !complete && (
            <>
              <div className="flow-progress">
                <i style={{ width: `${((step + 1) / 5) * 100}%` }} />
              </div>
              <div className="flow-heading">
                <span>STEP {step + 1} OF 5</span>
                <h1>
                  {
                    [
                      "Start with the idea.",
                      "Choose deliverables.",
                      "Define the audience.",
                      "Set the terms.",
                      "Review and publish.",
                    ][step]
                  }
                </h1>
              </div>
              <div className="flow-form-card">
                {step === 0 && (
                  <>
                    <label>
                      Campaign name
                      <input
                        value={campaignName}
                        onChange={(event) => setCampaignName(event.target.value)}
                        placeholder="e.g. Monsoon Essentials"
                      />
                    </label>
                    <label>
                      Objective
                      <select defaultValue="Awareness">
                        <option>Awareness</option>
                        <option>Content creation</option>
                        <option>Conversions</option>
                      </select>
                    </label>
                    <label>
                      Campaign summary
                      <textarea placeholder="Tell creators what you want to achieve…" />
                    </label>
                  </>
                )}
                {step === 1 && (
                  <FlowChoices
                    items={[
                      "Instagram Reel",
                      "Stories",
                      "UGC video",
                      "Static post",
                      "Usage rights",
                    ]}
                    selected={selected}
                    onToggle={toggleSelected}
                  />
                )}
                {step === 2 && (
                  <>
                    <FlowChoices
                      items={[
                        "Fashion",
                        "Beauty",
                        "Lifestyle",
                        "Mumbai",
                        "Pan India",
                        "Hindi",
                        "English",
                      ]}
                      selected={selected}
                      onToggle={toggleSelected}
                    />
                    <label>
                      Creator count
                      <input type="number" defaultValue="8" />
                    </label>
                  </>
                )}
                {step === 3 && (
                  <>
                    <label>
                      Total budget
                      <input defaultValue="₹80,000" />
                    </label>
                    <div className="flow-two-fields">
                      <label>
                        Start date
                        <input type="date" defaultValue="2025-06-24" />
                      </label>
                      <label>
                        End date
                        <input type="date" defaultValue="2025-07-18" />
                      </label>
                    </div>
                    <ToggleRow
                      label="Product shipping required"
                      detail="Collect creator addresses securely"
                    />
                  </>
                )}
                {step === 4 && (
                  <div className="flow-review-card">
                    <span>READY TO PUBLISH</span>
                    <h3>{campaignName || "Monsoon Essentials"}</h3>
                    <p>8 creators · Reels and Stories · ₹80,000</p>
                    <div>
                      <strong>Audience</strong>
                      <small>Fashion & Lifestyle · Pan India · Hindi + English</small>
                    </div>
                    <div>
                      <strong>Timeline</strong>
                      <small>24 Jun – 18 Jul</small>
                    </div>
                  </div>
                )}
              </div>
              <footer className="flow-sticky-actions">
                {step > 0 && (
                  <button onClick={() => setStep((current) => current - 1)}>Back</button>
                )}
                <button
                  className="primary"
                  disabled={step === 0 && !campaignName.trim()}
                  onClick={() =>
                    step === 4 ? finish(onPublishCampaign) : setStep((current) => current + 1)
                  }
                >
                  {step === 4 ? "Publish campaign" : "Continue"} <Icon name="arrow" size={14} />
                </button>
              </footer>
            </>
          )}

          {flow.name === "opportunity" && !complete && (
            <>
              <div className="opportunity-flow-hero">
                <span className="saved-brand-mark">
                  {flow.context?.slice(0, 2).toUpperCase() || "NB"}
                </span>
                <small>VERIFIED BRAND · {applicationSubmitted ? "APPLIED" : "96% MATCH"}</small>
                <h1>{flow.title ?? "Monsoon Skin Reset"}</h1>
                <p>{flow.context ?? "Nura Beauty"} · Paid collaboration</p>
              </div>
              {step === 0 ? (
                <>
                  <div className="flow-stat-grid">
                    <div>
                      <strong>₹24K</strong>
                      <span>Creator pay</span>
                    </div>
                    <div>
                      <strong>3</strong>
                      <span>Deliverables</span>
                    </div>
                    <div>
                      <strong>18 Jul</strong>
                      <span>Deadline</span>
                    </div>
                  </div>
                  <div className="flow-detail-stack">
                    <section>
                      <span>CAMPAIGN GOAL</span>
                      <h3>Show real routines, not polished ads.</h3>
                      <p>
                        Create warm, natural-light content introducing the new monsoon skincare set.
                      </p>
                    </section>
                    <section>
                      <span>DELIVERABLES</span>
                      <ul>
                        <li>1 Instagram Reel · 30–45 sec</li>
                        <li>2 story frames with link</li>
                        <li>3 months organic usage rights</li>
                      </ul>
                    </section>
                    <section>
                      <span>CREATOR FIT</span>
                      <p>Beauty or wellness creators in India with an engaged 18–34 audience.</p>
                    </section>
                  </div>
                  <footer className="flow-sticky-actions">
                    <button onClick={() => setComplete(true)}>Save</button>
                    <button
                      className="primary"
                      onClick={() => (applicationSubmitted ? setComplete(true) : setStep(1))}
                    >
                      {applicationSubmitted ? "Application submitted" : "Apply now"}
                    </button>
                  </footer>
                </>
              ) : (
                <>
                  <div className="flow-heading compact">
                    <span>YOUR APPLICATION</span>
                    <h1>Make your pitch personal.</h1>
                  </div>
                  <div className="flow-form-card">
                    <label>
                      Your concept
                      <textarea
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="Describe your creative approach…"
                      />
                    </label>
                    <label>
                      Proposed quote
                      <input defaultValue="₹24,000" />
                    </label>
                    <label>
                      Availability
                      <select>
                        <option>Available this week</option>
                        <option>Available next week</option>
                      </select>
                    </label>
                    <ToggleRow label="I agree to the usage terms" detail="3 months organic usage" />
                  </div>
                  <footer className="flow-sticky-actions">
                    <button onClick={() => setStep(0)}>Back</button>
                    <button
                      className="primary"
                      disabled={!note.trim()}
                      onClick={() => finish(onApply)}
                    >
                      Submit application
                    </button>
                  </footer>
                </>
              )}
            </>
          )}

          {flow.name === "withdraw" && !complete && (
            <>
              <div className="withdraw-hero">
                <span>AVAILABLE BALANCE</span>
                <strong>₹{balance.toLocaleString("en-IN")}</strong>
                <p>Usually arrives within 1–2 business days.</p>
              </div>
              <div className="flow-progress">
                <i style={{ width: `${((step + 1) / 3) * 100}%` }} />
              </div>
              <div className="flow-form-card">
                {step === 0 && (
                  <>
                    <label>
                      Amount
                      <div className="currency-input">
                        <span>₹</span>
                        <input
                          value={amount}
                          onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))}
                          inputMode="numeric"
                        />
                      </div>
                      {Number(amount) > balance && (
                        <small className="form-error">
                          Amount exceeds your available balance by ₹
                          {(Number(amount) - balance).toLocaleString("en-IN")}.
                        </small>
                      )}
                      {!Number(amount) && (
                        <small className="form-error">Enter an amount greater than ₹0.</small>
                      )}
                    </label>
                    <FlowChoices
                      items={["₹10,000", "₹20,000", "Withdraw all"]}
                      selected={selected}
                      onToggle={(item) => {
                        setSelected([item]);
                        setAmount(
                          item === "Withdraw all" ? String(balance) : item.replace(/\D/g, ""),
                        );
                      }}
                    />
                  </>
                )}
                {step === 1 && (
                  <div className="payout-method">
                    <span>
                      <Icon name="wallet" size={18} />
                    </span>
                    <p>
                      <strong>HDFC Bank ···· 4821</strong>
                      <small>Primary payout account</small>
                    </p>
                    <Icon name="check" size={16} />
                  </div>
                )}
                {step === 2 && (
                  <div className="flow-review-card">
                    <span>WITHDRAWAL SUMMARY</span>
                    <h3>₹{Number(amount || 0).toLocaleString("en-IN")}</h3>
                    <p>To HDFC Bank ···· 4821</p>
                    <div>
                      <strong>Processing fee</strong>
                      <small>₹0</small>
                    </div>
                    <div>
                      <strong>Expected</strong>
                      <small>Within 2 business days</small>
                    </div>
                  </div>
                )}
              </div>
              <footer className="flow-sticky-actions">
                {step > 0 && (
                  <button onClick={() => setStep((current) => current - 1)}>Back</button>
                )}
                <button
                  className="primary"
                  disabled={!Number(amount) || Number(amount) > balance}
                  onClick={() =>
                    step === 2
                      ? finish(() => onWithdraw(Number(amount)))
                      : setStep((current) => current + 1)
                  }
                >
                  {step === 2 ? "Confirm withdrawal" : "Continue"}
                </button>
              </footer>
            </>
          )}

          {(flow.name === "brand-campaign" || flow.name === "creator-campaign") && (
            <CampaignWorkspaceFlow
              creatorMode={flow.name === "creator-campaign"}
              onAction={() => setComplete(true)}
              actionComplete={complete}
            />
          )}

          {flow.name === "submissions" && (
            <>
              <div className="flow-heading">
                <span>3 NEED REVIEW</span>
                <h1>Content ready for you.</h1>
                <p>Review against the brief and keep feedback specific.</p>
              </div>
              <div className="submission-preview">
                <img src={creators[1].image} alt="Rhea Kapoor submission" />
                <span>
                  <Icon name="camera" size={16} /> FINAL REEL · 00:32
                </span>
              </div>
              <div className="submission-owner">
                <img src={creators[1].image} alt="" />
                <p>
                  <strong>Rhea Kapoor</strong>
                  <small>Summer Edit 2025 · Final reel</small>
                </p>
                <b>V2</b>
              </div>
              <div className="review-checklist">
                {[
                  "Brand visible in first 5 seconds",
                  "Natural-light direction",
                  "Required CTA included",
                ].map((item) => (
                  <button
                    className={selected.includes(item) ? "active" : ""}
                    onClick={() => toggleSelected(item)}
                    key={item}
                  >
                    <i>{selected.includes(item) && <Icon name="check" size={10} />}</i>
                    {item}
                  </button>
                ))}
              </div>
              <textarea className="flow-note" placeholder="Add clear feedback for the creator…" />
              <footer className="flow-sticky-actions">
                <button onClick={() => setComplete(true)}>Request changes</button>
                <button
                  className="primary"
                  onClick={() => {
                    setApproved(true);
                    setComplete(true);
                  }}
                >
                  Approve content
                </button>
              </footer>
              {complete && (
                <div className="flow-toast">
                  {approved ? "Content approved" : "Changes requested"}
                </div>
              )}
            </>
          )}

          {flow.name === "applications" && (
            <>
              <div className="flow-heading">
                <span>8 NEW APPLICATIONS</span>
                <h1>Meet your strongest fit.</h1>
              </div>
              <div className="applicant-hero">
                <img src={creators[0].image} alt={creators[0].name} />
                <div>
                  <span>96% BRAND FIT</span>
                  <h2>{flow.context ?? creators[0].name}</h2>
                  <p>Fashion · Beauty · Mumbai</p>
                </div>
              </div>
              <div className="flow-stat-grid">
                <div>
                  <strong>248K</strong>
                  <span>Followers</span>
                </div>
                <div>
                  <strong>5.8%</strong>
                  <span>Engagement</span>
                </div>
                <div>
                  <strong>₹28K</strong>
                  <span>Quote</span>
                </div>
              </div>
              <div className="flow-detail-stack">
                <section>
                  <span>CREATIVE PROPOSAL</span>
                  <h3>“Colour in the everyday.”</h3>
                  <p>
                    A wardrobe-style reel moving from morning neutrals into The Loom’s saturated
                    summer pieces.
                  </p>
                </section>
                <section>
                  <span>AVAILABILITY</span>
                  <p>Ready to begin this week · first concept in 3 days</p>
                </section>
              </div>
              <footer className="flow-sticky-actions">
                <button onClick={() => setComplete(true)}>Decline</button>
                <button className="primary" onClick={() => setComplete(true)}>
                  Accept creator
                </button>
              </footer>
              {complete && <div className="flow-toast">Application status updated</div>}
            </>
          )}

          {flow.name === "payment" && !complete && (
            <>
              <div className="flow-heading">
                <span>MILESTONE PAYMENT</span>
                <h1>Release creator payment.</h1>
                <p>The approved deliverable has unlocked this payment.</p>
              </div>
              <div className="payment-receipt-card">
                <img src={creators[0].image} alt={creators[0].name} />
                <h3>Aarohi Mehta</h3>
                <p>Summer Edit · Final Reel</p>
                <strong>₹28,000</strong>
                <div>
                  <span>Platform fee</span>
                  <b>₹2,240</b>
                </div>
                <div>
                  <span>Total</span>
                  <b>₹30,240</b>
                </div>
              </div>
              <div className="payout-method">
                <span>
                  <Icon name="wallet" size={18} />
                </span>
                <p>
                  <strong>Business card ···· 9024</strong>
                  <small>Visa · The Loom</small>
                </p>
                <Icon name="check" size={16} />
              </div>
              <footer className="flow-sticky-actions">
                <button onClick={onClose}>Cancel</button>
                <button className="primary" onClick={() => finish(onCompletePayment)}>
                  Pay securely
                </button>
              </footer>
            </>
          )}

          {(flow.name === "brand-analytics" || flow.name === "creator-analytics") && (
            <AnalyticsFlow creatorMode={flow.name === "creator-analytics"} />
          )}

          {flow.name === "invite" && (
            <>
              <div className="flow-heading">
                <span>DIRECT INVITE</span>
                <h1>Bring the right voices in.</h1>
                <p>Select creators and attach a campaign invitation.</p>
              </div>
              <div className="invite-list">
                {creators.map((creator) => (
                  <button
                    className={selected.includes(creator.name) ? "active" : ""}
                    onClick={() => toggleSelected(creator.name)}
                    key={creator.id}
                  >
                    <img src={creator.image} alt={creator.name} />
                    <p>
                      <strong>{creator.name}</strong>
                      <small>
                        {creator.niche} · {creator.match}% fit
                      </small>
                    </p>
                    <i>{selected.includes(creator.name) && <Icon name="check" size={10} />}</i>
                  </button>
                ))}
              </div>
              <label className="flow-standalone-label">
                Campaign
                <select>
                  <option>Summer Edit 2025</option>
                  <option>Monsoon Stories</option>
                </select>
              </label>
              <footer className="flow-sticky-actions">
                <button
                  className="primary"
                  disabled={!selected.length}
                  onClick={() => setComplete(true)}
                >
                  Send {selected.length || ""} invitation{selected.length === 1 ? "" : "s"}
                </button>
              </footer>
              {complete && <div className="flow-toast">Invitations sent</div>}
            </>
          )}

          {flow.name === "ai-assistant" && (
            <>
              <div className="ai-flow-hero">
                <span>
                  <Icon name="sparkles" size={26} />
                </span>
                <small>ORBITLY AI</small>
                <h1>Turn a goal into a clear next step.</h1>
              </div>
              <div className="ai-suggestions">
                {[
                  "Find Telugu lifestyle creators",
                  "Plan a ₹50K launch",
                  "Analyze Summer Edit",
                ].map((item) => (
                  <button onClick={() => setAiMessage(item)} key={item}>
                    {item}
                  </button>
                ))}
              </div>
              {aiReply && (
                <div className="ai-reply">
                  <span>
                    <Icon name="sparkles" size={14} />
                  </span>
                  <div>
                    <small>ORBITLY RECOMMENDATION</small>
                    <p>{aiReply}</p>
                    <button onClick={() => setComplete(true)}>Use this plan</button>
                  </div>
                </div>
              )}
              <div className="ai-composer">
                <input
                  value={aiMessage}
                  onChange={(event) => setAiMessage(event.target.value)}
                  placeholder="Ask about creators or campaign growth…"
                />
                <button
                  onClick={() => {
                    if (!aiMessage.trim()) return;
                    setAiReply(
                      "Start with 6 micro-creators in Mumbai and Hyderabad, reserve 20% of budget for usage rights, and test two creative directions before scaling.",
                    );
                  }}
                  aria-label="Send prompt"
                >
                  <Icon name="arrow" size={16} />
                </button>
              </div>
              {complete && <div className="flow-toast">Plan added to your campaign notes</div>}
            </>
          )}

          {flow.name === "transactions" && (
            <>
              <div className="flow-heading">
                <span>PAYMENT HISTORY</span>
                <h1>Every rupee, accounted for.</h1>
              </div>
              <div className="flow-segment">
                {["All", "Paid", "Pending"].map((item) => (
                  <button
                    className={
                      selected[0] === item || (!selected.length && item === "All") ? "active" : ""
                    }
                    onClick={() => setSelected([item])}
                    key={item}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <div className="transaction-flow-list">
                {[
                  ["The Loom", "Summer Edit milestone", "+₹18,000", "Paid"],
                  ["Nura Beauty", "Monsoon campaign", "+₹24,000", "Processing"],
                  ["Orbitly", "Platform fee", "−₹1,920", "Fee"],
                  ["Flex Society", "Everyday Active", "+₹16,000", "Paid"],
                ].map(([name, detail, value, status]) => (
                  <button onClick={() => setComplete(true)} key={detail}>
                    <span>
                      <Icon name={status === "Fee" ? "wallet" : "briefcase"} size={15} />
                    </span>
                    <p>
                      <strong>{name}</strong>
                      <small>{detail} · 18 Jun</small>
                    </p>
                    <div>
                      <strong>{value}</strong>
                      <small>{status}</small>
                    </div>
                  </button>
                ))}
              </div>
              {complete && <div className="flow-toast">Receipt opened</div>}
            </>
          )}

          {flow.name === "brief-preview" && (
            <>
              <div className="brief-cover">
                <small>THE LOOM</small>
                <strong>
                  SUMMER
                  <br />
                  EDIT
                </strong>
                <span>CREATOR BRIEF · 2025</span>
              </div>
              <div className="flow-detail-stack">
                <section>
                  <span>CAMPAIGN IDEA</span>
                  <h3>Colour made for every day.</h3>
                  <p>Show The Loom as part of an expressive, real Indian summer wardrobe.</p>
                </section>
                <section>
                  <span>CONTENT DIRECTION</span>
                  <ul>
                    <li>Natural daylight and lived-in spaces</li>
                    <li>Product visible in the first 5 seconds</li>
                    <li>Warm, personal voiceover</li>
                  </ul>
                </section>
                <section>
                  <span>KEY DATES</span>
                  <p>
                    Concept · 22 Jun
                    <br />
                    Draft · 26 Jun
                    <br />
                    Publish · 30 Jun
                  </p>
                </section>
              </div>
              <button className="flow-download" onClick={() => setComplete(true)}>
                <Icon name="arrow" size={14} /> Prepare PDF copy
              </button>
              {complete && <div className="flow-toast">Brief prepared</div>}
            </>
          )}

          {flow.name === "profile-section" && (
            <ProfileSectionFlow
              title={flow.title ?? "Settings"}
              role={flow.role ?? "brand"}
              context={flow.context}
              onSaved={() => setComplete(true)}
            />
          )}
          {flow.name === "profile-section" && complete && (
            <div className="flow-toast">Changes saved</div>
          )}

          {complete &&
            ["campaign-create", "opportunity", "withdraw", "payment"].includes(flow.name) && (
              <div className="flow-success-state">
                <span>
                  <Icon name="check" size={24} />
                </span>
                <small>ALL SET</small>
                <h1>
                  {flow.name === "campaign-create"
                    ? "Your campaign is live."
                    : flow.name === "opportunity"
                      ? applicationSubmitted
                        ? "Application submitted."
                        : "Opportunity saved."
                      : flow.name === "withdraw"
                        ? "Withdrawal is processing."
                        : "Payment complete."}
                </h1>
                <p>
                  {flow.name === "withdraw"
                    ? "We’ll notify you when the money reaches your bank."
                    : "This update is now reflected across your Orbitly workspace."}
                </p>
                <button onClick={onClose}>Done</button>
              </div>
            )}
          {paymentComplete && flow.name === "payment" && !complete && (
            <div className="flow-toast">This payment was already completed</div>
          )}
          {campaignPublished && flow.name === "campaign-create" && step === 0 && !complete && (
            <div className="flow-toast">Your previous campaign is live</div>
          )}
        </div>
      </section>
    </div>
  );
}

function FlowChoices({
  items,
  selected,
  onToggle,
}: {
  items: string[];
  selected: string[];
  onToggle: (item: string) => void;
}) {
  return (
    <div className="flow-choice-grid">
      {items.map((item) => (
        <button
          className={selected.includes(item) ? "active" : ""}
          onClick={() => onToggle(item)}
          key={item}
        >
          <i>{selected.includes(item) && <Icon name="check" size={9} />}</i>
          {item}
        </button>
      ))}
    </div>
  );
}

function ToggleRow({ label, detail }: { label: string; detail: string }) {
  const [enabled, setEnabled] = useState(true);
  return (
    <button className="flow-toggle-row" onClick={() => setEnabled((current) => !current)}>
      <p>
        <strong>{label}</strong>
        <small>{detail}</small>
      </p>
      <i className={enabled ? "on" : ""}>
        <b />
      </i>
    </button>
  );
}

function CampaignWorkspaceFlow({
  creatorMode,
  onAction,
  actionComplete,
}: {
  creatorMode: boolean;
  onAction: (name: string) => void;
  actionComplete: boolean;
}) {
  const [tab, setTab] = useState("Overview");
  return (
    <>
      <div className="campaign-workspace-hero">
        <span>ACTIVE CAMPAIGN</span>
        <h1>Summer Edit 2025</h1>
        <p>The Loom · Due 28 June</p>
        <div>
          <i>
            <b />
          </i>
          <strong>72%</strong>
        </div>
      </div>
      <div className="flow-segment workspace-tabs">
        {["Overview", "Milestones", creatorMode ? "Payment" : "Creators"].map((item) => (
          <button className={tab === item ? "active" : ""} onClick={() => setTab(item)} key={item}>
            {item}
          </button>
        ))}
      </div>
      {tab === "Overview" && (
        <>
          <div className="flow-stat-grid">
            <div>
              <strong>{creatorMode ? "3/4" : "6/8"}</strong>
              <span>{creatorMode ? "Milestones" : "Creators"}</span>
            </div>
            <div>
              <strong>12</strong>
              <span>Deliverables</span>
            </div>
            <div>
              <strong>{creatorMode ? "₹28K" : "₹2.1L"}</strong>
              <span>{creatorMode ? "Your pay" : "Spent"}</span>
            </div>
          </div>
          <div className="flow-detail-stack">
            <section>
              <span>NEXT ACTION</span>
              <h3>{creatorMode ? "Submit your final reel" : "Review 3 creator submissions"}</h3>
              <p>Due tomorrow · The brief checklist is attached.</p>
              <button onClick={() => onAction(creatorMode ? "submitted" : "review")}>
                {creatorMode ? "Submit deliverable" : "Start review"}{" "}
                <Icon name="arrow" size={13} />
              </button>
            </section>
            <section>
              <span>CAMPAIGN BRIEF</span>
              <p>1 Reel + 2 Stories · Natural-light fashion direction · 3 months usage.</p>
            </section>
          </div>
        </>
      )}
      {tab === "Milestones" && (
        <div className="milestone-list">
          {[
            ["Brief accepted", "18 Jun", true],
            ["Concept approved", "21 Jun", true],
            ["Draft submitted", "25 Jun", true],
            [
              actionComplete ? "Final reel in review" : "Submit final reel",
              "28 Jun",
              actionComplete,
            ],
          ].map(([title, date, done], index) => (
            <div className={done ? "done" : index === 3 ? "current" : ""} key={String(title)}>
              <i>{done ? <Icon name="check" size={10} /> : index + 1}</i>
              <p>
                <strong>{title}</strong>
                <small>{date}</small>
              </p>
            </div>
          ))}
        </div>
      )}
      {tab === "Creators" && !creatorMode && (
        <div className="invite-list">
          {creators.map((creator, index) => (
            <button onClick={() => setTab("Overview")} key={creator.id}>
              <img src={creator.image} alt={creator.name} />
              <p>
                <strong>{creator.name}</strong>
                <small>{["Submitted", "Creating", "Awaiting brief", "Approved"][index]}</small>
              </p>
              <Icon name="chevron" size={13} />
            </button>
          ))}
        </div>
      )}
      {tab === "Payment" && creatorMode && (
        <div className="payment-receipt-card compact">
          <span>NEXT MILESTONE</span>
          <h3>Final content approval</h3>
          <strong>₹18,000</strong>
          <p>Unlocks when The Loom approves your final reel.</p>
        </div>
      )}
      {actionComplete && (
        <div className="flow-toast">
          {creatorMode ? "Deliverable submitted for review" : "Review queue opened"}
        </div>
      )}
    </>
  );
}

function AnalyticsFlow({ creatorMode }: { creatorMode: boolean }) {
  const [period, setPeriod] = useState("30 days");
  const [reportReady, setReportReady] = useState(false);
  const values = creatorMode
    ? [
        ["1.84M", "Reach"],
        ["6.8%", "Engagement"],
        ["248K", "Followers"],
        ["₹48K", "Earnings"],
      ]
    : [
        ["8.42M", "Reach"],
        ["412K", "Engagement"],
        ["28.4K", "Clicks"],
        ["1,842", "Conversions"],
      ];
  return (
    <>
      <div className="flow-heading split">
        <div>
          <span>PERFORMANCE</span>
          <h1>{creatorMode ? "Your content is growing." : "See what moved people."}</h1>
        </div>
        <button
          onClick={() => setPeriod((current) => (current === "30 days" ? "90 days" : "30 days"))}
        >
          {period}
        </button>
      </div>
      <div className="analytics-kpis">
        {values.map(([value, label]) => (
          <div key={label}>
            <strong>{value}</strong>
            <span>{label}</span>
            <small>↑ {label === "Clicks" ? "8" : "18"}%</small>
          </div>
        ))}
      </div>
      <section className="analytics-main-chart">
        <header>
          <div>
            <small>TOTAL {creatorMode ? "REACH" : "CAMPAIGN REACH"}</small>
            <strong>{creatorMode ? "1.84M" : "8.42M"}</strong>
          </div>
          <span>
            <Icon name="trending" size={12} /> 18.6%
          </span>
        </header>
        <div>
          {[32, 47, 39, 66, 54, 78, 69, 94, 81, 100].map((height, index) => (
            <i style={{ height: `${height}%` }} key={index} />
          ))}
        </div>
        <footer>
          <span>May 20</span>
          <span>Jun 18</span>
        </footer>
      </section>
      <div className="flow-detail-stack">
        <section>
          <span>TOP PERFORMER</span>
          <div className="analytics-top-row">
            <img src={creators[0].image} alt="" />
            <p>
              <strong>{creatorMode ? "Summer colour transition" : "Aarohi Mehta"}</strong>
              <small>
                {creatorMode ? "624K views · 8.2% engagement" : "2.1M reach · 6.9% engagement"}
              </small>
            </p>
            <b>1</b>
          </div>
        </section>
        <section>
          <span>{creatorMode ? "AUDIENCE" : "CHANNEL BREAKDOWN"}</span>
          <div className="analytics-bars">
            {[
              ["Instagram", 78],
              ["YouTube", 52],
              [creatorMode ? "Women 18–34" : "Affiliate", 38],
            ].map(([label, value]) => (
              <div key={label}>
                <p>
                  <strong>{label}</strong>
                  <span>{value}%</span>
                </p>
                <i>
                  <b style={{ width: `${value}%` }} />
                </i>
              </div>
            ))}
          </div>
        </section>
      </div>
      <button className="flow-download" onClick={() => setReportReady(true)}>
        <Icon name="arrow" size={14} /> Prepare report
      </button>
      {reportReady && <div className="flow-toast">Report prepared</div>}
    </>
  );
}

function ProfileSectionFlow({
  title,
  role,
  context,
  onSaved,
}: {
  title: string;
  role: OnboardingRole;
  context?: string;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState("All activity");
  const isCreator = role === "creator";
  const lowerTitle = title.toLowerCase();
  const pageIcon: IconName =
    lowerTitle.includes("security") || lowerTitle.includes("verification")
      ? "shield"
      : lowerTitle.includes("payment") ||
          lowerTitle.includes("billing") ||
          lowerTitle.includes("pricing") ||
          lowerTitle.includes("receipt")
        ? "wallet"
        : lowerTitle.includes("notification")
          ? "bell"
          : lowerTitle.includes("social") ||
              lowerTitle.includes("connected") ||
              lowerTitle.includes("integration")
            ? "link"
            : lowerTitle.includes("portfolio") || lowerTitle.includes("media")
              ? "camera"
              : lowerTitle.includes("availability") ||
                  lowerTitle.includes("calendar") ||
                  lowerTitle.includes("date")
                ? "calendar"
                : lowerTitle.includes("support") || lowerTitle.includes("safety")
                  ? "message"
                  : lowerTitle.includes("appearance") || lowerTitle.includes("subscription")
                    ? "sparkles"
                    : lowerTitle.includes("language") || lowerTitle.includes("location")
                      ? "pin"
                      : "user";
  const pageDescription = lowerTitle.includes("security")
    ? "Protect your account and control where you’re signed in."
    : lowerTitle.includes("notification")
      ? "Choose the updates you want to receive from Orbitly."
      : lowerTitle.includes("privacy") || lowerTitle.includes("settings")
        ? "Control discovery, messages, and account visibility."
        : lowerTitle.includes("pricing")
          ? "Set clear starting rates brands can understand."
          : lowerTitle.includes("availability")
            ? "Let brands know when you are ready for new work."
            : lowerTitle.includes("portfolio")
              ? "Keep your strongest work visible and up to date."
              : lowerTitle.includes("social") || lowerTitle.includes("connected")
                ? "Manage the accounts and services connected to Orbitly."
                : lowerTitle.includes("language")
                  ? "Set your language, currency, region, and time zone."
                  : lowerTitle.includes("appearance")
                    ? "Choose how Orbitly looks and moves on this device."
                    : lowerTitle.includes("support")
                      ? "Find answers or send a message to the Orbitly team."
                      : lowerTitle.includes("team")
                        ? "Manage access and responsibilities for your workspace."
                        : lowerTitle.includes("subscription")
                          ? "Review your current plan, limits, and included tools."
                          : lowerTitle.includes("about")
                            ? "Product information, policies, and app details."
                            : "Review and update the information shown across Orbitly.";
  const simpleChoice =
    lowerTitle.includes("filter") ||
    lowerTitle.includes("sort") ||
    lowerTitle.includes("date") ||
    lowerTitle.includes("calendar") ||
    lowerTitle.includes("attachment") ||
    lowerTitle.includes("media") ||
    lowerTitle.includes("quick");
  return (
    <div className={`settings-detail-page ${isCreator ? "creator-settings" : "brand-settings"}`}>
      <div className="settings-detail-hero">
        <span className="settings-detail-icon">
          <Icon name={pageIcon} size={21} />
        </span>
        <div>
          <small>{isCreator ? "CREATOR ACCOUNT" : "BUSINESS ACCOUNT"}</small>
          <h1>{title}</h1>
          <p>{context ?? pageDescription}</p>
        </div>
      </div>
      {lowerTitle.includes("public profile") && (
        <div className="public-profile-preview">
          <img src={creators[0].image} alt={creators[0].name} />
          <span>VERIFIED CREATOR</span>
          <h2>Aarohi Mehta</h2>
          <p>Fashion, beauty and everyday colour from Mumbai.</p>
          <div>
            <strong>
              248K<small>Followers</small>
            </strong>
            <strong>
              5.8%<small>Engagement</small>
            </strong>
            <strong>
              4.9<small>Rating</small>
            </strong>
          </div>
        </div>
      )}
      {(lowerTitle.includes("edit profile") || lowerTitle.includes("business profile")) && (
        <div className="flow-form-card">
          <label>
            {isCreator ? "Display name" : "Business name"}
            <input defaultValue={isCreator ? "Aarohi Mehta" : "The Loom"} />
          </label>
          <label>
            Bio
            <textarea
              defaultValue={
                isCreator
                  ? "Fashion, beauty and everyday colour from Mumbai."
                  : "Modern Indian colour, crafted for everyday life."
              }
            />
          </label>
          <label>
            Location
            <input defaultValue="Mumbai, India" />
          </label>
          <label>
            Website
            <input defaultValue={isCreator ? "aarohimehta.com" : "theloom.in"} />
          </label>
        </div>
      )}
      {lowerTitle.includes("portfolio") && (
        <>
          <div className="portfolio-grid">
            {[0, 1, 2, 3].map((item) => (
              <button onClick={onSaved} key={item}>
                {item < 3 ? (
                  <img src={`${creators[item % creators.length].image}`} alt="" />
                ) : (
                  <>
                    <Icon name="plus" size={22} />
                    <span>Add sample</span>
                  </>
                )}
              </button>
            ))}
          </div>
          <div className="flow-form-card">
            <label>
              Sample title
              <input placeholder="e.g. Summer skincare routine" />
            </label>
            <label>
              Content link
              <input placeholder="https://" />
            </label>
          </div>
        </>
      )}
      {lowerTitle.includes("social") && (
        <div className="settings-list">
          {[
            ["instagram", "Instagram", "@aarohi.edits", "Connected"],
            ["youtube", "YouTube", "Aarohi Creates", "Connected"],
            ["facebook", "Facebook", "Aarohi Mehta", "Add"],
          ].map(([icon, network, handle, status]) => (
            <button onClick={onSaved} key={network}>
              <span>
                <Icon name={icon as IconName} size={17} />
              </span>
              <p>
                <strong>{network}</strong>
                <small>{handle}</small>
              </p>
              <b>{status}</b>
            </button>
          ))}
        </div>
      )}
      {(lowerTitle.includes("pricing") ||
        lowerTitle.includes("billing") ||
        lowerTitle.includes("payment")) && (
        <div className="flow-form-card">
          {isCreator ? (
            <>
              <label>
                Instagram Reel
                <input defaultValue="₹28,000" />
              </label>
              <label>
                Story set
                <input defaultValue="₹8,000" />
              </label>
              <label>
                UGC video
                <input defaultValue="₹18,000" />
              </label>
              <label>
                Bundle
                <input defaultValue="₹42,000" />
              </label>
            </>
          ) : (
            <>
              <div className="payout-method">
                <span>
                  <Icon name="wallet" size={18} />
                </span>
                <p>
                  <strong>Visa ···· 9024</strong>
                  <small>Primary business card</small>
                </p>
                <Icon name="check" size={15} />
              </div>
              <label>
                Billing email
                <input defaultValue="finance@theloom.in" />
              </label>
              <button className="flow-secondary-action" onClick={onSaved}>
                View invoices
              </button>
            </>
          )}
        </div>
      )}
      {lowerTitle.includes("availability") && (
        <div className="availability-flow">
          {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map(
            (day, index) => (
              <ToggleRow
                key={day}
                label={day}
                detail={index < 5 ? "10:00 AM – 6:00 PM" : "Unavailable"}
              />
            ),
          )}
        </div>
      )}
      {lowerTitle.includes("verification") && (
        <div className="verification-flow">
          <span>
            <Icon name="shield" size={28} />
          </span>
          <small>IDENTITY VERIFIED</small>
          <h2>Your profile is trusted.</h2>
          <p>
            Face verification, mobile number, email, and connected social accounts are confirmed.
          </p>
          {["Government identity", "Face liveness", "Instagram ownership"].map((item) => (
            <div key={item}>
              <Icon name="check" size={12} /> {item}
              <b>Verified</b>
            </div>
          ))}
        </div>
      )}
      {(lowerTitle.includes("notification") ||
        lowerTitle.includes("privacy") ||
        lowerTitle.includes("settings")) && (
        <div className="availability-flow">
          {[
            "Campaign updates",
            "New messages",
            "Payment activity",
            "Marketing insights",
            "Profile discovery",
          ].map((item) => (
            <ToggleRow key={item} label={item} detail={`Manage ${item.toLowerCase()}`} />
          ))}
        </div>
      )}
      {lowerTitle.includes("security") && (
        <>
          <div className="flow-form-card">
            <label>
              Current password
              <input type="password" placeholder="Enter current password" />
            </label>
            <label>
              New password
              <input type="password" placeholder="At least 8 characters" />
            </label>
            <label>
              Confirm password
              <input type="password" placeholder="Repeat new password" />
            </label>
            <ToggleRow
              label="Two-step verification"
              detail="Require a mobile code when signing in"
            />
          </div>
          <div className="flow-detail-stack">
            <section>
              <span>ACTIVE SESSION</span>
              <h3>Chrome on macOS</h3>
              <p>Mumbai, India · Active now</p>
              <button onClick={onSaved}>Sign out other sessions</button>
            </section>
          </div>
        </>
      )}
      {lowerTitle.includes("language") && (
        <div className="flow-form-card">
          <label>
            App language
            <select defaultValue="English">
              <option>English</option>
              <option>Hindi</option>
              <option>Marathi</option>
              <option>Tamil</option>
              <option>Telugu</option>
            </select>
          </label>
          <label>
            Region
            <select defaultValue="India">
              <option>India</option>
              <option>Singapore</option>
              <option>United Arab Emirates</option>
            </select>
          </label>
          <label>
            Currency
            <select defaultValue="INR">
              <option>INR · Indian Rupee</option>
              <option>USD · US Dollar</option>
            </select>
          </label>
          <label>
            Time zone
            <select defaultValue="IST">
              <option>IST · Kolkata</option>
              <option>GST · Dubai</option>
            </select>
          </label>
        </div>
      )}
      {(lowerTitle.includes("connected app") || lowerTitle.includes("integration")) && (
        <div className="settings-list">
          {[
            ["instagram", "Instagram", "Connected", "@aarohi.edits"],
            ["youtube", "YouTube", "Connected", "Aarohi Creates"],
            ["calendar", "Google Calendar", "Available", "Sync campaign deadlines"],
            ["link", "Shopify", "Available", "Track creator conversions"],
          ].map(([icon, name, status, detail]) => (
            <button onClick={onSaved} key={name}>
              <span>
                <Icon name={icon as IconName} size={17} />
              </span>
              <p>
                <strong>{name}</strong>
                <small>{detail}</small>
              </p>
              <b>{status}</b>
            </button>
          ))}
        </div>
      )}
      {lowerTitle.includes("appearance") && (
        <>
          <div className="appearance-options">
            {["Light", "System", "Dark"].map((theme) => (
              <button
                className={selected === theme ? "active" : ""}
                onClick={() => setSelected(theme)}
                key={theme}
              >
                <i className={`theme-preview ${theme.toLowerCase()}`}>
                  <b />
                  <span />
                </i>
                <strong>{theme}</strong>
                <small>{theme === "System" ? "Follow device setting" : `${theme} interface`}</small>
              </button>
            ))}
          </div>
          <ToggleRow label="Reduce motion" detail="Minimize non-essential interface animation" />
        </>
      )}
      {lowerTitle.includes("about") && (
        <div className="about-orbitly-card">
          <span>
            <Icon name="sparkles" size={27} />
          </span>
          <small>ORBITLY FOR INDIA</small>
          <h2>Creators and brands, in better orbit.</h2>
          <p>
            Orbitly helps trusted creators and ambitious brands discover each other, collaborate,
            and grow with clarity.
          </p>
          <div>
            <strong>Version</strong>
            <span>1.0 prototype</span>
          </div>
          <div>
            <strong>Privacy policy</strong>
            <Icon name="chevron" size={13} />
          </div>
          <div>
            <strong>Terms of service</strong>
            <Icon name="chevron" size={13} />
          </div>
        </div>
      )}
      {lowerTitle.includes("team") && (
        <>
          <div className="settings-list">
            {[
              ["NK", "Neha Kapoor", "Owner"],
              ["AS", "Anika Shah", "Campaign manager"],
              ["RP", "Rohan Patel", "Finance"],
            ].map(([mark, name, roleName]) => (
              <button onClick={onSaved} key={name}>
                <span>{mark}</span>
                <p>
                  <strong>{name}</strong>
                  <small>{roleName}</small>
                </p>
                <Icon name="chevron" size={13} />
              </button>
            ))}
          </div>
          <div className="flow-form-card">
            <label>
              Invite by email
              <input placeholder="teammate@company.com" />
            </label>
            <label>
              Role
              <select>
                <option>Campaign manager</option>
                <option>Viewer</option>
                <option>Finance</option>
              </select>
            </label>
          </div>
        </>
      )}
      {lowerTitle.includes("subscription") && (
        <div className="subscription-card">
          <span>CURRENT PLAN</span>
          <h2>Growth</h2>
          <strong>
            ₹4,999<small>/month</small>
          </strong>
          <ul>
            <li>Unlimited creator discovery</li>
            <li>12 active campaigns</li>
            <li>Advanced reports</li>
            <li>5 team seats</li>
          </ul>
          <button onClick={onSaved}>Compare plans</button>
        </div>
      )}
      {(lowerTitle.includes("support") || lowerTitle.includes("safety")) && (
        <div className="flow-form-card">
          <label>
            How can we help?
            <select>
              <option>Account question</option>
              <option>Report a safety issue</option>
              <option>Payment support</option>
            </select>
          </label>
          <label>
            Details
            <textarea placeholder="Tell the Orbitly team what happened…" />
          </label>
        </div>
      )}
      {simpleChoice && (
        <div className="choice-list">
          {(lowerTitle.includes("sort")
            ? ["Recommended", "Highest pay", "Best match", "Deadline"]
            : lowerTitle.includes("date") || lowerTitle.includes("calendar")
              ? ["This month", "Last 30 days", "Last 90 days", "Custom range"]
              : lowerTitle.includes("attachment") || lowerTitle.includes("media")
                ? ["Photo library", "Campaign document", "Camera", "Portfolio file"]
                : lowerTitle.includes("filter")
                  ? ["Fashion", "Beauty", "UGC", "Nearby", "₹20K+", "Available now"]
                  : ["Create campaign", "Find creators", "Invite", "Ask AI"]
          ).map((item) => (
            <button
              className={selected === item ? "active" : ""}
              onClick={() => setSelected(item)}
              key={item}
            >
              <i>{selected === item && <Icon name="check" size={10} />}</i>
              <strong>{item}</strong>
            </button>
          ))}
        </div>
      )}
      {lowerTitle.includes("receipt") && (
        <div className="payment-receipt-card compact">
          <span>TRANSACTION RECEIPT</span>
          <h3>{context ?? "Summer Edit milestone"}</h3>
          <strong>₹18,000</strong>
          <p>Paid 18 Jun · UTR ORB4821098</p>
        </div>
      )}
      {!lowerTitle.includes("public profile") &&
        !lowerTitle.includes("verification") &&
        !lowerTitle.includes("subscription") &&
        !lowerTitle.includes("about") && (
          <button className="profile-save-button" onClick={onSaved}>
            {lowerTitle.includes("support")
              ? "Submit request"
              : simpleChoice
                ? "Apply selection"
                : "Save changes"}
          </button>
        )}
      {!lowerTitle.includes("about") && (
        <p className="settings-save-note">
          <Icon name="shield" size={12} />
          Your account information is stored securely.
        </p>
      )}
    </div>
  );
}

function CreatorDetail({
  creator,
  liked,
  onLike,
  onClose,
  onBook,
}: {
  creator: (typeof creators)[0];
  liked: boolean;
  onLike: () => void;
  onClose: () => void;
  onBook: () => void;
}) {
  const [showAllWork, setShowAllWork] = useState(false);
  return (
    <div className="detail-layer">
      <div className="detail-screen">
        <div className="detail-photo">
          <img src={creator.image} alt={creator.name} />
          <div className="detail-gradient" />
          <StatusBar />
          <button className="detail-back" onClick={onClose}>
            ‹
          </button>
          <button className={`detail-like ${liked ? "active" : ""}`} onClick={onLike}>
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
              {creator.city}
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
              <i /> Available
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
            <button onClick={() => setShowAllWork((current) => !current)}>
              {showAllWork ? "Show less" : "View all"}
            </button>
          </div>
          <div className="work-grid">
            {(showAllWork ? creators.concat(creators.slice(0, 2)) : creators.slice(1, 4)).map(
              (c, index) => (
                <img key={`${c.id}-${index}`} src={c.image} alt="Portfolio sample" />
              ),
            )}
          </div>
          <h3>Popular packages</h3>
          <div className="package-row">
            <div>
              <span className="package-icon">
                <Icon name="camera" />
              </span>
              <p>
                <strong>Launch moment</strong>
                <small>1 Reel + 3 Stories · 1 revision</small>
              </p>
            </div>
            <b>{creator.price}</b>
          </div>
          <div className="package-row">
            <div>
              <span className="package-icon purple">
                <Icon name="sparkles" />
              </span>
              <p>
                <strong>Brand story</strong>
                <small>2 Reels + 5 Stories · 2 revisions</small>
              </p>
            </div>
            <b>₹48K</b>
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
          <button onClick={onBook}>
            Book creator <Icon name="arrow" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function FilterSheet({ onClose }: { onClose: () => void }) {
  const [category, setCategory] = useState("All creators");
  const [available, setAvailable] = useState(true);
  const [location, setLocation] = useState("Mumbai, Maharashtra");
  return (
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <h2>Filters</h2>
          <button onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <label>CREATOR CATEGORY</label>
        <div className="option-pills">
          {["All creators", "Influencer", "UGC creator", "Affiliate"].map((item) => (
            <button
              className={category === item ? "active" : ""}
              onClick={() => setCategory(item)}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>
        <label>LOCATION</label>
        <div className="location-input">
          <Icon name="pin" />
          <span>{location}</span>
          <button
            onClick={() =>
              setLocation((current) =>
                current.startsWith("Mumbai") ? "Bengaluru, Karnataka" : "Mumbai, Maharashtra",
              )
            }
          >
            Change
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
        <button className="toggle-row" onClick={() => setAvailable((current) => !current)}>
          <span>
            <strong>Available this week</strong>
            <small>Ready for new bookings</small>
          </span>
          <i className={`toggle ${available ? "active" : ""}`}>
            <b />
          </i>
        </button>
        <button className="apply-button" onClick={onClose}>
          Show 1,248 creators
        </button>
      </div>
    </div>
  );
}

function BookingSheet({
  creator,
  success,
  onSuccess,
  onClose,
}: {
  creator: (typeof creators)[0];
  success: boolean;
  onSuccess: () => void;
  onClose: () => void;
}) {
  const [deliverable, setDeliverable] = useState<"reel" | "bundle">("reel");
  const [date, setDate] = useState("28 Jun");
  const [location, setLocation] = useState("Mumbai");
  if (success)
    return (
      <div className="sheet-layer">
        <div className="bottom-sheet booking-success">
          <div className="success-check">
            <Icon name="check" size={30} />
          </div>
          <h2>Request sent</h2>
          <p>
            {creator.name.split(" ")[0]} has 24 hours to respond. We’ll notify you when the status
            changes.
          </p>
          <div>
            <span>BOOKING ID</span>
            <strong>#ORB-28419</strong>
          </div>
          <button className="apply-button" onClick={onClose}>
            View booking
          </button>
        </div>
      </div>
    );
  return (
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet booking-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>BOOK CREATOR · 1 OF 3</span>
            <h2>Build your booking</h2>
          </div>
          <button onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="book-person">
          <img src={creator.image} />
          <p>
            <strong>{creator.name}</strong>
            <small>{creator.handle}</small>
          </p>
          <span>
            <Icon name="star" fill size={12} />
            4.9
          </span>
        </div>
        <label>SELECT DELIVERABLE</label>
        <button
          className={`deliverable ${deliverable === "reel" ? "active" : ""}`}
          onClick={() => setDeliverable("reel")}
        >
          <i />
          <p>
            <strong>Instagram Reel</strong>
            <small>Up to 60 sec · 1 revision</small>
          </p>
          <b>{creator.price}</b>
        </button>
        <button
          className={`deliverable ${deliverable === "bundle" ? "active" : ""}`}
          onClick={() => setDeliverable("bundle")}
        >
          <i />
          <p>
            <strong>Reel + 3 Stories</strong>
            <small>Campaign bundle · 1 revision</small>
          </p>
          <b>₹42K</b>
        </button>
        <div className="date-location">
          <button onClick={() => setDate((current) => (current === "28 Jun" ? "2 Jul" : "28 Jun"))}>
            <span>CAMPAIGN DATE</span>
            <strong>
              <Icon name="calendar" size={15} />
              {date}
            </strong>
          </button>
          <button
            onClick={() => setLocation((current) => (current === "Mumbai" ? "Remote" : "Mumbai"))}
          >
            <span>LOCATION</span>
            <strong>
              <Icon name="pin" size={15} />
              {location}
            </strong>
          </button>
        </div>
        <div className="booking-total">
          <span>
            Estimated total <small>Includes ₹2,240 platform fee</small>
          </span>
          <strong>{deliverable === "reel" ? "₹30,240" : "₹45,360"}</strong>
        </div>
        <button className="apply-button" onClick={onSuccess}>
          Send booking request <Icon name="arrow" size={16} />
        </button>
        <p className="booking-note">
          <Icon name="shield" size={13} /> No charge until {creator.name.split(" ")[0]} accepts
        </p>
      </div>
    </div>
  );
}
