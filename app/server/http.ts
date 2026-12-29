import type { Context } from 'hono'
import type { Area } from '../shared/model.ts'
import type { Db, Row } from './db.ts'

export type Config = {
  origin: string; key: Buffer; admins: Set<string>; areas: Area[]; trustProxy: boolean; wrappedAt: number
  vapid: { publicKey: string; privateKey: string }
  /** Where the nightly backups are, for the status page. */
  backups?: string
}
export type Env = { Variables: { user: Row; session: Row }; Bindings: { incoming?: { socket: { remoteAddress?: string } } } }
export type Ctx = Context<Env>
export type Deps = {
  db: Db; cfg: Config; limit: ReturnType<typeof limiter>; changed: () => void
  /** Tells the guests of this person's coming meetups that they are off. Called before the account goes. */
  leaving: (userId: string) => void
}

/** An expected failure; the client translates the code. */
export class Fail extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 429
  constructor(status: Fail['status'], code: string) { super(code); this.status = status }
}

export async function body(c: Ctx): Promise<Record<string, unknown>> {
  const b = await c.req.json().catch(() => null)
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Fail(400, 'bad_request')
  return b as Record<string, unknown>
}
export function text(v: unknown, max: number, min = 0) {
  // Control and bidi override characters could disguise a name or break the layout.
  const s = typeof v === 'string' ? v.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu, ' ').trim() : null
  if (s === null || [...s].length > max || [...s].length < min) throw new Fail(400, 'bad_request')
  return s
}
export function oneOf<T>(v: unknown, options: readonly T[]) {
  if (!options.includes(v as T)) throw new Fail(400, 'bad_request')
  return v as T
}

/** Fixed-window counters in memory. A restart resets them, which is acceptable for one process. */
export function limiter() {
  const hits = new Map<string, { n: number; until: number }>()
  setInterval(() => { for (const [k, h] of hits) if (h.until < Date.now()) hits.delete(k) }, 60_000).unref()
  const count = (key: string, max: number, minutes: number) => {
    const now = Date.now()
    let h = hits.get(key)
    if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + minutes * 60_000 }))
    if (++h.n > max) throw new Fail(429, 'slow_down')
  }
  return Object.assign(count, {
    /** Takes one back, so that only what failed stays counted. Counting first and undoing leaves no gap for parallel requests. */
    undo: (key: string) => { const h = hits.get(key); if (h && h.n > 0) h.n-- },
    used: (key: string) => { const h = hits.get(key); return h && h.until >= Date.now() ? h.n : 0 },
  })
}

/** `exact`: the one device. Otherwise its network, which for IPv6 is the /64. */
export function clientIp(c: Ctx, cfg: Config, exact = false) {
  // Caddy appends the real peer last, so earlier entries may be forged but the last one is not.
  const fwd = cfg.trustProxy ? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() : undefined
  const ip = fwd || c.env?.incoming?.socket.remoteAddress || 'unknown'
  if (exact || !ip.includes(':') || ip.includes('.')) return ip
  // One home or phone network is a /64. "::" stands for the zeros left out, which may be part of it.
  const [head = '', tail] = ip.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : []
  return (tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t]).slice(0, 4).join(':')
}
