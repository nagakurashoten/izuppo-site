'use strict';
// 電波の弱い場所でも、一度開いたガイドを読めるようにする
const SHELL = 'izuppo-shell-v2', PHOTOS = 'izuppo-photos-v1', MAX_PHOTOS = 400;
const FILES = ['./', 'style.css', 'common.js', 'guide.js', 'manifest.webmanifest', 'icon-192.png', 'data/spots.json']
  .map(f => new URL(f, self.location).href);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('izuppo-') && k !== SHELL && k !== PHOTOS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function cacheFirst(req, name) {
  const c = await caches.open(name), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.status === 200) {
    await c.put(req, r.clone());
    if (name === PHOTOS) {
      const ks = await c.keys();
      await Promise.all(ks.slice(0, Math.max(0, ks.length - MAX_PHOTOS)).map(k => c.delete(k)));
    }
  }
  return r;
}
async function networkFirst(req) {
  const c = await caches.open(SHELL);
  try {
    const r = await fetch(req, { cache: 'no-cache' });
    if (r.status === 200) c.put(req, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(req);
    if (hit) return hit;
    throw err;
  }
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === 'https://unpkg.com') return e.respondWith(cacheFirst(e.request, SHELL));
  if (u.origin !== location.origin) return;
  if (u.pathname.includes('/media/') && u.pathname.endsWith('.jpg')) return e.respondWith(cacheFirst(e.request, PHOTOS));
  if (FILES.includes(u.origin + u.pathname)) e.respondWith(networkFirst(e.request));
});