// Tests for the low findings of the security audit (L1 to L6).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock, test } from 'node:test'
import * as webpush from 'web-push'
import { createApp } from '../server/app.ts'
import { createSession } from '../server/auth.ts'
import { totp, totpStep } from '../server/crypto.ts'
import { openDb } from '../server/db.ts'

const ORIGIN = 'http://localhost:5173'
const areas = JSON.parse(readFileSync(join(import.meta.dirname, '../../areas.json'), 'utf8'))
const A = areas[0].slug as string

function setup(admins: string[] = []) {
  const db = openDb(':memory:')
  const pushed: string[][] = []
  const { app, remind } = createApp(db, {
    origin: ORIGIN, key: Buffer.alloc(32, 1), admins: new Set(admins), areas, trustProxy: false, wrappedAt: 0, vapid: webpush.generateVAPIDKeys(),
  }, async ids => { pushed.push(ids) })
  const call = async (cookie: string, method: string, path: string, json?: unknown) => {
    const r = await app.request('/app/api' + path, { method, headers: { origin: ORIGIN, cookie }, ...(json !== undefined && { body: JSON.stringify(json) }) })
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', body: await r.json() as any }
  }
  const user = (handle: string, role = admins.includes(handle) ? 'admin' : '') => {
    db.run('INSERT INTO users (id, handle, role, adult_confirmed, created_at) VALUES (?,?,?,1,0)', handle + '-id', handle, role)
    const cookie = 'kippr=' + createSession(db, handle + '-id', 'test')
    return { id: handle + '-id', cookie, do: (method: string, path: string, json?: unknown) => call(cookie, method, path, json) }
  }
  return { db, call, user, pushed, remind }
}
const unbase32 = (s: string) => {
  const bits = [...s].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2)))
}

test('L1: what ends meetups for good needs a recent sign-in, and deleting a spot for good an admin', async () => {
  const { db, user, pushed } = setup(['boss']), boss = user('boss'), mod = user('mod', 'mod'), a = user('a')
  const stale = () => db.run('UPDATE sessions SET fresh_until = 0'), fresh = () => db.run('UPDATE sessions SET fresh_until = ?', Date.now() + 60_000)
  const spot = { name_de: 'Hof', name_en: '', where_de: 'Hinten', where_en: '', x: 301, y: 250 }
  const meetups = () => db.get('SELECT count(*) n FROM alerts')!.n
  const { id } = (await a.do('POST', '/groups', { name: 'G' })).body
  assert.equal((await a.do('POST', `/groups/${id}/plan`, { area: A, open: false, at: Date.now() + 30 * 60_000 })).status, 200)

  const sent = pushed.length
  stale()
  assert.deepEqual([(await mod.do('PUT', '/admin/spots/' + A, { ...spot, status: 'hidden' })).status, (await mod.do('PUT', '/admin/spots/' + A, { ...spot, status: 'hidden' })).body.error], [403, 'reauth'])
  assert.equal(meetups(), 1, 'nothing ended')
  assert.equal((await mod.do('PUT', '/admin/spots/' + A, { ...spot, status: 'live' })).status, 200, 'editing a spot stays as easy as it was')
  assert.equal((await boss.do('DELETE', `/admin/spots/${A}/forever`)).body.error, 'reauth')
  assert.equal((await mod.do('POST', '/admin/news', { title: 'T', body: 'B', push: true })).body.error, 'reauth')
  assert.equal((await mod.do('POST', '/admin/news', { title: 'T', body: 'B', push: false })).status, 200, 'a quiet post needs none')
  assert.equal((await mod.do('PUT', '/admin/users/' + a.id, { suspended: true })).body.error, 'reauth')
  assert.equal(db.get('SELECT suspended FROM users WHERE id = ?', a.id)!.suspended, 0)
  assert.equal(pushed.length, sent, 'no push went out')

  fresh()
  assert.equal((await mod.do('DELETE', `/admin/spots/${A}/forever`)).status, 404, 'not for moderators, however fresh')
  assert.ok(!db.get("SELECT 1 FROM spots WHERE slug = ? AND status = 'deleted'", A))
  assert.equal((await mod.do('PUT', '/admin/spots/' + A, { ...spot, status: 'hidden' })).status, 200)
  assert.equal(meetups(), 0)
  assert.equal((await mod.do('POST', '/admin/news', { title: 'T', body: 'B', push: true })).status, 200)
  assert.equal((await boss.do('DELETE', `/admin/spots/${A}/forever`)).status, 200)
  assert.ok(db.get("SELECT 1 FROM spots WHERE slug = ? AND status = 'deleted'", A))
})

