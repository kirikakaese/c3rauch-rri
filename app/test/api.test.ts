import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import * as webpush from 'web-push'
import { BLANK, designText, lighterFor, lighterShapes, parseDesign, widened } from '../shared/lighter.ts'
import type { State } from '../shared/model.ts'
import { createApp } from '../server/app.ts'
import { createSession, newRecoveryCodes } from '../server/auth.ts'
import { totp, totpStep } from '../server/crypto.ts'
import { cleanup, keepBadges, openDb, postChangelog } from '../server/db.ts'
import { clientIp } from '../server/http.ts'
import { allowedEndpoint } from '../server/push.ts'

const ORIGIN = 'http://localhost:5173'
const areas = JSON.parse(readFileSync(join(import.meta.dirname, '../../areas.json'), 'utf8'))
const [A, B] = areas.map((a: any) => a.slug)

function setup(admins: string[] = [], wrappedAt = 0) {
  const db = openDb(':memory:')
  const pushed: string[][] = []
  const { app, remind } = createApp(db, {
    origin: ORIGIN, key: Buffer.alloc(32, 1), admins: new Set(admins), areas, trustProxy: false, wrappedAt, vapid: webpush.generateVAPIDKeys(),
  }, async ids => { pushed.push(ids) })
  const call = async (cookie: string, method: string, path: string, json?: unknown, headers = {}) => {
    const r = await app.request('/app/api' + path, {
      method, headers: { origin: ORIGIN, cookie, ...headers }, ...(json !== undefined && { body: JSON.stringify(json) }),
    })
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '', body: await r.json() as any }
  }
  const user = (handle: string) => {
    db.run('INSERT INTO users (id, handle, role, adult_confirmed, created_at) VALUES (?,?,?,1,0)', handle + '-id', handle, admins.includes(handle) ? 'admin' : '')
    const cookie = 'kippr=' + createSession(db, handle + '-id', 'test')
    return {
      id: handle + '-id', cookie,
      do: (method: string, path: string, json?: unknown) => call(cookie, method, path, json),
      state: async () => (await call(cookie, 'GET', '/state')).body.state as State,
      /** First message of the live stream. */
      stream: async () => {
        const r = await app.request('/app/api/stream', { headers: { cookie } })
        const reader = r.body!.getReader()
        const { value } = await reader.read()
        await reader.cancel()
        return JSON.parse(new TextDecoder().decode(value).match(/data: ?(.*)/)![1]!).state as State
      },
    }
  }
  type U = ReturnType<typeof user>
  const group = async (owner: U, ...others: U[]) => {
    const { id } = (await owner.do('POST', '/groups', { name: 'G' })).body
    const { token } = (await owner.do('POST', `/groups/${id}/invite`, {})).body
    for (const o of others) assert.equal((await o.do('POST', '/invites/' + token, {})).status, 200)
    return { id: id as string, token: token as string }
  }
  const here = (u: U, visibility = 'all', area = A) => u.do('POST', '/checkin', { area, kind: 'here', minutes: 20, visibility })
  return { db, call, user, group, here, pushed, remind }
}

test('TOTP matches the RFC 6238 vectors', () => {
  const secret = Buffer.from('12345678901234567890')
  for (const [time, code] of [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']] as const)
    assert.equal(totp(secret, totpStep(time * 1000), 8), code)
})

const unbase32 = (s: string) => {
  const bits = [...s].map(c => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2)))
}

test('password account: TOTP is optional, but once on nothing works without it', async () => {
  const { db, call } = setup(['boss'])
  const post = (path: string, json: unknown) => call('', 'POST', path, json)
  const password = 'correct horse battery'
  assert.equal((await post('/signup/password', { handle: 'boss', password, adult: true })).body.error, 'handle_taken')
  assert.equal((await post('/signup/password', { handle: 'ada', password })).body.error, 'adults_only')
  assert.equal((await post('/signup/password', { handle: 'ada', password: 'short', adult: true })).body.error, 'weak_password')

  const done = await post('/signup/password', { handle: 'ada', password, adult: true })
  assert.equal(done.body.codes.length, 10)
  const me = (method: string, path: string, json?: unknown) => call(done.cookie, method, path, json)
  assert.equal((await me('GET', '/state')).body.state.me.hasTotp, false)
  db.run('UPDATE sessions SET fresh_until = 0')
  assert.equal((await me('POST', '/account/totp', {})).body.error, 'reauth')
  assert.equal((await me('POST', '/account/reauth/password', { password: 'wrong' })).body.error, 'wrong_password')
  assert.equal((await me('POST', '/account/reauth/password', { password })).status, 200)

  const s = (await me('POST', '/account/totp', {})).body
  const secret = unbase32(s.secret), step = totpStep()
  assert.equal((await me('POST', '/account/totp/confirm', { flow: s.flow, code: 'nope' })).status, 400)
  assert.equal((await me('POST', '/account/totp/confirm', { flow: s.flow, code: totp(secret, step) })).status, 200)
  assert.equal((await me('POST', '/account/reauth/password', { password })).status, 400, 'with 2FA the password alone confirms nothing')
  assert.equal((await post('/signin/password', { handle: 'ada', password: '', code: done.body.codes[1] })).status, 401, 'with 2FA a recovery code needs the password')

  const fails = await Promise.all([
    post('/signin/password', { handle: 'ada', password, code: '' }),
    post('/signin/password', { handle: 'ada', password, code: totp(secret, step) }), // replay
    post('/signin/password', { handle: 'ada', password: 'wrong', code: totp(secret, step + 1) }),
    post('/signin/password', { handle: 'nobody', password, code: '123456' }),
    post('/signin/password', { handle: 'ada', password: 'wrong', code: done.body.codes[0] }),
  ])
  for (const f of fails) assert.deepEqual([f.status, f.body.error, f.cookie], [401, 'signin_failed', ''])

  const fine = { handle: 'ADA', password, code: totp(secret, step + 1) }
  assert.deepEqual((await Promise.all([post('/signin/password', fine), post('/signin/password', fine)])).map(r => r.status).sort(), [200, 401], 'parallel replay')
  assert.equal((await post('/signin/password', { handle: 'ada', password, code: done.body.codes[0].toLowerCase() })).status, 200)
  assert.equal((await post('/signin/password', { handle: 'ada', password, code: done.body.codes[0] })).status, 401)
  db.run('UPDATE sessions SET fresh_until = 0')
  assert.equal((await me('DELETE', '/account/totp')).body.error, 'reauth')
  db.run('UPDATE sessions SET fresh_until = ?', Date.now() + 1e6)
  assert.equal((await me('DELETE', '/account/totp')).status, 200)
  assert.equal((await me('GET', '/state')).body.state.me.hasTotp, false)
})

test('password without 2FA: signs in alone, and a recovery code replaces a forgotten one', async () => {
  const { call } = setup(), password = 'correct horse battery'
  const { codes } = (await call('', 'POST', '/signup/password', { handle: 'ada', password, adult: true })).body
  const tries = [[password, '', 200], ['wrong', '', 401], ['', '', 401], ['', codes[0], 200], ['', codes[0], 401], [password, 'ignored', 200]]
  for (const [p, code, status] of tries) assert.equal((await call('', 'POST', '/signin/password', { handle: 'ada', password: p, code })).status, status, `${p} ${code}`)
  assert.equal((await call('', 'POST', '/signup/password', { handle: 'Ada', password, adult: true })).body.error, 'handle_taken')
})

test('passkey account can use a recovery code once, and never loses its last method', async () => {
  const { db, call, user } = setup()
  const u = user('ada')
  db.run("INSERT INTO passkeys VALUES ('k', ?, x'00', 0, '[]', 0)", u.id)
  const [code] = newRecoveryCodes(db, u.id)
  assert.equal((await call('', 'POST', '/signin/password', { handle: 'ada', code })).status, 200)
  assert.equal((await call('', 'POST', '/signin/password', { handle: 'ada', code })).status, 401)
  assert.equal((await u.do('DELETE', '/account/passkeys/k')).body.error, 'last_method')
  db.run('UPDATE sessions SET fresh_until = 0')
  for (const [m, p] of [['DELETE', '/account/me'], ['POST', '/account/recovery'], ['POST', '/account/passkeys/options'], ['DELETE', '/account/passkeys/k'], ['POST', '/account/password'], ['POST', '/account/totp'], ['DELETE', '/account/totp']] as const)
    assert.equal((await u.do(m, p, m === 'POST' ? {} : undefined)).body.error, 'reauth', p)
})

