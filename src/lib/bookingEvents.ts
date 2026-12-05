/**
 * App-wide requests to open a live booking or its chat. Home cards fire them; the app shell, which owns the
 * booking popup and the chat screen, listens.
 */
const OPEN_BOOKING = "orbitly:open-booking";
const OPEN_CHAT = "orbitly:open-chat";

export type OpenChatDetail = { threadId: string; bookingId: string; creatorId?: number };

export const openLiveBooking = (bookingId: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_BOOKING, { detail: { bookingId } }));

export const openBookingChat = (detail: OpenChatDetail) => window.dispatchEvent(new CustomEvent(OPEN_CHAT, { detail }));

export function onOpenLiveBooking(handler: (bookingId: string) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<{ bookingId: string }>).detail.bookingId);
  window.addEventListener(OPEN_BOOKING, listener);
  return () => window.removeEventListener(OPEN_BOOKING, listener);
}

const CHANGED = "orbitly:booking-changed";

/** A live update arrived for a booking (new request, accept, trip, codes…): screens reload it straight away. */
export const announceBookingChanged = (bookingId?: string) =>
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: { bookingId } }));

export function onBookingChanged(handler: (bookingId?: string) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<{ bookingId?: string }>).detail?.bookingId);
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

export function onOpenBookingChat(handler: (detail: OpenChatDetail) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<OpenChatDetail>).detail);
  window.addEventListener(OPEN_CHAT, listener);
  return () => window.removeEventListener(OPEN_CHAT, listener);
}
