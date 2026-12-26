const CACHE = 'echoza-v15';
const STATIC_ASSETS = ['/echoza-logo.svg', '/icon-192-v2.png'];
const NOTIF_ICON = '/icon-192-v2.png';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/') || url.protocol === 'ws:' || url.protocol === 'wss:') return;
  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== self.location.origin) return;

  if (/\.(js|css|woff2?|ttf|eot|svg|png|jpg|jpeg|gif|webp|ico)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (response.ok) await cache.put(request, response.clone());
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          throw new Error('Asset unavailable offline');
        }
      })
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(request).then((cached) => cached || caches.match('/')))
    );
  }
});

self.addEventListener('push', (event) => {
  const hasData = !!event.data;
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) c.postMessage({ type: 'sw-push-received', hasData, time: Date.now() });
  }).catch(() => {});

  event.waitUntil((async () => {
    if (!event.data) return;
    let title = 'Echoza';
    let body = '';
    let tag;
    let callType;
    let callerId;
    let callerUsername;
    let extraData = { url: '/', conversationId: undefined, callType: null, callerId: null, callerUsername: null };
    try {
      const data = event.data.json();
      title = data.title || 'Echoza';
      body = data.body || '';
      tag = data.tag;
      callType = data.callType;
      callerId = data.callerId;
      callerUsername = data.callerUsername;
      extraData = {
        url: data.url || '/',
        conversationId: data.conversationId,
        callType: callType || null,
        callerId: callerId || null,
        callerUsername: callerUsername || null,
      };
      if (data.type === 'probe') {
        try {
          const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const c of windowClients) {
            c.postMessage({ type: 'push-probe-ack', nonce: data.nonce });
          }
          fetch('/api/push/probe-received?nonce=' + encodeURIComponent(String(data.nonce))).catch(() => {});
        } catch {}
        return;
      }
      if (!tag && extraData.conversationId) {
        tag = 'conv-' + extraData.conversationId;
      }
    } catch {
      try {
        body = event.data.text();
      } catch {
        return;
      }
    }

    const baseOptions = {
      body,
      icon: NOTIF_ICON,
      data: extraData,
      silent: false,
      timestamp: Date.now(),
    };
    if (tag) {
      baseOptions.tag = tag;
      baseOptions.renotify = true;
    }
    if (callType && callerId) {
      if (!baseOptions.tag) {
        baseOptions.tag = `call-${callerId}`;
        baseOptions.renotify = true;
      }
      baseOptions.requireInteraction = true;
    }

    let shown = false;
    try {
      await self.registration.showNotification(title, baseOptions);
      shown = true;
    } catch {}
    if (!shown) {
      try {
        await self.registration.showNotification(title, { body, icon: NOTIF_ICON });
        shown = true;
      } catch {}
    }
    if (!shown) {
      try {
        const noIconOpts = { body, data: extraData, silent: false, timestamp: Date.now() };
        if (tag) noIconOpts.tag = tag;
        if (baseOptions.renotify) noIconOpts.renotify = true;
        if (baseOptions.requireInteraction) noIconOpts.requireInteraction = true;
        await self.registration.showNotification(title, noIconOpts);
        shown = true;
      } catch {}
    }
    if (!shown) {
      try {
        await self.registration.showNotification(title, { body });
        shown = true;
      } catch {}
    }
    if (shown && callType && callerId) {
      try {
        const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windowClients) {
          client.postMessage({
            type: 'incoming-call',
            callType,
            callerId,
            callerUsername: callerUsername || null,
          });
        }
      } catch {}
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const conversationId = data.conversationId;
  const callType = data.callType;
  const isCall = !!(callType && data.callerId);
  const deepLink = isCall
    ? `/dashboard?joinCall=${encodeURIComponent(data.callerId)}`
    : conversationId
      ? `/dashboard?conv=${encodeURIComponent(conversationId)}`
      : data.url || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      if (windowClients.length > 0) {
        const client = windowClients[0];
        client.focus();
        if (isCall) {
          client.postMessage({
            type: 'incoming-call',
            callType,
            callerId: data.callerId || null,
            callerUsername: data.callerUsername || null,
          });
        } else if (conversationId) {
          client.postMessage({ type: 'navigate-conversation', conversationId });
        }
        return;
      }
      clients.openWindow(deepLink);
    })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data?.type === 'heartbeat') {
    if (event.source) event.source.postMessage({ type: 'heartbeat-ack' });
    return;
  }
  if (data?.type === 'show-notification') {
    self.registration.showNotification(event.data.title, {
      body: event.data.body,
      icon: event.data.icon || NOTIF_ICON,
      tag: event.data.tag,
      data: event.data.data || {},
      silent: false,
      timestamp: Date.now(),
    }).catch(() => {});
  }
});
