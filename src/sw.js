// The small file beside the page. It has no keys, no names and no messages: it shows "something new" when a server rings, and keeps the last page for when no server answers.
const KEPT = 'page', INFO = '/push-info';          // INFO: what the page puts there with client.pushInfo(): the name of this device at each server
addEventListener('install', (e) => { skipWaiting(); e.waitUntil(Promise.race([latest(), slow(20_000)]).catch(() => {})); });          // the first visit was before this file: without its page here, the second could not do without a network
addEventListener('activate', (e) => e.waitUntil(clients.claim()));

/** The page always comes from the server. Only when no good answer comes, the last one is shown, and it can ask which it got. */
const old = new Set(), slow = (ms) => new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms));
async function latest() { const r = await fetch('/chat.html', { cache: 'no-cache', credentials: 'omit' }); if (!r.ok || r.redirected || !/^text\/html/.test(r.headers.get('content-type') || '')) throw new Error('no page: ' + r.status); await (await caches.open(KEPT)).put('/chat.html', r.clone()).catch(() => {}); return r; }          // no room for the copy is no reason to show an old page
async function page(e) {
  const had = await (await caches.open(KEPT)).match('/chat.html'), fresh = latest();
  if (!had) return fresh; e.waitUntil(fresh.catch(() => {}));
  try { return await Promise.race([fresh, slow(6000)]); } catch { old.add(e.resultingClientId); return had; }
}
addEventListener('fetch', (e) => { const u = new URL(e.request.url); if (e.request.mode === 'navigate' && e.request.method === 'GET' && u.origin === location.origin && (u.pathname === '/' || u.pathname === '/chat.html')) e.respondWith(page(e)); });
addEventListener('message', (e) => { if (e.data === 'which page') e.ports[0]?.postMessage(old.has(e.source?.id) ? 'kept' : 'fresh'); });

/** { id } in Binson, by hand: this file has no other with it. id: 16 bytes in base64url. */
const rung = (id) => Uint8Array.from([0x40, 0x14, 2, 0x69, 0x64, 0x18, 16, ...atob(id.replace(/-/g, '+').replace(/_/g, '/')).split('').map((c) => c.charCodeAt(0)), 0x41]);

/** A picture with nothing in it. An Android phone shows the app's own icon beside what we send, so ours stood there twice; and with none at all Chrome draws a letter in its place. */
const NONE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQMAAADYVuV7AAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAABJJREFUeNpjYBgFo2AUjILhCQAE4AAB+I3MKgAAAABJRU5ErkJggg==';
/** The push is empty: nothing in it can be trusted or shown. An iPhone wants something shown each time, or it ends the subscription. */
addEventListener('push', (e) => e.waitUntil((async () => {
  await registration.showNotification(/Android|iPhone|iPad/.test(navigator.userAgent) ? '__SHORT__' : '__NAME__', { body: 'Something new', tag: 'new', renotify: true, icon: /Android/.test(navigator.userAgent) ? NONE : '/icon-192.png', badge: '/icon-96.png' });
  const i = await (await (await caches.open(KEPT)).match(INFO))?.json(); await Promise.allSettled((i?.rung || []).map(([s, id]) => fetch(s + '/v2/rung', { method: 'POST', headers: { 'content-type': 'application/x-binson' }, body: rung(id), credentials: 'omit', referrerPolicy: 'no-referrer' })));
})()));
addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil((async () => { const l = await clients.matchAll({ type: 'window', includeUncontrolled: true }), w = l.find((x) => new URL(x.url).pathname === '/chat.html') || l[0]; if (w) return w.focus(); return clients.openWindow('/chat.html'); })()); });
