/* خدمة إشعارات الخلفية — احفظ الملف بجانب index.html، بما فيه مسار GitHub Pages. */
const APP_BASE = new URL(self.registration.scope);
function safeAppUrl(candidate) {
  try {
    const target = new URL(candidate || APP_BASE.href, APP_BASE);
    const basePath = APP_BASE.pathname.endsWith('/') ? APP_BASE.pathname : APP_BASE.pathname + '/';
    if (target.origin !== APP_BASE.origin || (target.pathname !== APP_BASE.pathname && !target.pathname.startsWith(basePath))) return APP_BASE.href;
    return target.href;
  } catch (_) { return APP_BASE.href; }
}

// يسجل قبل تحميل Firebase حتى لا يستحوذ SDK على حدث النقر لإشعاراتنا المخصصة.
self.addEventListener('notificationclick', event => {
  if (!event.notification.data || !event.notification.data.b3dFcmHandled) return;
  event.stopImmediatePropagation();
  event.notification.close();
  const destination = safeAppUrl(event.notification.data.appUrl);
  event.waitUntil((async () => {
    const existing = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of existing) {
      let current;
      try { current = new URL(client.url); } catch (_) { continue; }
      const basePath = APP_BASE.pathname.endsWith('/') ? APP_BASE.pathname : APP_BASE.pathname + '/';
      if (current.origin === APP_BASE.origin && (current.pathname === APP_BASE.pathname || current.pathname.startsWith(basePath))) {
        if ('navigate' in client) await client.navigate(destination);
        return client.focus();
      }
    }
    return self.clients.openWindow(destination);
  })());
});

importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey: 'AIzaSyA8lWEPZvwbwqwZdROnIyyUMeLEUaXkhL0',
  authDomain: 'b3dkhamis.firebaseapp.com',
  projectId: 'b3dkhamis',
  storageBucket: 'b3dkhamis.firebasestorage.app',
  messagingSenderId: '683089454321',
  appId: '1:683089454321:web:7a08619c459e2c80cfb550'
});

firebase.messaging().onBackgroundMessage(payload => {
  // Firebase يعرض حمولة notification تلقائياً؛ اعرض هنا رسائل data-only فقط لتجنب التكرار.
  if (payload && payload.notification) return;
  const data = (payload && payload.data) || {};
  const options = {
    body: String(data.body || data.message || '').slice(0, 180),
    data: { b3dFcmHandled: true, appUrl: safeAppUrl(data.url || data.link || APP_BASE.href) }
  };
  if (data.icon) options.icon = safeAppUrl(data.icon);
  if (data.tag) options.tag = String(data.tag).slice(0, 120);
  return self.registration.showNotification(String(data.title || 'البعد الخامس').slice(0, 120), options);
});
