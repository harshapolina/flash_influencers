import { InboxV2 } from "../chat/InboxV2";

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
    />
  );
}
