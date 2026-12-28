// Shared client state: API calls, live updates, routing, messages.
import { startAuthentication } from '@simplewebauthn/browser'
import { createContext } from 'preact'
import { useContext, useEffect, useState } from 'preact/hooks'
import type { Place, State } from '../shared/model.ts'

// Set with every state, before anything that needs them renders. Hidden places keep their names but cannot be picked.
let places: Place[] = []
export let areas: Place[] = []
export const areaBySlug = (slug: string) => places.find(a => a.slug === slug)

export class ApiError extends Error {}
export async function api<T = any>(method: string, path: string, json?: unknown): Promise<T> {
  const r = await fetch('/app/api' + path, {
    method, keepalive: method !== 'GET', // a tap right before the app closes still counts
    ...(json !== undefined && { body: JSON.stringify(json), headers: { 'Content-Type': 'application/json' } }),
  }).catch(() => { throw new ApiError('offline') })
  const data = await r.json().catch(() => ({ error: 'server' }))
  if (!r.ok) {
    if (data.error === 'signed_out') signedOut()
    throw new ApiError(data.error ?? 'server')
  }
  // The stream is up to a second behind; people should see their own action at once.
  if (method !== 'GET' && current.state) await refresh()
  return data
}
export async function passkey(options: any) {
  try { return await startAuthentication({ optionsJSON: options }) } catch { throw new ApiError('passkey_cancelled') }
}

export type Live = { state: State | null; ready: boolean; online: boolean }
let current: Live = { state: null, ready: false, online: true }
let clockOffset = 0
const listeners = new Set<() => void>()
const set = (next: Partial<Live>) => { current = { ...current, ...next }; listeners.forEach(f => f()) }
const receive = (m: { now: number; state: State }) => { clockOffset = m.now - Date.now(); places = m.state.areas; areas = places.filter(a => !a.hidden); set({ state: m.state, ready: true, online: true }) }

let source: EventSource | null = null
export async function refresh() {
  try { receive(await api('GET', '/state')) } catch (e) {
    if ((e as Error).message !== 'signed_out') set({ online: false, ready: true })
  }
}
function connect() {
  source?.close()
  source = new EventSource('/app/api/stream')
  source.onmessage = e => receive(JSON.parse(e.data))
  source.onerror = () => { if (source?.readyState !== EventSource.OPEN) void refresh() }
}
export async function begin() {
  await refresh()
  if (current.state) connect()
}
export function signedOut() {
  source?.close()
  source = null
  set({ state: null, ready: true, online: true })
}
// Fallback when the stream is down, and an immediate catch-up when the phone wakes.
setInterval(() => {
  if (!current.state && current.online) return
  if (source?.readyState === EventSource.OPEN) return
  void refresh().then(() => { if (current.state && (!source || source.readyState === EventSource.CLOSED)) connect() })
}, 30_000)
document.addEventListener('visibilitychange', () => { if (!document.hidden && current.state) void refresh() })

export function useLive() {
  const [live, update] = useState(current)
  useEffect(() => {
    const f = () => update(current)
    listeners.add(f)
    f()
    return () => { listeners.delete(f) }
  }, [])
  return live
}
/** True once the server hands out other files than the ones running here. Installed apps stay open for days. */
export function useOutdated() {
  const [old, setOld] = useState(false)
  useEffect(() => {
    if (old) return
    const mine = [...document.querySelectorAll('head [src*="/assets/"],head [href*="/assets/"]')].map(e => e.getAttribute('src') ?? e.getAttribute('href')!)
    const check = async () => {
      if (document.hidden) return
      const r = await fetch('/app/', { cache: 'no-cache' }).catch(() => null)
      if (!r?.ok) return
      const page = await r.text()
      // A page without our app in it is an error page or a login for the Wi-Fi, not an update.
      if (page.includes('id="root"') && mine.some(f => !page.includes(f))) setOld(true)
    }
    const i = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', check) }
  }, [old])
  return old
}
/** Server time, refreshed every 10 seconds, so a wrong phone clock does not matter. */
export function useNow() {
  const [, tick] = useState(0)
  useEffect(() => {
    const i = setInterval(() => tick(n => n + 1), 10_000)
    return () => clearInterval(i)
  }, [])
  return Date.now() + clockOffset
}
export const minutesLeft = (until: number, now: number) => Math.max(1, Math.ceil((until - now) / 60_000))

const routeListeners = new Set<() => void>()
export function go(path: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', '/app' + path)
  routeListeners.forEach(f => f())
  scrollTo(0, 0)
}
addEventListener('popstate', () => routeListeners.forEach(f => f()))
export const route = () => location.pathname.replace(/^\/app/, '') || '/'
export function useRoute() {
  const [r, update] = useState(route)
  useEffect(() => {
    const f = () => update(route())
    routeListeners.add(f)
    return () => { routeListeners.delete(f) }
  }, [])
  return r
}

export type Ui = {
  /** Runs an action; shows failures, offers a retry when offline, asks for confirmation of identity when needed. */
  run: (action: () => Promise<unknown>, done?: string) => Promise<boolean>
}
export const UiContext = createContext<Ui>(null!)
export const useUi = () => useContext(UiContext)
