import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';

self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  const message = event.notification.data?.FCM_MSG;
  const href = message?.data?.href ?? event.notification.data?.href ?? '#/';
  const target = new URL('/' + (href.startsWith('#/') ? href : '#/'), self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
    const client = clients.find((item) => new URL(item.url).origin === self.location.origin);
    if (client) { await client.navigate(target); return client.focus(); }
    return self.clients.openWindow(target);
  }));
});

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
};
if (Object.values(config).every(Boolean)) {
  onBackgroundMessage(getMessaging(initializeApp(config)), (payload) => {
    if (payload.notification) return;
    const data = payload.data ?? {};
    return self.registration.showNotification(data.title ?? 'zamar', {
      body: data.body, icon: '/zamar-192.png', tag: data.notificationId,
      data: { href: data.href ?? '#/' },
    });
  });
}
