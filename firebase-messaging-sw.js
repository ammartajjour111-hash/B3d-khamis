/* خدمة PWA وإشعارات الخلفية — احفظ الملف بجانب index.html، بما فيه مسار GitHub Pages. */
const APP_BASE = new URL(self.registration.scope);
const PWA_CACHE = 'b3d-khamis-pwa-v1';
const PRECACHE_PATHS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
const APP_FILES = new Set([...PRECACHE_PATHS, './icon-512-maskable.png'].map(path => new URL(path, APP_BASE).pathname));

function isInsideAppScope(url) {
  const basePath = APP_BASE.pathname.endsWith('/') ? APP_BASE.pathname : APP_BASE.pathname + '/';
  return url.origin === APP_BASE.origin && (url.pathname === APP_BASE.pathname || url.pathname.startsWith(basePath));
}

function safeAppUrl(candidate) {
  try {
    const target = new URL(candidate || APP_BASE.href, APP_BASE);
    if (!isInsideAppScope(target)) return APP_BASE.href;
    return target.href;
  } catch (_) { return APP_BASE.href; }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(PWA_CACHE);
      await Promise.allSettled(PRECACHE_PATHS.map(async path => {
        const targetUrl = new URL(path, APP_BASE).href;
        const res = await fetch(targetUrl, { cache: 'no-store' });
        if (res && res.ok) await cache.put(targetUrl, res.clone());
      }));
    } catch (_) { /* لا نُفشل التثبيت لو تعذّر التخزين الاحتياطي */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(key => key.startsWith('b3d-khamis-pwa-') && key !== PWA_CACHE)
          .map(key => caches.delete(key))
      );
    } catch (_) { /* تجاهل أخطاء التنظيف غير الحرجة */ }
    await self.clients.claim();
  })());
});

// Network-First للملفات المحلية داخل نطاق التطبيق فقط (تظهر تحديثات GitHub فوراً، وتعمل النسخة المخزّنة كاحتياطي عند انقطاع الشبكة).
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let reqUrl;
  try { reqUrl = new URL(req.url); } catch (_) { return; }

  // اسمح بملفات التطبيق المعروفة فقط؛ لا نتدخل في أي طلب API ولو كان بنفس الأصل.
  if (!isInsideAppScope(reqUrl) || !APP_FILES.has(reqUrl.pathname)) return;

  const isNavOrDoc = req.mode === 'navigate'
    || req.destination === 'document'
    || reqUrl.pathname.endsWith('/')
    || reqUrl.pathname.endsWith('.html')
    || reqUrl.pathname.endsWith('.json');

  event.respondWith((async () => {
    try {
      const networkRes = isNavOrDoc
        ? await fetch(req, { cache: 'no-store' })
        : await fetch(req);

      if (networkRes && networkRes.ok && networkRes.type === 'basic') {
        const clone = networkRes.clone();
        try { const cache = await caches.open(PWA_CACHE); await cache.put(req, clone); } catch (_) {}
      }
      return networkRes;
    } catch (_) {
      const cached = await caches.match(req);
      if (cached) return cached;
      if (req.mode === 'navigate' || req.destination === 'document') {
        const fallback = await caches.match(APP_BASE.href)
          || await caches.match(new URL('./index.html', APP_BASE).href);
        if (fallback) return fallback;
      }
      return new Response('لا يوجد اتصال بالإنترنت حالياً.', {
        status: 503,
        statusText: 'Offline',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});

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
      if (isInsideAppScope(current)) {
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
