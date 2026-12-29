import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as webpush from 'web-push'
import { createApp } from './app.ts'
import { EVENT_END, EVENT_ID } from '../shared/model.ts'
import { cleanup, keepBadges, openDb, postChangelog } from './db.ts'

const root = join(import.meta.dirname, '..')
const env = process.env
// Only on request: a server that forgot its configuration must not run with a known key and without the proxy's addresses.
const dev = env.KIPPR_DEV === '1'
if (dev && env.NODE_ENV === 'production') throw new Error('KIPPR_DEV=1 is for development only. Remove it from the environment.')
const need = (name: string, fallback: () => string) => {
  if (env[name]) return env[name]
  if (!dev) throw new Error(`${name} is not set. Run "npm run -s keys" to create the secrets, or set KIPPR_DEV=1 on your own machine to develop with throwaway ones.`)
  return fallback()
}

const devVapid = webpush.generateVAPIDKeys()
const key = Buffer.from(need('KIPPR_KEY', () => '00'.repeat(32)), 'hex')
if (key.length !== 32) throw new Error('KIPPR_KEY must be 64 hex characters')
const data = env.KIPPR_DATA ?? join(root, 'data')
mkdirSync(data, { recursive: true, mode: 0o700 })

const db = openDb(join(data, 'kippr.db'))
cleanup(db)
keepBadges(db, EVENT_ID, EVENT_END)
postChangelog(db, JSON.parse(readFileSync(join(root, 'changelog.json'), 'utf8')))

const { app, remind } = createApp(db, {
  origin: need('KIPPR_ORIGIN', () => 'http://localhost:5173'),
  key,
  admins: new Set((env.KIPPR_ADMINS ?? '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean)),
  areas: JSON.parse(readFileSync(join(root, '../areas.json'), 'utf8')),
  trustProxy: !dev,
  backups: join(data, 'backups'),
  wrappedAt: Date.parse(env.KIPPR_WRAPPED_AT ?? '2026-12-30T18:00:00+01:00'),
  vapid: { publicKey: need('VAPID_PUBLIC', () => devVapid.publicKey), privateKey: need('VAPID_PRIVATE', () => devVapid.privateKey) },
})

setInterval(() => { try { cleanup(db); remind() } catch (e) { console.error('cleanup failed', e) } }, 60_000)

const dist = join(root, 'dist')
app.use('*', async (c, next) => {
  await next()
  if (c.req.path.startsWith('/app/assets/') && c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable')
  else if (!c.req.path.startsWith('/app/api/')) c.header('Cache-Control', 'no-cache')
})
app.get('*', serveStatic({ root: dist, rewriteRequestPath: p => p.replace(/^\/app/, '') }))
app.get('/assets/*', c => c.notFound())
app.get('*', serveStatic({ path: join(dist, 'index.html') }))

const server = serve({ fetch: app.fetch, port: Number(env.PORT ?? 8787), hostname: '127.0.0.1' },
  i => console.log(`listening on http://127.0.0.1:${i.port}/app/`))
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(); db.close(); process.exit(0) })
