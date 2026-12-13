import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { NOTIFICATION_OPEN_EVENT, type NotificationTarget } from "../../components/BookingNotifications";
import { onOpenBookingChat, onOpenLiveBooking } from "../../lib/bookingEvents";
import { CreatorDetail } from "../../components/sheets/CreatorDetail";
import { FilterSheet } from "../../components/sheets/FilterSheet";
import { BookingSheet } from "../../components/sheets/BookingSheet";
import { PrototypeFlowScreen } from "../flows";
import { api } from "../../lib/api";
import { useAppStore } from "../../store/AppStore";
import { useChat } from "../chat/ChatProvider";
import { useBackHandler } from "../../lib/backButton";
import type { AppFlow, BookingType, BrandTab, Creator } from "../../types";
import { BrandHomeV2 } from "./BrandHomeV2";
import { BrandInstantStatusPopup } from "./BrandInstantStatusPopup";
import { CampaignScreen } from "./CampaignScreen";
import { ExploreScreen } from "./ExploreScreen";
import { InboxScreen } from "./InboxScreen";
import { BottomNav, ProfileScreen } from "./screens";
import "../creator/creatorTheme.css";
import "../creator/creatorPaletteAuto.css";
import "../creator/creatorPalette.css";
import "../creator/creatorHome.css";
import "../creator/creatorPreview.css";
import "./brandPaletteAuto.css";
import "./brandTheme.css";
import { BrandNotifications } from "./BrandNotifications";
import { LiveDock } from "../bookings/LiveDock";
import { DynamicIsland } from "../bookings/DynamicIsland";

