import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { ChatThreadScreen } from "./ChatThreadScreen";
import { useBackHandler } from "../../lib/backButton";

export type OpenChatTarget = {
  threadId?: string | null;
  peerCreatorId?: number | null;
  campaign?: string;
};

type ChatContextValue = {
  openChat: (target: OpenChatTarget) => void;
  closeChat: () => void;
  isOpen: boolean;
};

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<OpenChatTarget | null>(null);

  const openChat = useCallback((next: OpenChatTarget) => {
    if (!next.threadId && !next.peerCreatorId) return;
    setTarget(next);
  }, []);

  const closeChat = useCallback(() => setTarget(null), []);
  useBackHandler(closeChat, Boolean(target));

  const value = useMemo(
    () => ({ openChat, closeChat, isOpen: Boolean(target) }),
    [openChat, closeChat, target],
  );

  return (
    <ChatContext.Provider value={value}>
      {children}
      {target && (
        <div className="orbit-chat-layer">
          <ChatThreadScreen
            threadId={target.threadId}
            peerCreatorId={target.peerCreatorId}
            campaignHint={target.campaign}
            onBack={closeChat}
          />
        </div>
      )}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used within ChatProvider");
  return ctx;
}
