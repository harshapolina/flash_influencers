import { useCallback, useEffect, useState } from "react";
import { api, type SocialAccount } from "./api";
import { useAppStore } from "../store/AppStore";

export type SocialPlatform = "instagram" | "youtube";
type AccountMap = Partial<Record<SocialPlatform, SocialAccount>>;

function readSocial(profile?: Record<string, unknown>): AccountMap {
  const social = profile?.social;
  return social && typeof social === "object" ? (social as AccountMap) : {};
}

/** Real Instagram / YouTube connections for the signed-in user (creator or brand).
 *  Data comes from the server, which reads the platforms directly. */
export function useSocialAccounts(enabled = true) {
  const { refreshSession } = useAppStore();
  const [accounts, setAccounts] = useState<AccountMap>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<SocialPlatform | null>(null);
  const [error, setError] = useState("");

  const apply = useCallback(
    (profile?: Record<string, unknown>) => {
      setAccounts(readSocial(profile));
      setLoaded(true);
      refreshSession().catch(() => {});
    },
    [refreshSession],
  );

  const load = useCallback(() => {
    api
      .me()
      .then(({ user }) => {
        setAccounts(readSocial(user.profile));
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    load();
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "orbitly-instagram") return;
      setBusy(null);
      if (event.data.ok) {
        setError("");
        load();
        refreshSession().catch(() => {});
      } else if (event.data.error) {
        setError(String(event.data.error));
      }
    };
    // Meta's login pages cut the popup's link back to this window, so the message
    // above can be lost. Re-read accounts whenever the person comes back here.
    const onFocus = () => load();
    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, load, refreshSession]);

  const run = async (platform: SocialPlatform, task: () => Promise<void>) => {
    setBusy(platform);
    setError("");
    try {
      await task();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const connectInstagram = async () => {
    setBusy("instagram");
    setError("");
    try {
      const { url } = await api.instagramAuthUrl();
      const popup = window.open(url, "orbitly-instagram", "popup,width=480,height=760");
      if (!popup) {
        window.location.href = url;
        return;
      }
      const timer = window.setInterval(() => {
        if (!popup.closed) return;
        window.clearInterval(timer);
        setBusy(null);
        load();
      }, 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Instagram did not open");
      setBusy(null);
    }
  };

  const connectYouTube = (handle: string) =>
    run("youtube", async () => {
      const { user } = await api.connectSocial({ platform: "youtube", handle: handle.trim() });
      apply(user.profile);
    });

  const sync = (platform: SocialPlatform) =>
    run(platform, async () => {
      const { user } = await api.refreshSocial(platform);
      apply(user.profile);
    });

  const disconnect = (platform: SocialPlatform) =>
    run(platform, async () => {
      const { user } = await api.disconnectSocial(platform);
      apply(user.profile);
    });

  return { accounts, loaded, busy, error, setError, connectInstagram, connectYouTube, sync, disconnect };
}
