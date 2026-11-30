const CACHE_NAME = 'nina-erp-v3';
const FONT_CACHE = 'nina-erp-fonts-v1';
const DYNAMIC_CACHE = 'nina-erp-dynamic-v3';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/official/',
  '/cash/',
  '/admin/',
  '/manifest-official.json',
  '/manifest-cash.json',
  '/manifest-admin.json',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png'
];

// Install Event - Pre-cache essential app shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[PWA SW] Pre-caching core app shell');
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[PWA SW] Non-fatal precache notice in dev:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate Event - Clean up old cache storage
self.addEventListener('activate', (event) => {
  const currentCaches = [CACHE_NAME, FONT_CACHE, DYNAMIC_CACHE];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (!currentCaches.includes(cacheName)) {
            console.log('[PWA SW] Deleting obsolete cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event - Offline-First Caching Strategy
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Security, Dev & Data Integrity: Never cache API calls, Vite HMR, or TypeScript dev modules
  if (
    url.pathname.startsWith('/api') || 
    url.port === '8000' ||
    url.pathname.includes('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.includes('/node_modules/') ||
    url.pathname.endsWith('.tsx') ||
    url.pathname.endsWith('.ts') ||
    url.search.includes('?v=') ||
    url.search.includes('?t=') ||
    url.search.includes('?import')
  ) {
    return; // Pass through to network directly without caching
  }

  // 1. Google Fonts Caching (fonts.googleapis.com & fonts.gstatic.com)
  if (url.origin.includes('fonts.googleapis.com') || url.origin.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) => {
        return cache.match(event.request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          return fetch(event.request).then((networkResponse) => {
            if (networkResponse.status === 200) {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          }).catch(() => cachedResponse);
        });
      })
    );
    return;
  }

  // Backend and other cross-origin requests must pass through without caching.
  if (url.origin !== self.location.origin) return;

  // 2. Skip non-http/https (chrome-extension, blob, etc)
  if (!url.protocol.startsWith('http')) return;

  // 3. Navigation requests (HTML SPA Routing) -> Network-First (for dev/online updates), fallback to cached /index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', responseClone));
          }
          return networkResponse;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // 4. Static Assets (JS, CSS, SVGs, Images) -> Cache-First, update background
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // Asynchronously update in background if online
        fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(DYNAMIC_CACHE).then((cache) => cache.put(event.request, networkResponse));
          }
        }).catch(() => {/* offline, silently rely on cache */});

        return cachedResponse;
      }

      // If not in cache, fetch from network and add to dynamic cache
      return fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(DYNAMIC_CACHE).then((cache) => cache.put(event.request, responseToCache));
        }
        return networkResponse;
      }).catch(() => {
        // Offline fallback for image assets if missing
        if (event.request.destination === 'image') {
          return caches.match('/icon.svg');
        }
      });
    })
  );
});

// Skip waiting message
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
