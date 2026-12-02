import { useEffect } from "react";
import { useAppStore } from "../../store/AppStore";
import { useChat } from "../chat/ChatProvider";
import { InboxV2 } from "../chat/InboxV2";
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
    />
  );
}
