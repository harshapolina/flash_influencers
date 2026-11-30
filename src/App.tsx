import { useEffect, useRef } from "react";
import { FullOnboarding } from "./features/onboarding/FullOnboarding";
import { BrandApp } from "./features/brand/BrandApp";
import { CreatorApp } from "./features/creator/CreatorApp";
import { api } from "./lib/api";
import { registerForPush, showLocalNotification } from "./lib/push";
import { connectRealtime, disconnectRealtime } from "./lib/realtime";
import { AppStoreProvider, useAppStore } from "./store/AppStore";

function AuthGate() {
  const { state, completeOnboarding } = useAppStore();
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!state.onboardingDone) return;
    void registerForPush();
    void connectRealtime();
    return () => disconnectRealtime();
  }, [state.onboardingDone, state.role]);

  useEffect(() => {
    if (!state.onboardingDone || state.role !== "brand") return;
    let cancelled = false;
    let primed = false;
    const poll = async () => {
      try {
        const data = await api.listNotifications();
        if (cancelled) return;
        if (!primed) {
          for (const n of data.notifications) seenRef.current.add(n.id);
          primed = true;
          return;
        }
        for (const n of data.notifications) {
          if (!n.unread || seenRef.current.has(n.id)) continue;
          seenRef.current.add(n.id);
          showLocalNotification(n.title, n.body);
        }
      } catch {
        /* ignore */
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 12000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [state.onboardingDone, state.role]);

  if (state.bootstrapping) {
    return (
      <div className="stage">
        <div className="mobile-app" style={{ display: "grid", placeItems: "center" }}>
          <p>Loading Orbitly…</p>
        </div>
      </div>
    );
  }

  if (!state.onboardingDone) {
    return (
      <div className="stage">
        <div className="mobile-app">
          <FullOnboarding onFinish={completeOnboarding} />
        </div>
      </div>
    );
  }

  if (state.role === "creator") return <CreatorApp />;
  return <BrandApp />;
}

export default function App() {
  return (
    <AppStoreProvider>
      <AuthGate />
    </AppStoreProvider>
  );
}
