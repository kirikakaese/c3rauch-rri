import * as webpush from 'web-push'
import type { Row } from './db.ts'
import type { Deps } from './http.ts'

// Endpoints come from the client, so only the browsers' own push services are allowed (prevents SSRF).
const HOSTS = /^(fcm\.googleapis\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/
export function allowedEndpoint(s: string) {
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && HOSTS.test(u.hostname)
  } catch { return false }
}

export type Message = { title: string; body: string; url: string; tag: string }
export type Pusher = (userIds: string[], message: (user: Row) => Message) => Promise<void>

export const pusher = ({ db, cfg }: Pick<Deps, 'db' | 'cfg'>): Pusher => async (userIds, message) => {
  const now = Date.now()
  await Promise.all(userIds.flatMap(id => {
    const user = db.get('SELECT * FROM users WHERE id = ? AND quiet_until <= ?', id, now)
    return !user ? [] : db.all(
      'SELECT p.* FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id WHERE s.user_id = ? AND s.expires_at > ?', id, now,
    ).map(async p => {
      try {
        await webpush.sendNotification({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } },
          JSON.stringify(message(user)),
          { TTL: 600, urgency: 'high', timeout: 10_000, vapidDetails: { subject: cfg.origin.startsWith('https:') ? cfg.origin : 'mailto:dev@localhost', ...cfg.vapid } })
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) db.run('DELETE FROM push_subscriptions WHERE endpoint = ?', p.endpoint)
        else console.error('push failed', e?.statusCode ?? e?.code ?? 'unknown')
      }
    })
  }))
}
