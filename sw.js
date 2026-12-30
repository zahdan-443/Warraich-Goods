/* ==========================================================================
   Driver Dost - Production Progressive Web App Service Worker (v4.0)
   Features:
   - Complete Offline App Shell & Full Pre-caching (JS, CSS, HTML, Media)
   - Resilient Cache-First Architecture for Offline Instant Launch
   - Navigation Fallback directly to Cached SPA App Shell (No Blocking Error Screens)
   - Map Tile Caching (OSRM, OpenStreetMap, CartoDB) with Transparent Offline Tile Fallback
   - Dynamic Asset Discovery on Service Worker Install
   - Background Sync for Offline Documents, Ledger & Transport Records
   - Web Push Alerts & Notification Management
   ========================================================================== */

const CACHE_NAME = 'driver-dost-1.3.6-mya8hfp4';
const TILE_CACHE_NAME = 'driver-dost-tiles-v2';
const MAX_CACHED_TILES = 350;

// Core static assets always available locally
const CORE_STATIC_ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'logo.png',
  'app-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-192-maskable.png',
  'icon-512-maskable.png',
  'screenshot-mobile.png',
  'screenshot-desktop.png',
  'trip-icon.png',
  'ledger-icon.png',
  'gari-hisaab-icon.png',
  'toll-icon.png',
  'map-icon.png',
  'dashcam-icon.png',
  'quick-ops-icon.png',
  'vehicle-icon.png',
  'license-icon.png',
  'echallan-icon.png',
  'trip-icon-en.jpg',
  'ledger-icon-en.jpg',
  'vehicle-account-icon-en.jpg',
  'toll-icon-en.jpg',
  'map-icon-en.jpg',
  'vehicle-check-icon-en.jpg',
  'license-check-icon-en.jpg',
  'echallan-icon-en.jpg',
  'safar-diary-icon.png',
  'scan-me-qr.png',
  'splash.png',
  'warraich-card.png'
];

// Production build chunks injected during build step (vite build -> sync-android-assets.js)
const BUILD_ASSETS = [
    './assets/AboutUsView-pNp1xN3k.js',
  './assets/AddaPanelView-DdpmI7Id.js',
  './assets/BiltyView-DBGJ_7Az.js',
  './assets/DashcamView-sTlckUen.js',
  './assets/DriversView-Ct_3JKJW.js',
  './assets/FuelLogView-CFMKLBC7.js',
  './assets/LedgerView-DnvZ6UN8.js',
  './assets/MapView-B8_NVfU4.js',
  './assets/MapView-CIGW-MKW.css',
  './assets/MiniMazdaWorkspace-C9thUzOK.js',
  './assets/MunshiFloatingDrawer-CEI9_S7Y.js',
  './assets/MunshiView-ClKb5fnc.js',
  './assets/NavigationView-D9uRxewj.js',
  './assets/PrivacyPolicyView-tp0lrbkJ.js',
  './assets/RoutesView-B0KCwpvz.js',
  './assets/TollPlazaView-CF8wWr83.js',
  './assets/TripCostView-Df__MnPt.js',
  './assets/VehicleAccountView-DqqZQzPk.js',
  './assets/VehiclesView-CUtx7JnX.js',
  './assets/VerifyView-B1unSDOM.js',
  './assets/biltyArtwork-DUQN1cSU.js',
  './assets/bilty_watermark_bg_1794821577675-BFAqost0.jpg',
  './assets/index-ClM9H_sG.css',
  './assets/index-DcNicE_J.js',
  './assets/keyboardShortcuts-BlyaVO9y.js',
  './assets/mapRoutes-CcBGB7AD.js',
  './assets/mazda_stamp_sketch-CeWHwI4a.jpg',
  './assets/pdfGenerator-DccJ1FWN.js',
  './assets/pdfHelper-ljG5Va6Z.js',
  './assets/vendor-firebase-DCixyB04.js',
  './assets/vendor-pdf-J50LOUPZ.js',
  './assets/vendor-react-CP6Wy6OZ.js',
  './assets/web-BaxSRdFD.js',
  './assets/web-C7LWMOgc.js',
  './assets/web-DUM19rz1.js',
  './assets/web-FctJwtof.js'
];

