/* خدمة PWA السريعة وإشعارات الخلفية — احفظ الملف بجانب index.html، بما فيه مسار GitHub Pages. */
const APP_BASE = new URL(self.registration.scope);
const PWA_CACHE = 'b3d-khamis-pwa-v4';
const CDN_CACHE = 'b3d-khamis-cdn-v1';

const APP_CORE_PATHS = ['./', './index.html', './manifest.json'];
const APP_STATIC_PATHS = [
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './img-phoenix.webp',
  './img-art-0.webp',
  './img-art-1.webp',
  './img-art-2.webp',
  './img-art-3.webp',
  './img-art-4.webp',
  './img-art-5.webp'
];
const PRECACHE_PATHS = [...APP_CORE_PATHS, './icon-192.png', './img-phoenix.webp'];
const APP_CORE_SET = new Set(APP_CORE_PATHS.map(p => new URL(p, APP_BASE).pathname));
const APP_STATIC_SET = new Set(APP_STATIC_PATHS.map(p => new URL(p, APP_BASE).pathname));

function isInsideAppScope(url) {
  const basePath = APP_BASE.pathname.endsWith('/') ? APP_BASE.pathname : APP_BASE.pathname + '/';
  return url.origin === APP_BASE.origin && (url.pathname === APP_BASE.pathname || url.pathname.startsWith(basePath));
}

function isCacheableStaticCdn(url) {
  // كاش للملفات الثابتة غير القابلة للتغيير فقط (إصدار Firebase SDK المحدد وخطوط Google Fonts).
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/10.12.2/')) return true;
  if (url.origin === 'https://fonts.gstatic.com') return true;
  if (url.origin === 'https://fonts.googleapis.com' && url.pathname.startsWith('/css')) return true;
  return false;
}

function safeAppUrl(candidate) {
  try {
    const target = new URL(candidate || APP_BASE.href, APP_BASE);
    if (!isInsideAppScope(target)) return APP_BASE.href;
    return target.href;
  } catch (_) { return APP_BASE.href; }
}

async function notifyClientsAppUpdated() {
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of clients) {
      try { c.postMessage({ type: 'B3D_APP_UPDATED' }); } catch (_) {}
    }
  } catch (_) {}
}

async function responseSignature(res) {
  if (!res) return '';
  const etag = res.headers.get('etag');
  const lm = res.headers.get('last-modified');
  const cl = res.headers.get('content-length');
  if (etag || lm || cl) return [etag || '', lm || '', cl || ''].join('|');
  try {
    const txt = await res.clone().text();
    return String(txt.length) + '|' + txt.slice(0, 128) + '|' + txt.slice(-128);
  } catch (_) { return ''; }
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
          .filter(key => (key.startsWith('b3d-khamis-pwa-') && key !== PWA_CACHE) || (key.startsWith('b3d-khamis-cdn-') && key !== CDN_CACHE))
          .map(key => caches.delete(key))
      );
    } catch (_) { /* تجاهل أخطاء التنظيف غير الحرجة */ }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let reqUrl;
  try { reqUrl = new URL(req.url); } catch (_) { return; }

  // 1) كاش Cache-First لسكربتات Firebase SDK الثابتة وخطوط Google Fonts (يوفر ~400KB في كل فتح).
  if (isCacheableStaticCdn(reqUrl)) {
    event.respondWith((async () => {
      const cache = await caches.open(CDN_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const netRes = await fetch(req);
        if (netRes && (netRes.ok || netRes.type === 'opaque')) {
          cache.put(req, netRes.clone()).catch(() => {});
        }
        return netRes;
      } catch (_) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  // استثناء كامل لأي طلب خارجي أو API أو Firestore أو Auth أو FCM.
  if (!isInsideAppScope(reqUrl)) return;

  // 2) الصور والأيقونات المحلية: Cache-First فوري مع تحديث صامت بالخلفية عند الحاجة.
  if (APP_STATIC_SET.has(reqUrl.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(PWA_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok && netRes.type === 'basic') {
          cache.put(req, netRes.clone()).catch(() => {});
        }
        return netRes;
      } catch (_) {
        return new Response('', { status: 503 });
      }
    })());
    return;
  }

  // 3) ملفات التطبيق الأساسية (index.html, ./, manifest.json):
  // Stale-While-Revalidate = فتح فوري (<50ms) من الكاش + فحص صامت لـ GitHub Pages وتحديث تلقائي عند وجود نسخة جديدة!
  if (APP_CORE_SET.has(reqUrl.pathname)) {
    const isHtmlDoc = req.mode === 'navigate' || req.destination === 'document' || reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('.html');
    const cacheKey = isHtmlDoc ? APP_BASE.href : reqUrl.href;

    event.respondWith((async () => {
      const cache = await caches.open(PWA_CACHE);
      const cached = await cache.match(cacheKey) || await cache.match(req);

      const revalidatePromise = (async () => {
        try {
          const netRes = await fetch(req, { cache: 'no-store' });
          if (netRes && netRes.ok && netRes.type === 'basic') {
            let changed = false;
            if (cached && isHtmlDoc) {
              const [oldSig, newSig] = await Promise.all([responseSignature(cached), responseSignature(netRes)]);
              changed = !!(oldSig && newSig && oldSig !== newSig);
            }
            await cache.put(cacheKey, netRes.clone());
            if (isHtmlDoc) {
              cache.put(new URL('./index.html', APP_BASE).href, netRes.clone()).catch(() => {});
            }
            if (changed) await notifyClientsAppUpdated();
            return netRes;
          }
          return netRes;
        } catch (_) {
          return null;
        }
      })();

      if (cached) {
        event.waitUntil(revalidatePromise);
        return cached;
      }

      const fresh = await revalidatePromise;
      if (fresh) return fresh;

      const fallback = await cache.match(APP_BASE.href) || await cache.match(new URL('./index.html', APP_BASE).href);
      if (fallback) return fallback;
      return new Response('لا يوجد اتصال بالإنترنت حالياً.', {
        status: 503,
        statusText: 'Offline',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })());
  }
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
