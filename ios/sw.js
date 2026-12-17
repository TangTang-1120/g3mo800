const SHELL = 'g3ios-shell-v16';
const AUDIO = 'g3ios-audio-v1';
const SHARED_AUDIO = 'g3-audio-v1';
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png', './icons/brand-logo.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).catch(()=>{}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('g3ios-') && k !== SHELL && k !== AUDIO).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('.mp3')) { e.respondWith(audioFetch(req, url)); return; }
  e.respondWith(shellFetch(req, url));
});

async function shellFetch(req, url) {
  const cache = await caches.open(SHELL);
  const isNav = req.mode === 'navigate';
  const key = isNav ? './index.html' : req;
  // navigations: network-first so updates show on next open; offline falls back to cache
  if (!isNav) {
    const cached = await cache.match(key, {ignoreSearch: true});
    if (cached) return cached;
  }
  try {
    const res = await fetch(req, isNav ? {cache: 'no-cache'} : undefined);
    if (res && res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    const fallback = await cache.match(key, {ignoreSearch: true}) || await cache.match('./index.html');
    if (fallback) return fallback;
    throw err;
  }
}

async function audioFetch(req, url) {
  const cache = await caches.open(AUDIO);
  let cached = await cache.match(url.href, {ignoreSearch: true});
  if (!cached) {
    const shared = await caches.open(SHARED_AUDIO);
    cached = await shared.match(url.href, {ignoreSearch: true});
  }
  if (!cached) return fetch(req);
  const range = req.headers.get('range');
  if (!range) return cached;
  const buf = await cached.arrayBuffer();
  const size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : size - 1;
  if (isNaN(start)) start = 0;
  if (isNaN(end) || end >= size) end = size - 1;
  if (start > end || start >= size) {
    return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}});
  }
  const chunk = buf.slice(start, end + 1);
  return new Response(chunk, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(chunk.byteLength),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
      'Accept-Ranges': 'bytes'
    }
  });
}
