import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import * as webpush from 'web-push'
import { createApp } from '../server/app.ts'
import { createSession } from '../server/auth.ts'
import { Busy, checkPassword } from '../server/crypto.ts'
import { cleanup, openDb } from '../server/db.ts'

const ORIGIN = 'http://localhost:5173'
const areas = JSON.parse(readFileSync(join(import.meta.dirname, '../../areas.json'), 'utf8'))

/** Like api.test.ts, but behind the proxy, so every request can come from its own address (`from`). */
function setup(admins: string[] = []) {
  const db = openDb(':memory:')
  const { app } = createApp(db, {
    origin: ORIGIN, key: Buffer.alloc(32, 1), admins: new Set(admins), areas, trustProxy: true, wrappedAt: 0, vapid: webpush.generateVAPIDKeys(),
  }, async () => {})
  const call = async (cookie: string, method: string, path: string, json?: unknown, from = '192.0.2.1') => {
    const r = await app.request('/app/api' + path, {
      method, headers: { origin: ORIGIN, cookie, 'x-forwarded-for': from }, ...(json !== undefined && { body: JSON.stringify(json) }),
    })
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', body: await r.json() as any }
  }
  const user = (handle: string, role = admins.includes(handle) ? 'admin' : '') => {
    db.run('INSERT INTO users (id, handle, role, adult_confirmed, created_at) VALUES (?,?,?,1,0)', handle + '-id', handle, role)
    const cookie = 'kippr=' + createSession(db, handle + '-id', 'test')
    return { id: handle + '-id', cookie, do: (method: string, path: string, json?: unknown) => call(cookie, method, path, json) }
  }
  return { db, call, user }
}
const password = 'correct horse battery'
const v4 = (i: number) => `198.51.${i >> 8}.${i & 255}`

test('M1: malformed sign-ups use up nobody\'s budget', async () => {
  const { call } = setup()
  for (let i = 0; i < 1100; i++) assert.equal((await call('', 'POST', '/signup/password', { handle: '!', password, adult: true })).status, 400)
  for (let i = 0; i < 100; i++) assert.equal((await call('', 'POST', '/signup/password', { handle: 'ada', password: 'short', adult: true })).body.error, 'weak_password')
  assert.equal((await call('', 'POST', '/signup/passkey/options', { handle: 'ada', adult: true })).status, 200)
})

test('M1: one device that floods is stopped without taking its whole /64 along', async () => {
  const { call } = setup()
  const options = (from: string) => call('', 'POST', '/signin/passkey/options', {}, from)
  const flood = await Promise.all(Array.from({ length: 301 }, () => options('2001:db8:0:1::bad')))
  assert.equal(flood.filter(r => r.status === 200).length, 30)
  assert.equal(flood.at(-1)!.body.error, 'slow_down')
  assert.equal((await options('2001:db8:0:1::2')).status, 200, 'the neighbour in the same network')
  // Sign-up likewise: the device's own share is small.
  const signup = (handle: string, from: string) => call('', 'POST', '/signup/passkey/options', { handle, adult: true }, from)
  for (let i = 0; i < 201; i++) await signup('n' + i, '2001:db8:0:1::bad')
  assert.equal((await signup('late', '2001:db8:0:1::bad')).body.error, 'slow_down')
  assert.equal((await signup('ada', '2001:db8:0:1::2')).status, 200)
})

test('M1: wrong passwords from a few addresses do not lock the owner out, and right ones are not counted', async () => {
  const { call } = setup()
  const signin = (p: string, from: string) => call('', 'POST', '/signin/password', { handle: 'ada', password: p, code: '' }, from)
  assert.equal((await call('', 'POST', '/signup/password', { handle: 'ada', password, adult: true }, '203.0.113.9')).status, 200)
  for (let i = 0; i < 11; i++) assert.equal((await signin(password, '203.0.113.9')).status, 200, 'own sign-in ' + i)
  for (let a = 0; a < 5; a++)
    assert.deepEqual((await Promise.all(Array.from({ length: 10 }, () => signin('wrong', v4(a))))).map(r => r.status), Array(10).fill(401))
  assert.equal((await signin(password, v4(0))).status, 429, 'whoever guessed stays out')
  assert.equal((await signin(password, '203.0.113.9')).status, 200, 'the owner, from an address that guessed nothing')
  assert.equal((await signin(password, '203.0.113.77')).status, 200, 'and from a new one')
})

test('M2: one device gets few password hashes, others in its network are not held up', async () => {
  const { call } = setup()
  const signin = (handle: string, from: string) => call('', 'POST', '/signin/password', { handle, password, code: '' }, from)
  for (let i = 0; i < 10; i++) assert.equal((await signin('nobody' + i, '2001:db8:0:2::bad')).status, 401)
  assert.equal((await signin('nobody10', '2001:db8:0:2::bad')).status, 429)
  assert.equal((await call('', 'POST', '/signup/password', { handle: 'eve', password, adult: true }, '2001:db8:0:2::bad')).status, 429, 'sign-up hashes too')
  assert.equal((await signin('nobody', '2001:db8:0:2::2')).status, 401)
})

test('M2: signed-in people get their hash before the anonymous queue, even when that is full', async () => {
  let done = 0
  const crowd = Array.from({ length: 52 }, () => checkPassword('x', null).then(() => done++)) // 2 running, 50 waiting
  await assert.rejects(checkPassword('x', null), Busy)
  await checkPassword('x', null, true)
  assert.ok(done <= 4, `${done} anonymous hashes went first`)
  await Promise.all(crowd)
})

