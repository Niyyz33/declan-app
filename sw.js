// Caches the app itself so it opens with no signal. Data always goes to the network (and the
// phone queue in app.js covers writes while offline).
const CACHE = 'declan-app-2027.01.02.0745'; // stamped by release.sh
const SHELL = ['./', 'vendor/qrcode.min.js', 'index.html', 'hq.html', 'consoles.js', 'consoles.html', 'consoles.css', 'manifest-consoles.webmanifest', 'icons/consoles-180.png', 'icons/consoles-192.png', 'icons/consoles-512.png', 'manifest-hq.webmanifest', 'icons/hq-180.png', 'icons/hq-192.png', 'icons/hq-512.png', 'deals.html', 'manifest-deals.webmanifest', 'icons/deals-180.png', 'icons/deals-192.png', 'icons/deals-512.png', 'melbourne.html', 'manifest-melbourne.webmanifest', 'sydney.html', 'manifest-sydney.webmanifest', 'sydney-iphone.html', 'perth.html', 'manifest-perth.webmanifest', 'perth.css', 'icons/logo-perth.png', 'icons/per-180.png', 'icons/per-192.png', 'icons/per-512.png', 'manifest-sydney-iphone.webmanifest', 'icons/logo-sydney.png', 'icons/syd-180.png', 'icons/syd-192.png', 'icons/syd-512.png', 'icons/logo-melbourne.png', 'icons/mel-180.png', 'icons/mel-192.png', 'icons/mel-512.png', 'styles.css', 'melbourne.css', 'va.html', 'va.css', 'va.js', 'va-core.js', 'manifest-va.webmanifest', 'icons/logo-parent.png', 'icons/va-180.png', 'icons/va-192.png', 'icons/va-512.png', 'app.js', 'deductions.js', 'statement.js', 'deals-rule.js', 'deals-ui.js', 'agreements.js', 'ship-guide.html', 'guide/box-small.jpg', 'guides.html', 'guide-start.html', 'guide-getin.html', 'guide-inspect.html', 'guide-safety.html', 'guide-meetup.html', 'guide-mint.html', 'guide-help.html', 'guide-sell.html', 'guide/sell-1-front-on.jpg', 'guide/sell-2-back.jpg', 'guide/sell-3-home.jpg', 'guide/sell-4-battery.jpg', 'guide/sell-5-screen-off.jpg', 'guide/sell-6-case-on.jpg', 'guide/sell-7-case-off.jpg', 'consoles-guides.html', 'consoles-guide-start.html', 'consoles-guide-check.html', 'consoles-guide-safe.html', 'consoles-guide-say.html', 'consoles-guide-photos.html', 'consoles-guide-list.html', 'consoles-guide-reply.html', 'consoles-guide-money.html', 'consoles-guide-wrong.html', 'consoles-guide.css', 'consoles-guide.js', 'motion.css', 'motion.js', 'guide.css', 'guide-kit.js', 'config.js', 'manifest.webmanifest', 'vendor/supabase.min.js', 'vendor/pulltorefresh.min.js', 'vendor/hq-extras.min.js', 'hq-plus.js', 'desktop.js', 'phoneart.js', 'desktop.css', 'icons/icon-192.png', 'icons/icon-180.png', 'icons/logo.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('declan-app') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase calls pass straight through
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('./'))));
});

// Push notifications (meetup booked / one hour to go).
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const icon = /deals\.html/.test(d.url || '') ? 'icons/deals-192.png' : 'icons/icon-192.png';
  const jobs = [self.registration.showNotification(d.title || 'Cash for Phones', { body: d.body || '', icon, badge: icon, tag: d.tag, data: { url: d.url || './' } })];
  // number on the Deals app icon (alerts not opened yet); the app corrects it every time it opens
  if (typeof d.badge === 'number' && self.navigator && self.navigator.setAppBadge) jobs.push(self.navigator.setAppBadge(d.badge).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});
// A tapped alert opens the right app on the right screen. The app that owns the link (hq.html or deals.html) gets it; if it is already open the link is handed over (and left in a small cache as a backup in case the page was frozen and misses the message), otherwise a new window opens straight on the link.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope);
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Most alerts are addressed to './' (the partner page). In HQ that page is hq.html, so send them there or nothing moves.
    const root = new URL('./', self.registration.scope).pathname;
    if (target.pathname === root || target.pathname === root + 'index.html') {
      let hq = cs.some(x => { try { return new URL(x.url).pathname === root + 'hq.html'; } catch (err) { return false; } });
      if (!hq) { try { const m = await (await caches.open('c4p-app')).match('home'); hq = !!m && (await m.text()) === 'hq.html'; } catch (err) { /* leave it */ } }
      if (hq) target.pathname = root + 'hq.html';
    }
    const c = cs.find(x => { try { return new URL(x.url).pathname === target.pathname; } catch (err) { return false; } });
    // left for the app to pick up: iPhone can freeze an open app (missing the message) or start a closed one without the link
    try { const cache = await caches.open('c4p-tap'); await cache.put('tap', new Response(JSON.stringify({ url: target.href, t: Date.now() }))); } catch (err) { /* the link below still goes */ }
    if (c) {
      try { c.postMessage({ type: 'deeplink', url: target.href }); } catch (err) { /* the backup covers it */ }
      try { return await c.focus(); } catch (err) { return self.clients.openWindow(target.href); }
    }
    return self.clients.openWindow(target.href);
  })());
});

// iOS can drop the alert registration; ask the open app to put it back (it also re-checks every time it opens)
self.addEventListener('pushsubscriptionchange', e => { e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.forEach(c => c.postMessage({ type: 'resub' })))); });
