const CACHE_NAME = 'agaar-pwa-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache /api/ requests — AQI and weather data must always be fresh
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first for HTML page navigations; fallback to last cached version offline
  const acceptHeader = request.headers.get('accept') || '';
  const isPageRequest =
    request.mode === 'navigate' || acceptHeader.includes('text/html');

  if (isPageRequest) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) return cached;
            return caches.match('/');
          })
        )
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 100)
      : 'ARAAP UB мэдэгдэл';
  const body =
    typeof payload.body === 'string' ? payload.body.trim().slice(0, 280) : '';
  const rawUrl =
    typeof payload.url === 'string' && payload.url.trim()
      ? payload.url.trim()
      : '/';
  const safeUrl =
    rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.includes('\\')
      ? rawUrl
      : '/';

  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim().slice(0, 64)
      : 'araap-ub-alert';
  const icon =
    typeof payload.icon === 'string' &&
    payload.icon.startsWith('/') &&
    !payload.icon.startsWith('//')
      ? payload.icon
      : '/icon-512.png';
  const badge =
    typeof payload.badge === 'string' &&
    payload.badge.startsWith('/') &&
    !payload.badge.startsWith('//')
      ? payload.badge
      : '/icon-192.png';
  const notificationType =
    typeof payload.type === 'string' ? payload.type.slice(0, 32) : 'general';
  const timestamp =
    typeof payload.timestamp === 'number' && Number.isFinite(payload.timestamp)
      ? payload.timestamp
      : Date.now();

  const options = {
    body,
    icon,
    badge,
    tag,
    renotify: Boolean(payload.renotify),
    vibrate: [150, 80, 150],
    timestamp,
    data: {
      url: safeUrl,
      type: notificationType,
    },
  };

  event.waitUntil(
    self.registration.showNotification(title, options).catch(() => {
      // Gracefully handle display failures (e.g. revoked permission)
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/';
  const targetUrl =
    rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.includes('\\')
      ? rawUrl
      : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          try {
            const clientUrl = new URL(client.url);
            if (
              clientUrl.origin === self.location.origin &&
              'focus' in client
            ) {
              if ('navigate' in client) {
                return client
                  .navigate(targetUrl)
                  .then((c) => (c ? c.focus() : undefined))
                  .catch(() => client.focus());
              }
              return client.focus();
            }
          } catch {
            // Skip invalid client URL
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
      .catch(() => undefined)
  );
});