test('L2: whoever the owner removed cannot come back with the old invite link', async () => {
  const { user } = setup(), owner = user('o'), b = user('b'), c = user('c')
  const { id } = (await owner.do('POST', '/groups', { name: 'G' })).body
  const { token } = (await owner.do('POST', `/groups/${id}/invite`, {})).body
  for (const u of [b, c]) assert.equal((await u.do('POST', '/invites/' + token, {})).status, 200)
  assert.equal((await c.do('DELETE', `/groups/${id}/members/${c.id}`)).status, 200)
  assert.equal((await c.do('POST', '/invites/' + token, {})).status, 200, 'leaving by yourself keeps the link')
  assert.equal((await owner.do('DELETE', `/groups/${id}/members/${b.id}`)).status, 200)
  assert.deepEqual([(await b.do('GET', '/invites/' + token)).status, (await b.do('POST', '/invites/' + token, {})).status], [404, 404])
  assert.equal((await owner.do('GET', '/groups/' + id)).body.invite, null)
  assert.equal((await b.do('GET', '/groups/' + id)).status, 404)
})

test('L3: wrong 2FA codes with the right password lock the code for that account and tell the owner', async () => {
  const { db, call } = setup(), password = 'correct horse battery'
  const post = (path: string, json: unknown) => call('', 'POST', path, json)
  const done = await post('/signup/password', { handle: 'ada', password, adult: true })
  const s = (await call(done.cookie, 'POST', '/account/totp', {})).body, secret = unbase32(s.secret), step = totpStep()
  assert.equal((await call(done.cookie, 'POST', '/account/totp/confirm', { flow: s.flow, code: totp(secret, step) })).status, 200)
  const id = db.get("SELECT id FROM users WHERE handle = 'ada'")!.id
  const notices = () => db.all('SELECT title, body FROM notices WHERE user_id = ?', id)
  const wrong = (n: number) => String((Number(totp(secret, step + n)) + 1) % 1_000_000).padStart(6, '0') // off by one from a code that is not valid now either
  db.run('DELETE FROM notices')

  assert.equal((await post('/signin/password', { handle: 'ada', password: 'wrong password!', code: '000000' })).status, 401)
  assert.equal((await post('/signin/password', { handle: 'ada', password, code: '' })).status, 401)
  assert.equal(notices().length, 0, 'a wrong password or a forgotten code is no guess at the second factor')

  const answers = []
  for (let i = 0; i < 5; i++) answers.push(await post('/signin/password', { handle: 'ada', password, code: wrong(10 + i) }))
  // The right code, a fresh one: without the lock this signs in.
  answers.push(await post('/signin/password', { handle: 'ada', password, code: totp(secret, step + 1) }))
  for (const r of answers) assert.deepEqual([r.status, r.body.error, r.cookie], [401, 'signin_failed', ''], 'every failure looks the same')
  assert.equal(notices().length, 1, 'told once, not five times')
  assert.match(notices()[0]!.title, /2FA/)
  assert.equal(db.get('SELECT totp_last_step s FROM users WHERE id = ?', id)!.s, step, 'the locked code was not even looked at')
  assert.equal((await post('/signin/password', { handle: 'ada', password, code: done.body.codes[0] })).status, 200, 'a recovery code still lets the owner in')
})