test('passkey: a real signature signs in and confirms only its own account', async () => {
  const { db, call, user } = setup(), ada = user('ada'), eve = user('eve')
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), jwk = publicKey.export({ format: 'jwk' })
  // The public key as the authenticator sends it (COSE, ES256).
  db.run("INSERT INTO passkeys VALUES ('ZXZl', ?, ?, 0, '[]', 0)", eve.id,
    Buffer.concat([Buffer.from('a5010203262001215820', 'hex'), Buffer.from(jwk.x!, 'base64url'), Buffer.from('225820', 'hex'), Buffer.from(jwk.y!, 'base64url')]))
  let counter = 0 // has to grow with every use
  const sign = (challenge: string, key = privateKey) => {
    const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: ORIGIN }))
    const auth = Buffer.concat([createHash('sha256').update('localhost').digest(), Buffer.from([5, 0, 0, 0, ++counter])])
    const signature = createSign('sha256').update(Buffer.concat([auth, createHash('sha256').update(client).digest()])).sign(key)
    return { id: 'ZXZl', rawId: 'ZXZl', type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: client.toString('base64url'), authenticatorData: auth.toString('base64url'), signature: signature.toString('base64url') } }
  }
  const start = async (cookie: string, path: string) => (await call(cookie, 'POST', path, {})).body

  let s = await start('', '/signin/passkey/options')
  assert.equal((await call('', 'POST', '/signin/passkey/verify', { flow: s.flow, response: sign(s.options.challenge, generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey) })).status, 401, 'wrong key')
  s = await start('', '/signin/passkey/options')
  const signedIn = await call('', 'POST', '/signin/passkey/verify', { flow: s.flow, response: sign(s.options.challenge) })
  assert.equal((await call(signedIn.cookie, 'GET', '/state')).body.state.me.handle, 'eve')

  db.run('UPDATE sessions SET fresh_until = 0')
  s = await start(eve.cookie, '/account/reauth/options')
  assert.equal((await ada.do('POST', '/account/reauth/passkey', { flow: s.flow, response: sign(s.options.challenge) })).status, 401, "another account's passkey")
  assert.equal((await ada.do('POST', '/account/recovery', {})).body.error, 'reauth')
  s = await start(eve.cookie, '/account/reauth/options')
  assert.equal((await eve.do('POST', '/account/reauth/passkey', { flow: s.flow, response: sign(s.options.challenge) })).status, 200)
  assert.equal((await eve.do('POST', '/account/recovery', {})).body.codes.length, 10)
})

test('visibility matrix, for the grid and the stream', async () => {
  const { user, group, here } = setup()
  const host = user('host'), friend = user('friend'), stranger = user('stranger'), blocked = user('blocked'), blocker = user('blocker')
  await group(friend, host, blocked, blocker)
  await host.do('POST', '/blocks', { userId: blocked.id })
  await blocker.do('POST', '/blocks', { userId: host.id })
  const expected = {
    all: { friend: true, stranger: true, blocked: false, blocker: false },
    groups: { friend: true, stranger: false, blocked: false, blocker: false },
    count: { friend: false, stranger: false, blocked: false, blocker: false },
  }
  const viewers = { friend, stranger, blocked, blocker }
  for (const [visibility, row] of Object.entries(expected)) {
    await here(host, visibility)
    for (const [name, sees] of Object.entries(row)) {
      const v = viewers[name as keyof typeof viewers]
      for (const s of [await v.state(), await v.stream()]) {
        assert.equal(s.people.some(p => p.id === host.id), sees, `${visibility} / ${name}`)
        assert.equal(s.counts[A], '1-2')
        if (!sees) assert.ok(!JSON.stringify(s).includes('host'), `${visibility} / ${name} leaks`)
      }
      assert.equal((await v.do('POST', '/ping', { userId: host.id })).status, sees ? 200 : 404)
    }
  }
})

test('flirting is shown only to people who set it too', async () => {
  const { user, here } = setup()
  const a = user('a1'), b = user('b1')
  const save = (u: typeof a, tags: string[]) => u.do('PUT', '/me', { pronouns: '', bio: '', dect: '', tags })
  await save(a, ['flirt', 'vape'])
  await here(a)
  assert.deepEqual((await b.state()).people[0]!.tags, ['vape'])
  await save(b, ['flirt'])
  assert.deepEqual((await b.state()).people[0]!.tags, ['flirt', 'vape'])
  assert.equal((await save(b, ['cocaine'])).status, 400)
})

test('check-ins: one place, exact counts from three, expiry without cleanup', async () => {
  const { db, user, here } = setup()
  const us = ['a1', 'b1', 'c1'].map(user), [a, b] = us as [ReturnType<typeof user>, ReturnType<typeof user>]
  for (const u of us) await here(u)
  assert.equal((await a.state()).counts[A], 3)
  await here(b, 'all', B)
  assert.deepEqual([(await a.state()).counts[A], (await a.state()).counts[B]], ['1-2', '1-2'])
  for (let i = 0; i < 5; i++) await a.do('POST', '/checkin/extend', {})
  assert.ok((await a.state()).checkin!.expiresAt <= Date.now() + 3600_000)
  db.run('UPDATE checkins SET expires_at = ?', Date.now() - 1)
  const s = await a.state()
  assert.deepEqual([s.checkin, s.people, s.counts[A]], [null, [], 0])
  assert.equal(db.get('SELECT count(*) n FROM checkins')!.n, 3)
  cleanup(db)
  assert.equal(db.get('SELECT count(*) n FROM checkins')!.n, 0)
  assert.equal((await a.do('POST', '/checkin', { area: 'inside', kind: 'here', minutes: 20, visibility: 'all' })).body.error, 'bad_area')
})

test('"Coming!" once per check-in, and it survives arriving', async () => {
  const { user, pushed } = setup()
  const a = user('a1'), b = user('b1')
  await a.do('POST', '/checkin', { area: A, kind: 'soon', visibility: 'all' })
  await b.do('POST', '/ping', { userId: a.id })
  await b.do('POST', '/ping', { userId: a.id })
  assert.deepEqual(pushed, [[a.id]])
  await a.do('POST', '/checkin', { area: A, kind: 'here', minutes: 5, visibility: 'all' })
  assert.deepEqual((await a.state()).pings.map(p => p.handle), ['b1'])
  assert.equal((await b.state()).people[0]!.pinged, true)
})

test('"Got a light?" needs both at the same spot, sends one message, and ends with the check-in', async () => {
  const { user, here, pushed, db } = setup(), [a, b, c] = ['a1', 'b1', 'c1'].map(user) as [ReturnType<typeof user>, ReturnType<typeof user>, ReturnType<typeof user>]
  const clink = (from: typeof a, to: typeof a) => from.do('POST', '/clink', { userId: to.id }).then(r => r.status)
  await here(a)
  assert.equal(await clink(b, a), 404, 'not checked in')
  await here(b, 'all', B)
  assert.equal(await clink(b, a), 404, 'somewhere else')
  await b.do('POST', '/checkin', { area: A, kind: 'soon', visibility: 'all' })
  assert.equal(await clink(b, a), 404, 'only on the way')
  await here(b)
  await here(c, 'count')
  assert.equal(await clink(b, c), 404, 'does not reveal who is only counted')
  assert.equal(await clink(b, a), 200)
  assert.equal(await clink(b, a), 200)
  assert.deepEqual(pushed, [[a.id]])
  assert.deepEqual((await a.state()).clinks.map(p => p.handle), ['b1'])
  assert.equal((await b.do('DELETE', '/clink/' + a.id)).status, 200)
  assert.deepEqual((await a.state()).clinks, [], 'closed the screen')
  await clink(b, a)
  assert.equal((await a.state()).clinks.length, 1)
  await clink(a, b)
  assert.equal(pushed.length, 1, 'b is already waiting')
  assert.equal(await clink(c, a), 200)
  assert.equal(await clink(a, c), 200, 'c asked, so a may answer')
  await a.do('POST', '/blocks', { userId: b.id })
  assert.equal(db.get('SELECT count(*) n FROM clinks')!.n, 2, 'only those with c')
  assert.equal(await clink(b, a), 404, 'blocked')
})

test('a profile page only opens for people who can see that person anyway', async () => {
  const { user, here, group, db } = setup(), [a, b, c] = ['a1', 'b1', 'c1'].map(user) as [ReturnType<typeof user>, ReturnType<typeof user>, ReturnType<typeof user>]
  const see = async (from: typeof a, who: typeof a) => (await from.do('GET', '/people/' + who.id)).status
  assert.equal(await see(a, a), 200, 'yourself')
  assert.equal(await see(b, a), 404)
  await here(a, 'count')
  assert.equal(await see(b, a), 404, 'only counted')
  await here(a)
  assert.equal(await see(b, a), 200)
  await a.do('DELETE', '/checkin')
  assert.equal(await see(b, a), 404, 'gone again')
  const g = await group(a, b), page = (await a.do('GET', '/people/' + b.id)).body
  assert.deepEqual(page.groups, [{ id: g.id, name: 'G', mine: true }])
  assert.equal(page.board, null, 'no numbers without the ranking')
  for (const secret of ['password_hash', 'totp_secret', 'created_at', 'quiet_until']) assert.ok(!(secret in page), secret)
  assert.equal(await see(c, a), 404)
  await a.do('POST', '/smokes', { n: 2 })
  await a.do('PUT', '/me/board', { on: true })
  assert.deepEqual((await c.do('GET', '/people/' + a.id)).body.board, { meets: 0, smokes: 2 })
  await a.do('POST', '/blocks', { userId: c.id })
  assert.equal(await see(c, a), 404, 'blocked')
  db.run('UPDATE users SET suspended = 1 WHERE id = ?', a.id)
  assert.equal(await see(b, a), 404, 'suspended')
})

