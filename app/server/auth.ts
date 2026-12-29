import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { randomBytes, randomUUID } from 'node:crypto'
import { APP_NAME } from '../shared/model.ts'
import {
  base32, checkPassword, decrypt, encrypt, hashPassword, matchTotp, normalizeRecovery, recoveryCode, sha256, token,
} from './crypto.ts'
import type { Db, Row } from './db.ts'
import { body, clientIp, type Config, type Ctx, type Deps, type Env, Fail, text } from './http.ts'

const COOKIE = 'kippr'
const SESSION_MS = 30 * 86400_000
const FRESH_MS = 5 * 60_000
const HANDLE = /^[A-Za-z0-9_.-]{2,24}$/
const HANDLE_KEEP = 30 * 86400_000

type Flow = { kind: string; until: number; tries: number; userId: string; challenge?: string; handle?: string; secret?: Buffer }

export function createSession(db: Db, userId: string, label: string) {
  const t = token(), now = Date.now()
  db.run('INSERT INTO sessions VALUES (?,?,?,?,?,?,?)', randomUUID(), sha256(t), userId, label, now, now + SESSION_MS, now + FRESH_MS)
  return t
}

export function findSession(db: Db, c: Ctx) {
  const t = getCookie(c, COOKIE)
  const session = t && db.get('SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?', sha256(t), Date.now())
  const user = session && db.get('SELECT * FROM users WHERE id = ? AND suspended = 0', session.user_id)
  return user ? { session: session as Row, user } : null
}

export function requireFresh(c: Ctx) {
  if (c.get('session').fresh_until < Date.now()) throw new Fail(403, 'reauth')
}

export function newRecoveryCodes(db: Db, userId: string) {
  const codes = Array.from({ length: 10 }, recoveryCode)
  db.run('DELETE FROM recovery_codes WHERE user_id = ?', userId)
  for (const code of codes) db.run('INSERT INTO recovery_codes VALUES (?,?)', userId, sha256(normalizeRecovery(code)))
  return codes
}

