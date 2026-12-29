import { streamSSE } from 'hono/streaming'
import type { SSEStreamingApi } from 'hono/streaming'
import type { Db } from './db.ts'
import type { Config, Ctx } from './http.ts'
import { common, state } from './view.ts'

type Conn = { userId: string; sessionId: string; stream: SSEStreamingApi; last: string; busy: boolean; close: () => void }

/** Pushes each person their own state, computed by the same code as the API, and only when it changed. */
export function live(db: Db, cfg: Config) {
  const conns = new Set<Conn>()
  let dirty = false, working = false, nextAt = 0, peak = 0
  const online = () => new Set([...conns].map(c => c.userId)).size

  const update = (c: Conn, shared: ReturnType<typeof common>) => {
    const user = db.get(
      'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ? AND u.suspended = 0', c.sessionId, Date.now())
    if (!user) return c.close()
    if (c.busy) return // a slow phone skips updates and catches up on the next full round
    const json = JSON.stringify(state(db, user, shared))
    if (json === c.last) return
    c.last = json
    c.busy = true
    c.stream.writeSSE({ data: `{"now":${Date.now()},"state":${json}}` }).then(() => { c.busy = false }, c.close)
  }

  const round = async () => {
    if (working) return
    working = true
    dirty = false
    const began = Date.now()
    try {
      const shared = common(db, cfg.areas, cfg.wrappedAt)
      let i = 0
      for (const c of [...conns]) {
        update(c, shared)
        if (++i % 20 === 0) await new Promise(r => setImmediate(r)) // let requests through
      }
    } catch (e) { console.error('live update failed', e) }
    // With many people a round takes seconds: rounds then get rarer, so requests keep most of the time.
    nextAt = Date.now() + 3 * (Date.now() - began)
    working = false
  }
  const timers = [
    // shortcut: one round for 500 connected people takes about a second, send differences instead beyond that.
    setInterval(() => { if (dirty && Date.now() >= nextAt) void round() }, 2000),
    // Expiry and revoked sessions change what people see without any request.
    setInterval(() => { dirty = true }, 10_000),
    setInterval(() => { for (const c of conns) if (!c.busy) c.stream.write(': ping\n\n').catch(c.close) }, 25_000),
  ]
  timers.forEach(t => t.unref())

  return {
    changed: () => { dirty = true },
    online, peak: () => peak,
    handle: (c: Ctx) => {
      const userId = c.get('user').id as string, sessionId = c.get('session').id as string
      c.header('X-Accel-Buffering', 'no')
      return streamSSE(c, stream => new Promise<void>(done => {
        const conn: Conn = { userId, sessionId, stream, last: '', busy: false, close: () => { conns.delete(conn); done() } }
        const same = [...conns].filter(x => x.userId === userId)
        if (same.length >= 5) same[0]!.close()
        conns.add(conn)
        peak = Math.max(peak, online())
        stream.onAbort(conn.close)
        update(conn, common(db, cfg.areas, cfg.wrappedAt))
      }))
    },
  }
}