// 1. Install Event: Precache All Shell Assets + Parse HTML for Vite Bundles
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const allToCache = Array.from(new Set([...CORE_STATIC_ASSETS, ...BUILD_ASSETS]));

      // Pre-cache known static & build assets with retry for transient mobile glitches
      const failedUrls = [];
      await Promise.allSettled(
        allToCache.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'no-cache' });
            if (res && (res.status === 200 || res.type === 'opaque')) {
              await cache.put(url, res);
            } else {
              failedUrls.push(url);
            }
          } catch (e) {
            failedUrls.push(url);
          }
        })
      );
      if (failedUrls.length > 0 && failedUrls.length <= 24) {
        await Promise.allSettled(
          failedUrls.map(async (url) => {
            try {
              const res = await fetch(url);
              if (res && (res.status === 200 || res.type === 'opaque')) {
                await cache.put(url, res);
              }
            } catch (e) {}
          })
        );
      }

      // Fetch and cache index.html under multiple canonical keys
      try {
        const indexRes = await fetch('./index.html', { cache: 'no-cache' });
        if (indexRes && indexRes.status === 200) {
          const htmlText = await indexRes.text();
          const scope = self.registration.scope;

          const aliases = ['./', 'index.html', './index.html', '/', scope, `${scope}index.html`];
          for (const alias of aliases) {
            await cache.put(
              alias,
              new Response(htmlText, {
                headers: { 'Content-Type': 'text/html; charset=utf-8' }
              })
            );
          }

          // Dynamically detect script and stylesheet chunks referenced in index.html
          const assetRegex = /(?:src|href)=["'](\.?\/assets\/[^"']+)["']/g;
          let match;
          const dynamicAssets = [];
          while ((match = assetRegex.exec(htmlText)) !== null) {
            dynamicAssets.push(match[1]);
          }

          await Promise.allSettled(
            dynamicAssets.map(async (assetUrl) => {
              try {
                const assetRes = await fetch(assetUrl);
                if (assetRes && assetRes.status === 200) {
                  await cache.put(assetUrl, assetRes);
                }
              } catch (e) {
                // Ignore individual chunk failures
              }
            })
          );
        }
      } catch (err) {
        console.warn('PWA: Notice during index.html precache:', err);
      }
    })()
  );
});

// 2. Activate Event: Clean up outdated caches & claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME && name !== TILE_CACHE_NAME)
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

// 3. Fetch Event
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Ignore browser extensions and dev internal endpoints
  if (url.protocol.startsWith('chrome-extension')) return;
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/node_modules/')
  ) {
    return;
  }

  // Cross-origin network pass-through:
  // External APIs (Google OAuth, Firebase APIs, fonts, telemetry) must ALWAYS bypass the Service Worker
  // and go directly to network, EXCEPT for third-party map tile servers for offline map support.
  const isMapTile =
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('tile.opentopomap.org') ||
    url.hostname.includes('server.arcgisonline.com') ||
    (url.pathname.endsWith('.png') && url.pathname.includes('/tiles/'));

  if (url.origin !== self.location.origin && !isMapTile) {
    return; // Direct network pass-through for Firebase, Google OAuth, and external APIs
  }

  // Handle OpenStreetMap / CartoDB / OpenTopoMap / ArcGIS Tile Server requests
  if (isMapTile) {
    event.respondWith(
      (async () => {
        const tileCache = await caches.open(TILE_CACHE_NAME);
        const cached = await tileCache.match(event.request);
        if (cached) return cached;

        try {
          const res = await fetch(event.request);
          if (res && res.status === 200) {
            await tileCache.put(event.request, res.clone());
            const keys = await tileCache.keys();
            if (keys.length > MAX_CACHED_TILES) {
              const excess = keys.length - MAX_CACHED_TILES;
              for (let i = 0; i < excess; i++) {
                await tileCache.delete(keys[i]);
              }
            }
          }
          return res;
        } catch (e) {
          // Return a valid transparent 1x1 PNG response when offline so map doesn't show broken icons
          return new Response(
            Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0)),
            { headers: { 'Content-Type': 'image/png' } }
          );
        }
      })()
    );
    return;
  }

  // Handle HTML Navigation requests: isolate standalone static pages from SPA shell
  if (event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html')) {
    const isStandaloneHtml = /(?:^|\/)(privacy|terms|delete-account|404)\.html$/i.test(url.pathname);
    event.respondWith(
      (async () => {
        // Attempt network first with fast 1.5-second timeout so offline/lie-fi opens cached shell quickly
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 1500);
          const networkResponse = await fetch(event.request, { signal: controller.signal });
          clearTimeout(timeoutId);

          if (networkResponse && networkResponse.status === 200) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(event.request, networkResponse.clone());
            if (!isStandaloneHtml) {
              cache.put('index.html', networkResponse.clone());
              cache.put('./', networkResponse.clone());
            }
            return networkResponse;
          }
        } catch (e) {
          // Network failed or offline - fall through immediately to cached response
        }

        if (isStandaloneHtml) {
          const exactStatic = await caches.match(event.request, { ignoreSearch: true });
          if (exactStatic) return exactStatic;
        }

        // Return cached app shell with ignoreSearch: true for query parameters (?utm_source, etc.)
        const cached =
          (await caches.match(event.request, { ignoreSearch: true })) ||
          (await caches.match('./', { ignoreSearch: true })) ||
          (await caches.match('index.html', { ignoreSearch: true })) ||
          (await caches.match('./index.html', { ignoreSearch: true })) ||
          (await caches.match('/', { ignoreSearch: true })) ||
          (await caches.match(self.registration.scope, { ignoreSearch: true }));

        if (cached) return cached;

        // Fallback: search cache keys for any valid index.html or root
        const cache = await caches.open(CACHE_NAME);
        const keys = await cache.keys();
        for (const k of keys) {
          if (k.url.endsWith('index.html') || k.url.endsWith('/')) {
            const match = await cache.match(k);
            if (match) return match;
          }
        }

        // Ultimate fallback response
        return new Response(
          '<!DOCTYPE html><html lang="ur"><head><meta charset="utf-8"><title>Driver Dost</title></head><body style="font-family:sans-serif;text-align:center;padding:2rem;"><h2>ڈرائیور دوست</h2><p>ایپ کو پہلی بار لوڈ ہونے دیں تاکہ یہ آف لائن محفوظ ہو سکے۔</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      })()
    );
    return;
  }

  // Handle Static Assets (JS, CSS, Fonts, Images) - Cache First with Network Fallback
  event.respondWith(
    (async () => {
      // 1. Check cache first
      const cached = await caches.match(event.request, { ignoreSearch: true });
      if (cached) {
        // Revalidate in background when online
        if (navigator.onLine) {
          fetch(event.request)
            .then(async (res) => {
              if (res && (res.status === 200 || res.type === 'opaque')) {
                const cache = await caches.open(CACHE_NAME);
                cache.put(event.request, res);
              }
            })
            .catch(() => {});
        }
        return cached;
      }

      // 2. Fetch from network
      try {
        const res = await fetch(event.request);
        const contentType = (res.headers && res.headers.get('content-type')) || '';
        const isCodeAsset = /\.(js|mjs|css)(\?|$)/i.test(url.pathname);
        if (isCodeAsset && (!res.ok || contentType.includes('text/html'))) {
          // Stale cached index.html likely requested an outdated chunk hash; purge cached shell
          const cache = await caches.open(CACHE_NAME);
          await Promise.allSettled([
            cache.delete('./'),
            cache.delete('index.html'),
            cache.delete('./index.html')
          ]);
          return new Response('', { status: 503, statusText: 'Stale asset invalidated' });
        }
        if (res && (res.status === 200 || res.type === 'opaque')) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(event.request, res.clone());
        }
        return res;
      } catch (err) {
        // 3. Fallback matching by filename (useful for relative path variations)
        const pathname = url.pathname;
        const filename = pathname.substring(pathname.lastIndexOf('/') + 1);
        if (filename) {
          const altMatch =
            (await caches.match(filename, { ignoreSearch: true })) ||
            (await caches.match(`./${filename}`, { ignoreSearch: true }));
          if (altMatch) return altMatch;
        }

        // If an image request fails offline, fallback to cached logo.png
        if (event.request.destination === 'image' || pathname.match(/\.(png|jpg|jpeg|svg|webp|gif|ico)$/i)) {
          const logoFallback = (await caches.match('logo.png')) || (await caches.match('./logo.png'));
          if (logoFallback) return logoFallback;
        }

        throw err;
      }
    })()
  );
});

