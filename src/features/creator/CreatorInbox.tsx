import { InboxV2, type NewChatPerson } from "../chat/InboxV2";
import { EmptyArt, HeaderArt } from "./creatorArt";

export function CreatorInbox({
  onBack,
  onOpenThread,
  embedded = false,
}: {
  onBack: () => void;
  onOpenThread?: (threadId: string) => void;
  /** When true, inbox sits in the main tab shell (bottom nav visible). */
  embedded?: boolean;
}) {
  return (
    <InboxV2
      className={`creator-inbox-screen ${embedded ? "creator-inbox-embedded" : ""}`}
      onBack={embedded ? undefined : onBack}
      canOpen={(msg) => Boolean(msg.threadId && onOpenThread)}
      onOpen={(msg) => msg.threadId && onOpenThread?.(msg.threadId)}
      emptyText="When a brand books you, the chat thread opens here."
      heroArt={<HeaderArt variant="inbox" />}
      emptyArt={<EmptyArt kind="chat" />}
      newChat={
        onOpenThread
          ? {
              title: "Message a brand",
              hint: "Brands you’ve worked with on Orbitly",
              // Creators can message brands they already have a chat with.
              loadPeople: (messages) => {
                const seen = new Map<string, NewChatPerson>();
                for (const msg of messages) {
                  const name = msg.creatorName || msg.campaign || "Brand";
                  if (!msg.threadId || seen.has(name.toLowerCase())) continue;
                  seen.set(name.toLowerCase(), {
                    key: msg.threadId,
                    name,
                    image: msg.creatorImage,
                    subtitle: msg.campaign && msg.campaign !== name ? msg.campaign : undefined,
                  });
                }
                return [...seen.values()];
              },
              onPick: (person) => onOpenThread(person.key),
            }
          : undefined
      }
    />
  );
}
