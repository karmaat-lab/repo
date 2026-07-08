// sw.js — Offline cache for the DOED Hydropower KML Generator
// Must sit in the SAME FOLDER as the html file and be served over https://
// (or http://localhost). Service Workers refuse to run on insecure/file:// origins.

const TILE_CACHE = 'hydro-tile-cache-v1';
const APP_CACHE = 'hydro-app-shell-v1';

// Hostnames used by the basemap tile layers in the app (Bing, Google, OpenTopoMap, OSM)
const TILE_HOST_FRAGMENTS = [
    'virtualearth.net',
    'google.com',
    'tile.opentopomap.org',
    'tile.openstreetmap.org'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(APP_CACHE).then((cache) => {
            const assets = [
                './index.html',
                './manifest.json',
                './icon-192.png',
                './icon-512.png',
                'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
                'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
            ];
            // Cache each asset independently — unlike cache.addAll(), one failed
            // fetch (e.g. a momentarily slow CDN) won't silently prevent every
            // other asset from being cached.
            return Promise.allSettled(
                assets.map((url) => fetch(url).then((res) => {
                    if (res.ok) return cache.put(url, res);
                }).catch(() => {}))
            );
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

function isTileRequest(url) {
    return TILE_HOST_FRAGMENTS.some((h) => url.indexOf(h) !== -1);
}

self.addEventListener('fetch', (event) => {
    const url = event.request.url;

    if (isTileRequest(url)) {
        // Cache-first: once a tile has been viewed with internet access, it is
        // reused offline indefinitely. This is what lets a previously-zoomed
        // satellite area open again in the field with no signal.
        event.respondWith(
            caches.open(TILE_CACHE).then((cache) =>
                cache.match(event.request).then((cached) => {
                    if (cached) return cached;
                    return fetch(event.request, { mode: 'no-cors' })
                        .then((response) => {
                            cache.put(event.request, response.clone());
                            return response;
                        })
                        .catch(() => cached);
                })
            )
        );
        return;
    }

    // App shell / other requests: network-first, falling back to cache when offline
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request).catch(() => caches.match('./index.html'))
        );
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                const copy = response.clone();
                caches.open(APP_CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
                return response;
            })
            .catch(() => caches.match(event.request))
    );
});