test('M2: a flood of sign-in challenges drops neither a signed-in person\'s flow nor a fresh anonymous one', async t => {
  const { call, user } = setup()
  t.after(() => mock.timers.reset())
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const ada = user('ada')
  const used = async (cookie: string, path: string, flow: string) => (await call(cookie, 'POST', path, { flow, response: { id: 'none' } })).body.error
  const mine = (await ada.do('POST', '/account/reauth/options', {})).body.flow
  const first = (await call('', 'POST', '/signin/passkey/options', {})).body.flow
  for (let i = 0; i < 5010; i++) await call('', 'POST', '/signin/passkey/options', {}, v4(i))
  assert.equal((await call('', 'POST', '/signin/passkey/options', {}, v4(6000))).body.error, 'slow_down', 'turned away instead of pushing others out')
  const second = (await ada.do('POST', '/account/reauth/options', {})).body.flow
  assert.ok(second, 'signed-in people still get one')
  assert.equal(await used('', '/signin/passkey/verify', first), 'signin_failed', 'still there: the passkey is what failed')
  mock.timers.tick(61_000)
  assert.equal((await call('', 'POST', '/signin/passkey/options', {}, v4(6000))).status, 200, 'older than a minute makes room')
  assert.equal(await used(ada.cookie, '/account/reauth/passkey', mine), 'signin_failed')
  // One account cannot fill the other map either.
  for (let i = 0; i < 30; i++) await ada.do('POST', '/account/reauth/options', {})
  assert.equal((await ada.do('POST', '/account/reauth/options', {})).body.error, 'slow_down')
})

test('M3: reports about the moderation and the reporter\'s name are for admins only, and everything is logged', async () => {
  const { db, user } = setup(['boss'])
  const boss = user('boss'), mod = user('mod1', 'mod'), other = user('mod2', 'mod'), guest = user('guest'), troll = user('troll')
  await guest.do('POST', '/reports', { userId: mod.id, reason: 'abuses the role' })
  await guest.do('POST', '/reports', { userId: troll.id, reason: 'spam everywhere' })
  const seen = async (u: typeof boss) => (await u.do('GET', '/admin/reports')).body.reports as any[]
  for (const m of [mod, other]) {
    const list = await seen(m)
    assert.deepEqual(list.map(r => r.handle), ['troll'], 'no reports about moderators')
    assert.ok(!JSON.stringify(list).includes('guest'), 'no reporter')
  }
  const all = await seen(boss)
  assert.deepEqual(all.map(r => [r.handle, r.reporter]).sort(), [['mod1', 'guest'], ['troll', 'guest']])
  const about = (handle: string) => all.find(r => r.handle === handle).id
  for (const m of [mod, other]) await m.do('DELETE', '/admin/reports/' + about('mod1'))
  assert.equal((await seen(boss)).length, 2, 'a moderator cannot drop it')
  assert.equal((await mod.do('GET', '/admin/log')).status, 404)
  assert.deepEqual((await boss.do('GET', '/admin/log')).body, [], 'what was refused is not in it')

  // Every action leaves a line.
  assert.equal((await mod.do('PUT', '/admin/users/' + guest.id, { suspended: true })).status, 200)
  await mod.do('PUT', '/admin/users/' + guest.id, { suspended: false })
  await mod.do('DELETE', '/admin/reports/' + about('troll'))
  await boss.do('DELETE', '/admin/reports/' + about('mod1'))
  db.run('UPDATE users SET lighter = ? WHERE id = ?', 'red.steel.' + '1'.repeat(132), troll.id)
  assert.equal((await mod.do('DELETE', `/admin/users/${troll.id}/drawing`)).status, 200)
  await boss.do('POST', '/admin/news', { title: 'Hello', body: 'x', push: false })
  await boss.do('DELETE', '/admin/news/' + db.get("SELECT id FROM notices WHERE title = 'Hello'")!.id)
  const spot = { name_de: 'Hof', name_en: '', where_de: 'hinten', where_en: '', x: 100, y: 200, status: 'live' }
  assert.equal((await boss.do('POST', '/admin/spots', spot)).status, 200)
  assert.equal((await boss.do('PUT', '/admin/spots/spot-1', { ...spot, name_de: 'Garten' })).status, 200)
  await boss.do('PUT', '/admin/mods', { handle: 'troll', on: true })
  await boss.do('PUT', '/admin/mods', { handle: 'troll', on: false })
  await boss.do('PUT', '/admin/closed', { on: true })
  await boss.do('PUT', '/admin/closed', { on: false })
  const log = (await boss.do('GET', '/admin/log')).body as any[]
  assert.ok(log.every(l => l.createdAt > 0))
  const lines = log.map(l => `${l.actor} ${l.action} ${l.target}`.trim()).reverse()
  for (const want of ['mod1 suspended guest', 'mod1 unsuspended guest', 'mod1 report_deleted troll', 'boss report_deleted mod1', 'boss news_posted Hello', 'boss news_deleted Hello',
    'mod1 drawing_removed troll', 'boss spot_added spot-1', 'boss spot_changed spot-1', 'boss mod_granted troll', 'boss mod_revoked troll', 'boss closed', 'boss opened']) assert.ok(lines.includes(want), want + ' missing in ' + lines.join(' | '))
  assert.equal((await seen(boss)).length, 0)
  assert.equal((await mod.do('GET', '/admin/log')).status, 404, 'admins only')
  cleanup(db, Date.now() + 31 * 86400_000)
  assert.equal(db.get('SELECT count(*) n FROM modlog')!.n, 0, 'gone after 30 days')
})
