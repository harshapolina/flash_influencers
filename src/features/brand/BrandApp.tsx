import { useEffect, useMemo, useState } from "react";
import { CreatorDetail } from "../../components/sheets/CreatorDetail";
import { FilterSheet } from "../../components/sheets/FilterSheet";
import { BookingSheet } from "../../components/sheets/BookingSheet";
import { ScheduleCartSheet } from "../../components/sheets/ScheduleCartSheet";
import { PrototypeFlowScreen } from "../flows";
import { api } from "../../lib/api";
import { useAppStore } from "../../store/AppStore";
import type { AppFlow, BookingType, BrandTab, Creator } from "../../types";
import type { ConfirmedLocation } from "../maps";
import { BrandHomeV2 } from "./BrandHomeV2";
import { CampaignScreen } from "./CampaignScreen";
import { ExploreScreen } from "./ExploreScreen";
import { InboxScreen } from "./InboxScreen";
import { BottomNav, ProfileScreen } from "./screens";

export function BrandApp() {
  const { state, toggleLike, filterCreators, addBooking, refreshBookings } = useAppStore();
  const [tab, setTab] = useState<BrandTab>("Home");
  const [selected, setSelected] = useState<Creator | null>(null);
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingType, setBookingType] = useState<BookingType>("scheduled");
  const [bookingLocation, setBookingLocation] = useState<Partial<ConfirmedLocation> | null>(null);
  const [cartMode, setCartMode] = useState(false);
  const [scheduledDayLabel, setScheduledDayLabel] = useState("Tomorrow");
  const [cartOpen, setCartOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [successId, setSuccessId] = useState<string | null>(null);
  const [cartToast, setCartToast] = useState("");
  const [activeFlow, setActiveFlow] = useState<AppFlow | null>(null);
  const [campaignPublished, setCampaignPublished] = useState(false);
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const [inboxCreatorId, setInboxCreatorId] = useState<number | null>(null);

  const refreshCartCount = async () => {
    try {
      const data = await api.getCart();
      setCartCount(data.count);
    } catch {
      setCartCount(0);
    }
  };

  useEffect(() => {
    void refreshCartCount();
  }, [tab]);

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

  const openFlow = (flow: AppFlow) => setActiveFlow({ ...flow, role: flow.role || "brand" });

  return (
    <div className="stage">
      <div className="mobile-app">
        {tab === "Home" && (
          <BrandHomeV2
            onExplore={() => go("Explore")}
            onCampaigns={() => go("Campaigns")}
            onProfile={() => go("Profile")}
            onInbox={() => go("Inbox")}
            onCreator={setSelected}
            onOpen={openFlow}
            onOpenFlow={openFlow}
            onBookInstant={(creator, location) => {
              setSelected(creator);
              setBookingType("instant");
              setCartMode(false);
              setBookingLocation(location ?? null);
              setSuccessId(null);
              setBookingOpen(true);
            }}
            onScheduleBook={(creator, location, day) => {
              setSelected(creator);
              setBookingType("scheduled");
              setCartMode(true);
              setScheduledDayLabel(day || "Tomorrow");
              setBookingLocation(location ?? null);
              setSuccessId(null);
              setBookingOpen(true);
            }}
            scheduleCartCount={cartCount}
            onOpenScheduleCart={() => setCartOpen(true)}
          />
        )}
        {tab === "Explore" && (
          <ExploreScreen
            creators={creators}
            query={query}
            setQuery={setQuery}
            liked={state.likedIds}
            onLike={(id) => {
              void toggleLike(id);
            }}
            onCreator={setSelected}
            onFilter={() => setFilterOpen(true)}
            onOpen={openFlow}
            onOpenFlow={openFlow}
          />
        )}
        {tab === "Campaigns" && (
          <CampaignScreen
            onOpen={openFlow}
            onOpenFlow={openFlow}
            campaignPublished={campaignPublished}
            paymentComplete={paymentComplete}
            onChat={(_threadId, creatorId) => {
              go("Inbox");
              setSelected(null);
              // Inbox opens with creator via initialCreatorId through local state
              setInboxCreatorId(creatorId);
            }}
          />
        )}
        {tab === "Inbox" && (
          <InboxScreen
            initialCreatorId={inboxCreatorId}
            onOpen={openFlow}
            onCloseChat={() => setInboxCreatorId(null)}
          />
        )}
        {tab === "Profile" && <ProfileScreen onOpenFlow={openFlow} />}
        <BottomNav active={tab} onChange={go} />
      </div>

      {selected && !bookingOpen && (
        <CreatorDetail
          creator={selected}
          liked={state.likedIds.includes(selected.id)}
          onLike={() => {
            void toggleLike(selected.id);
          }}
          onClose={() => setSelected(null)}
          onBook={() => {
            setBookingType("scheduled");
            setCartMode(false);
            setBookingLocation(null);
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
          initialLocation={bookingLocation}
          onSuccess={async (payload) => {
            if (cartMode) {
              await api.addCartItem({
                creatorId: selected.id,
                deliverable: payload.deliverable,
                price: payload.price,
                date: payload.date || scheduledDayLabel,
                location: payload.location,
                destinationLat: payload.destinationLat,
                destinationLon: payload.destinationLon,
                destinationBuilding: payload.destinationBuilding,
                destinationFloor: payload.destinationFloor,
                destinationLandmark: payload.destinationLandmark,
              });
              await refreshCartCount();
              setCartToast("Added to schedule cart");
              setBookingOpen(false);
              setSelected(null);
              setBookingLocation(null);
              setCartMode(false);
              return;
            }
            const booking = await addBooking({
              creatorId: selected.id,
              ...payload,
            });
            setSuccessId(booking.id);
          }}
          onClose={() => {
            const goCampaigns = Boolean(successId);
            setBookingOpen(false);
            setBookingLocation(null);
            setSuccessId(null);
            setCartMode(false);
            if (goCampaigns) {
              setSelected(null);
              go("Campaigns");
            }
          }}
        />
      )}
      {cartOpen && (
        <ScheduleCartSheet
          onClose={() => setCartOpen(false)}
          onSubmitted={() => {
            void refreshCartCount();
            void refreshBookings();
            go("Campaigns");
          }}
        />
      )}
      {cartToast ? (
        <div className="flow-toast" onAnimationEnd={() => setCartToast("")}>
          {cartToast}
        </div>
      ) : null}

      {activeFlow && (
        <PrototypeFlowScreen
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
    </div>
  );
}
