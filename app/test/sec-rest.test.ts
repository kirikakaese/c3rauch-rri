import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import * as webpush from 'web-push'
import { createApp } from '../server/app.ts'
import { createSession } from '../server/auth.ts'
import { openDb } from '../server/db.ts'
import { totp, totpStep } from '../server/crypto.ts'
import { clientIp } from '../server/http.ts'
import { adminStats, publicStats } from '../server/view.ts'

const ORIGIN = 'http://localhost:5173'
const areas = JSON.parse(readFileSync(join(import.meta.dirname, '../../areas.json'), 'utf8'))

function setup(trustProxy = false) {
  const db = openDb(':memory:')
  const { app } = createApp(db, {
    origin: ORIGIN, key: Buffer.alloc(32, 1), admins: new Set(), areas, trustProxy, wrappedAt: 0, vapid: webpush.generateVAPIDKeys(),
  }, async () => {})
  db.run("INSERT INTO users (id, handle, role, adult_confirmed, created_at) VALUES ('a-id','a','',1,0)")
  const cookie = 'kippr=' + createSession(db, 'a-id', 'test')
  const req = async (method: string, path: string, headers: Record<string, string> = {}, body?: string) =>
    app.request('/app/api' + path, { method, headers: { origin: ORIGIN, ...headers }, ...(body !== undefined && { body }) })
  return { db, app, cookie, req }
}

test('clientIp: only the last X-Forwarded-For entry counts, and none of it without the proxy', () => {
  const ip = (xff: string | undefined, trustProxy: boolean) =>
    clientIp({ req: { header: () => xff }, env: { incoming: { socket: { remoteAddress: '127.0.0.1' } } } } as any, { trustProxy } as any)
  assert.equal(ip('6.6.6.6, 203.0.113.7', true), '203.0.113.7')
  assert.equal(ip('1.2.3.4,9.9.9.9 , 203.0.113.7', true), '203.0.113.7')
  assert.equal(ip('203.0.113.7', true), '203.0.113.7')
  assert.equal(ip(undefined, true), '127.0.0.1')
  for (const forged of ['6.6.6.6', '6.6.6.6, 203.0.113.7', '::1']) assert.equal(ip(forged, false), '127.0.0.1')
})

test('rate limit: a forged leading X-Forwarded-For entry does not buy a fresh counter', async () => {
  const { req } = setup(true)
  const signup = (xff: string) => req('POST', '/signup/passkey/options', { 'x-forwarded-for': xff }, JSON.stringify({ handle: 'h' + Math.random().toString(36).slice(2, 10), adult: true }))
  // The limit itself may change; it only has to exist.
  let n = 0, status = 0
  while (n < 5000 && status !== 429) status = (await signup(`10.0.${n >> 8}.${n++ & 255}, 203.0.113.7`)).status
  assert.equal(status, 429, 'rotating the forged entry never ran into the limit')
  assert.equal((await signup('10.9.9.9, 203.0.113.7')).status, 429)
  assert.notEqual((await signup('203.0.113.7, 198.51.100.1')).status, 429) // another real peer has its own counter
})

test('rate limit: without the proxy the header is ignored', async () => {
  const { req } = setup(false)
  const signup = (xff: string) => req('POST', '/signup/passkey/options', { 'x-forwarded-for': xff }, JSON.stringify({ handle: 'h' + Math.random().toString(36).slice(2, 10), adult: true }))
  let n = 0, status = 0
  while (n < 5000 && status !== 429) status = (await signup(`10.0.${n >> 8}.${n++ & 255}`)).status
  assert.equal(status, 429, 'a new address in the header gave a new counter each time')
})