const deviceLabel = (ua = '') => {
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser'
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser}, ${os}` : browser
}

const useTotp = (db: Db, cfg: Config, user: Row, code: string) => {
  if (!user.totp_secret) return false
  const step = matchTotp(decrypt(cfg.key, user.totp_secret, user.id), code)
  return step !== null && db.run('UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?', step, user.id, step) === 1
}
const useRecovery = (db: Db, user: Row, code: string) =>
  db.run('DELETE FROM recovery_codes WHERE user_id = ? AND hash = ?', user.id, sha256(normalizeRecovery(code))) === 1

export function authRoutes({ db, cfg, limit, changed, leaving }: Deps, requireUser: any) {
  const rpID = new URL(cfg.origin).hostname
  const app = new Hono<Env>()

  // Half-finished sign-ups and WebAuthn challenges. Lost on restart, the person just starts again.
  // Those of people who are not signed in (`guests`) are kept apart, so a flood of them cannot push out a signed-in person's.
  const flows = new Map<string, Flow>(), guests = new Map<string, Flow>()
  /** Wrong second factors per account at sign-in, see there. In memory like the limiter. */
  const guesses = new Map<string, { n: number; until: number }>()
  const start = (f: Omit<Flow, 'until' | 'tries'>) => {
    const guest = f.kind.startsWith('sign'), now = Date.now()
    for (const m of [flows, guests]) for (const [k, old] of m) if (old.until < now) m.delete(k); else break
    if (guest && guests.size >= 5000) {
      const [k, oldest] = guests.entries().next().value!
      // Signing in or up takes less than a minute. Younger ones stay, and the flood is turned away instead.
      if (oldest.until - 4 * 60_000 > now) throw new Fail(429, 'slow_down')
      guests.delete(k)
    }
    // Signed-in ones have no cap, so each account gets only a few.
    if (!guest) limit('flow:' + f.userId, 20, 5)
    const id = token()
    ;(guest ? guests : flows).set(id, { ...f, until: now + 5 * 60_000, tries: 0 })
    return id
  }
  /** A small budget for one device next to a large one for its network. An IPv4 address may be a whole venue behind NAT, so it only gets the large one. */
  const perAddress = (c: Ctx, what: string, own: number, net: number, minutes: number) => {
    const ip = clientIp(c, cfg, true), all = clientIp(c, cfg)
    // The device first: once it is blocked it no longer uses up what the others on its network share.
    if (ip !== all) limit(`${what}:${ip}`, own, minutes)
    limit(`${what}-net:${all}`, net, minutes)
  }
  const peek = (id: unknown, kind: string) => {
    const f = typeof id === 'string' ? flows.get(id) ?? guests.get(id) : undefined
    if (!f || f.kind !== kind || f.until < Date.now()) throw new Fail(400, 'expired')
    return f
  }
  const take = (id: unknown, kind: string) => {
    const f = peek(id, kind)
    flows.delete(id as string) || guests.delete(id as string)
    return f
  }

  const signIn = (c: Ctx, userId: string) => {
    const old = getCookie(c, COOKIE)
    if (old) db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(old))
    setCookie(c, COOKIE, createSession(db, userId, deviceLabel(c.req.header('user-agent'))),
      { path: '/app', httpOnly: true, secure: true, sameSite: 'Lax', maxAge: SESSION_MS / 1000 })
  }

  /** `count` runs once the input is well-formed, so garbage uses up nobody's sign-ups, but asking which names are taken does. */
  const newHandle = (b: Record<string, unknown>, count: () => void) => {
    if (typeof b.handle !== 'string' || !HANDLE.test(b.handle)) throw new Fail(400, 'bad_handle')
    if (b.adult !== true) throw new Fail(400, 'adults_only')
    count()
    // Admin rights follow the handle, so a configured handle must never be up for grabs.
    // A deleted name stays taken for a while, so that nobody poses as the person who left.
    if (cfg.admins.has(b.handle.toLowerCase()) || db.get('SELECT 1 FROM users WHERE handle = ?', b.handle)
      || db.get('SELECT 1 FROM gone WHERE handle_hash = ? AND until > ?', sha256(b.handle.toLowerCase()), Date.now()))
      throw new Fail(409, 'handle_taken')
    return b.handle
  }
  const createUser = (id: string, handle: string, lang: unknown) => {
    // Set here because a database from before this change still has 'groups' as the column default.
    if (db.run("INSERT INTO users (id, handle, lang, adult_confirmed, last_visibility, created_at) VALUES (?,?,?,1,'all',?) ON CONFLICT DO NOTHING",
      id, handle, lang === 'en' ? 'en' : 'de', Date.now()) !== 1) throw new Fail(409, 'handle_taken')
  }

  const registrationOptions = (userId: string, handle: string) => generateRegistrationOptions({
    rpName: APP_NAME, rpID, userName: handle, userID: new Uint8Array(Buffer.from(userId)), attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: db.all('SELECT id FROM passkeys WHERE user_id = ?', userId).map(p => ({ id: p.id })),
  })
  const verifyNew = async (f: Flow, response: any) => {
    const r = await verifyRegistrationResponse({
      response, expectedChallenge: f.challenge!, expectedOrigin: cfg.origin, expectedRPID: rpID, requireUserVerification: true,
    }).catch(() => null)
    if (!r?.verified) throw new Fail(400, 'passkey_failed')
    return r.registrationInfo.credential
  }
  const savePasskey = (userId: string, k: Awaited<ReturnType<typeof verifyNew>>) =>
    db.run('INSERT INTO passkeys VALUES (?,?,?,?,?,?)', k.id, userId, k.publicKey, k.counter, JSON.stringify(k.transports ?? []), Date.now())

  const verifyPasskey = async (f: Flow, response: any) => {
    const key = typeof response?.id === 'string' ? db.get('SELECT * FROM passkeys WHERE id = ?', response.id) : undefined
    if (!key || (f.userId && f.userId !== key.user_id)) throw new Fail(401, 'signin_failed')
    const r = await verifyAuthenticationResponse({
      response, expectedChallenge: f.challenge!, expectedOrigin: cfg.origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
    }).catch(() => null)
    if (!r?.verified) throw new Fail(401, 'signin_failed')
    db.run('UPDATE passkeys SET counter = ? WHERE id = ?', r.authenticationInfo.newCounter, key.id)
    return key.user_id as string
  }

  // Sign up
  app.post('/signup/passkey/options', async c => {
    const handle = newHandle(await body(c), () => perAddress(c, 'signup', 10, 1000, 60)), userId = randomUUID()
    const options = await registrationOptions(userId, handle)
    return c.json({ flow: start({ kind: 'signup-pk', userId, handle, challenge: options.challenge }), options })
  })
  app.post('/signup/passkey/verify', async c => {
    const b = await body(c), f = take(b.flow, 'signup-pk'), key = await verifyNew(f, b.response)
    const codes = db.tx(() => {
      createUser(f.userId, f.handle!, b.lang)
      savePasskey(f.userId, key)
      return newRecoveryCodes(db, f.userId)
    })
    signIn(c, f.userId)
    return c.json({ codes })
  })
  app.post('/signup/password', async c => {
    const b = await body(c)
    const handle = newHandle(b, () => {
      if (typeof b.password !== 'string' || [...b.password].length < 12 || b.password.length > 256) throw new Fail(400, 'weak_password')
      perAddress(c, 'signup', 10, 1000, 60)
    })
    perAddress(c, 'hash', 10, 300, 10)
    const hash = await hashPassword(b.password as string), id = randomUUID()
    const codes = db.tx(() => {
      createUser(id, handle, b.lang)
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, id)
      return newRecoveryCodes(db, id)
    })
    signIn(c, id)
    return c.json({ codes })
  })
  const otpauth = (handle: string, secret: Buffer) => ({
    secret: base32(secret),
    uri: `otpauth://totp/${APP_NAME}:${encodeURIComponent(handle)}?secret=${base32(secret)}&issuer=${APP_NAME}`,
  })

  // Sign in
  const passkeyChallenge = async (kind: string, userId = '') => {
    const options = await generateAuthenticationOptions({
      rpID, userVerification: 'required',
      ...(userId && { allowCredentials: db.all('SELECT id, transports FROM passkeys WHERE user_id = ?', userId)
        .map(p => ({ id: p.id, transports: JSON.parse(p.transports) })) }),
    })
    return { flow: start({ kind, userId, challenge: options.challenge }), options }
  }
  app.post('/signin/passkey/options', async c => {
    // Costs next to nothing and the challenges have their own cap, so the network's share is large: one script must not keep a venue out.
    perAddress(c, 'signin', 30, 2000, 10)
    return c.json(await passkeyChallenge('signin'))
  })
  app.post('/signin/passkey/verify', async c => {
    const b = await body(c), id = await verifyPasskey(take(b.flow, 'signin'), b.response)
    if (!db.get('SELECT 1 FROM users WHERE id = ? AND suspended = 0', id)) throw new Fail(403, 'suspended')
    signIn(c, id)
    return c.json({ ok: true })
  })
  // `code` is a TOTP code or a recovery code. Without 2FA it is not needed, and a recovery code alone also signs in.
  app.post('/signin/password', async c => {
    const b = await body(c), handle = text(b.handle, 24), code = text(b.code, 40)
    const password = typeof b.password === 'string' ? b.password.slice(0, 256) : ''
    // Every try costs a hash, so these count whether it was right or not.
    perAddress(c, 'hash', 10, 300, 10)
    // The rest is undone on success, so only wrong tries stay counted. Per device first, then per network (changing
    // addresses inside it does not help), then per nickname: a blocked address no longer counts against the nickname.
    const who = handle.toLowerCase(), mine = `signin-user-net:${who} ${clientIp(c, cfg)}`
    const tries = [`signin-user:${who} ${clientIp(c, cfg, true)}`, mine, 'signin-user:' + who]
    limit(tries[0]!, 10, 10)
    limit(mine, 30, 10)
    // 50 wrong tries from everywhere only lock out the networks that made 3 of them, or a few addresses could keep the owner out.
    // shortcut: 300 from more than 80 networks still lock everyone out, which keeps guessing bounded. A cookie for known devices would end that too.
    if (limit.used(tries[2]!) >= 50 && limit.used(mine) > 3) throw new Fail(429, 'slow_down')
    limit(tries[2]!, 300, 10)
    const stored = db.get('SELECT password_hash FROM users WHERE handle = ?', handle)
    const passwordOk = await checkPassword(password, stored?.password_hash ?? null)
    // Read again: the account may have changed while the password was being hashed.
    const user = db.get('SELECT * FROM users WHERE handle = ?', handle)
    if (!user || !stored) throw new Fail(401, 'signin_failed')
    // Right password, wrong code is a guess at the second factor: five an hour per account, then no code from the app counts until the hour is over.
    // A recovery code still does, so the owner is not locked out. The answer stays the same, or the lock would tell that the password was right.
    const second = () => {
      const g = guesses.get(user.id), now = Date.now(), open = !g || g.until < now, locked = !open && g.n >= 5
      if (!locked && useTotp(db, cfg, user, code) || useRecovery(db, user, code)) return guesses.delete(user.id), true // the owner's own typos do not add up
      if (!code || locked) return false
      if (!open) g.n++
      else {
        guesses.set(user.id, { n: 1, until: now + 60 * 60_000 })
        const en = user.lang === 'en'
        db.run("INSERT INTO notices VALUES (?,?,NULL,?,?,'/app/me/security',?,?,'')", randomUUID(), user.id, en ? 'Wrong 2FA code at sign-in' : 'Falscher 2FA-Code bei der Anmeldung',
          en ? 'Someone entered your password with a wrong 2FA code. If that was not you, change your password now.' : 'Jemand hat dein Passwort mit einem falschen 2FA-Code eingegeben. Wenn du das nicht warst, ändere jetzt dein Passwort.', now, now + 7 * 86400_000)
        changed()
      }
      return false
    }
    if (!(user.totp_secret ? passwordOk && second() : user.password_hash && passwordOk || useRecovery(db, user, code))) throw new Fail(401, 'signin_failed')
    if (user.suspended) throw new Fail(403, 'suspended')
    tries.forEach(limit.undo)
    signIn(c, user.id)
    return c.json({ ok: true })
  })
  app.post('/signout', c => {
    const t = getCookie(c, COOKIE)
    if (t) db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(t))
    deleteCookie(c, COOKIE, { path: '/app', secure: true })
    return c.json({ ok: true })
  })

  // Managing sign-in methods
  app.use('/account/*', requireUser)
  app.get('/account/security', c => c.json({
    passkeys: db.all('SELECT id, created_at AS createdAt FROM passkeys WHERE user_id = ? ORDER BY created_at', c.get('user').id),
    sessions: db.all('SELECT id, label, created_at AS createdAt FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC', c.get('user').id, Date.now())
      .map(s => ({ ...s, current: s.id === c.get('session').id })),
    codesLeft: db.get('SELECT count(*) n FROM recovery_codes WHERE user_id = ?', c.get('user').id)!.n,
  }))
  const refresh = (c: Ctx) => {
    db.run('UPDATE sessions SET fresh_until = ? WHERE id = ?', Date.now() + FRESH_MS, c.get('session').id)
    return c.json({ ok: true })
  }
  app.post('/account/reauth/options', async c => c.json(await passkeyChallenge('reauth', c.get('user').id)))
  app.post('/account/reauth/passkey', async c => {
    const b = await body(c)
    // The flow may come from another account's session, so its passkey proves nothing about this one.
    if (await verifyPasskey(take(b.flow, 'reauth'), b.response) !== c.get('user').id) throw new Fail(401, 'signin_failed')
    return refresh(c)
  })
  app.post('/account/reauth/totp', async c => {
    limit('reauth:' + c.get('user').id, 10, 10)
    if (!useTotp(db, cfg, c.get('user'), text((await body(c)).code, 10))) throw new Fail(400, 'wrong_code')
    return refresh(c)
  })
  // Only without 2FA: with it, the password alone is not enough.
  app.post('/account/reauth/password', async c => {
    const u = c.get('user'), { password } = await body(c)
    limit('reauth:' + u.id, 10, 10)
    if (u.totp_secret || !u.password_hash || !await checkPassword(typeof password === 'string' ? password.slice(0, 256) : '', u.password_hash, true)) throw new Fail(400, 'wrong_password')
    return refresh(c)
  })
  app.post('/account/passkeys/options', async c => {
    requireFresh(c)
    const u = c.get('user'), options = await registrationOptions(u.id, u.handle)
    return c.json({ flow: start({ kind: 'add-pk', userId: u.id, challenge: options.challenge }), options })
  })
  app.post('/account/passkeys', async c => {
    requireFresh(c)
    const b = await body(c), f = take(b.flow, 'add-pk')
    if (f.userId !== c.get('user').id) throw new Fail(400, 'expired')
    savePasskey(f.userId, await verifyNew(f, b.response))
    return c.json({ ok: true })
  })
  app.delete('/account/passkeys/:id', c => {
    requireFresh(c)
    const u = c.get('user')
    if (!u.password_hash && db.get('SELECT count(*) n FROM passkeys WHERE user_id = ?', u.id)!.n < 2) throw new Fail(409, 'last_method')
    db.run('DELETE FROM passkeys WHERE id = ? AND user_id = ?', c.req.param('id'), u.id)
    return c.json({ ok: true })
  })
  app.post('/account/password', async c => {
    requireFresh(c)
    const { password } = await body(c), u = c.get('user')
    if (!u.password_hash) throw new Fail(400, 'bad_request')
    if (typeof password !== 'string' || [...password].length < 12 || password.length > 256) throw new Fail(400, 'weak_password')
    limit('password:' + u.id, 5, 10)
    const hash = await hashPassword(password, true)
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, u.id)
    db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', u.id, c.get('session').id)
    return c.json({ ok: true })
  })
  app.post('/account/totp', c => {
    requireFresh(c)
    const u = c.get('user')
    if (!u.password_hash) throw new Fail(400, 'bad_request')
    const secret = randomBytes(20)
    return c.json({ flow: start({ kind: 'totp', userId: u.id, secret }), ...otpauth(u.handle, secret) })
  })
  app.post('/account/totp/confirm', async c => {
    requireFresh(c)
    const b = await body(c), f = peek(b.flow, 'totp'), u = c.get('user')
    if (f.userId !== u.id || ++f.tries > 10) throw new Fail(400, 'expired')
    const step = matchTotp(f.secret!, String(b.code))
    if (step === null) throw new Fail(400, 'wrong_code')
    flows.delete(b.flow as string)
    db.run('UPDATE users SET totp_secret = ?, totp_last_step = ? WHERE id = ?', encrypt(cfg.key, f.secret!, u.id), step, u.id)
    return c.json({ ok: true })
  })
  app.delete('/account/totp', c => {
    requireFresh(c)
    db.run('UPDATE users SET totp_secret = NULL, totp_last_step = 0 WHERE id = ?', c.get('user').id)
    return c.json({ ok: true })
  })
  app.post('/account/recovery', c => {
    requireFresh(c)
    return c.json({ codes: db.tx(() => newRecoveryCodes(db, c.get('user').id)) })
  })
  app.delete('/account/sessions/:id', c => {
    db.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', c.req.param('id'), c.get('user').id)
    return c.json({ ok: true })
  })
  app.delete('/account/me', c => {
    requireFresh(c)
    const id = c.get('user').id
    leaving(id)
    db.tx(() => {
      for (const g of db.all('SELECT id FROM groups WHERE owner_id = ?', id)) leaveGroup(db, g.id, id)
      db.run('DELETE FROM users WHERE id = ?', id)
      db.run('INSERT OR REPLACE INTO gone VALUES (?,?)', sha256(c.get('user').handle.toLowerCase()), Date.now() + HANDLE_KEEP)
    })
    deleteCookie(c, COOKIE, { path: '/app', secure: true })
    changed()
    return c.json({ ok: true })
  })
  return app
}

/** Removes a member. Ownership passes to the longest-standing member; an empty group disappears. */
export function leaveGroup(db: Db, groupId: string, userId: string) {
  db.run('DELETE FROM alerts WHERE group_id = ? AND sender_id = ? AND (planned OR created_at <= ?)', groupId, userId, Date.now() - 5 * 60_000)
  db.run('DELETE FROM alert_answers WHERE user_id = ? AND alert_id IN (SELECT id FROM alerts WHERE group_id = ? AND planned)', userId, groupId)
  db.run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', groupId, userId)
  if (!db.get('SELECT 1 FROM groups WHERE id = ? AND owner_id = ?', groupId, userId)) return
  const next = db.get('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at, rowid LIMIT 1', groupId)
  if (next) db.run('UPDATE groups SET owner_id = ? WHERE id = ?', next.user_id, groupId)
  else db.run('DELETE FROM groups WHERE id = ?', groupId)
}
