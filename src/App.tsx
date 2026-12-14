import { BookingNotifications, NOTIFICATION_OPEN_EVENT, type NotificationTarget } from "./components/BookingNotifications";
import type { AppNotification } from "./lib/api";
import { FullOnboarding } from "./features/onboarding/FullOnboarding";
import { SignIn } from "./features/onboarding/SignIn";
import { BrandApp } from "./features/brand/BrandApp";
import { CreatorApp } from "./features/creator/CreatorApp";
import { ChatProvider } from "./features/chat/ChatProvider";
import { CallLayer } from "./features/calls/CallScreen";
import { AppStoreProvider, useAppStore } from "./store/AppStore";
import { AccountStatusScreen } from "./features/account/AccountStatusScreen";
import { Suspense, lazy, useEffect, useState } from "react";
import { leaveAdminConsole, onAppModeChange, readAppMode } from "./lib/appMode";

// The admin console is its own bundle, loaded only on a device where someone opens it.
const InAppAdmin = lazy(() => import("./admin/InAppAdmin"));

function openFromNotification(target: NotificationTarget) {
  window.dispatchEvent(new CustomEvent<NotificationTarget>(NOTIFICATION_OPEN_EVENT, { detail: target }));
}

/** Creators already get a full-screen popup for instant requests (InstantBookingPopup). */
function creatorHasOwnPopup(notification: AppNotification) {
  return notification.kind === "booking_new" && /instant/i.test(notification.title);
}

function AuthGate() {
  const { state, completeOnboarding, refreshSession, resetSession } = useAppStore();

  if (state.bootstrapping) {
    return (
      <div className="stage">
        <div className="mobile-app" style={{ display: "grid", placeItems: "center" }}>
          <p>Loading TheHype…</p>
        </div>
      </div>
    );
  }

  if (!state.user) {
    return (
      <div className="stage">
        <div className="mobile-app">
          <SignIn />
        </div>
      </div>
    );
  }

  // New accounts set up their profile first (face check, social ownership for creators), then wait
  // for review. Until then the marketplace stays closed, so an unvetted profile is never shown.
  if (!state.onboardingDone) {
    const u = state.user;
    return (
      <div className="stage">
        <div className="mobile-app">
          <FullOnboarding
            key={u.id}
            initialPhase="role"
            initialRole={u.role === "creator" ? "creator" : "brand"}
            initialStep={u.onboardingPhase === "role" ? u.onboardingStep || 0 : 0}
            onFinish={(role) => completeOnboarding(role)}
            onSignOut={resetSession}
          />
        </div>
      </div>
    );
  }

  // Marketplace access needs an approved application and an active account. Suspended
  // accounts keep the app so they can finish active bookings; the server enforces the rest.
  const access = state.user.accountStatus ?? "restricted";
  if (state.onboardingDone && access !== "active" && access !== "suspended") {
    return <AccountStatusScreen user={state.user} onApproved={() => void refreshSession()} onSignOut={resetSession} />;
  }

  const isCreator = state.role === "creator";
  return (
    <ChatProvider>
      {isCreator ? <CreatorApp /> : <BrandApp />}
      {/* In-app calls ring on any screen; keyed so a new sign-in opens a fresh line. */}
      <CallLayer key={`call-${state.user.id}`} />
      {/* After the app, so its listener is ready for a notification tap on launch. */}
      <BookingNotifications
        key={state.user.id}
        onOpen={openFromNotification}
        skip={isCreator ? creatorHasOwnPopup : undefined}
      />
    </ChatProvider>
  );
}

export default function App() {
  const [mode, setMode] = useState(readAppMode);
  useEffect(() => onAppModeChange(() => setMode(readAppMode())), []);

  if (mode === "admin")
    return (
      <Suspense fallback={<div className="stage"><p style={{ margin: "auto" }}>Opening admin console…</p></div>}>
        <InAppAdmin onExit={leaveAdminConsole} />
      </Suspense>
    );

  return (
    <AppStoreProvider>
      <AuthGate />
    </AppStoreProvider>
  );
}
