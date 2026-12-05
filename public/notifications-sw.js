/* Orbitly notifications service worker: shows booking pop-ups when the app is closed. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Orbitly", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // The open app already shows its own pop-up for this; avoid a duplicate.
      if (windows.some((client) => client.visibilityState === "visible")) return;
      await self.registration.showNotification(data.title || "Orbitly", {
        body: data.body || "",
        icon: "/favicon.png",
        badge: "/favicon.png",
        tag: data.id || undefined,
        renotify: true,
        requireInteraction: data.kind === "booking_new",
        data: { bookingId: data.bookingId, kind: data.kind, id: data.id },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("/", self.location.origin);
  const { kind, bookingId } = event.notification.data || {};
  if (kind) target.searchParams.set("notify", kind);
  if (bookingId) target.searchParams.set("booking", bookingId);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        open.postMessage({ type: "notification-open", kind, bookingId });
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
