/* M R S Private Communication Network — Real Web Push Service Worker Handler */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    try {
      payload = { body: event.data ? event.data.text() : '' };
    } catch {
      payload = {};
    }
  }

  const type = payload.type || 'notification';

  // Close ringing notifications if call ended / cancelled / accepted elsewhere
  if (type === 'call_cancelled' || type === 'call_ended' || type === 'call_accepted_elsewhere') {
    const callTag = payload.callId ? `mrs-call-${payload.callId}` : undefined;
    event.waitUntil(
      self.registration.getNotifications(callTag ? { tag: callTag } : undefined).then((notifications) => {
        notifications.forEach((n) => n.close());
      })
    );
    return;
  }

  if (type === 'incoming_call') {
    const callId = payload.callId || '';
    const callType = payload.callType === 'video' ? 'video' : 'audio';
    const callerLabel = payload.callerLabel || 'Private Contact';
    const expiresAt = Number(payload.expiresAt || 0);

    // Ignore already expired invitations
    if (expiresAt > 0 && Date.now() > expiresAt) {
      return;
    }

    const title = callType === 'video' ? 'Incoming encrypted video call' : 'Incoming encrypted voice call';
    const options = {
      body: `${callerLabel} is calling you on M R S`,
      icon: '/mrs-logo/mrs-pwa-icon-192.png',
      badge: '/mrs-logo/mrs-pwa-icon-192.png',
      tag: `mrs-call-${callId}`,
      renotify: true,
      requireInteraction: true,
      vibrate: [250, 120, 250, 120, 400],
      data: {
        url: `/?incomingCall=${encodeURIComponent(callId)}`,
        callId,
        type: 'incoming_call',
      },
      actions: [
        { action: 'open', title: 'Open Call Screen' },
      ],
    };

    event.waitUntil(self.registration.showNotification(title, options));
    return;
  }

  // General message or test notification
  const title = payload.title || 'M R S Private Network';
  const body = payload.body || 'New encrypted notification';
  const tag = payload.tag || 'mrs-general';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/mrs-logo/mrs-pwa-icon-192.png',
      badge: '/mrs-logo/mrs-pwa-icon-192.png',
      tag,
      data: {
        url: payload.url || '/',
        type,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (targetUrl && targetUrl !== '/') {
            client.postMessage({
              type: 'MRS_NOTIFICATION_CLICK',
              data: event.notification.data || {},
              url: targetUrl,
            });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
