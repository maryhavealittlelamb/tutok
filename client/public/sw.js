// Tutok service worker. It makes the app installable and lets the app shell open offline.
// It never stores API responses, because those are private to the signed-in user.
const VERSION = "tutok-__BUILD__"; // replaced with a build stamp by vite.config.js
const SHELL = ["/", "/favicon.svg", "/icon-192.png", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // fonts etc. go straight to the network
  if (url.pathname.startsWith("/api/")) return; // never cache account data

  // Pages: try the network first so updates show up, fall back to the saved shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put("/", copy));
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Scripts, styles and images have a new file name whenever they change, so saved copies are safe to reuse.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// Tapping a notification opens or focuses the app.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((list) => {
      if (!list.length) return self.clients.openWindow(url);
      // Open the page the notification is about (only the #part changes, so nothing reloads).
      return list[0].focus().then((c) => (c && "navigate" in c ? c.navigate(new URL(url, self.location.origin).href) : c));
    }),
  );
});

// A push message from the server (for example "Daily goal reached"), shown even when Tutok is closed.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Tutok", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || "tutok-goal",
      data: { url: data.url || "/" },
    }),
  );
});
