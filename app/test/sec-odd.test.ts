import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import * as webpush from 'web-push'
import { createApp } from '../server/app.ts'
import { createSession } from '../server/auth.ts'
import { cleanup, openDb } from '../server/db.ts'

const ORIGIN = 'http://localhost:5173'
const areas = JSON.parse(readFileSync(join(import.meta.dirname, '../../areas.json'), 'utf8'))
const [A, B] = areas.map((a: any) => a.slug)

function setup() {
  const db = openDb(':memory:')
  const { app } = createApp(db, {
    origin: ORIGIN, key: Buffer.alloc(32, 1), admins: new Set(), areas, trustProxy: false, wrappedAt: 0, vapid: webpush.generateVAPIDKeys(),
  }, async () => {})
  const call = async (cookie: string, method: string, path: string, json?: unknown) => {
    const r = await app.request('/app/api' + path, { method, headers: { origin: ORIGIN, cookie }, ...(json !== undefined && { body: JSON.stringify(json) }) })
    return { status: r.status, body: await r.json() as any }
  }
  const user = (handle: string) => {
    db.run('INSERT INTO users (id, handle, wrapped, adult_confirmed, created_at) VALUES (?,?,1,1,0)', handle + '-id', handle)
    const cookie = 'kippr=' + createSession(db, handle + '-id', 'test')
    return { id: handle + '-id', do: (method: string, path: string, json?: unknown) => call(cookie, method, path, json) }
  }
  return { db, call, user }
}

test('a script that hops between areas is counted only a few times an hour', async () => {
  const { db, user } = setup(), a = user('ada')
  for (let i = 0; i < 12; i++)
    assert.equal((await a.do('POST', '/checkin', { area: i % 2 ? B : A, kind: 'here', minutes: 5, visibility: 'all' })).status, 200)
  // Checking in still works and moves the person, it just stops counting.
  assert.equal(db.get('SELECT area FROM checkins WHERE user_id = ?', a.id)!.area, B)
  assert.equal(db.get("SELECT sum(n) n FROM tally WHERE user_id = ? AND what LIKE 'at:%'", a.id)!.n, 4)
  // Checking out and in again at the same place is no way around it either.
  for (let i = 0; i < 3; i++) { await a.do('DELETE', '/checkin'); await a.do('POST', '/checkin', { area: A, kind: 'here', minutes: 5, visibility: 'all' }) }
  assert.equal(db.get("SELECT sum(n) n FROM tally WHERE user_id = ? AND what LIKE 'at:%'", a.id)!.n, 4)
  // The limit is per account.
  const b = user('bob')
  await b.do('POST', '/checkin', { area: A, kind: 'here', minutes: 5, visibility: 'all' })
  assert.equal(db.get('SELECT n FROM tally WHERE user_id = ? AND what = ?', b.id, 'at:' + A)!.n, 1)
})

test('a deleted nickname stays taken for 30 days, and only its hash is kept', async () => {
  const { db, call, user } = setup(), password = 'correct horse battery'
  assert.equal((await user('Ada').do('DELETE', '/account/me')).status, 200)
  assert.equal(db.get('SELECT 1 FROM users WHERE handle = ?', 'Ada'), undefined)
  for (const handle of ['Ada', 'ada', 'ADA'])
    assert.equal((await call('', 'POST', '/signup/password', { handle, password, adult: true })).body.error, 'handle_taken')
  assert.equal((await call('', 'POST', '/signup/passkey/options', { handle: 'ada', adult: true })).body.error, 'handle_taken')
  const rows = db.all('SELECT * FROM gone')
  assert.equal(rows.length, 1)
  assert.deepEqual(Object.keys(rows[0]!), ['handle_hash', 'until'])
  assert.ok(!/ada/i.test(rows[0]!.handle_hash))
  assert.ok(Math.abs(rows[0]!.until - Date.now() - 30 * 86400_000) < 60_000)
  cleanup(db, Date.now() + 29 * 86400_000)
  assert.equal((await call('', 'POST', '/signup/password', { handle: 'ada', password, adult: true })).body.error, 'handle_taken')
  cleanup(db, Date.now() + 31 * 86400_000)
  assert.equal(db.get('SELECT 1 FROM gone'), undefined)
  assert.equal((await call('', 'POST', '/signup/password', { handle: 'ada', password, adult: true })).status, 200)
})