test('the groups page sees the members of my own groups, blocked people left out', async () => {
  const { user, group } = setup()
  const [a, b, blk, other] = ['a1', 'b1', 'blk', 'other'].map(user) as any[], g = await group(a, b, blk)
  await group(other)
  await a.do('POST', '/blocks', { userId: blk.id })
  const { body } = await a.do('GET', '/groups')
  assert.deepEqual(Object.keys(body), [g.id])
  assert.deepEqual(body[g.id].map((m: any) => m.handle), ['a1', 'b1'])
})

test('alerts reach unmuted members only and are limited under parallel requests', async () => {
  const { db, user, group, pushed } = setup()
  const [a, b, muted, quiet, out, blk] = ['a1', 'b1', 'muted', 'quiet', 'out', 'blk'].map(user) as any[]
  const g = await group(a, b, muted, quiet, blk)
  await muted.do('PUT', `/groups/${g.id}/mute`, { muted: true })
  await quiet.do('PUT', '/me/quiet', { minutes: 60 })
  await blk.do('POST', '/blocks', { userId: a.id })
  const send = (u: any) => u.do('POST', `/groups/${g.id}/alert`, { area: A, when: 'now' })
  assert.equal((await send(out)).status, 404)
  assert.deepEqual((await Promise.all([1, 2, 3, 4].map(() => send(a)))).map(r => r.status).sort(), [200, 429, 429, 429])
  assert.deepEqual(pushed, [[b.id, muted.id, quiet.id].filter(i => i !== muted.id)]) // the pusher itself drops quiet people
  const seen = await Promise.all([a, b, muted, quiet, out, blk].map(async u => (await u.state()).alerts.length))
  assert.deepEqual(seen, [1, 1, 0, 0, 0, 0])

  const id = (await b.state()).alerts[0].id
  assert.equal((await b.do('PUT', `/alerts/${id}/answer`, { answer: 'coming' })).status, 200)
  for (const u of [out, blk, a]) assert.equal((await u.do('PUT', `/alerts/${id}/answer`, { answer: 'no' })).status, 404)
  assert.deepEqual((await a.state()).alerts[0].answers, [{ handle: 'b1', lighter: '', answer: 'coming' }])

  // Leaving and rejoining must not reset the limit.
  await b.do('POST', `/groups/${g.id}/alert`, { area: A, when: 'in5' })
  await b.do('DELETE', `/groups/${g.id}/members/${b.id}`)
  await b.do('POST', '/invites/' + g.token, {})
  assert.equal((await send(b)).status, 429)
  cleanup(db, Date.now() + 3 * 3600_000)
  assert.equal(db.get('SELECT count(*) n FROM alert_answers')!.n, 0)
})

test('groups: membership, invites, ownership', async () => {
  const { db, user, group } = setup()
  const [a, b, c, out] = ['a1', 'b1', 'c1', 'out'].map(user) as any[]
  const g = await group(a, b, c)
  for (const [m, p, j] of [['GET', '', undefined], ['PUT', '', { name: 'x' }], ['DELETE', '', undefined], ['PUT', '/mute', { muted: true }], ['POST', '/invite', {}], ['DELETE', '/members/' + b.id, undefined]] as const) {
    assert.equal((await out.do(m, `/groups/${g.id}${p}`, j)).status, 404, `outsider ${m} ${p}`)
    if (m !== 'GET' && p !== '/mute') assert.equal((await b.do(m, `/groups/${g.id}${p === '/members/' + b.id ? '/members/' + c.id : p}`, j)).status, 403, `member ${m} ${p}`)
  }
  assert.equal((await b.do('GET', '/groups/' + g.id)).body.invite, null)
  db.run('UPDATE invites SET expires_at = 0')
  assert.equal((await out.do('POST', '/invites/' + g.token, {})).body.error, 'invite_gone')
  const { token } = (await a.do('POST', `/groups/${g.id}/invite`, {})).body
  await a.do('DELETE', `/groups/${g.id}/invite`)
  assert.equal((await out.do('POST', '/invites/' + token, {})).status, 404)

  assert.equal((await a.do('DELETE', '/account/me')).status, 200)
  assert.equal((await b.do('GET', '/groups/' + g.id)).body.owner, true)
  await b.do('POST', '/blocks', { userId: c.id }) // blocking removes them from groups you own
  assert.equal((await c.do('GET', '/groups/' + g.id)).status, 404)
  await b.do('DELETE', `/groups/${g.id}/members/${b.id}`)
  assert.equal(db.get('SELECT count(*) n FROM groups')!.n, 0)
})

test('safety: reports, suspension, admin and origin checks', async () => {
  const { db, user, call, here } = setup(['boss'])
  const [boss, a, b] = ['boss', 'a1', 'b1'].map(user) as any[]
  await here(b)
  await a.do('POST', '/reports', { userId: b.id, reason: 'spam everywhere' })
  assert.equal((await a.do('GET', '/admin/reports')).status, 404)
  assert.equal((await boss.do('GET', '/admin/reports')).body.reports[0].handle, 'b1')
  await boss.do('PUT', '/admin/users/' + b.id, { suspended: true })
  assert.equal((await b.do('GET', '/state')).status, 401)
  assert.equal((await a.state()).people.length, 0)
  db.run('DELETE FROM users WHERE id = ?', b.id)
  assert.equal((await boss.do('GET', '/admin/reports')).body.reports[0].handle, 'b1', 'handle outlives the account')
  assert.equal((await call(a.cookie, 'DELETE', '/checkin', undefined, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await call('', 'GET', '/state')).status, 401)
})

test('own lighters: strictly checked, and seen by everyone who sees the person', async () => {
  const { user, group, here } = setup(['boss']), a = user('a'), b = user('b')
  const drawn = 'blue.gold.' + '0'.repeat(25) + BLANK.slice(25)
  for (const bad of ['blue', 'blue.gold', 'nope.gold.heart', 'blue.gold.toString', 'constructor.gold.heart', 'blue.gold.heart.x', 'blue.gold.heart.', 'blue.gold.heart.round.x', 'blue.gold.012', drawn + '0', drawn.replace('0', '"'), '<svg>', 7])
    assert.equal((await a.do('PUT', '/me/lighter', { lighter: bad })).status, 400, String(bad))
  assert.equal((await a.do('PUT', '/me/lighter', { lighter: drawn })).status, 200)
  assert.equal((await a.state()).me.lighter, drawn)
  const g = await group(b, a)
  await here(a)
  assert.equal((await b.state()).people[0]!.lighter, drawn)
  await b.do('POST', `/groups/${g.id}/alert`, { area: A, when: 'now' })
  await a.do('PUT', `/alerts/${(await a.state()).alerts[0]!.id}/answer`, { answer: 'coming' })
  assert.equal((await b.state()).alerts[0]!.answers[0]!.lighter, drawn)
  const boss = user('boss')
  assert.equal((await b.do('DELETE', '/admin/users/a-id/drawing')).status, 404, 'moderators only')
  assert.equal((await b.state()).people[0]!.lighter, drawn)
  assert.equal((await boss.do('DELETE', '/admin/users/a-id/drawing')).status, 200)
  assert.equal((await b.state()).people[0]!.lighter, 'blue.gold.plain', 'colours stay')
  assert.equal((await a.do('PUT', '/me/lighter', { lighter: 'red.steel.heart' })).status, 200)
  await boss.do('DELETE', '/admin/users/a-id/drawing')
  assert.equal((await a.state()).me.lighter, 'red.steel.heart', 'stickers are not drawings')
  assert.equal((await a.do('PUT', '/me/lighter', { lighter: '' })).status, 200)
  assert.equal((await a.state()).me.lighter, '')

  assert.ok(parseDesign(designText(lighterFor('a'))))
  assert.equal(designText(parseDesign('blue.gold.heart.round')!), 'blue.gold.heart.round')
  for (const ok of ['blue.gold.heart.green', 'blue.gold.heart.round.violet']) assert.equal(designText(parseDesign(ok)!), ok)
  for (const bad of ['blue.gold.heart.green.round', 'blue.gold.heart.round.round', 'blue.gold.heart.red', 'blue.gold.heart.', 'blue.gold.heart.blue.blue', 'blue.gold.heart.toString']) assert.equal(parseDesign(bad), null, bad)
  // 25 red pixels: two full rows of 11 and three in the third.
  assert.match(lighterShapes(parseDesign(drawn)!, 1, false), /d="M20 129\.27h60\.1v5\.55h-60\.1zM20 134\.73h60\.1v5\.55h-60\.1zM20 140\.18h16\.46v5\.55h-16\.46z"/)
  // A phone still running the old version sends 10 wide drawings. They are kept, not refused.
  assert.equal((await a.do('PUT', '/me/lighter', { lighter: 'blue.gold.' + '0123456789'.repeat(12) })).status, 200)
  assert.equal((await a.state()).me.lighter, 'blue.gold.' + '0123456789-'.repeat(12))
})

test('drawings from the 10 wide canvas get an empty column on the right, once', () => {
  const old = '0123456789'.repeat(12), wide = '0123456789-'.repeat(12)
  assert.equal(widened(`red.gold.${old}.round`), `red.gold.${wide}.round`)
  for (const same of [`red.gold.${wide}`, 'red.gold.heart', '']) assert.equal(widened(same), same)
  assert.equal(parseDesign(`red.gold.${old}`), null)
  const dir = mkdtempSync(join(tmpdir(), 'kippr-')), file = join(dir, 'old.db')
  for (let i = 0; i < 3; i++) {
    const db = openDb(file)
    if (!i) db.run("INSERT INTO users (id, handle, lighter, adult_confirmed, created_at) VALUES ('1', 'old', ?, 1, 0)", `red.gold.${old}`)
    else assert.equal(parseDesign(db.get('SELECT lighter FROM users')!.lighter)!.art, wide)
    db.close()
  }
  rmSync(dir, { recursive: true })
})

test('a database from before own lighters keeps its accounts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kippr-')), file = join(dir, 'old.db')
  openDb(file).close()
  const old = new DatabaseSync(file)
  old.exec("ALTER TABLE users DROP COLUMN lighter; INSERT INTO users (id, handle, adult_confirmed, created_at) VALUES ('1', 'old', 1, 0)")
  old.close()
  for (let i = 0; i < 2; i++) {
    const db = openDb(file)
    assert.equal(db.get('SELECT lighter FROM users WHERE handle = ?', 'old')!.lighter, '')
    db.close()
  }
  rmSync(dir, { recursive: true })
})

