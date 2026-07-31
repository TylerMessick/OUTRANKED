/* OUTRANKED service worker — install eligibility, offline fallback, push */
const CACHE = "outranked-v1";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.add("/")).catch(()=>{}));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await clients.claim();
  })());
});

/* network-first for navigations so deploys are never stale; cached shell if offline */
self.addEventListener("fetch", e => {
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then(r => { caches.open(CACHE).then(c => c.put("/", r.clone())); return r; })
        .catch(() => caches.match("/"))
    );
  }
});

/* ---- PUSH (Apple Web Push works on iOS 16.4+ when installed to Home Screen) ---- */
self.addEventListener("push", e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data && e.data.text() }; }
  const title = data.title || "OUTRANKED";
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || "New activity on the net.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || "outranked",
    data: { url: data.url || "/" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) { if ("focus" in w) { w.focus(); w.navigate(url); return; } }
    clients.openWindow(url);
  })());
});
