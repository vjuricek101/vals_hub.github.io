// val's hub service worker (round 28): faster repeat visits. GitHub Pages lets browsers keep files for only 10 minutes,
// so without this every visit re-asks for every script. What it does, for GET requests only:
//   assets/*  (hashed names: a new deploy means new names) → from the cache once fetched; never stale.
//   the page itself and other site files                   → network first (a new deploy shows at once), cache offline.
//   Google Fonts                                           → from the cache, refreshed in the background.
// Never: other origins (planner sync, private course pages), non-GET requests, anything with a Range header (video).
// Planner data lives in localStorage / Supabase, not here. Visiting with ?nosw unregisters this worker (main.js).
const V = 'v1';
const ASSETS = `hub-assets-${V}`, PAGES = `hub-pages-${V}`, FONTS = `hub-fonts-${V}`;
const KEEP = [ASSETS, PAGES, FONTS];
const MAX_ASSETS = 120;   // old deploys' files roll off the end

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('hub-') && !KEEP.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const scope = new URL(self.registration.scope);
const isFont = (u) => u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (isFont(url)) { e.respondWith(fontFirst(req, e)); return; }
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.startsWith(`${scope.pathname}assets/`) && !url.pathname.endsWith('.map')) { e.respondWith(cacheFirst(req)); return; }
  if (req.mode === 'navigate' || /\.(html|jpg|png|svg|webp)$/.test(url.pathname) || url.pathname === scope.pathname) e.respondWith(networkFirst(req));
});

async function cacheFirst(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') {
    await cache.put(req, res.clone());
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - MAX_ASSETS; i++) await cache.delete(keys[i]);
  }
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    throw err;
  }
}

async function fontFirst(req, e) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(req);
  const fresh = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; });
  if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
  return fresh;
}
