import { api, ApiError } from './app.ts'

export const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
export const needsInstall = ios && !matchMedia('(display-mode: standalone)').matches
export const enabled = () => supported && Notification.permission === 'granted' && localStorage.getItem('push') === 'on'

export async function enable() {
  if (await Notification.requestPermission() !== 'granted') return
  await subscribe()
  localStorage.setItem('push', 'on')
}
export async function subscribe() {
  const { vapid } = await api('GET', '/config')
  const reg = await navigator.serviceWorker.ready
  const old = await reg.pushManager.getSubscription()
  const key = Uint8Array.from(atob(vapid.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  try {
    // A subscription made with an earlier server key has to go first.
    const same = old?.options.applicationServerKey && String(new Uint8Array(old.options.applicationServerKey)) === String(key)
    if (old && !same) await old.unsubscribe()
    const sub = same ? old : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    await api('POST', '/push', sub!.toJSON())
  } catch (e) { throw e instanceof ApiError ? e : new ApiError('push_failed') }
}
export async function disable() {
  await api('DELETE', '/push')
  localStorage.removeItem('push')
  await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe()
}
