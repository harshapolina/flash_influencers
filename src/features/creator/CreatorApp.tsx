import { LiveDock } from "../bookings/LiveDock";
import { DynamicIsland } from "../bookings/DynamicIsland";
import { useEffect, useState } from "react";
import { NOTIFICATION_OPEN_EVENT } from "../../components/BookingNotifications";
import { onOpenBookingChat } from "../../lib/bookingEvents";
import { useShareLiveLocation } from "./useShareLiveLocation";
import type { CreatorTab } from "../../types";
import { useChat } from "../chat/ChatProvider";
import { useBackHandler } from "../../lib/backButton";
import { applyDocumentTheme, loadPreferences } from "../../lib/preferences";
import { CreatorOpportunitiesScreen } from "./CreatorOpportunities";
import { CreatorWorkScreen } from "./CreatorWork";
import { CreatorEarningsScreen } from "./CreatorEarnings";
import { CreatorNotifications } from "./CreatorNotifications";
import { CreatorInbox } from "./CreatorInbox";
import { InstantBookingPopup } from "./InstantBookingPopup";
import {
  CreatorProfilePage,
  type CreatorProfilePageId,
} from "./CreatorProfilePages";
import {
  CreatorAppProfile,
  CreatorBottomNav,
  CreatorHomeScreen,
} from "./screens";

type Overlay =
  | { kind: "notifications"; from?: "profile" }
  | { kind: "inbox" }
  | { kind: "profile-main" }
  | { kind: "profile-page"; page: CreatorProfilePageId; from?: "profile" | "home" }
  | null;

export function CreatorApp() {
  const { openChat } = useChat();
  const [tab, setTab] = useState<CreatorTab>("Home");
  // Shares the creator's live position only while a booking is accepted or in progress.
  useShareLiveLocation();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [openCampaignId, setOpenCampaignId] = useState<string | null>(null);
  // Lets portalled sheets pick up this side's theme.
  useEffect(() => {
    document.documentElement.dataset.role = "creator";
    const prefs = loadPreferences();
    applyDocumentTheme(prefs.theme, prefs.reduceMotion);
    return () => {
      delete document.documentElement.dataset.role;
      // Leaving the creator side: put the saved theme back for whatever renders next.
      const next = loadPreferences();
      applyDocumentTheme(next.theme, next.reduceMotion);
    };
  }, []);

  // Tapping a booking notification opens Work, where requests are accepted.
  useEffect(() => {
    const onAlert = () => {
      setOverlay(null);
      setTab("Work");
    };
    window.addEventListener(NOTIFICATION_OPEN_EVENT, onAlert);
    return () => window.removeEventListener(NOTIFICATION_OPEN_EVENT, onAlert);
  }, []);

  const openThread = (threadId: string, campaign?: string) =>
    openChat({ threadId, campaign });

  // "Chat" on the home screen's live booking card.
  useEffect(() => onOpenBookingChat(({ threadId }) => openChat({ threadId, campaign: "Booking" })), [openChat]);

  // Android back: a profile sub-page returns to where it came from; other screens close; other tabs go Home.
  useBackHandler(
    () =>
      setOverlay(
        (overlay?.kind === "profile-page" && overlay.from !== "home") ||
          (overlay?.kind === "notifications" && overlay.from === "profile")
          ? { kind: "profile-main" }
          : null,
      ),
    Boolean(overlay),
  );
  useBackHandler(() => setTab("Home"), tab !== "Home", { root: true });

  const openCampaign = (campaignId: string) => {
    setOpenCampaignId(campaignId);
    setOverlay(null);
    setTab("Opportunities");
  };

  if (overlay?.kind === "notifications") {
    return (
      <div className="stage">
        <div className="mobile-app creator-app">
          <CreatorNotifications
            onBack={() => setOverlay(overlay.from === "profile" ? { kind: "profile-main" } : null)}
            onOpenThread={(threadId) => openThread(threadId)}
            onOpenWork={() => {
              setOverlay(null);
              setTab("Work");
            }}
            onOpenEarnings={() => {
              setOverlay(null);
              setTab("Earnings");
            }}
          />
        </div>
      </div>
    );
  }

  if (overlay?.kind === "inbox") {
    return (
      <div className="stage">
        <div className="mobile-app creator-app">
          <CreatorInbox
            onBack={() => setOverlay(null)}
            onOpenThread={(threadId) => openThread(threadId)}
          />
        </div>
      </div>
    );
  }

  if (overlay?.kind === "profile-main") {
    return (
      <div className="stage">
        <div className="mobile-app creator-app">
          <CreatorAppProfile
            onBack={() => setOverlay(null)}
            onNotifications={() => setOverlay({ kind: "notifications", from: "profile" })}
            onOpenPage={(page) => setOverlay({ kind: "profile-page", page, from: "profile" })}
          />
        </div>
      </div>
    );
  }

  if (overlay?.kind === "profile-page") {
    return (
      <div className="stage">
        <div className="mobile-app creator-app">
          <CreatorProfilePage
            page={overlay.page}
            onBack={() =>
              setOverlay(overlay.from === "home" ? null : { kind: "profile-main" })
            }
            onOpenEarnings={() => {
              setOverlay(null);
              setTab("Earnings");
            }}
            onOpenWork={() => {
              setOverlay(null);
              setTab("Work");
            }}
            onOpenPage={(page) => setOverlay({ kind: "profile-page", page, from: overlay.from })}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="stage">
      <div className="mobile-app creator-app">
        <div className={`tab-switch${tab === "Home" ? " is-home" : ""}`} key={tab}>
          {tab === "Home" && (
            <CreatorHomeScreen
              onExplore={() => setTab("Opportunities")}
              onOpenCampaign={openCampaign}
              onWork={() => setTab("Work")}
              onEarnings={() => setTab("Earnings")}
              onNotifications={() => setOverlay({ kind: "notifications" })}
              onInbox={() => setTab("Inbox")}
              onAnalytics={() =>
                setOverlay({ kind: "profile-page", page: "Analytics", from: "home" })
              }
              onProfile={() => setOverlay({ kind: "profile-main" })}
              onAvailability={() =>
                setOverlay({ kind: "profile-page", page: "Availability", from: "home" })
              }
              onSocials={() =>
                setOverlay({ kind: "profile-page", page: "Social accounts", from: "home" })
              }
            />
          )}
          {tab === "Opportunities" && (
            <CreatorOpportunitiesScreen
              onChat={(threadId) => openThread(threadId)}
              initialCampaignId={openCampaignId}
              onInitialCampaignConsumed={() => setOpenCampaignId(null)}
            />
          )}
          {tab === "Work" && (
            <CreatorWorkScreen
              onOpenOpportunities={() => setTab("Opportunities")}
              onChat={(threadId) => openThread(threadId)}
            />
          )}
          {tab === "Earnings" && <CreatorEarningsScreen onOpenCampaign={openCampaign} />}
          {tab === "Inbox" && (
            <CreatorInbox
              embedded
              onBack={() => setTab("Home")}
              onOpenThread={(threadId) => openThread(threadId)}
            />
          )}
        </div>
        <LiveDock role="creator" />
        <DynamicIsland role="creator" />
        <CreatorBottomNav active={tab} onChange={setTab} />
        <InstantBookingPopup
          onOpenWork={() => setTab("Work")}
          onOpenChat={(threadId) => openThread(threadId)}
        />
      </div>
    </div>
  );
}
