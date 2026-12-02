/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

const firebaseConfig = {
  projectId: 'vigilant-theater-dxq1s',
  appId: '1:852558062514:web:0856f40593f66253bebaab',
  messagingSenderId: '852558062514',
};

try {
  if (typeof firebase !== 'undefined' && firebase.messaging && firebase.messaging.isSupported()) {
    firebase.initializeApp(firebaseConfig);
    const messaging = firebase.messaging();

    messaging.onBackgroundMessage((payload) => {
      const title =
        (payload && payload.notification && payload.notification.title) ||
        (payload && payload.data && payload.data.title) ||
        'سوقك · Soukak';
      const body =
        (payload && payload.notification && payload.notification.body) ||
        (payload && payload.data && payload.data.body) ||
        'لديك رسالة جديدة أو استفسار حول إعلان.';
      const conversationId = (payload && payload.data && payload.data.conversationId) || '';

      self.registration.showNotification(title, {
        body,
        icon: '/soukak-icon-192.png',
        badge: '/soukak-icon-192.png',
        tag: conversationId ? `soukak-chat-${conversationId}` : 'soukak-fcm',
        data: {
          url: '/',
          conversationId,
        },
      });
    });
  }
} catch {
  // Fallback safely if Firebase compat scripts are unavailable offline
}

self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const payload = event.data.json();
    if (payload && payload.notification) return;
    const title = (payload && payload.data && payload.data.title) || 'سوقك · Soukak';
    const body = (payload && payload.data && payload.data.body) || 'رسالة جديدة في سوقك';
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: '/soukak-icon-192.png',
        badge: '/soukak-icon-192.png',
        data: { url: '/', conversationId: payload?.data?.conversationId || '' },
      })
    );
  } catch {
    // ignore malformed push payload
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
