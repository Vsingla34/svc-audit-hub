/* StockCheck360 Audit Flow: push notification service worker (v4)
 *
 * The server sends "data-only" messages, so this file decides how the
 * notification looks. That is what makes it appear like a normal phone app's
 * notification (app icon, small status-bar icon, action button, badge count)
 * instead of a plain website alert.
 */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: "AIzaSyB_Bv6PVbPuThrXImzh5vtKfX6NKsiZqqw",
  authDomain: "audit-flow-stockcheck360.firebaseapp.com",
  projectId: "audit-flow-stockcheck360",
  storageBucket: "audit-flow-stockcheck360.firebasestorage.app",
  messagingSenderId: "17452550996",
  appId: "1:17452550996:web:433fab03a3c780604c96c1",
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

const APP_NAME = 'Audit Flow';

function setBadge(count) {
  try {
    const n = Number(count);
    if (!self.navigator || !self.navigator.setAppBadge) return;
    if (n > 0) self.navigator.setAppBadge(n);
    else if (self.navigator.clearAppBadge) self.navigator.clearAppBadge();
  } catch (e) { /* not supported */ }
}

function showNotif(data) {
  data = data || {};
  const title = data.title || APP_NAME;
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',   // large app icon
    badge: '/badge-96.png',   // small monochrome icon in the Android status bar
    tag: data.tag || data.notification_id || 'audit-flow',
    renotify: true,
    requireInteraction: false,
    silent: false,
    timestamp: Date.now(),
    vibrate: [120, 60, 120],
    lang: 'en-IN',
    actions: [{ action: 'open', title: 'Open' }],
    data: { url: data.url || '/dashboard', id: data.notification_id || null },
  };
  if (data.image) options.image = data.image;
  setBadge(data.badge);
  return self.registration.showNotification(title, options);
}

// App closed or in the background: FCM wakes this worker and we draw the notification.
messaging.onBackgroundMessage((payload) => {
  const d = Object.assign({}, payload.data || {});
  if (payload.notification) {
    d.title = d.title || payload.notification.title;
    d.body = d.body || payload.notification.body;
  }
  return showNotif(d);
});

// The page can also ask us to show one (used by the test button).
self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SHOW_NOTIFICATION') {
    const p = msg.payload || {};
    event.waitUntil(showNotif({
      title: p.title, body: p.body, url: p.url,
      tag: p.assignmentId ? 'assignment-' + p.assignmentId : undefined,
    }));
  } else if (msg.type === 'SET_BADGE') {
    setBadge(msg.count);
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  const rel = info.url || '/dashboard';
  const target = new URL(rel, self.location.origin).href;

  event.waitUntil((async () => {
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Reuse the open app window and route inside it (no reload, so it is instant).
    const existing = list.find((c) => c.url.startsWith(self.location.origin));
    if (existing) {
      await existing.focus().catch(() => { });
      existing.postMessage({ type: 'NOTIFICATION_CLICK', url: rel, id: info.id });
      return;
    }
    if (clients.openWindow) await clients.openWindow(target);
  })());
});

// Chrome only offers "Install app" when a service worker with a fetch handler is registered.
// This one does not cache or change anything; requests go straight to the network.
self.addEventListener('fetch', () => { });

self.addEventListener('install', (e) => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });