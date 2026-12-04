/* Orb service worker: works offline, opens Orb from a notification, and (Android) sends the daily reminder */
const VERSION = "orb-v33";
const CORE = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "maskable-512.png", "apple-touch-icon.png", "favicon.png", "archivo.woff2"];
const DATA = "orbit-data";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate") {   // newest version when online, saved copy when offline
    e.respondWith(fetch(req.url, { cache:"no-cache", credentials:"same-origin" }).then(r => { const cp = r.clone(); caches.open(VERSION).then(c => c.put("index.html", cp)); return r; })
      .catch(() => caches.match("index.html")));
    return;
  }
  if (url.origin === location.origin || url.hostname.endsWith("gstatic.com") || url.hostname.endsWith("googleapis.com")) {
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") { const cp = r.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type:"window", includeUncontrolled:true }).then(cs => {
    for (const c of cs) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow("./");
  }));
});

/* Android, installed app: the browser wakes this roughly once a day. Same rule as the calendar: only if today has a reminder. */
self.addEventListener("periodicsync", e => { if (e.tag === "orbit-daily") e.waitUntil(dailyReminder()); });
function localISO(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
async function dailyReminder() {
  const c = await caches.open(DATA), r = await c.match("agenda.json"); if (!r) return;
  const a = await r.json(), now = new Date(), today = localISO(now);
  if (a.lastNudge === today || now.getHours() < 7) return;
  const hit = (a.reminders || []).find(x => x.date === today); if (!hit) return;
  await self.registration.showNotification(hit.title, { body:hit.body, icon:"icon-192.png", badge:"icon-192.png", tag:"orb-daily" });
  a.lastNudge = today;
  await c.put("agenda.json", new Response(JSON.stringify(a), { headers:{ "Content-Type":"application/json" } }));
}