test('push endpoints are limited to browser push services', () => {
  for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-am3p.notify.windows.com/w/?token=x'])
    assert.ok(allowedEndpoint(good), good)
  for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/', 'https://fcm.googleapis.com.evil.example/', 'https://fcm.googleapis.com:8080/', 'https://x@fcm.googleapis.com/', 'nope'])
    assert.ok(!allowedEndpoint(bad), bad)
})

test('every smoking area has a source and a unique slug', () => {
  assert.ok(areas.length > 0)
  assert.equal(new Set(areas.map((a: any) => a.slug)).size, areas.length)
  for (const a of areas) for (const k of ['slug', 'name_de', 'name_en', 'where_de', 'where_en', 'c3nav_url', 'source']) assert.ok(a[k], `${a.slug}.${k}`)
})

test('counter: own number per day, sums only from 5 people and rounded to 5, delete', async () => {
  const { user, db } = setup(), [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(user) as [ReturnType<typeof user>, ReturnType<typeof user>, ReturnType<typeof user>, ReturnType<typeof user>, ReturnType<typeof user>]
  const add = (u: typeof a, n: unknown) => u.do('POST', '/smokes', { n })
  for (const bad of [0, 4, -2, '1', null]) assert.equal((await add(a, bad)).status, 400)
  assert.equal((await add(a, -1)).body.total, 0, 'never below zero')
  await add(a, 2); await add(a, -1); await add(a, 1)
  const two = (await add(b, 1)).body
  assert.equal(two.days.length, 7)
  assert.equal(two.days[6].n, 1, 'B sees only their own')
  assert.deepEqual(two.all, { today: null, total: null })
  for (const u of [c, d]) assert.deepEqual((await add(u, 1)).body.all, { today: null, total: null })
  assert.deepEqual((await add(e, 2)).body.all, { today: 5, total: 5 }, '7 from five people, in steps of 5')
  assert.equal((await a.do('DELETE', '/smokes')).body.total, 0)
  assert.equal((await b.do('GET', '/smokes')).body.all.total, null)
  db.run('DELETE FROM users WHERE id = ?', b.id)
  assert.equal(db.get('SELECT count(*) n FROM smokes')!.n, 3)
})

test('wrapped: opt-in totals, closed until the end, deleted when turned off', async () => {
  const { user, group, db } = setup(), a = user('a'), b = user('b'), g = await group(a, b)
  const at = (area: string, kind = 'here') => a.do('POST', '/checkin', { area, kind, minutes: 20, visibility: 'all' })
  await at(A)
  assert.equal(db.get('SELECT count(*) n FROM tally')!.n, 0, 'nothing without opting in')
  assert.equal((await a.do('PUT', '/me/wrapped', { on: true })).body.wrapped.on, true)
  await at(A) // still there, not a new visit
  await at(B, 'soon'); await at(B); await at(B); await at(A); await at(B)
  await a.do('POST', `/groups/${g.id}/alert`, { area: A, when: 'now' })
  await b.do('PUT', '/me/wrapped', { on: true })
  for (let i = 0; i < 2; i++) await b.do('POST', '/ping', { userId: a.id })
  db.run("INSERT INTO smokes VALUES (?, '2026-12-28', 5), (?, '2026-12-01', 9)", a.id, a.id)
  const w = (await a.do('GET', '/wrapped')).body
  assert.deepEqual(w, { ...w, spot: { area: B, n: 2 }, checkins: 3, alerts: 1, coming: 0 })
  assert.deepEqual(w.days.map((d: any) => d.n), [0, 5, 0, 0], 'event days only')
  assert.deepEqual([w.everyone.people, w.everyone.smoked, w.everyone.checkins, w.everyone.clinks], [2, null, null, null], 'no sums of one or two people')
  assert.equal((await b.do('GET', '/wrapped')).body.coming, 1)
  await a.do('PUT', '/me/wrapped', { on: false })
  assert.equal(db.get('SELECT count(*) n FROM tally WHERE user_id = ?', a.id)!.n, 0)
  const early = setup([], Date.now() + 60_000), x = early.user('x')
  assert.equal((await x.do('GET', '/wrapped')).status, 404)
})

test('wrapped of everyone: sums from 5 people up and rounded to 5, and nothing that gives a smaller one away', async () => {
  const { user, db } = setup(), all = ['a', 'b', 'c', 'd', 'e'].map(h => user(h)) as any[], [a, b, c, d, e5] = all
  for (const u of all) {
    db.run("INSERT INTO smokes VALUES (?, '2026-12-28', 40)", u.id)
    db.run("INSERT INTO tally VALUES (?, ?, 2), (?, 'alert', 1), (?, 'meet:host', 1)", u.id, 'at:' + A, u.id, u.id)
  }
  for (const u of all.slice(1)) db.run("INSERT INTO smokes VALUES (?, '2026-12-27', 7)", u.id)
  for (const u of all.slice(1)) db.run("INSERT INTO tally VALUES (?, ?, 9), (?, 'coming', 5)", u.id, 'at:' + B, u.id)
  for (const [x, y] of [[a, b], [b, c], [d, e5]]) db.run('INSERT INTO met VALUES (?,?), (?,?)', x.id, y.id, y.id, x.id)
  const { everyone: e } = (await a.do('GET', '/wrapped')).body
  assert.deepEqual(e.days.map((d: any) => d.n), [null, 200, null, null])
  assert.deepEqual({ ...e, days: 0 }, { people: 5, groups: 0, days: 0, smoked: 200, spots: [{ area: A, n: 10 }], checkins: 10, alerts: 5, coming: null, meets: 5, clinks: 5 })
})

test('meetups: announced, answered by the group, reminded once, cancelled', async () => {
  const { user, group, db, pushed, remind, MINUTE } = { ...setup(), MINUTE: 60_000 }
  const a = user('a'), b = user('b'), c = user('c'), out = user('out'), g = await group(a, b, c), at = Date.now() + 60 * MINUTE
  const plan = (u: typeof a, t: unknown) => u.do('POST', `/groups/${g.id}/plan`, { area: A, at: t, open: false })
  for (const bad of [undefined, 'x', at + .5, Date.now(), Date.now() + 5 * 1440 * MINUTE]) assert.equal((await plan(a, bad)).status, 400, String(bad))
  assert.equal((await plan(out, at)).status, 404)
  assert.equal((await plan(a, at)).status, 200)
  assert.deepEqual(pushed.at(-1)!.sort(), [b.id, c.id])
  assert.equal((await a.do('POST', `/groups/${g.id}/alert`, { area: A, when: 'now' })).status, 200, 'a meetup does not use up the alert')
  const p = (await b.state()).alerts.find(x => x.planned)!
  await b.do('PUT', `/alerts/${p.id}/answer`, { answer: 'coming' })
  await c.do('PUT', `/alerts/${p.id}/answer`, { answer: 'no' })
  assert.deepEqual((await c.state()).alerts.find(x => x.planned)!.answers.map(x => x.handle), ['b', 'c'], 'the group sees who is coming')
  const before = pushed.length
  remind(at - 11 * MINUTE)
  assert.equal(pushed.length, before, 'too early')
  remind(at - 9 * MINUTE); remind(at - 8 * MINUTE)
  assert.deepEqual(pushed.slice(before), [[a.id, b.id]], 'once, only those coming')
  cleanup(db, at + 119 * MINUTE)
  assert.equal(db.get('SELECT count(*) n FROM alerts')!.n, 1, 'the alert is gone, the meetup stays until 2 hours after its start')
  assert.equal((await b.do('DELETE', '/plans/' + p.id)).status, 404, 'only the planner cancels')
  assert.equal((await a.do('DELETE', '/plans/' + p.id)).status, 200)
  assert.deepEqual(pushed.at(-1), [b.id])
  for (let i = 0; i < 3; i++) assert.equal((await plan(b, at)).status, 200)
  assert.equal((await plan(b, at)).status, 409)
  await c.do('PUT', `/alerts/${(await c.state()).alerts[0]!.id}/answer`, { answer: 'coming' })
  await b.do('DELETE', `/groups/${g.id}/members/${b.id}`)
  assert.equal((await a.state()).alerts.length, 0, 'plans leave with the planner')
  const off = async (u: typeof a) => (await u.do('GET', '/news')).body.filter((n: any) => n.title === 'Treffen fällt aus').length
  assert.deepEqual([await off(c), await off(b), await off(a)], [1, 0, 0], 'whoever was coming hears of it, the one leaving does not')

  // The same when the host is removed, suspended, deletes the account, or the group goes.
  const boss = setup(['boss']), admin = boss.user('boss'), host = boss.user('host'), guest = boss.user('guest'), g2 = await boss.group(admin, host, guest)
  const told = async () => (await guest.do('GET', '/news')).body.filter((n: any) => n.title === 'Treffen fällt aus').length
  const again = async (by = host) => {
    assert.equal((await by.do('POST', `/groups/${g2.id}/plan`, { area: A, at, open: false })).status, 200)
    await guest.do('PUT', `/alerts/${(await guest.state()).alerts.find(x => x.planned)!.id}/answer`, { answer: 'coming' })
  }
  await again()
  await admin.do('DELETE', `/groups/${g2.id}/members/${host.id}`)
  assert.equal(await told(), 1, 'removed')
  // The old link went with the removal, so the host needs a new one.
  await boss.call(host.cookie, 'POST', '/invites/' + (await admin.do('POST', `/groups/${g2.id}/invite`, {})).body.token, {})
  await again()
  await admin.do('PUT', '/admin/users/' + host.id, { suspended: true })
  assert.equal(await told(), 2, 'suspended')
  await admin.do('PUT', '/admin/users/' + host.id, { suspended: false })
  assert.equal((await guest.state()).alerts.length, 0, 'and it does not come back')
  const back = { ...host, cookie: 'kippr=' + createSession(boss.db, host.id, 'test') }
  assert.equal((await boss.call(back.cookie, 'POST', `/groups/${g2.id}/plan`, { area: A, at, open: false })).status, 200)
  await guest.do('PUT', `/alerts/${(await guest.state()).alerts.find(x => x.planned)!.id}/answer`, { answer: 'coming' })
  assert.equal((await boss.call(back.cookie, 'DELETE', '/account/me')).status, 200)
  assert.equal(await told(), 3, 'account deleted')
  await again(admin)
  await admin.do('DELETE', '/groups/' + g2.id)
  assert.equal(await told(), 4, 'group deleted')
})

test('rate limits count an IPv6 network once, however it is written', () => {
  const ip = (x: string) => clientIp({ req: { header: () => x } } as any, { trustProxy: true } as any)
  assert.equal(ip('2001:db8::1'), ip('2001:db8::ffff:2'))
  assert.equal(ip('1.1.1.1, 2001:db8:1:2:3:4:5:6'), '2001:db8:1:2')
  assert.notEqual(ip('2001:db8:0:1::1'), ip('2001:db8::1'))
  assert.equal(ip('203.0.113.7'), '203.0.113.7')
})

test('splash: welcome once, then every update once, not for people who joined later', async () => {
  const { user, db } = setup(['boss']), boss = user('boss'), a = user('a')
  const post = (version?: string) => boss.do('POST', '/admin/news', { title: 'Neu', body: 'x', push: false, version })
  assert.equal((await a.state()).splash, 'welcome')
  await a.do('PUT', '/splash/seen', { id: '' })
  assert.equal((await a.state()).splash, null)
  db.run('UPDATE users SET splash_seen = 1, created_at = 1')
  await post()
  assert.equal((await a.state()).splash, null, 'a normal post is only in the feed')
  assert.equal((await post('x'.repeat(13))).status, 400)
  await post('v1.4')
  const first = (await a.state()).splash as { id: string; version: string }
  assert.equal(first.version, '1.4')
  assert.equal((await a.do('GET', '/news')).body[0].version, '1.4')
  db.run('UPDATE notices SET created_at = created_at - 1000')
  await post('1.5')
  await a.do('PUT', '/splash/seen', { id: first.id })
  assert.equal(((await a.state()).splash as { version: string }).version, '1.5', 'closing the old one does not hide the newer one')
  const before = (await a.state()).unread
  db.run("INSERT INTO notices VALUES ('small',NULL,NULL,'Small','','',?,NULL,'1.5.1')", Date.now() + 10)
  assert.equal(((await a.state()).splash as { version: string }).version, '1.5', 'a small update has no splash')
  assert.equal((await a.state()).unread, before, 'and nothing on the bell')
  assert.ok((await a.do('GET', '/news')).body.some((n: { id: string }) => n.id === 'small'))
  db.run("UPDATE users SET splash_seen = 0, created_at = ? WHERE handle = 'a'", Date.now() + 1000)
  assert.equal((await a.state()).splash, 'welcome')
})
test('moderators: only the owner appoints them, and they cannot touch each other or the owner', async () => {
  const { user, db, here } = setup(['boss']), boss = user('boss'), a = user('a'), b = user('b')
  const put = (u: typeof a, handle: string, on = true) => u.do('PUT', '/admin/mods', { handle, on })
  assert.equal((await put(a, 'a')).status, 404)
  assert.equal((await put(boss, 'nobody')).body.error, 'no_person')
  assert.equal((await put(boss, 'A')).status, 200, 'upper and lower case do not matter')
  await put(boss, 'b')
  assert.deepEqual([(await a.state()).me.role, (await boss.state()).me.role], ['mod', 'admin'])
  await here(boss)
  assert.deepEqual((await user('c').state()).people.map(p => [p.handle, p.role]), [['boss', 'admin']], 'everyone sees the role')
  assert.equal((await a.do('GET', '/admin/reports')).status, 200)
  assert.equal((await a.do('GET', '/admin/mods')).status, 404)
  assert.equal((await put(a, 'b', false)).status, 404)
  for (const u of [b, boss]) assert.equal((await a.do('PUT', '/admin/users/' + u.id, { suspended: true })).body.error, 'is_mod')
  await put(boss, 'a', false)
  assert.equal((await a.do('GET', '/admin/reports')).status, 404)
  db.run('UPDATE sessions SET fresh_until = 0')
  assert.equal((await put(boss, 'a')).body.error, 'reauth')
})
test('news: posts for everyone by moderators, own messages, unread count', async () => {
  const { user, group, db, here } = setup(['boss']), boss = user('boss'), a = user('a'), b = user('b'), c = user('c')
  assert.equal((await a.do('POST', '/admin/news', { title: 'x', body: '', push: false })).status, 404, 'moderators only')
  for (const bad of [{ title: '', body: '', push: false }, { title: 'x', push: false }, { title: 'x', body: 'y'.repeat(2001), push: false }, { title: 'x', body: '' }])
    assert.equal((await boss.do('POST', '/admin/news', bad)).status, 400)
  assert.equal((await boss.do('POST', '/admin/news', { title: 'Patch notes', body: 'One\n\n<b>Two</b>', push: true })).status, 200)
  assert.equal((await a.state()).unread, 1)
  const [post] = (await a.do('GET', '/news')).body
  assert.deepEqual([post.title, post.body, post.team, post.unread], ['Patch notes', 'One\n\n<b>Two</b>', true, true])
  await a.do('PUT', '/news/seen', {})
  assert.equal((await a.state()).unread, 0)
  assert.equal((await b.state()).unread, 1, 'read separately')
  const g = await group(b, a)
  await b.do('POST', `/groups/${g.id}/alert`, { area: A, when: 'now' })
  const mine = async (u: typeof a) => (await u.do('GET', '/news')).body.filter((n: any) => !n.team).map((n: any) => n.title)
  assert.deepEqual(await mine(a), ['b geht eine rauchen'])
  assert.deepEqual(await mine(c), [], 'not in the group')
  await a.do('POST', '/blocks', { userId: b.id })
  assert.deepEqual(await mine(a), [], 'blocked')
  await a.do('PUT', '/me/lighter', { lighter: 'blue.gold.' + '1'.repeat(BLANK.length) + '.round' })
  await boss.do('DELETE', `/admin/users/${a.id}/drawing`)
  assert.equal((await a.state()).me.lighter, 'blue.gold.plain.round')
  assert.deepEqual(await mine(a), ['Dein Bild wurde entfernt'])
  cleanup(db, Date.now() + 3 * 3600_000)
  assert.equal(db.get("SELECT count(*) n FROM notices WHERE title LIKE '%rauchen'")!.n, 0)
  assert.equal((await a.do('DELETE', '/admin/news/' + post.id)).status, 404)
  assert.equal((await boss.do('DELETE', '/admin/news/' + post.id)).status, 200)
  assert.equal((await b.do('GET', '/news')).body.filter((n: any) => n.team).length, 0)
})

test('open meetups: joinable by anyone, without names or the group; counted; leaderboard is opt-in', async () => {
  const { user, group, db, remind } = setup(), a = user('a'), b = user('b'), c = user('c'), d = user('d'), g = await group(a, b), at = Date.now() + 3600_000
  const plan = (open: unknown) => a.do('POST', `/groups/${g.id}/plan`, { area: A, at, open })
  assert.equal((await plan(undefined)).status, 400)
  await plan(false)
  assert.equal((await c.state()).nearby.length, 0)
  const hidden = (await a.state()).alerts[0]!.id
  assert.equal((await c.do('PUT', `/alerts/${hidden}/answer`, { answer: 'coming' })).status, 404)
  await plan(true)
  const [open] = (await c.state()).nearby
  assert.deepEqual([open!.groupName, open!.groupId, open!.answers, open!.coming], ['', '', [], 0])
  assert.equal((await b.state()).nearby.length, 0, 'members have it in their own list')
  for (const u of [a, c]) await u.do('PUT', '/me/wrapped', { on: true })
  for (const u of [b, c]) assert.equal((await u.do('PUT', `/alerts/${open!.id}/answer`, { answer: 'coming' })).status, 200)
  assert.deepEqual((await d.state()).nearby.map(x => [x.coming, x.answers.length]), [[2, 0]], 'a number, not names')
  await d.do('POST', '/blocks', { userId: a.id })
  assert.equal((await d.state()).nearby.length, 0, 'blocked')
  remind(at - 60_000)
  assert.equal((await a.do('GET', '/smokes')).body.meets.hosted, 0, 'not started')
  remind(at); remind(at + 60_000)
  assert.deepEqual((await a.do('GET', '/smokes')).body.meets, { hosted: 1, joined: 0, most: 3, alerts: 0, coming: 0 }, 'the one without guests does not count')
  assert.equal((await c.do('GET', '/smokes')).body.meets.joined, 1)
  assert.equal((await b.do('GET', '/smokes')).body.meets.joined, 0, 'did not opt in')
  assert.deepEqual((await c.do('GET', '/board')).body, { on: false, meets: [], smokes: [] })
  await a.do('PUT', '/me/board', { on: true })
  await b.do('PUT', '/me/board', { on: true })
  db.run("INSERT INTO smokes VALUES (?, '2026-12-28', 5), (?, '2026-12-28', 9), (?, '2026-12-28', 50)", a.id, b.id, c.id)
  const seen = (await c.do('GET', '/board')).body
  assert.deepEqual(seen.smokes.map((x: any) => [x.rank, x.handle, x.n]), [[1, 'b', 9], [2, 'a', 5]], 'C did not opt in')
  assert.deepEqual(seen.meets.map((x: any) => x.handle), ['a'])
  assert.deepEqual((await d.do('GET', '/board')).body.smokes.map((x: any) => x.handle), ['b'], 'blocked')
  await a.do('PUT', '/me/wrapped', { on: false })
  assert.deepEqual((await c.do('GET', '/board')).body.smokes.map((x: any) => x.handle), ['b'], 'turning counting off leaves the board')
})

test('smoking spots: suggest, approve, reject, edit and hide', async () => {
  const { db, user, group, here, pushed } = setup(['boss']), boss = user('boss'), a = user('a'), b = user('b')
  const spot = { name: 'Hof', where: 'Hinter Halle B7', note: 'Aschenbecher steht da', x: 300.5, y: 250 }
  for (const bad of [{ ...spot, name: '' }, { ...spot, note: '' }, { ...spot, x: 0 }, { ...spot, y: '250' }, { ...spot, x: null }, { ...spot, y: 9999 }])
    assert.equal((await a.do('POST', '/spots', bad)).status, 400)
  for (const [m, p] of [['GET', ''], ['POST', ''], ['PUT', '/' + A], ['DELETE', '/' + A], ['POST', '/x/reject']] as const)
    assert.equal((await a.do(m, '/admin/spots' + p, m === 'GET' ? undefined : {})).status, 404, 'moderators only')
  const news = async (u: typeof a) => (await u.do('GET', '/news')).body.map((n: any) => n.title)
  for (let i = 0; i < 3; i++) assert.equal((await a.do('POST', '/spots', spot)).status, 200)
  assert.equal((await a.do('POST', '/spots', spot)).body.error, 'too_many_spots')
  assert.deepEqual(pushed[0], [boss.id])
  assert.equal((await news(boss)).filter((t: string) => t === 'Neuer Raucherplatz zum Prüfen').length, 3)
  assert.ok(!JSON.stringify(await b.state()).includes('Hof'), 'not public before approval')
  const list = async () => (await boss.do('GET', '/admin/spots')).body as any[]
  const [one, two] = (await list()).filter(s => s.status === 'pending')
  assert.deepEqual([one.handle, one.note], ['a', spot.note])
  assert.equal((await b.do('POST', '/checkin', { area: one.slug, kind: 'here', minutes: 20, visibility: 'all' })).status, 400, 'no check-in before approval')

  const edit = { name_de: 'Innenhof', name_en: 'Courtyard', where_de: 'Hinter B7', where_en: '', x: 301, y: 250, status: 'live' }
  assert.equal((await boss.do('PUT', '/admin/spots/' + one.slug, edit)).status, 200)
  assert.equal((await boss.do('PUT', '/admin/spots/' + one.slug, edit)).status, 404, 'decided once')
  const seen = (await b.state()).areas.find(p => p.slug === 'spot-1')!
  assert.deepEqual([seen.name_en, seen.where_en, seen.c3nav_url], ['Courtyard', 'Hinter B7', 'https://40c3.c3nav.de/l/c:0:301:250/'])
  assert.ok(!('handle' in seen) && !('note' in seen))
  await boss.do('POST', `/admin/spots/${two.slug}/reject`, { reason: 'Notausgang' })
  assert.deepEqual((await a.do('GET', '/news')).body.map((n: any) => [n.title, n.body]).sort(), [
    ['Dein Raucherplatz ist auf der Karte', 'Innenhof, Hinter B7. Danke!'], ['Dein Raucherplatz wurde nicht übernommen', 'Hof: Notausgang']])
  assert.equal((await list()).find(s => s.slug === 'spot-1').handle, null, 'the name is forgotten')

  // Closing a spot ends everything that would send people there.
  const g = await group(a, b)
  await here(b, 'all', 'spot-1')
  assert.equal((await a.state()).counts['spot-1'], '1-2')
  await a.do('POST', `/groups/${g.id}/plan`, { area: 'spot-1', at: Date.now() + 3600_000, open: false })
  await b.do('PUT', `/alerts/${(await b.state()).alerts[0]!.id}/answer`, { answer: 'coming' })
  assert.equal((await boss.do('PUT', '/admin/spots/spot-1', { ...edit, status: 'hidden' })).status, 200)
  const after = await b.state()
  assert.deepEqual([after.checkin, after.alerts, after.areas.find(p => p.slug === 'spot-1')!.hidden, 'spot-1' in after.counts], [null, [], true, false])
  assert.ok((await news(b)).includes('Treffen fällt aus: Platz geschlossen'))
  assert.equal((await here(b, 'all', 'spot-1')).status, 400)
  await boss.do('POST', '/admin/spots', { ...edit, status: undefined })
  assert.ok((await b.state()).areas.some(p => p.slug === 'spot-2'), 'a number is not used twice')

  // Official areas can be changed, hidden and put back.
  await boss.do('PUT', '/admin/spots/' + A, { ...edit, name_de: 'Umgezogen' })
  assert.deepEqual((await b.state()).areas.filter(p => p.slug === A).map(p => [p.name_de, p.x]), [['Umgezogen', 301]])
  await boss.do('DELETE', '/admin/spots/' + A)
  assert.equal((await b.state()).areas.find(p => p.slug === A)!.x, areas[0].x)
  assert.equal((await boss.do('DELETE', '/admin/spots/spot-2')).status, 404)

  // Everything can go at once. It ends what happens there, keeps suggestions, and can be undone.
  assert.equal((await here(b, 'all')).status, 200)
  assert.equal((await b.do('DELETE', '/admin/spots')).status, 404)
  db.run("UPDATE users SET role = 'mod' WHERE id = ?", b.id)
  assert.equal((await b.do('DELETE', '/admin/spots')).status, 404, 'admins only')
  db.run("UPDATE users SET role = '' WHERE id = ?", b.id)
  db.run('UPDATE sessions SET fresh_until = 0 WHERE user_id = ?', boss.id)
  assert.equal((await boss.do('DELETE', '/admin/spots')).body.error, 'reauth')
  db.run('UPDATE sessions SET fresh_until = ? WHERE user_id = ?', Date.now() + 60_000, boss.id)
  await b.do('POST', '/spots', { name: 'Rampe', where: 'Hinter B4', note: 'Aschenbecher', x: 300, y: 300 })
  const pending = async () => (await list()).filter(s => s.status === 'pending').length, waiting = await pending()
  assert.ok(waiting > 0)
  assert.equal((await boss.do('DELETE', '/admin/spots')).status, 200)
  const empty = await b.state()
  assert.ok(empty.areas.length > 0 && empty.areas.every(p => p.hidden), 'names stay for the statistics')
  assert.equal(empty.areas.find(p => p.slug === A)!.own, false, 'hiding does not count as naming')
  assert.equal(empty.checkin, null)
  assert.equal((await here(b, 'all')).body.error, 'bad_area')
  assert.equal(await pending(), waiting)
  await boss.do('DELETE', '/admin/spots/' + A)
  assert.equal((await here(b, 'all')).status, 200)

  // Short codes: free text, unique on the map, and the address behind a printed QR code stays.
  const at = async (slug: string) => (await b.state()).areas.find(p => p.slug === slug)
  const own = (await at(A))!.code
  assert.equal(own, A.replace('smoking-', ''))
  assert.equal((await boss.do('PUT', '/admin/spots/spot-1', { ...edit, code: own })).body.error, 'code_taken')
  assert.equal((await boss.do('PUT', '/admin/spots/spot-1', { ...edit, code: 'LONG' })).status, 400)
  assert.equal((await boss.do('PUT', '/admin/spots/spot-1', { ...edit, code: 'b7' })).status, 200)
  assert.equal((await at('spot-1'))!.code, 'b7')
  assert.equal((await boss.do('POST', '/admin/spots', { ...edit, code: 'B7' })).body.error, 'code_taken')
  await boss.do('PUT', '/admin/spots/spot-1', edit)
  assert.equal((await at('spot-1'))!.code, 'S1', 'empty goes back to the number')

  // Gone for good: moderators only, ends what happens there, stays gone, and its number is not used again.
  assert.equal((await b.do('DELETE', '/admin/spots/spot-1/forever')).status, 404, 'moderators only')
  const last = Math.max(...(await b.state()).areas.filter(p => p.slug.startsWith('spot-')).map(p => +p.slug.slice(5)))
  for (const slug of [A, 'spot-' + last]) {
    assert.equal((await boss.do('DELETE', `/admin/spots/${slug}/forever`)).status, 200)
    assert.equal((await boss.do('DELETE', `/admin/spots/${slug}/forever`)).status, 404)
    assert.equal((await boss.do('PUT', '/admin/spots/' + slug, edit)).status, 404)
    await boss.do('DELETE', '/admin/spots/' + slug)
    assert.equal(await at(slug), undefined)
    assert.ok(!(await list()).some(s => s.slug === slug))
  }
  assert.equal((await b.state()).checkin, null)
  await boss.do('POST', '/admin/spots', edit)
  assert.ok(await at('spot-' + (last + 1)))
})

test('status and totals are public and name nobody; small numbers are blurred for all but moderators', async () => {
  const { db, call, user, here, group } = setup(['boss']), boss = user('boss'), a = user('a'), b = user('b')
  const status = await call('', 'GET', '/status')
  assert.equal(status.status, 200)
  assert.deepEqual(Object.keys(status.body).sort(), ['backupAt', 'online', 'since', 'version'])
  db.run('UPDATE users SET created_at = ?', Date.now())
  db.run("UPDATE users SET suspended = 1, lang = 'en' WHERE id = ?", b.id)
  await here(a)
  await group(boss, a)
  await a.do('POST', '/smokes', { n: 1 })
  await a.stream()
  const s = (await boss.do('GET', '/numbers')).body
  for (const cookie of ['', a.cookie]) {
    const open = (await call(cookie, 'GET', '/numbers')).body
    assert.deepEqual(open.people, { all: 3, today: 3, signedIn: 3, online: 0, peak: '1-2', passkey: 0, password: 0, en: '1-2' }, 'nothing about suspensions')
    assert.deepEqual(open.now, { here: '1-2', soon: 0, alerts: 0, plans: 0, open: 0 })
    assert.deepEqual(open.totals, { groups: '1-2', inGroups: '1-2', devices: 0, counting: '1-2', smoked: null, wrapped: 0, board: 0, spots: 0 }, 'nothing about reports')
  }
  assert.deepEqual(s.people, { all: 3, today: 3, signedIn: 3, online: 0, peak: 1, passkey: 0, password: 0, en: 1, suspended: 1 })
  assert.deepEqual(s.days.map((d: any) => d.n), [0, 0, 0, 0, 0, 0, 3])
  assert.deepEqual(s.now, { here: 1, soon: 0, alerts: 0, plans: 0, open: 0 })
  assert.deepEqual(s.totals, { groups: 1, inGroups: 2, devices: 0, counting: 1, smoked: null, wrapped: 0, board: 0, spots: 0, pending: 0, reports: 0 })
  assert.ok(!JSON.stringify(s).includes('boss'), 'no names')
})

test('changelog.json: posted once, not over a post by hand, not back after deleting', async () => {
  const { user, db } = setup(), a = user('a') as ReturnType<ReturnType<typeof setup>['user']>
  const list = JSON.parse(readFileSync(new URL('../changelog.json', import.meta.url), 'utf8'))
  for (const e of list) assert.ok(e.version.length <= 12 && e.title.length <= 80 && e.body.join('\n').length <= 2000, e.version)
  db.run("INSERT INTO notices VALUES ('x',NULL,NULL,'By hand','','',1,NULL,?)", list[0].version)
  postChangelog(db, list)
  const versions = () => db.all('SELECT version FROM notices ORDER BY created_at').map(r => r.version)
  assert.deepEqual(versions(), list.map((e: { version: string }) => e.version))
  assert.equal(db.get('SELECT title FROM notices WHERE version = ?', list[0].version)!.title, 'By hand')
  assert.equal((await a.do('GET', '/state')).status, 200)
  db.run('DELETE FROM notices')
  postChangelog(db, list)
  assert.deepEqual(versions(), [])
})

const together = (a: { id: string; do: any }, b: { id: string; do: any }) =>
  Promise.all([[a, b], [b, a]].map(([x, y]) => x!.do('POST', '/clink/hit', { userId: y!.id }).then((r: any) => r.body.met)))

test('clinking: collected on both sides only when both tap at once, gone when one deletes or blocks', async () => {
  const { user, here } = setup(), a = user('a1'), b = user('b1'), c = user('c1')
  for (const u of [a, b, c]) await here(u)
  const met = async (u: typeof a) => (await u.do('GET', '/collection')).body as { total: number; met: { handle: string }[] }
  const alone = await Promise.all([a.do('POST', '/clink/hit', { userId: b.id }), b.do('POST', '/clink/hit', { userId: c.id })])
  assert.deepEqual(alone.map(r => r.body), [{ met: false }, { met: false }], 'not each other')
  assert.deepEqual((await met(a)).met, [])
  assert.equal((await a.do('POST', '/clink/hit', { userId: a.id })).status, 404, 'not myself')
  assert.deepEqual(await together(a, b), [true, true])
  assert.deepEqual(await together(c, a), [true, true])
  assert.deepEqual((await met(a)).met.map(p => p.handle).sort(), ['b1', 'c1'])
  assert.equal((await met(a)).total, 2)
  await b.do('DELETE', '/checkin')
  assert.equal((await a.do('POST', '/clink/hit', { userId: b.id })).status, 404, 'left')
  assert.equal((await a.do('GET', '/people/' + b.id)).status, 200, 'opens from the collection')
  await b.do('DELETE', '/collection')
  assert.deepEqual((await met(a)).met.map(p => p.handle), ['c1'])
  assert.equal((await a.do('GET', '/people/' + b.id)).status, 404)
  await c.do('POST', '/blocks', { userId: a.id })
  assert.deepEqual((await met(a)).met, [])
})

test('lost lighter: only people at that spot see it, only they can have found it', async () => {
  const { user, here, pushed, db } = setup(), a = user('a1'), b = user('b1'), c = user('c1')
  await here(b); await here(c, 'all', B)
  assert.equal((await a.do('POST', '/lost', { area: A })).status, 200)
  assert.deepEqual(pushed.at(-1), [b.id])
  assert.deepEqual((await c.state()).lost, [])
  const l = (await b.state()).lost[0]!
  assert.deepEqual([l.mine, l.who!.handle], [false, 'a1'])
  assert.equal((await b.do('GET', '/people/' + a.id)).status, 200)
  assert.equal((await c.do('POST', `/lost/${l.id}/found`, {})).status, 404)
  assert.equal((await a.do('POST', `/lost/${l.id}/found`, {})).status, 404, 'not my own')
  assert.equal((await b.do('POST', `/lost/${l.id}/found`, {})).status, 200)
  assert.deepEqual([(await a.state()).lost[0]!.who!.handle, (await b.state()).lost.length], ['b1', 0])
  assert.equal((await a.do('GET', '/people/' + b.id)).status, 200)
  db.run('UPDATE lost SET expires_at = 1')
  assert.deepEqual((await a.state()).lost, [])
  assert.equal((await a.do('GET', '/people/' + b.id)).body.handle, 'b1', 'still checked in for everyone')
})

test('bulletin: once each evening of the event, in both languages, nothing from fewer than 5 people', async () => {
  const { user, call, remind, db } = setup(), a = user('a1'), b = user('b1'), c = user('c1'), d = user('d1'), e = user('e1')
  const at = (s: string) => Date.parse(s + ':00+01:00'), add = (u: typeof a, day: string, n: number) => db.run('INSERT INTO smokes VALUES (?,?,?)', u.id, day, n)
  assert.equal((await call('', 'GET', '/bulletin')).body, null)
  remind(at('2026-12-28T19:59')); remind(at('2026-12-20T21:00'))
  assert.equal((await call('', 'GET', '/bulletin')).body, null)
  add(a, '2026-12-28', 7); add(b, '2026-12-28', 7)
  remind(at('2026-12-28T20:00')); remind(at('2026-12-28T20:01'))
  assert.equal(db.get("SELECT count(*) n FROM notices WHERE id LIKE 'rri-%'")!.n, 1)
  assert.doesNotMatch(JSON.stringify((await call('', 'GET', '/bulletin')).body), /14|7 Zig/)
  for (const u of [a, b, c, d, e]) add(u, '2026-12-29', 2)
  remind(at('2026-12-29T20:00'))
  assert.match((await call('', 'GET', '/bulletin')).body.body, /Heute wurden 10 Zigaretten gezählt\. .*\nDie Rauchinzidenz liegt bei 200 /)
  await a.do('PUT', '/me/lang', { lang: 'en' })
  assert.match((await a.do('GET', '/news')).body[0].body, /^10 cigarettes were counted today/)
  db.run('DELETE FROM notices')
  remind(at('2026-12-29T21:00'))
  assert.equal((await call('', 'GET', '/bulletin')).body, null, 'deleted stays deleted')
})

test('40C3 design and badge: only for people who were there', async () => {
  const { user, db } = setup(), a = user('a1'), late = user('late'), lighter = designText({ ...lighterFor('a1'), art: '40c3' })
  db.run('UPDATE users SET created_at = ? WHERE id = ?', Date.parse('2027-01-02'), late.id)
  assert.equal((await a.do('PUT', '/me/lighter', { lighter })).status, 200)
  assert.equal((await late.do('PUT', '/me/lighter', { lighter })).status, 400)
  assert.deepEqual([(await a.state()).me.was40c3, (await late.state()).me.was40c3], [true, false])
})
test('40C3 design: comes with the Wrapped, and whoever already wears it keeps it', async () => {
  const { user, db } = setup(['boss'], Date.now() + 1e9), boss = user('boss'), a = user('a1'), early = user('early')
  const save = (u: typeof a, d = {}) => u.do('PUT', '/me/lighter', { lighter: designText({ ...lighterFor('a1'), art: '40c3', ...d }) }).then(r => r.status)
  assert.equal(await save(a), 400, 'not yet')
  db.run("UPDATE users SET lighter = 'red.steel.40c3' WHERE id = ?", early.id)
  assert.equal(await save(early, { cap: 'gold' }), 200)
  await boss.do('PUT', '/admin/closed', { on: true })
  assert.equal((await a.state()).wrappedAt, 0)
  assert.equal(await save(a), 200)
})

test('badges: kept once the next event begins, with the numbers from then, and cleared with them', async () => {
  const { user, db } = setup(), a = user('a1'), late = user('late'), old = async (u = a) => (await u.do('GET', '/badges')).body
  db.run('UPDATE users SET created_at = 500 WHERE id = ?', late.id)
  db.run("UPDATE users SET lighter = 'red.steel.40c3' WHERE id = ?", a.id)
  await a.do('POST', '/smokes', { n: 3 })
  db.run("INSERT INTO tally VALUES (?, 'meet:host', 2), (?, 'meet:most', 9)", a.id, a.id)
  db.run('INSERT INTO met VALUES (?,?)', a.id, late.id)
  keepBadges(db, 'x1', 100)
  keepBadges(db, 'x1', 100)
  assert.deepEqual(await old(), [], 'not while the event is the current one')
  keepBadges(db, 'x2', 900)
  await a.do('POST', '/smokes', { n: 1 })
  keepBadges(db, 'x2', 900)
  assert.deepEqual(await old(), [{ event: 'x1', lighter: 'red.steel.40c3', smoked: 3, meets: 2, met: 1 }])
  assert.deepEqual(await old(late), [], 'came after it')
  await a.do('DELETE', '/smokes')
  await a.do('PUT', '/me/wrapped', { on: false })
  await a.do('DELETE', '/collection')
  assert.deepEqual(await old(), [{ event: 'x1', lighter: 'red.steel.40c3', smoked: 0, meets: 0, met: 0 }])
})

test('closing the event: only by the admin, ends everything that runs, opens the Wrapped, can be undone', async () => {
  const { user, call, here, group, remind, db } = setup(['boss'], Date.now() + 1e9), boss = user('boss'), mod = user('mod'), a = user('a1')
  db.run("UPDATE users SET role = 'mod' WHERE id = ?", mod.id)
  const g = await group(a, mod)
  assert.equal((await a.do('POST', `/groups/${g.id}/plan`, { area: A, open: false, at: Date.now() + 3600_000 })).status, 200)
  await here(a)
  await mod.do('POST', '/lost', { area: A })
  for (const u of [a, mod]) assert.equal((await u.do('PUT', '/admin/closed', { on: true })).status, 404)
  assert.equal((await a.state()).closed, false)
  assert.equal((await a.do('GET', '/wrapped')).status, 404)
  assert.equal((await boss.do('PUT', '/admin/closed', { on: true })).status, 200)
  const s = await a.state()
  assert.deepEqual([s.closed, s.checkin, s.alerts, s.lost], [true, null, [], []])
  assert.equal((await call('', 'GET', '/config')).body.closed, true)
  const reports = () => db.all("SELECT id FROM notices WHERE id LIKE 'rri-%'").map(r => r.id)
  const final = (await call('', 'GET', '/bulletin')).body
  assert.equal(final.title, 'Der 40C3 ist vorbei: der Abschlussbericht')
  assert.doesNotMatch(final.body, /Check-ins|Zigaretten|null/, 'nothing from fewer than 5 people')
  // What an older version posted when closing goes, and nothing comes after the end, not even in the evening of an event day.
  db.run("INSERT INTO notices VALUES ('rri-2026-12-31',NULL,NULL,'','{}','',1,NULL,'')")
  for (const day of ['2026-12-30', '2026-12-31', '2027-01-05']) remind(Date.parse(day + 'T21:00:00+01:00'))
  assert.deepEqual(reports(), ['rri-end-40c3'])
  assert.ok((await a.do('GET', '/news')).body.some((n: any) => n.title === 'Treffen fällt aus'))
  assert.equal((await here(a)).status, 409)
  for (const [path, json] of [['/lost', { area: A }], ['/groups', { name: 'x' }], [`/groups/${g.id}/plan`, {}], ['/clink', { userId: mod.id }]] as const)
    assert.equal((await a.do('POST', path, json)).body.error, 'closed', path)
  assert.equal((await call('', 'POST', '/signup/passkey/options', { handle: 'new', adult: true })).body.error, 'closed')
  assert.equal((await a.do('GET', '/wrapped')).status, 200)
  assert.equal((await a.do('POST', '/smokes', { n: 1 })).status, 200)
  await boss.do('PUT', '/admin/closed', { on: false })
  assert.equal((await here(a)).status, 200)
  assert.deepEqual(reports(), [], 'not the end after all')
  for (const u of ['b1', 'b2', 'b3', 'b4', 'b5'].map(user)) {
    db.run("INSERT INTO tally VALUES (?, ?, 4)", u.id, 'at:' + A)
    db.run("INSERT INTO smokes VALUES (?, '2026-12-29', 3)", u.id)
  }
  await boss.do('PUT', '/admin/closed', { on: true })
  assert.match((await call('', 'GET', '/bulletin')).body.body, /^.*:\n15 Zigaretten\n20 Check-ins\n.*Vollster Platz: .*, 20 Check-ins\n/s)
  await a.do('PUT', '/me/lang', { lang: 'en' })
  assert.equal((await a.do('GET', '/news')).body.find((n: any) => n.id === 'rri-end-40c3').title, '40C3 is over: the final report')
})

test('collection folders: every design once, on both sides, and a removed drawing goes from them too', async () => {
  const { user, here, db } = setup(['boss']), a = user('a1'), b = user('b1'), boss = user('boss')
  for (const u of [a, b]) await here(u)
  const clink = () => together(a, b)
  const skins = async (u: typeof a) => (await u.do('GET', '/collection')).body.met[0].skins as string[]
  const wear = (art: string) => b.do('PUT', '/me/lighter', { lighter: designText({ ...lighterFor('b1'), art }) })
  await clink(); await clink()
  assert.deepEqual(await skins(a), [designText(lighterFor('b1'))])
  await wear('40c3'); await clink()
  const drawn = '1' + BLANK.slice(1)
  assert.equal((await wear(drawn)).status, 200); await clink()
  assert.deepEqual((await skins(a)).map(s => parseDesign(s)!.art), [drawn, '40c3', lighterFor('b1').art])
  assert.deepEqual(await skins(b), [designText(lighterFor('a1'))])
  assert.equal((await boss.do('DELETE', `/admin/users/${b.id}/drawing`)).status, 200)
  assert.deepEqual((await skins(a)).map(s => parseDesign(s)!.art), ['40c3', lighterFor('b1').art])
  db.run('DELETE FROM skins')
  assert.equal((await skins(a)).length, 1, 'people met before there were folders')
  await clink()
  await b.do('DELETE', '/collection')
  assert.equal(db.get('SELECT count(*) n FROM skins')!.n, 0)
})
