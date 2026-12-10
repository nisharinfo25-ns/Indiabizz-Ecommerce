const CACHE_NAME = 'indiabizz-static-v1';
const PUBLIC_ASSETS = [
  '/offline.html',
  '/brand/logo.png',
  '/brand/icon-192.png',
  '/brand/icon-512.png',
  '/brand/icon-512-maskable.png',
  '/favicon.ico',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PUBLIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // NEVER cache API calls, Supabase endpoints, private customer/seller routes, or sensitive data
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/seller') ||
    url.pathname.startsWith('/orders') ||
    url.pathname.startsWith('/account') ||
    url.pathname.startsWith('/cart') ||
    url.pathname.startsWith('/checkout') ||
    url.pathname.startsWith('/wishlist') ||
    url.pathname.startsWith('/notifications')
  ) {
    return;
  }

  // Static brand assets: cache-first
  if (url.pathname.startsWith('/brand/') || url.pathname === '/favicon.ico') {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  // Navigation fallback when completely offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/offline.html'))
    );
  }
});
