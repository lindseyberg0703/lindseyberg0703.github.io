/* Service worker: laat foto's zien en houdt de app snel. */
const SHELL = 'planner-shell-v2', PICS = 'planner-photos-v1', META = 'planner-meta';
const FILES = ['/', '/index.html', '/shim.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/jellycat/', '/jellycat/index.html'];

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES).catch(() => {}))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, PICS, META].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

let auth = null;
async function getAuth() {
  if (auth) return auth;
  const r = await (await caches.open(META)).match('/__auth');
  if (r) auth = await r.json();
  return auth;
}
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'auth') {
    auth = e.data;
    e.waitUntil(caches.open(META).then(c => c.put('/__auth', new Response(JSON.stringify(auth)))));
  }
});

async function photo(req, id) {
  const cache = await caches.open(PICS);
  const hit = await cache.match('/_blob/' + id);
  if (hit) return hit;
  const a = await getAuth();
  if (!a || !a.token) return new Response('', { status: 404 });
  const r = await fetch(a.url + '/storage/v1/object/authenticated/photos/' + a.uid + '/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + a.token, apikey: a.key } });
  if (r.ok) { cache.put('/_blob/' + id, r.clone()); }
  return r;
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  const m = u.pathname.match(/^\/_blob\/([A-Za-z0-9_-]+)/);
  if (m) { e.respondWith(photo(e.request, m[1])); return; }
  /* eerst het netwerk (nieuwste versie), anders uit de cache (offline) */
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('/index.html'))));
});
