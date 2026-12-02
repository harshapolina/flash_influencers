import { ChatThreadScreen } from "../chat/ChatThreadScreen";

export function CreatorChat({
  threadId,
  onBack,
}: {
  threadId: string;
  onBack: () => void;
}) {
  return <ChatThreadScreen threadId={threadId} onBack={onBack} />;
}