export function BrandApp() {
  const { state, toggleLike, toggleSaveCreator, filterCreators, addBooking } = useAppStore();
  const { openChat } = useChat();
  const [tab, setTab] = useState<BrandTab>("Home");
  // Lets portalled sheets pick up this side's theme.
  useEffect(() => {
    document.documentElement.dataset.role = "brand";
    return () => {
      delete document.documentElement.dataset.role;
    };
  }, []);
  const [selected, setSelected] = useState<Creator | null>(null);
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingType, setBookingType] = useState<BookingType>("scheduled");
  const [successId, setSuccessId] = useState<string | null>(null);
  const [instantStatus, setInstantStatus] = useState<{
    bookingId: string;
    creator: Creator;
    threadId?: string;
  } | null>(null);
  const [activeFlow, setActiveFlow] = useState<AppFlow | null>(null);

  // "Open" and "Chat" on the home screen's live booking card.
  const creatorFor = (id: number, name?: string): Creator =>
    state.creatorsCache.find((c) => c.id === id) ||
    ({ id, name: name || "Creator", image: "", handle: "", city: "", niche: "", followers: "", followersCount: 0, engagement: "", views: "", price: "", priceValue: 0, match: 0, available: true, category: "influencer", tags: [] } as unknown as Creator);
  useEffect(
    () =>
      onOpenLiveBooking((bookingId) => {
        const b = state.bookings.find((x) => x.id === bookingId);
        api
          .getBooking(bookingId)
          .then(({ booking }) => setInstantStatus({ bookingId, creator: creatorFor(booking.creatorId, booking.creatorName), threadId: booking.threadId }))
          .catch(() => b && setInstantStatus({ bookingId, creator: creatorFor(b.creatorId, b.creatorName), threadId: b.threadId }));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.bookings, state.creatorsCache],
  );
  useEffect(
    () => onOpenBookingChat(({ threadId, creatorId }) => openChat({ threadId, campaign: "Booking", peerCreatorId: creatorId })),
    [openChat],
  );
  const [campaignPublished, setCampaignPublished] = useState(false);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const [trackFromAlert, setTrackFromAlert] = useState<string | null>(null);
  const clearTrackFromAlert = useCallback(() => setTrackFromAlert(null), []);

  const filtered = useMemo(
    () => filterCreators(query),
    [filterCreators, query, state.filters, state.likedIds, state.savedIds],
  );

  const creators = filtered.length ? filtered : state.creatorsCache;

  const go = (next: BrandTab) => {
    setTab(next);
    setSelected(null);
    setBookingOpen(false);
    setSuccessId(null);
  };

  // Android back: each open screen closes itself; from another tab, back goes Home.
  useBackHandler(() => setActiveFlow(null), Boolean(activeFlow));
  useBackHandler(() => setInstantStatus(null), Boolean(instantStatus));
  useBackHandler(() => setFilterOpen(false), filterOpen);
  useBackHandler(() => (bookingOpen ? setBookingOpen(false) : setSelected(null)), Boolean(selected) || bookingOpen);
  useBackHandler(() => go("Home"), tab !== "Home", { root: true });

  const openFlow = (flow: AppFlow) => setActiveFlow({ ...flow, role: flow.role || "brand" });

  // Tapping a booking notification opens Campaigns, and live tracking once accepted.
  useEffect(() => {
    const onAlert = (event: Event) => {
      const { kind, bookingId } = (event as CustomEvent<NotificationTarget>).detail || {};
      setActiveFlow(null);
      go("Campaigns");
      if (bookingId && (kind === "booking_accepted" || kind === "booking_started")) setTrackFromAlert(bookingId);
    };
    window.addEventListener(NOTIFICATION_OPEN_EVENT, onAlert);
    return () => window.removeEventListener(NOTIFICATION_OPEN_EVENT, onAlert);
  }, []);

  // "Book creator" on a profile opened from a chat: book right there, the chat stays underneath.
  useEffect(() => {
    const onBook = (event: Event) => {
      const creator = (event as CustomEvent<Creator>).detail;
      if (!creator) return;
      setSelected(creator);
      setBookingType("scheduled");
      setSuccessId(null);
      setBookingOpen(true);
    };
    window.addEventListener("orbitly:book-creator", onBook);
    return () => window.removeEventListener("orbitly:book-creator", onBook);
  }, []);

  const statusPopup = instantStatus && (
        <BrandInstantStatusPopup
          bookingId={instantStatus.bookingId}
          creator={instantStatus.creator}
          threadId={instantStatus.threadId}
          onClose={() => setInstantStatus(null)}
          onOpenChat={(threadId) => {
            openChat({
              threadId,
              campaign: "Instant booking",
              peerCreatorId: instantStatus.creator.id,
            });
          }}
        />
      );

  // Notifications: the creator-style screen, filled from real bookings and chats.
  if (activeFlow?.name === "notifications") {
    return (
      <div className="stage">
        <div className="mobile-app brand-app">
          <BrandNotifications
            onBack={() => setActiveFlow(null)}
            // Bookings and chats open on top of Notifications, so back returns here.
            onOpenBooking={(booking) =>
              setInstantStatus({ bookingId: booking.id, creator: creatorFor(booking.creatorId, booking.creatorName), threadId: booking.threadId })
            }
            onOpenThread={(msg) => {
              openChat({
                threadId: msg.threadId,
                peerCreatorId: msg.threadId ? undefined : msg.creatorId,
                campaign: msg.campaign,
              });
            }}
          />
          {statusPopup}
        </div>
      </div>
    );
  }

  return (
    <div className="stage">
      <div className="mobile-app brand-app">
        <div className={`tab-switch${tab === "Home" ? " is-home" : ""}`} key={tab}>
        {tab === "Home" && (
          <BrandHomeV2
            onExplore={() => go("Explore")}
            onCampaigns={() => go("Campaigns")}
            onProfile={() => go("Profile")}
            onInbox={() => go("Inbox")}
            onOpenChat={(creator) => {
              if (!creator) {
                go("Inbox");
                return;
              }
              openChat({
                peerCreatorId: creator.id,
                campaign: "Direct message",
              });
            }}
            onCreator={setSelected}
            onOpen={openFlow}
            onOpenFlow={openFlow}
            onBookInstant={(creator) => {
              setSelected(creator);
              setBookingType("instant");
              setSuccessId(null);
              setBookingOpen(true);
            }}
          />
        )}
        {tab === "Explore" && (
          <ExploreScreen
            creators={creators}
            query={query}
            setQuery={setQuery}
            liked={state.likedIds}
            saved={state.savedIds}
            onLike={(id) => {
              void toggleLike(id);
            }}
            onSave={(id) => {
              void toggleSaveCreator(id);
            }}
            onCreator={setSelected}
            onFilter={() => setFilterOpen(true)}
            onOpen={openFlow}
            onOpenFlow={openFlow}
          />
        )}
        {tab === "Campaigns" && (
          <CampaignScreen
            trackBookingId={trackFromAlert}
            onTrackOpened={clearTrackFromAlert}
            onOpen={openFlow}
            onOpenFlow={openFlow}
            campaignPublished={campaignPublished}
            paymentComplete={paymentComplete}
            onPublishCampaign={async (payload) => {
              try {
                await api.createCampaign({
                  title: payload.title || "Untitled campaign",
                  deliverables: payload.deliverables,
                  type: "Instagram Reel",
                  pay: payload.pay || "₹80,000",
                });
              } catch {
                /* still mark published for prototype UX */
              }
              setCampaignPublished(true);
            }}
          />
        )}
        {tab === "Inbox" && <InboxScreen onOpen={openFlow} />}
        {tab === "Profile" && <ProfileScreen onOpenFlow={openFlow} />}
        </div>
        <LiveDock role="brand" />
        <DynamicIsland role="brand" />
        <BottomNav active={tab} onChange={go} />
      </div>

      {selected && !bookingOpen && (
        <CreatorDetail
          creator={selected}
          liked={state.likedIds.includes(selected.id)}
          saved={state.savedIds.includes(selected.id)}
          onLike={() => {
            void toggleLike(selected.id);
          }}
          onSave={() => {
            void toggleSaveCreator(selected.id);
          }}
          onClose={() => setSelected(null)}
          onBook={() => {
            setBookingType("scheduled");
            setSuccessId(null);
            setBookingOpen(true);
          }}
        />
      )}
      {filterOpen && <FilterSheet onClose={() => setFilterOpen(false)} />}
      {bookingOpen && selected && (
        <BookingSheet
          creator={selected}
          successId={successId}
          bookingType={bookingType}
          onSuccess={async (payload) => {
            const booking = await addBooking({
              creatorId: selected.id,
              ...payload,
            });
            if (payload.bookingType === "instant") {
              const bookedCreator = selected;
              setBookingOpen(false);
              setSuccessId(null);
              setSelected(null);
              setInstantStatus({
                bookingId: booking.id,
                creator: bookedCreator,
                threadId: booking.threadId,
              });
              return;
            }
            setSuccessId(booking.id);
          }}
          onClose={() => {
            const goCampaigns = Boolean(successId);
            setBookingOpen(false);
            setSuccessId(null);
            if (goCampaigns) {
              setSelected(null);
              go("Campaigns");
            }
          }}
        />
      )}
      {statusPopup}

      <AnimatePresence>
      {activeFlow && (
        <PrototypeFlowScreen
          key={`${activeFlow.name}-${activeFlow.title ?? ""}`}
          flow={activeFlow}
          onClose={() => setActiveFlow(null)}
          balance={0}
          applicationSubmitted={false}
          campaignPublished={campaignPublished}
          paymentComplete={paymentComplete}
          notificationsRead={notificationsRead}
          onMarkNotificationsRead={() => setNotificationsRead(true)}
          onApply={() => {}}
          onPublishCampaign={(payload) => {
            void api
              .createCampaign({
                title: payload?.title || "Untitled campaign",
                deliverables: payload?.deliverables,
                type: "Instagram Reel",
                pay: "₹80,000",
              })
              .then(() => setCampaignPublished(true))
              .catch(() => setCampaignPublished(true));
          }}
          onCompletePayment={() => setPaymentComplete(true)}
          onWithdraw={() => {}}
        />
      )}
      </AnimatePresence>
    </div>
  );
}