test('L4: with two extra accounts, total minus own numbers no longer gives the third person’s number', async () => {
  const { user, db, call, remind } = setup(['boss']), people = ['v', 'x1', 'x2', 'x3', 'x4'].map(n => user(n)), boss = user('boss')
  const [victim, ...extra] = people as [typeof boss, ...typeof boss[]]
  const add = (u: typeof boss, n: number) => u.do('POST', '/smokes', { n })
  await add(victim, 3); await add(victim, 3); await add(victim, 1)
  await add(extra[0]!, 1)
  assert.deepEqual((await add(extra[1]!, 1)).body.all, { today: null, total: null }, 'three people were enough before')
  assert.equal((await boss.do('GET', '/numbers')).body.totals.smoked, null)
  assert.deepEqual((await add(extra[2]!, 1)).body.all, { today: null, total: null }, 'four are not enough either')
  // Five: 7 + 1 + 1 + 1 + 1 = 11 is shown as 10, so 10 minus the four own ones is not 7.
  assert.deepEqual((await add(extra[3]!, 1)).body.all, { today: 10, total: 10 })
  assert.deepEqual((await add(extra[3]!, 1)).body.all, { today: 10, total: 10 }, 'one more of the own ones changes nothing')

  // The same for the wrapped and the bulletin's hotspot.
  db.run('DELETE FROM smokes')
  for (const [i, u] of people.entries()) {
    db.run('INSERT INTO smokes VALUES (?,?,?)', u.id, '2026-12-28', i ? 1 : 7)
    if (i < 4) db.run("INSERT INTO tally VALUES (?,?,?)", u.id, 'at:' + A, i ? 1 : 7)
  }
  const at = (s: string) => Date.parse(s + ':00+01:00')
  remind(at('2026-12-28T20:00'))
  const first = (await call('', 'GET', '/bulletin')).body.body as string
  assert.match(first, /Heute wurden 10 Zigaretten gezählt/)
  assert.doesNotMatch(first, /Hotspot/, 'check-ins of four people are not named')
  db.run("INSERT INTO tally VALUES (?,?,?)", people[4]!.id, 'at:' + A, 1)
  db.run('DELETE FROM notices')
  for (const u of people) db.run('INSERT INTO smokes VALUES (?,?,?)', u.id, '2026-12-29', 2)
  remind(at('2026-12-29T20:00'))
  assert.match((await call('', 'GET', '/bulletin')).body.body, /mit 10 gezählten Check-ins ein Hotspot/, '11 check-ins of five people, rounded')
})

test('L5: without KIPPR_DEV=1 the server does not start on fallback secrets', async () => {
  const data = mkdtempSync(join(tmpdir(), 'kippr-low-'))
  const start = (extra: Record<string, string | undefined>) => new Promise<{ code: number | null; out: string }>(resolve => {
    const { NODE_ENV, KIPPR_DEV, KIPPR_KEY, KIPPR_ORIGIN, VAPID_PUBLIC, VAPID_PRIVATE, ...env } = process.env
    const p = spawn(process.execPath, [join(import.meta.dirname, '../server/index.ts')], { env: { ...env, KIPPR_DATA: data, PORT: '0', ...extra } })
    let out = ''
    p.stdout.on('data', d => { out += d; if (out.includes('listening')) p.kill() })
    p.stderr.on('data', d => { out += d })
    p.on('close', code => resolve({ code, out }))
  })
  try {
    for (const env of [{}, { NODE_ENV: 'development' }, { NODE_ENV: 'test' }, { KIPPR_DEV: '0' }, { KIPPR_DEV: '1', NODE_ENV: 'production' }]) {
      const r = await start(env)
      assert.ok(r.code !== 0 && !r.out.includes('listening'), JSON.stringify(env) + ' must not start: ' + r.out.slice(0, 200))
    }
    assert.match((await start({})).out, /KIPPR_KEY is not set/)
    assert.match((await start({ KIPPR_DEV: '1' })).out, /listening/, 'development still works, when asked for')
  } finally { rmSync(data, { recursive: true, force: true }) }
})

test('L6: status and totals are answered from a copy for a few seconds', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  try {
    const { db, call, user } = setup(['boss']), boss = user('boss')
    const seen = async () => [(await call('', 'GET', '/numbers')).body.people.all, (await boss.do('GET', '/numbers')).body.people.all, (await call('', 'GET', '/status')).body.version]
    assert.deepEqual(await seen(), ['1-2', 1, ''])
    for (const h of ['a', 'b', 'c']) user(h)
    db.run("INSERT INTO notices VALUES ('n', NULL, NULL, 't', 'b', '', ?, NULL, '9.9')", Date.now())
    // Counts the statements, to see that a flood of requests costs nothing.
    const get = db.get.bind(db)
    let queries = 0
    db.get = ((...a: Parameters<typeof get>) => { if (!/sessions|users WHERE id/.test(a[0])) queries++; return get(...a) }) as typeof get
    for (let i = 0; i < 20; i++) assert.deepEqual(await seen(), ['1-2', 1, ''])
    assert.equal(queries, 0)
    mock.timers.tick(6000)
    assert.deepEqual(await seen(), [4, 4, '9.9'], 'and fresh again after that')
    assert.ok(!('suspended' in (await call('', 'GET', '/numbers')).body.people) && 'suspended' in (await boss.do('GET', '/numbers')).body.people, 'the two views stay apart')
  } finally { mock.timers.reset() }
})
