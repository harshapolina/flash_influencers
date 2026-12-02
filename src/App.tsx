import { FullOnboarding } from "./features/onboarding/FullOnboarding";
import { BrandApp } from "./features/brand/BrandApp";
import { CreatorApp } from "./features/creator/CreatorApp";
import { ChatProvider } from "./features/chat/ChatProvider";
import { AppStoreProvider, useAppStore } from "./store/AppStore";

function AuthGate() {
  const { state, completeOnboarding } = useAppStore();

  if (state.bootstrapping) {
    return (
      <div className="stage">
        <div className="mobile-app" style={{ display: "grid", placeItems: "center" }}>
          <p>Loading Orbitly…</p>
        </div>
      </div>
    );
  }

  if (!state.user) {
    return (
      <div className="stage">
        <div className="mobile-app">
          <FullOnboarding initialPhase="login" onFinish={completeOnboarding} />
        </div>
      </div>
    );
  }

  return (
    <ChatProvider>
      {state.role === "creator" ? <CreatorApp /> : <BrandApp />}
    </ChatProvider>
  );
}

export default function App() {
  return (
    <AppStoreProvider>
      <AuthGate />
    </AppStoreProvider>
  );
}
