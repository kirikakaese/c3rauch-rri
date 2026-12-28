// Keeps the app shell available offline and shows push messages. API answers are never cached.
const SHELL = 'shell-1'
self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(caches.open(SHELL).then(c => c.add('/app/')))
})
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/app/') || url.pathname.startsWith('/app/api/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(async r => {
      if (!r.ok) return r
      const c = await caches.open(SHELL), old = await c.match('/app/')
      // A new version names its files anew. What the server no longer has only takes up space on the phone.
      if (old && await old.text() !== await r.clone().text()) e.waitUntil(c.keys().then(keys => Promise.all(keys
        .filter(k => new URL(k.url).pathname.startsWith('/app/assets/'))
        .map(async k => (await fetch(k.url, { method: 'HEAD' })).status === 404 && c.delete(k)))).catch(() => {}))
      await c.put('/app/', r.clone())
      return r
    }).catch(() => caches.match('/app/')))
  } else if (url.pathname.startsWith('/app/assets/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)) }
      return r
    })))
  }
})
self.addEventListener('push', e => {
  const m = e.data ? e.data.json() : { title: 'Kippr', body: '', url: '/app/' }
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, tag: m.tag, icon: '/app/icon-192.png', data: m.url }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = String(e.notification.data).startsWith('/app/') ? e.notification.data : '/app/'
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async tabs => {
    if (!tabs[0]) return self.clients.openWindow(url)
    await tabs[0].focus()
    return tabs[0].navigate(url)
  }))
})
