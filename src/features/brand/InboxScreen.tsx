import { useEffect } from "react";
import { useAppStore } from "../../store/AppStore";
import { useChat } from "../chat/ChatProvider";
import { InboxV2 } from "../chat/InboxV2";
import { EmptyArt, HeaderArt } from "../creator/creatorArt";
import { api } from "../../lib/api";
import type { AppFlow } from "../../types";

export function InboxScreen({
  initialCreatorId = null,
}: {
  initialCreatorId?: number | null;
  onCloseChat?: () => void;
  onOpen?: (flow: AppFlow) => void;
} = {}) {
  const { state } = useAppStore();
  const { openChat } = useChat();

  useEffect(() => {
    if (initialCreatorId) {
      openChat({ peerCreatorId: initialCreatorId, campaign: "Direct message" });
    }
  }, [initialCreatorId, openChat]);

  return (
    <InboxV2
      className="brand-inbox-v2"
      // A brand can open a thread, or start one with the creator directly.
      canOpen={(msg) => Boolean(msg.threadId || msg.creatorId)}
      onOpen={(msg) =>
        openChat({
          threadId: msg.threadId,
          peerCreatorId: msg.threadId ? undefined : msg.creatorId,
          campaign: msg.campaign,
        })
      }
      // Creators' live profile photos (from their connected accounts) when we have them.
      imageFor={(msg) => state.creatorsCache.find((c) => c.id === msg.creatorId)?.image}
      emptyText="When creators reply to bookings or campaigns, threads show up here."
      heroArt={<HeaderArt variant="inbox" />}
      emptyArt={<EmptyArt kind="chat" />}
      newChat={{
        title: "New chat",
        hint: "Message any creator on TheHype",
        // Fresh, unfiltered list (the home screen's cache may hold filtered results).
        loadPeople: async () => {
          const { creators } = await api.listCreators({
            query: "",
            category: "all",
            city: "All",
            niche: "For you",
            minFollowers: 0,
            maxFollowers: 10_000_000,
            availableOnly: false,
            savedOnly: false,
            sort: "match",
          });
          return creators.map((c) => ({
            key: String(c.id),
            name: c.name,
            image: c.image,
            subtitle: [c.niche, c.city].filter(Boolean).join(" · "),
          }));
        },
        onPick: (person) => openChat({ peerCreatorId: Number(person.key), campaign: "Direct message" }),
      }}
    />
  );
}