// 4. Background Sync: Auto-sync pending documents and transport accounts when online
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-offline-documents' || event.tag === 'sync-offline-records' || event.tag === 'sync-transport-logs') {
    event.waitUntil(
      self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'SYNC_OFFLINE_DATA', tag: event.tag });
        });
      })
    );
  }
});

// 5. Periodic Background Sync: Periodic rate and tariff updates
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'update-rates' || event.tag === 'sync-toll-tariffs') {
    event.waitUntil(
      self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'PERIODIC_SYNC_TRIGGERED', tag: event.tag });
        });
      })
    );
  }
});

// 6. Push Notifications: Native Device Status & Transport Alerts
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: 'Driver Dost', body: event.data.text() };
    }
  }
  const title = data.title || 'Driver Dost Transport Manager';
  const options = {
    body: data.body || 'New freight dispatch or vehicle update',
    icon: './icon-192.png',
    badge: './icon-192.png',
    vibrate: [200, 100, 200],
    data: data.url || './',
    tag: data.tag || 'wg-push-alert',
    actions: [
      { action: 'open', title: 'Open App (کھولیں)' },
      { action: 'dismiss', title: 'Dismiss (بند کریں)' }
    ]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// 7. Notification Click: Bring app to focus or open target tab
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const targetUrl = event.notification.data || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (let client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// 8. Message Channel Handler for skipWaiting & App State
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'GET_VERSION') {
    event.ports[0]?.postMessage({ version: CACHE_NAME });
  } else if (event.data.type === 'CLIENTS_CLAIM') {
    self.clients.claim();
  }
});

// 9. Push Subscription Change Handler
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.registration.pushManager.subscribe(event.oldSubscription.options)
      .then((newSubscription) => {
        return self.clients.matchAll().then((clients) => {
          clients.forEach((client) => {
            client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED', subscription: newSubscription });
          });
        });
      })
  );
});