test('nothing under /app/api/ may be cached, errors included', async () => {
  const { req, cookie, app } = setup()
  const cases: [string, number, Promise<Response>][] = [
    ['status', 200, req('GET', '/status')],
    ['numbers', 200, req('GET', '/numbers')],
    ['config', 200, req('GET', '/config')],
    ['bulletin', 200, req('GET', '/bulletin')],
    ['state', 200, req('GET', '/state', { cookie })],
    ['signed out', 401, req('GET', '/state')],
    ['admin, signed out', 401, req('GET', '/admin/reports')],
    ['admin, no rights', 404, req('GET', '/admin/reports', { cookie })],
    ['unknown route, signed out', 401, req('GET', '/nope')],
    ['unknown route', 404, req('GET', '/nope', { cookie })],
    ['no origin', 403, Promise.resolve(app.request('/app/api/signin/passkey/options', { method: 'POST', body: '{}' }))],
    ['foreign origin', 403, req('POST', '/signin/passkey/options', { origin: 'https://evil.example' }, '{}')],
    ['body too large', 413, req('POST', '/signin/password', {}, 'x'.repeat(17 * 1024))],
    ['bad body', 400, req('POST', '/signin/password', {}, 'not json')],
    ['failed sign-in', 401, req('POST', '/signin/password', {}, JSON.stringify({ handle: 'nobody', password: 'x'.repeat(12), code: '' }))],
    ['HEAD', 200, req('HEAD', '/status')],
  ]
  for (const [name, status, r] of cases) {
    const res = await r
    assert.equal(res.status, status, name)
    assert.equal(res.headers.get('cache-control'), 'no-store', name)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', name)
  }
  const s = await req('GET', '/stream', { cookie })
  assert.equal(s.headers.get('cache-control'), 'no-store', 'stream')
  await s.body?.cancel()
})

test('a server error is not cacheable either', async () => {
  const { req, db } = setup()
  const log = console.error
  console.error = () => {}
  db.close() // every query now throws
  const r = await req('GET', '/status').finally(() => { console.error = log })
  assert.equal(r.status, 500)
  assert.match(r.headers.get('cache-control') ?? '', /no-store/)
})

test('numbers for everyone: a day with a single sign-up does not show as 1', () => {
  const { db } = setup(), now = Date.now()
  for (let i = 0; i < 3; i++) db.run('INSERT INTO users (id, handle, role, adult_confirmed, created_at) VALUES (?,?,?,1,?)', 'old' + i, 'old' + i, '', now - 2 * 86400_000)
  db.run("UPDATE users SET created_at = ? WHERE id = 'a-id'", now)
  const all = adminStats(db, 0, 0), open = publicStats(all)
  assert.deepEqual(all.days.slice(-3).map(d => d.n), [3, 0, 1], 'admins see the real numbers')
  assert.deepEqual(open.days.slice(-3).map(d => d.n), [3, 0, 2])
  assert.deepEqual(open.days.map(d => d.day), all.days.map(d => d.day))
})

test('2FA: a correct code forgets the typos before it, so they do not add up to a lock', async () => {
  const { req } = setup(), password = 'correct horse battery'
  const post = async (path: string, json: unknown, cookie = '') => {
    const r = await req('POST', path, { cookie }, JSON.stringify(json))
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', body: await r.json() as any }
  }
  const unbase32 = (s: string) => Buffer.from([...s].map(ch => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch).toString(2).padStart(5, '0')).join('').match(/.{8}/g)!.map(b => parseInt(b, 2)))
  const done = await post('/signup/password', { handle: 'ada', password, adult: true })
  const s = (await post('/account/totp', {}, done.cookie)).body, secret = unbase32(s.secret), step = totpStep()
  assert.equal((await post('/account/totp/confirm', { flow: s.flow, code: totp(secret, step) }, done.cookie)).status, 200)
  const wrong = (n: number) => String((Number(totp(secret, step + n)) + 1) % 1_000_000).padStart(6, '0')
  const signIn = async (code: string) => (await post('/signin/password', { handle: 'ada', password, code })).status
  for (let i = 0; i < 4; i++) assert.equal(await signIn(wrong(10 + i)), 401)
  assert.equal(await signIn(done.body.codes[0]), 200) // a recovery code, since the app's next code is a step away
  for (let i = 0; i < 4; i++) assert.equal(await signIn(wrong(20 + i)), 401)
  assert.equal(await signIn(totp(secret, step + 1)), 200, 'eight typos with a sign-in in between are no lock')
})
