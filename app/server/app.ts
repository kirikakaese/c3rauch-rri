import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { randomUUID } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { designText, isDrawing, lighterFor, parseDesign, SPECIAL, widened } from '../shared/lighter.ts'
import { ALL_TAGS, ANSWERS, DURATIONS, EVENT_DAYS, EVENT_END, EVENT_ID, MAP, MAX_TAGS, type Status, VISIBILITIES } from '../shared/model.ts'
import { authRoutes, findSession, leaveGroup, requireFresh } from './auth.ts'
import { Busy, token } from './crypto.ts'
import { ALERT_KEEP, type Db, isClosed, type Row } from './db.ts'
import { body, type Config, type Ctx, type Deps, type Env, Fail, limiter, oneOf, text } from './http.ts'
import { live } from './live.ts'
import { allowedEndpoint, type Message, pusher, type Pusher } from './push.ts'
import { adminPlaces, adminStats, board, collection, common, defaultCode, figures, finalFigures, flirts, lastBulletin, members, news, places, profile, publicStats, REACHABLE, smokes, state, tally, today, visibleCheckin, wrapped, person } from './view.ts'

const MIN = 60_000
const MAX_MEMBERS = 50
const MAX_GROUPS = 20
const ALERT_GAP = 5 * MIN

export const CSP = [
  "default-src 'self'", "img-src 'self' data:", "frame-src 'none'", "object-src 'none'",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

export function createApp(db: Db, cfg: Config, push: Pusher = pusher({ db, cfg })) {
  // Sign-up refuses these names, so an admin account always exists before the start that promotes it.
  for (const u of db.all('SELECT id, handle, role FROM users')) {
    const role = cfg.admins.has(u.handle.toLowerCase()) ? 'admin' : u.role === 'admin' ? '' : u.role
    if (role !== u.role) db.run('UPDATE users SET role = ? WHERE id = ?', role, u.id)
  }
  const stream = live(db, cfg)
  const deps: Deps = { db, cfg, limit: limiter(), changed: stream.changed, leaving: id => callOff(id, 'sender_id = ?', id) }
  const { limit, changed } = deps
  const app = new Hono<Env>().basePath('/app')
  const api = new Hono<Env>()

  app.use('*', async (c, next) => {
    await next()
    c.header('Content-Security-Policy', CSP)
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'same-origin')
    c.header('Permissions-Policy', 'geolocation=(), camera=(), microphone=()')
    c.header('Strict-Transport-Security', 'max-age=31536000')
    // Here and not in the API's own middleware, so refusals that never get that far (wrong origin, too large) carry it too.
    if (c.req.path.startsWith('/app/api/')) c.header('Cache-Control', 'no-store')
  })
  api.use('*', bodyLimit({ maxSize: 16 * 1024, onError: c => c.json({ error: 'too_large' }, 413) }), async (c, next) => {
    if (c.req.method !== 'GET' && c.req.header('origin') !== cfg.origin) throw new Fail(403, 'bad_origin')
    await next()
  })
  app.onError((e, c) => {
    if (e instanceof Fail) return c.json({ error: e.message }, e.status)
    if (e instanceof Busy) return c.json({ error: 'slow_down' }, 503)
    console.error(e)
    return c.json({ error: 'server' }, 500)
  })

  const requireUser = async (c: Ctx, next: () => Promise<void>) => {
    const s = findSession(db, c)
    if (!s) throw new Fail(401, 'signed_out')
    c.set('user', s.user)
    c.set('session', s.session)
    if (c.req.method !== 'GET') limit('write:' + s.user.id, 120, 1)
    await next()
  }

  // After the event people can still look at everything that is theirs, but nothing new starts.
  api.post('*', async (c, next) => {
    if (/^\/app\/api\/(signup|checkin|ping|clink|lost|spots|groups|invites)(\/|$)/.test(c.req.path) && isClosed(db)) throw new Fail(409, 'closed')
    await next()
  })
  api.get('/config', c => c.json({ vapid: cfg.vapid.publicKey, closed: isClosed(db) }))
  // For the institute's website.
  api.get('/bulletin', c => c.json(lastBulletin(db, 'de')))
  // For everyone, signed in or not, and for a monitor: an error here (503 or 500) means the app is down.
  const since = Date.now()
  const backupAt = () => {
    try {
      const at = readdirSync(cfg.backups!).filter(f => /^kippr-[\d-]+\.db$/.test(f)).map(f => statSync(join(cfg.backups!, f)).mtimeMs)
      return at.length ? Math.round(Math.max(...at)) : null
    } catch { return null }
  }
  // Both are open to anyone and cost a directory scan or a dozen whole-table queries, so an answer is reused for a few seconds.
  const cached = <T>(f: () => T) => { let until = 0, v: T; return () => { if (Date.now() >= until) { v = f(); until = Date.now() + 5000 } return v } }
  const status = cached(() => ({
    since, online: stream.online(), backupAt: backupAt(),
    version: db.get("SELECT version FROM notices WHERE version <> '' ORDER BY created_at DESC LIMIT 1")?.version ?? '', // also proves the database answers
  } satisfies Status))
  api.get('/status', c => c.json(status()))
  const numbers = cached(() => { const all = adminStats(db, stream.online(), stream.peak()); return { all, open: publicStats(all) } })
  api.get('/numbers', c => c.json(numbers()[findSession(db, c)?.user.role ? 'all' : 'open']))
  api.route('/', authRoutes(deps, requireUser))
  api.use('*', requireUser)

  const area = (v: unknown) => {
    const a = places(db, cfg.areas).find(p => p.slug === v && !p.hidden)
    if (!a) throw new Fail(400, 'bad_area')
    return a
  }
  /** Puts a message into the feed of these people and sends it to their phones. */
  const notify = (from: string | null, ids: string[], message: (u: Row) => Message, keep = ALERT_KEEP) => {
    const now = Date.now()
    for (const id of ids) {
      const r = db.get('SELECT * FROM users WHERE id = ?', id)
      if (!r) continue
      const m = message(r)
      db.run("INSERT INTO notices VALUES (?,?,?,?,?,?,?,?,'')", randomUUID(), id, from, m.title, m.body, m.url, now, now + keep)
    }
    void push(ids, message).catch(e => console.error('push', e))
  }
  const reachable = (viewer: string, id: string) => db.get(`SELECT 1 FROM users u WHERE ${REACHABLE} AND u.id = ?`, viewer, viewer, id)
  const ok = (c: Ctx) => { changed(); return c.json({ ok: true }) }

  api.get('/state', c => c.json({ now: Date.now(), state: state(db, c.get('user'), common(db, cfg.areas, cfg.wrappedAt)) }))
  api.get('/stream', stream.handle)

  api.put('/me', async c => {
    const b = await body(c)
    if (!Array.isArray(b.tags) || b.tags.length > MAX_TAGS) throw new Fail(400, 'too_many_tags')
    const tags = [...new Set(b.tags.map(t => oneOf(t, ALL_TAGS)))]
    const dect = text(b.dect, 6)
    if (dect && !/^\d{2,6}$/.test(dect)) throw new Fail(400, 'bad_dect')
    db.run('UPDATE users SET pronouns = ?, bio = ?, dect = ?, tags = ? WHERE id = ?',
      text(b.pronouns, 30), text(b.bio, 140), dect, JSON.stringify(tags), c.get('user').id)
    return ok(c)
  })
  /** The Wrapped opens with the end of the event at the latest. */
  const opensAt = () => isClosed(db) ? 0 : cfg.wrappedAt
  api.put('/me/lighter', async c => {
    const lighter = widened(text((await body(c)).lighter, 200))
    const design = parseDesign(lighter)
    // Whoever already wore it before it moved to the Wrapped keeps it.
    const special = design && Object.hasOwn(SPECIAL, design.art) && design.art !== parseDesign(c.get('user').lighter ?? '')?.art
    if (lighter && !design || special && (c.get('user').created_at >= EVENT_END || Date.now() < opensAt())) throw new Fail(400, 'bad_request')
    db.run('UPDATE users SET lighter = ? WHERE id = ?', lighter, c.get('user').id)
    return ok(c)
  })
  api.put('/me/lang', async c => {
    db.run('UPDATE users SET lang = ? WHERE id = ?', oneOf((await body(c)).lang, ['de', 'en']), c.get('user').id)
    return ok(c)
  })
  api.put('/me/quiet', async c => {
    const minutes = oneOf((await body(c)).minutes, [0, 60, 240, 600])
    db.run('UPDATE users SET quiet_until = ? WHERE id = ?', minutes ? Date.now() + minutes * MIN : 0, c.get('user').id)
    return ok(c)
  })

  api.put('/splash/seen', async c => {
    // Up to the update that was on screen: a newer one still shows.
    const seen = db.get('SELECT created_at FROM notices WHERE id = ? AND user_id IS NULL', text((await body(c)).id, 40))?.created_at ?? Date.now()
    db.run('UPDATE users SET splash_seen = max(splash_seen, ?) WHERE id = ?', seen, c.get('user').id)
    return ok(c)
  })
  api.get('/news', c => c.json(news(db, c.get('user'))))
  api.put('/news/seen', c => {
    db.run('UPDATE users SET news_seen = ? WHERE id = ?', Date.now(), c.get('user').id)
    return ok(c)
  })

  // Counter: only a number per day, never a time or place.
  api.get('/smokes', c => c.json(smokes(db, c.get('user'), opensAt())))
  api.post('/smokes', async c => {
    const id = c.get('user').id, day = today(), n = oneOf((await body(c)).n, [1, 2, 3, -1])
    if (n > 0)
      db.run('INSERT INTO smokes VALUES (?,?,?) ON CONFLICT DO UPDATE SET n = min(n + excluded.n, 200)', id, day, n)
    else {
      db.run('UPDATE smokes SET n = n - 1 WHERE user_id = ? AND day = ?', id, day)
      db.run('DELETE FROM smokes WHERE n <= 0')
    }
    return c.json(smokes(db, c.get('user'), opensAt()))
  })
  api.delete('/smokes', c => {
    db.run('DELETE FROM smokes WHERE user_id = ?', c.get('user').id)
    db.run('UPDATE badges SET smoked = 0 WHERE user_id = ?', c.get('user').id)
    return c.json(smokes(db, c.get('user'), opensAt()))
  })

  api.put('/me/wrapped', async c => {
    const on = oneOf((await body(c)).on, [true, false]), id = c.get('user').id
    db.run('UPDATE users SET wrapped = ? WHERE id = ?', Number(on), id)
    if (!on) {
      db.run('DELETE FROM tally WHERE user_id = ?', id)
      db.run('UPDATE badges SET meets = 0 WHERE user_id = ?', id)
      db.run('UPDATE users SET board = 0 WHERE id = ?', id)
    }
    return c.json(smokes(db, c.get('user'), opensAt()))
  })
  api.get('/board', c => c.json(board(db, c.get('user'))))
  api.put('/me/board', async c => {
    const on = oneOf((await body(c)).on, [true, false]), id = c.get('user').id
    // Taking part needs the meetup totals, so it turns them on as well.
    db.run('UPDATE users SET board = ?, wrapped = max(wrapped, ?) WHERE id = ?', Number(on), Number(on), id)
    return c.json(board(db, c.get('user')))
  })
  api.get('/wrapped', c => {
    if (Date.now() < opensAt()) throw new Fail(404, 'gone')
    return c.json(wrapped(db, c.get('user').id, cfg.areas))
  })

  // Check-in
  // The place is self-declared, so a script could farm the ranking and the bulletin's top area. Checking in always works,
  // but it counts at most 4 times an hour and 30 times a day. Only a counter per account, no place and no time.
  const counts = (id: string) => {
    try { limit('at:' + id, 4, 60); limit('at-day:' + id, 30, 24 * 60); return true } catch { return false }
  }
  api.post('/checkin', async c => {
    const b = await body(c), u = c.get('user'), slug = area(b.area).slug
    const kind = oneOf(b.kind, ['here', 'soon'])
    const visibility = oneOf(b.visibility, VISIBILITIES)
    const until = Date.now() + (kind === 'soon' ? 10 : oneOf(b.minutes, DURATIONS)) * MIN
    db.tx(() => {
      const old = db.get('SELECT * FROM checkins WHERE user_id = ?', u.id)
      // Same place, still running: keep the id so "Coming!" replies survive arriving.
      const same = old && old.area === slug && old.expires_at > Date.now()
      if (kind === 'here' && !(same && old.kind === 'here') && counts(u.id)) tally(db, u.id, 'at:' + slug)
      if (same)
        db.run('UPDATE checkins SET kind = ?, visibility = ?, expires_at = ? WHERE id = ?', kind, visibility, until, old.id)
      else {
        db.run('DELETE FROM checkins WHERE user_id = ?', u.id)
        db.run('INSERT INTO checkins VALUES (?,?,?,?,?,?)', randomUUID(), u.id, slug, kind, visibility, until)
      }
      db.run('UPDATE users SET last_visibility = ? WHERE id = ?', visibility, u.id)
    })
    return ok(c)
  })
  api.post('/checkin/extend', c => {
    const now = Date.now()
    if (!db.run("UPDATE checkins SET expires_at = min(expires_at + ?, ?) WHERE user_id = ? AND kind = 'here' AND expires_at > ?",
      10 * MIN, now + 60 * MIN, c.get('user').id, now)) throw new Fail(404, 'gone')
    return ok(c)
  })
  api.delete('/checkin', c => {
    db.run('DELETE FROM checkins WHERE user_id = ?', c.get('user').id)
    return ok(c)
  })
  api.post('/ping', async c => {
    const u = c.get('user'), to = text((await body(c)).userId, 36)
    limit('ping:' + u.id, 30, 10)
    const target = visibleCheckin(db, u.id, to)
    if (!target) throw new Fail(404, 'gone')
    if (db.run('INSERT INTO pings VALUES (?,?) ON CONFLICT DO NOTHING', target.id, u.id)) {
      tally(db, u.id, 'coming')
      notify(u.id, [to], r => ({
        title: r.lang === 'en' ? `${u.handle} is coming` : `${u.handle} kommt`,
        body: r.lang === 'en' ? 'Stay where you are.' : 'Bleib, wo du bist.', url: '/app/', tag: 'ping-' + target.id,
      }))
    }
    return ok(c)
  })

  // "Got a light?": only for two people who are both at the same spot right now, once per check-in.
  // Clinking lighters: both have the screen open, then both tap within a moment of each other.
  const TOGETHER = 1500
  /** The other one's check-in, if both stand at the same spot and I may know: because I see them, or because they asked me. */
  const beside = (me: string, to: string, now = Date.now()) => {
    const there = db.get(`SELECT b.id, a.id AS mine FROM checkins a JOIN checkins b ON a.area = b.area AND a.kind = 'here' AND b.kind = 'here'
      WHERE a.user_id = ? AND a.expires_at > ? AND b.user_id = ? AND b.expires_at > ? AND a.user_id <> b.user_id
      AND (b.id = ? OR EXISTS (SELECT 1 FROM clinks WHERE checkin_id = a.id AND from_id = b.user_id))`, me, now, to, now, visibleCheckin(db, me, to)?.id ?? '')
    if (!there) throw new Fail(404, 'gone')
    return there
  }
  /** My clink screen is open: theirs opens too. */
  api.post('/clink', async c => {
    const u = c.get('user'), to = text((await body(c)).userId, 36), now = Date.now()
    limit('clink:' + u.id, 30, 10)
    const target = beside(u.id, to), asked = db.get('SELECT 1 FROM clinks WHERE checkin_id = ? AND from_id = ? AND created_at > 0', target.mine, to)
    // One message per check-in, and none to someone who is already waiting.
    const first = !db.get('SELECT 1 FROM clinks WHERE checkin_id = ? AND from_id = ?', target.id, u.id)
    db.run('INSERT INTO clinks VALUES (?,?,?) ON CONFLICT DO UPDATE SET created_at = excluded.created_at', target.id, u.id, now)
    if (first && !asked) notify(u.id, [to], r => ({
      title: r.lang === 'en' ? `${u.handle}: Got a light?` : `${u.handle}: Feuer?`,
      body: r.lang === 'en' ? 'Is standing right where you are. Open Kippr and clink.' : 'Steht genau da, wo du bist. Öffne Kippr und stoß an.', url: '/app/', tag: 'clink-' + target.id,
    }))
    return ok(c)
  })
  /** The screen is closed again. The row stays, so that opening it again sends no second message. */
  api.delete('/clink/:id', c => {
    db.run('UPDATE clinks SET created_at = 0 WHERE from_id = ? AND checkin_id IN (SELECT id FROM checkins WHERE user_id = ?)', c.get('user').id, c.req.param('id'))
    return ok(c)
  })
  const taps = new Map<string, (met: boolean) => void>()
  /** A tap waits for the other one, so both phones get the answer in the same moment. */
  api.post('/clink/hit', async c => {
    const u = c.get('user'), to = text((await body(c)).userId, 36), key = `${u.id} ${to}`
    limit('hit:' + u.id, 60, 10)
    beside(u.id, to)
    const other = taps.get(`${to} ${u.id}`)
    if (!other) {
      taps.get(key)?.(false)
      return c.json({ met: await new Promise<boolean>(resolve => {
        const done = (met: boolean) => { clearTimeout(timer); taps.delete(key); resolve(met) }
        const timer = setTimeout(done, TOGETHER, false)
        taps.set(key, done)
      }) })
    }
    db.tx(() => {
      // As they look right now: a folder keeps every design we clinked with.
      const skin = (id: string) => { const r = db.get('SELECT handle, lighter FROM users WHERE id = ?', id)!; return designText(parseDesign(r.lighter) ?? lighterFor(r.handle)) }
      db.run('INSERT OR IGNORE INTO met VALUES (?,?),(?,?)', u.id, to, to, u.id)
      db.run('INSERT OR IGNORE INTO skins VALUES (?,?,?),(?,?,?)', u.id, to, skin(to), to, u.id, skin(u.id))
    })
    other(true)
    return c.json({ met: true })
  })

  /** Mine from earlier events, the latest first. */
  api.get('/badges', c => c.json(db.all('SELECT event, lighter, smoked, meets, met FROM badges WHERE user_id = ? ORDER BY rowid DESC', c.get('user').id)))

  api.get('/collection', c => c.json(collection(db, c.get('user').id)))
  /** Empties mine, and takes my lighters out of everyone else's. */
  api.delete('/collection', c => {
    const id = c.get('user').id
    db.run('DELETE FROM met WHERE user_id = ? OR other_id = ?', id, id)
    db.run('UPDATE badges SET met = 0 WHERE user_id = ?', id)
    return c.json(collection(db, id))
  })

  // A missing lighter: shown for an hour to people checked in at that spot.
  api.post('/lost', async c => {
    const u = c.get('user'), a = area((await body(c)).area), now = Date.now()
    limit('lost:' + u.id, 3, 60)
    db.run('INSERT INTO lost VALUES (?,?,?,NULL,?) ON CONFLICT (user_id) DO UPDATE SET id = excluded.id, area = excluded.area, finder_id = NULL, expires_at = excluded.expires_at', randomUUID(), u.id, a.slug, now + 60 * MIN)
    const there = db.all(`SELECT u.id FROM checkins c JOIN users u ON u.id = c.user_id WHERE ${REACHABLE} AND c.area = ? AND c.kind = 'here' AND c.expires_at > ? AND u.id <> ?`, u.id, u.id, a.slug, now, u.id)
    notify(u.id, there.map(r => r.id), r => r.lang === 'en'
      ? { title: `${u.handle} is missing a lighter`, body: 'Check your pockets.', url: '/app/', tag: 'lost-' + u.id }
      : { title: `${u.handle} vermisst ein Feuerzeug`, body: 'Schau mal in deine Taschen.', url: '/app/', tag: 'lost-' + u.id }, 60 * MIN)
    return ok(c)
  })
  api.post('/lost/:id/found', c => {
    const u = c.get('user'), now = Date.now()
    const l = db.get(`SELECT l.id, l.user_id FROM lost l JOIN users u ON u.id = l.user_id JOIN checkins c ON c.area = l.area AND c.user_id = ? AND c.kind = 'here' AND c.expires_at > ?
      WHERE ${REACHABLE} AND l.id = ? AND l.user_id <> ? AND l.finder_id IS NULL AND l.expires_at > ?`, u.id, now, u.id, u.id, c.req.param('id'), u.id, now)
    if (!l) throw new Fail(404, 'gone')
    db.run('UPDATE lost SET finder_id = ? WHERE id = ?', u.id, l.id)
    notify(u.id, [l.user_id], r => r.lang === 'en'
      ? { title: `${u.handle} has your lighter`, body: 'Go and get it back.', url: '/app/', tag: 'found-' + l.id }
      : { title: `${u.handle} hat dein Feuerzeug`, body: 'Hol es dir zurück.', url: '/app/', tag: 'found-' + l.id })
    return ok(c)
  })
  api.delete('/lost', c => {
    db.run('DELETE FROM lost WHERE user_id = ?', c.get('user').id)
    return ok(c)
  })

  api.get('/people/:id', c => {
    const p = person(db, c.get('user'), c.req.param('id'))
    if (!p) throw new Fail(404, 'gone')
    return c.json(p)
  })

  // Groups
  const group = (c: Ctx, ownerOnly = false) => {
    const g = db.get('SELECT g.* FROM groups g JOIN group_members m ON m.group_id = g.id WHERE g.id = ? AND m.user_id = ?',
      c.req.param('id')!, c.get('user').id)
    if (!g) throw new Fail(404, 'gone')
    if (ownerOnly && g.owner_id !== c.get('user').id) throw new Fail(403, 'owner_only')
    return g
  }
  const roomForGroup = (id: string) => {
    if (db.get('SELECT count(*) n FROM group_members WHERE user_id = ?', id)!.n >= MAX_GROUPS) throw new Fail(409, 'too_many_groups')
  }
  api.post('/groups', async c => {
    const name = text((await body(c)).name, 40, 1), u = c.get('user'), id = randomUUID()
    limit('group:' + u.id, 20, 60)
    roomForGroup(u.id)
    db.tx(() => {
      db.run('INSERT INTO groups VALUES (?,?,?)', id, name, u.id)
      db.run('INSERT INTO group_members VALUES (?,?,0,?)', id, u.id, Date.now())
    })
    changed()
    return c.json({ id })
  })
  /** Everyone in each of my groups, for the scenes on the groups page. */
  api.get('/groups', c => c.json(Object.fromEntries(db.all('SELECT group_id FROM group_members WHERE user_id = ?', c.get('user').id)
    .map(g => [g.group_id, members(db, c.get('user'), g.group_id as string)]))))
  api.get('/groups/:id', c => {
    const g = group(c), owner = g.owner_id === c.get('user').id
    const invite = owner && db.get('SELECT token, expires_at AS expiresAt FROM invites WHERE group_id = ? AND expires_at > ?', g.id, Date.now())
    return c.json({ id: g.id, name: g.name, owner, members: members(db, c.get('user'), g.id), invite: invite || null })
  })
  api.put('/groups/:id', async c => {
    db.run('UPDATE groups SET name = ? WHERE id = ?', text((await body(c)).name, 40, 1), group(c, true).id)
    return ok(c)
  })
  api.delete('/groups/:id', c => {
    const g = group(c, true)
    callOff(c.get('user').id, 'group_id = ?', g.id)
    db.run('DELETE FROM groups WHERE id = ?', g.id)
    return ok(c)
  })
  api.put('/groups/:id/mute', async c => {
    const muted = oneOf((await body(c)).muted, [true, false])
    db.run('UPDATE group_members SET muted = ? WHERE group_id = ? AND user_id = ?', muted ? 1 : 0, group(c).id, c.get('user').id)
    return ok(c)
  })
  api.put('/groups/:id/owner', async c => {
    const g = group(c, true), to = text((await body(c)).userId, 36)
    if (!db.get('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', g.id, to)) throw new Fail(404, 'gone')
    db.run('UPDATE groups SET owner_id = ? WHERE id = ?', to, g.id)
    return ok(c)
  })
  api.delete('/groups/:id/members/:user', c => {
    const target = c.req.param('user'), self = target === c.get('user').id, g = group(c, !self)
    callOff(c.get('user').id, 'sender_id = ? AND group_id = ?', target, g.id)
    db.tx(() => {
      leaveGroup(db, g.id, target)
      // Whoever was removed must not walk back in with the old link.
      if (!self) db.run('DELETE FROM invites WHERE group_id = ?', g.id)
    })
    return ok(c)
  })
  api.post('/groups/:id/invite', c => {
    const g = group(c, true), t = token(16), until = Date.now() + 24 * 60 * MIN
    limit('invite:' + c.get('user').id, 30, 60)
    db.run('INSERT INTO invites VALUES (?,?,?) ON CONFLICT (group_id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at', g.id, t, until)
    return c.json({ token: t, expiresAt: until })
  })
  api.delete('/groups/:id/invite', c => {
    db.run('DELETE FROM invites WHERE group_id = ?', group(c, true).id)
    return ok(c)
  })
  // A block between the visitor and the owner looks exactly like an expired link.
  const invited = (c: Ctx) => {
    const u = c.get('user')
    limit('join:' + u.id, 30, 10)
    const g = db.get('SELECT g.* FROM invites i JOIN groups g ON g.id = i.group_id WHERE i.token = ? AND i.expires_at > ?', c.req.param('token')!, Date.now())
    if (!g || (g.owner_id !== u.id && !reachable(u.id, g.owner_id))) throw new Fail(404, 'invite_gone')
    return g
  }
  api.get('/invites/:token', c => c.json({ name: invited(c).name }))
  api.post('/invites/:token', c => {
    const g = invited(c), u = c.get('user')
    if (!db.get('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', g.id, u.id)) {
      roomForGroup(u.id)
      if (db.get('SELECT count(*) n FROM group_members WHERE group_id = ?', g.id)!.n >= MAX_MEMBERS) throw new Fail(409, 'group_full')
      db.run('INSERT INTO group_members VALUES (?,?,0,?)', g.id, u.id, Date.now())
    }
    changed()
    return c.json({ id: g.id })
  })

  // Alerts
  const listeners = (sender: string, groupId: string) => db.all(`SELECT u.id FROM group_members m JOIN users u ON u.id = m.user_id
    WHERE ${REACHABLE} AND m.group_id = ? AND m.muted = 0 AND u.id <> ?`, sender, sender, groupId, sender).map(r => r.id as string)
  api.post('/groups/:id/alert', async c => {
    const b = await body(c), g = group(c), u = c.get('user'), a = area(b.area), now = Date.now()
    const inFive = oneOf(b.when, ['now', 'in5']) === 'in5'
    if (!db.run(`INSERT INTO alerts SELECT ?,?,?,?,?,?,0,0 WHERE NOT EXISTS (
      SELECT 1 FROM alerts WHERE group_id = ? AND sender_id = ? AND created_at > ? AND NOT planned)`,
      randomUUID(), g.id, u.id, a.slug, now + (inFive ? 5 * MIN : 0), now, g.id, u.id, now - ALERT_GAP)) throw new Fail(429, 'alert_too_soon')
    tally(db, u.id, 'alert')
    notify(u.id, listeners(u.id, g.id), r => {
      const en = r.lang === 'en'
      return {
        title: en ? `${u.handle} is going for a smoke` : `${u.handle} geht eine rauchen`,
        body: `${g.name}: ${en ? a.name_en : a.name_de}, ${inFive ? (en ? 'in 5 minutes' : 'in 5 Minuten') : en ? 'now' : 'jetzt'}`,
        url: '/app/', tag: 'alert-' + g.id + u.id,
      }
    })
    return ok(c)
  })
  api.put('/alerts/:id/answer', async c => {
    const answer = oneOf((await body(c)).answer, ANSWERS), u = c.get('user')
    const alert = db.get(`SELECT a.id FROM alerts a JOIN users u ON u.id = a.sender_id
      LEFT JOIN group_members m ON m.group_id = a.group_id AND m.user_id = ?
      WHERE ${REACHABLE} AND a.id = ? AND a.sender_id <> ? AND (a.open OR (m.user_id IS NOT NULL AND (a.planned OR m.joined_at <= a.created_at)))`,
      u.id, u.id, u.id, c.req.param('id'), u.id)
    if (!alert) throw new Fail(404, 'gone')
    db.run('INSERT INTO alert_answers VALUES (?,?,?) ON CONFLICT DO UPDATE SET answer = excluded.answer', alert.id, u.id, answer)
    return ok(c)
  })

  // Meetups for later: an alert row with a start time, announced now and again shortly before.
  const coming = (plan: Row) => db.all(`SELECT u.id FROM alert_answers x JOIN users u ON u.id = x.user_id
    WHERE ${REACHABLE} AND x.alert_id = ? AND x.answer = 'coming'`, plan.sender_id, plan.sender_id, plan.id).map(r => r.id as string)
  const meet = (plan: Row, title: (en: boolean) => string) => (r: Row): Message => {
    const en = r.lang === 'en', a = places(db, cfg.areas).find(p => p.slug === plan.area)
    const when = new Date(plan.starts_at).toLocaleString(en ? 'en-GB' : 'de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })
    return { title: title(en), body: [when, a && (en ? a.name_en : a.name_de)].filter(Boolean).join(', '), url: r.id === plan.sender_id ? '/app/alert' : '/app/', tag: 'plan-' + plan.id }
  }
  /** For meetups that end without their host cancelling: tells the host and everyone coming, except whoever caused it. No sender, so the message outlasts the host's account. */
  const callOff = (actor: string, where: string, ...params: string[]) => {
    for (const plan of db.all(`SELECT * FROM alerts WHERE planned AND starts_at > ? AND ${where}`, Date.now(), ...params))
      notify(null, [plan.sender_id, ...coming(plan)].filter(id => id !== actor), meet(plan, en => en ? 'Meetup cancelled' : 'Treffen fällt aus'))
  }
  api.post('/groups/:id/plan', async c => {
    const b = await body(c), g = group(c), u = c.get('user'), now = Date.now()
    const plan = { id: randomUUID(), sender_id: u.id, area: area(b.area).slug, starts_at: b.at as number }, open = oneOf(b.open, [true, false])
    if (!Number.isInteger(b.at) || plan.starts_at < now + 5 * MIN || plan.starts_at > now + 4 * 1440 * MIN) throw new Fail(400, 'bad_time')
    limit('plan:' + u.id, 10, 60)
    if (db.get('SELECT count(*) n FROM alerts WHERE sender_id = ? AND planned AND starts_at > ? AND (group_id = ? OR (open AND ?))', u.id, now, g.id, Number(open))!.n >= 3) throw new Fail(409, 'too_many_plans')
    db.run('INSERT INTO alerts VALUES (?,?,?,?,?,?,?,?)', plan.id, g.id, u.id, plan.area, plan.starts_at, now, plan.starts_at < now + 15 * MIN ? 2 : 1, Number(open))
    notify(u.id, listeners(u.id, g.id), meet(plan, en => en ? `${u.handle} is planning a smoke` : `${u.handle} plant eine Raucherpause`))
    return ok(c)
  })
  api.delete('/plans/:id', c => {
    const u = c.get('user'), plan = db.get('SELECT * FROM alerts WHERE id = ? AND sender_id = ? AND planned', c.req.param('id'), u.id)
    if (!plan) throw new Fail(404, 'gone')
    if (plan.starts_at > Date.now()) notify(u.id, coming(plan), meet(plan, en => en ? `${u.handle} cancelled the meetup` : `${u.handle} hat das Treffen abgesagt`))
    db.run('DELETE FROM alerts WHERE id = ?', plan.id)
    return ok(c)
  })
  const FINAL = 'rri-end-' + EVENT_ID
  /** The institute reports on each evening of the event, and one last time once it is closed. After that it is silent. */
  const report = (now = Date.now()) => {
    const closed = isClosed(db)
    if (!closed && !(EVENT_DAYS.includes(today(now)) && Number(hour.format(now)) >= 20)) return
    const id = closed ? FINAL : 'rri-' + today(now)
    // Closing used to post one more daily report, even days after the event.
    if (closed) db.run("DELETE FROM notices WHERE id LIKE 'rri-2%' AND id > ?", 'rri-' + EVENT_DAYS.at(-1))
    // Remembered next to the patch notes, so that a deleted one does not come back.
    if (db.run('INSERT OR IGNORE INTO changelog VALUES (?)', id)) db.run("INSERT INTO notices VALUES (?,NULL,NULL,'',?,'',?,NULL,'')", id, JSON.stringify(closed ? finalFigures(db, cfg.areas) : figures(db, cfg.areas, now)), now)
  }
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' })
  /** Reminds everyone who is coming 10 minutes before, and counts the meetup once it starts. Called every minute. */
  const remind = (now = Date.now()) => {
    report(now)
    for (const plan of db.all('SELECT a.* FROM alerts a JOIN users u ON u.id = a.sender_id WHERE a.planned = 1 AND a.starts_at <= ? AND u.suspended = 0', now + 10 * MIN)) {
      db.run('UPDATE alerts SET planned = 2 WHERE id = ?', plan.id)
      changed()
      if (plan.starts_at > now) notify(plan.sender_id, [plan.sender_id, ...coming(plan)], meet(plan, en => en ? 'Your smoke is coming up' : 'Gleich geht ihr eine rauchen'))
    }
    for (const plan of db.all('SELECT * FROM alerts WHERE planned IN (1, 2) AND starts_at <= ?', now)) {
      db.run('UPDATE alerts SET planned = 3 WHERE id = ?', plan.id)
      const guests = coming(plan)
      if (!guests.length) continue
      tally(db, plan.sender_id, 'meet:host')
      for (const id of guests) tally(db, id, 'meet:join')
      for (const id of [plan.sender_id, ...guests])
        db.run("INSERT INTO tally SELECT id, 'meet:most', ? FROM users WHERE id = ? AND wrapped = 1 ON CONFLICT DO UPDATE SET n = max(n, excluded.n)", guests.length + 1, id)
    }
  }

  api.post('/push', async c => {
    const b = await body(c), k = b.keys as any, endpoint = typeof b.endpoint === 'string' ? b.endpoint : ''
    if (endpoint.length > 1000 || !allowedEndpoint(endpoint) || !/^[\w-]{80,100}=*$/.test(k?.p256dh) || !/^[\w-]{16,40}=*$/.test(k?.auth))
      throw new Fail(400, 'bad_request')
    db.tx(() => {
      // One subscription per session, and a browser that changes accounts takes its endpoint along.
      db.run('DELETE FROM push_subscriptions WHERE session_id = ? OR endpoint = ?', c.get('session').id, endpoint)
      db.run('INSERT INTO push_subscriptions VALUES (?,?,?,?)', endpoint, c.get('session').id, k.p256dh, k.auth)
    })
    return c.json({ ok: true })
  })
  api.delete('/push', c => {
    db.run('DELETE FROM push_subscriptions WHERE session_id = ?', c.get('session').id)
    return c.json({ ok: true })
  })

  // Safety. Unknown ids get the same answer, so these do not reveal who exists.
  api.get('/blocks', c => c.json(db.all(
    'SELECT u.id, u.handle, u.lighter FROM blocks b JOIN users u ON u.id = b.blocked WHERE b.blocker = ? ORDER BY u.handle', c.get('user').id)))
  api.post('/blocks', async c => {
    const id = text((await body(c)).userId, 36), me = c.get('user').id
    if (id !== me && db.get('SELECT 1 FROM users WHERE id = ?', id)) db.tx(() => {
      db.run('INSERT INTO blocks VALUES (?,?) ON CONFLICT DO NOTHING', me, id)
      // They vanish from the owner's member list, so the owner could no longer remove them by hand.
      for (const g of db.all('SELECT g.id FROM groups g JOIN group_members m ON m.group_id = g.id WHERE g.owner_id = ? AND m.user_id = ?', me, id)) {
        callOff(me, 'sender_id = ? AND group_id = ?', id, g.id)
        leaveGroup(db, g.id, id)
      }
      db.run('DELETE FROM met WHERE (user_id = ? AND other_id = ?) OR (user_id = ? AND other_id = ?)', me, id, id, me)
      db.run('UPDATE lost SET finder_id = NULL WHERE (user_id = ? AND finder_id = ?) OR (user_id = ? AND finder_id = ?)', me, id, id, me)
      for (const table of ['pings', 'clinks'])
        db.run(`DELETE FROM ${table} WHERE (from_id = ? AND checkin_id IN (SELECT id FROM checkins WHERE user_id = ?)) OR (from_id = ? AND checkin_id IN (SELECT id FROM checkins WHERE user_id = ?))`, me, id, id, me)
    })
    return ok(c)
  })
  api.delete('/blocks/:id', c => {
    db.run('DELETE FROM blocks WHERE blocker = ? AND blocked = ?', c.get('user').id, c.req.param('id'))
    return ok(c)
  })
  api.post('/reports', async c => {
    const b = await body(c), reason = text(b.reason, 500, 3), me = c.get('user').id
    limit('report:' + me, 10, 60)
    const u = db.get('SELECT id, handle FROM users WHERE id = ?', text(b.userId, 36))
    if (u) db.run('INSERT INTO reports VALUES (?,?,?,?,?,?)', randomUUID(), u.id, u.handle, me, reason, Date.now())
    return c.json({ ok: true })
  })

  // Smoking spots: anyone suggests, moderators decide.
  const position = (b: Record<string, unknown>) => {
    const inside = (v: unknown, min: number, size: number) => typeof v === 'number' && v >= min && v <= min + size
    if (!inside(b.x, MAP.x, MAP.w) || !inside(b.y, MAP.top - MAP.y - MAP.h, MAP.h)) throw new Fail(400, 'no_place')
    return [b.x as number, b.y as number] as const
  }
  const WEEK = 7 * 1440 * MIN
  api.post('/spots', async c => {
    const b = await body(c), u = c.get('user'), at = position(b), name = text(b.name, 40, 1), where = text(b.where, 80, 3), note = text(b.note, 300, 3)
    if (db.get('SELECT count(*) n FROM spots WHERE user_id = ?', u.id)!.n >= 3) throw new Fail(409, 'too_many_spots')
    limit('spot:' + u.id, 10, 60)
    db.run("INSERT INTO spots VALUES (?,'pending',?,?,?,?,?,?,?,?,?,'')", randomUUID(), name, name, where, where, ...at, note, u.id, Date.now())
    const mods = db.all("SELECT id FROM users WHERE suspended = 0 AND role <> '' AND id <> ?", u.id).map(m => m.id as string)
    notify(null, mods, r => ({
      title: r.lang === 'en' ? 'New smoking spot to check' : 'Neuer Raucherplatz zum Prüfen', body: `${u.handle}: ${name}, ${where}`, url: '/app/admin/map', tag: 'spots',
    }), WEEK)
    return ok(c)
  })

  api.use('/admin/*', async (c, next) => {
    if (!c.get('user').role) throw new Fail(404, 'gone')
    await next()
  })
  api.use('/admin/mods', async (c, next) => {
    if (c.get('user').role !== 'admin') throw new Fail(404, 'gone')
    await next()
  })
  /** Every moderation action leaves a line that only admins read, so nobody moderates unseen. */
  const logged = (c: Ctx, action: string, target = '') =>
    db.run('INSERT INTO modlog (actor, action, target, created_at) VALUES (?,?,?,?)', c.get('user').handle, action, target, Date.now())
  api.get('/admin/log', c => {
    if (c.get('user').role !== 'admin') throw new Fail(404, 'gone')
    return c.json(db.all('SELECT actor, action, target, created_at AS createdAt FROM modlog ORDER BY id DESC LIMIT 200'))
  })
  /** Ends the event, or opens it again. What it ends (check-ins, meetups) does not come back. */
  api.put('/admin/closed', async c => {
    if (c.get('user').role !== 'admin') throw new Fail(404, 'gone')
    requireFresh(c)
    const on = oneOf((await body(c)).on, [true, false])
    if (on === isClosed(db)) return ok(c)
    logged(c, on ? 'closed' : 'opened')
    if (!on) {
      db.run("DELETE FROM settings WHERE key = 'closed'")
      // Not the end after all, so the next one counts again.
      db.run('DELETE FROM notices WHERE id = ?', FINAL)
      db.run('DELETE FROM changelog WHERE version = ?', FINAL)
    }
    else {
      callOff('', '1')
      db.tx(() => {
        for (const t of ['alerts', 'checkins', 'lost']) db.run(`DELETE FROM ${t}`)
        db.run("INSERT INTO settings VALUES ('closed', ?)", String(Date.now()))
      })
      report()
    }
    return ok(c)
  })
  api.get('/admin/mods', c => c.json(db.all("SELECT id, handle FROM users WHERE role = 'mod' ORDER BY handle")))
  api.put('/admin/mods', async c => {
    requireFresh(c)
    const b = await body(c), on = oneOf(b.on, [true, false]), u = db.get('SELECT * FROM users WHERE handle = ?', text(b.handle, 40, 1))
    if (!u || (on && u.suspended)) throw new Fail(404, 'no_person')
    if (u.role === 'admin') throw new Fail(400, 'bad_request')
    const changed = db.run('UPDATE users SET role = ? WHERE id = ? AND role <> ?', on ? 'mod' : '', u.id, on ? 'mod' : '')
    if (changed) logged(c, on ? 'mod_granted' : 'mod_revoked', u.handle)
    if (changed && on) notify(null, [u.id], r => r.lang === 'en'
      ? { title: 'You are a moderator now', body: 'You find reports and the map editor under Me, Moderation.', url: '/app/admin', tag: 'moderation' }
      : { title: 'Du bist jetzt in der Moderation', body: 'Meldungen und den Karteneditor findest du unter Ich, Moderation.', url: '/app/admin', tag: 'moderation' }, WEEK)
    return ok(c)
  })
  // Reports about the moderation itself are for the admins alone, and so is who reported: a moderator must not be able to
  // look up, drop or answer a report about themselves or a colleague.
  const TEAM = "(SELECT id FROM users WHERE role <> '')"
  api.get('/admin/reports', c => {
    const admin = c.get('user').role === 'admin' ? 1 : 0
    return c.json({
      reports: db.all(`SELECT r.id, r.user_id AS userId, r.handle, r.reason, r.created_at AS createdAt, u.bio, u.pronouns, u.lighter, u.suspended, CASE WHEN ? THEN x.handle END AS reporter
        FROM reports r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN users x ON x.id = r.reporter_id
        WHERE ? OR r.user_id IS NULL OR r.user_id NOT IN ${TEAM} ORDER BY r.created_at DESC LIMIT 200`, admin, admin),
      suspended: db.all('SELECT id, handle FROM users WHERE suspended = 1 ORDER BY handle'),
    })
  })
  api.get('/admin/spots', c => c.json(adminPlaces(db, cfg.areas)))
  const fields = (b: Record<string, unknown>) => {
    const name = text(b.name_de, 40, 1), where = text(b.where_de, 80, 1)
    return [name, text(b.name_en, 40) || name, where, text(b.where_en, 80) || where, ...position(b)] as const
  }
  // Numbers are never used twice, so an old QR code cannot lead to a different spot.
  const nextSpot = () => 'spot-' + db.get("SELECT coalesce(max(CAST(substr(slug, 6) AS INTEGER)), 0) + 1 AS n FROM spots WHERE slug LIKE 'spot-%'")!.n
  /** Two spots on the map never share a label. Hidden ones may, until they are shown again. */
  const freeCode = (v: unknown, slug: string) => {
    const code = text(v ?? '', 3) || defaultCode(slug)
    if (places(db, cfg.areas).some(p => !p.hidden && p.slug !== slug && p.code.toLowerCase() === code.toLowerCase())) throw new Fail(409, 'code_taken')
    return code
  }
  api.post('/admin/spots', async c => {
    const b = await body(c), slug = nextSpot()
    db.run("INSERT INTO spots VALUES (?,'live',?,?,?,?,?,?,'',NULL,?,?)", slug, ...fields(b), Date.now(), freeCode(b.code, slug))
    logged(c, 'spot_added', slug)
    return ok(c)
  })
  /** Nobody may be sent to a closed spot, so its check-ins, alerts and meetups end with it. Announced first, while the name still shows. */
  const close = (slug: string) => {
    for (const plan of db.all('SELECT * FROM alerts WHERE area = ? AND planned AND starts_at > ?', slug, Date.now()))
      notify(null, [plan.sender_id, ...coming(plan)], meet(plan, en => en ? 'Meetup cancelled: spot closed' : 'Treffen fällt aus: Platz geschlossen'))
    db.run('DELETE FROM alerts WHERE area = ?', slug)
    db.run('DELETE FROM checkins WHERE area = ?', slug)
    db.run('DELETE FROM lost WHERE area = ?', slug)
  }
  const save = (slug: string, status: string, code: string, f: ReturnType<typeof fields>) => {
    if (status === 'hidden') close(slug)
    db.run(`INSERT INTO spots VALUES (?,?,?,?,?,?,?,?,'',NULL,?,?) ON CONFLICT DO UPDATE SET status = excluded.status, name_de = excluded.name_de,
      name_en = excluded.name_en, where_de = excluded.where_de, where_en = excluded.where_en, x = excluded.x, y = excluded.y, code = excluded.code`, slug, status, ...f, Date.now(), code)
  }
  api.put('/admin/spots/:slug', async c => {
    const b = await body(c), f = fields(b), status = oneOf(b.status, ['live', 'hidden']), slug = c.req.param('slug')
    const old = db.get('SELECT * FROM spots WHERE slug = ?', slug)
    if (old ? old.status === 'deleted' : !cfg.areas.some(a => a.slug === slug)) throw new Fail(404, 'gone')
    // Hiding ends the spot's meetups for good. Every moderator may still do it, a spot can be gone at any hour, but not from a session someone left open.
    if (status === 'hidden') requireFresh(c)
    if (old?.status === 'pending') {
      if (status !== 'live') throw new Fail(400, 'bad_request')
      const next = nextSpot()
      // Who suggested it is forgotten once it is decided.
      db.run("UPDATE spots SET slug = ?, code = ?, status = 'live', name_de = ?, name_en = ?, where_de = ?, where_en = ?, x = ?, y = ?, note = '', user_id = NULL WHERE slug = ?", next, freeCode(b.code, next), ...f, slug)
      notify(null, [old.user_id], r => ({
        title: r.lang === 'en' ? 'Your smoking spot is on the map' : 'Dein Raucherplatz ist auf der Karte',
        body: r.lang === 'en' ? `${f[1]}, ${f[3]}. Thanks!` : `${f[0]}, ${f[2]}. Danke!`, url: '/app/areas', tag: 'spot-' + slug,
      }), WEEK)
      logged(c, 'spot_approved', next)
      return ok(c)
    }
    save(slug, status, status === 'live' ? freeCode(b.code, slug) : text(b.code ?? '', 3), f)
    logged(c, status === 'hidden' ? 'spot_hidden' : 'spot_changed', slug)
    return ok(c)
  })
  /** Takes everything off the map. Hidden, not erased: statistics still need the names, and it can be undone. */
  api.delete('/admin/spots', c => {
    // The meetups it ends cannot be brought back, so it is not for every moderator.
    if (c.get('user').role !== 'admin') throw new Fail(404, 'gone')
    requireFresh(c)
    for (const p of places(db, cfg.areas)) if (!p.hidden) save(p.slug, 'hidden', p.code, [p.name_de, p.name_en, p.where_de, p.where_en, p.x, p.y])
    logged(c, 'spots_cleared')
    return ok(c)
  })
  api.post('/admin/spots/:slug/reject', async c => {
    const reason = text((await body(c)).reason, 200), slug = c.req.param('slug'), old = db.get("SELECT * FROM spots WHERE slug = ? AND status = 'pending'", slug)
    if (!old) throw new Fail(404, 'gone')
    db.run('DELETE FROM spots WHERE slug = ?', slug)
    logged(c, 'spot_rejected', old.name_de)
    notify(null, [old.user_id], r => ({
      title: r.lang === 'en' ? 'Your smoking spot was not added' : 'Dein Raucherplatz wurde nicht übernommen',
      body: [old.name_de, reason].filter(Boolean).join(': '), url: '/app/areas', tag: 'spot-' + slug,
    }), WEEK)
    return ok(c)
  })
  /** Puts an official area back to what c3nav says. */
  api.delete('/admin/spots/:slug', c => {
    const slug = c.req.param('slug')
    if (!cfg.areas.some(a => a.slug === slug)) throw new Fail(404, 'gone')
    freeCode('', slug)
    if (db.run("DELETE FROM spots WHERE slug = ? AND status <> 'deleted'", slug)) logged(c, 'spot_reset', slug)
    return ok(c)
  })
  /** For good. An emptied row stays, see db.ts. */
  api.delete('/admin/spots/:slug/forever', c => {
    // Ends meetups like hiding does and cannot be undone at all, so like clearing the map it is for admins.
    if (c.get('user').role !== 'admin') throw new Fail(404, 'gone')
    requireFresh(c)
    const slug = c.req.param('slug')
    if (!places(db, cfg.areas).some(p => p.slug === slug)) throw new Fail(404, 'gone')
    close(slug)
    save(slug, 'deleted', '', ['', '', '', '', 0, 0])
    logged(c, 'spot_deleted', slug)
    return ok(c)
  })
  api.delete('/admin/reports/:id', c => {
    const r = db.get(`SELECT handle FROM reports WHERE id = ? AND (? OR user_id IS NULL OR user_id NOT IN ${TEAM})`, c.req.param('id'), c.get('user').role === 'admin' ? 1 : 0)
    if (r && db.run('DELETE FROM reports WHERE id = ?', c.req.param('id'))) logged(c, 'report_deleted', r.handle)
    return c.json({ ok: true })
  })
  api.post('/admin/news', async c => {
    const b = await body(c), title = text(b.title, 80, 1), id = randomUUID(), loud = oneOf(b.push, [true, false]), version = text(b.version ?? '', 12).replace(/^v(?=\d)/i, '')
    if (typeof b.body !== 'string') throw new Fail(400, 'bad_request')
    if (loud) requireFresh(c) // a push to every phone cannot be taken back
    const lines = b.body.split(/\r?\n/).map(l => text(l, 2000)).join('\n').trim() // text() alone would flatten the paragraphs
    if (lines.length > 2000) throw new Fail(400, 'bad_request')
    db.run('INSERT INTO notices VALUES (?,NULL,NULL,?,?,?,?,NULL,?)', id, title, lines, '', Date.now(), version)
    logged(c, 'news_posted', title)
    if (loud) void (async () => {
      const ids = db.all('SELECT DISTINCT s.user_id id FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id').map(r => r.id as string)
      // In portions, so that hundreds of phones do not mean hundreds of connections at once.
      for (let i = 0; i < ids.length; i += 25) await push(ids.slice(i, i + 25), () => ({ title: version ? `Kippr v${version}: ${title}` : title, body: lines.slice(0, 200), url: '/app/news', tag: 'news-' + id }))
    })().catch(e => console.error('push', e))
    return ok(c)
  })
  api.delete('/admin/news/:id', c => {
    const n = db.get('SELECT title FROM notices WHERE id = ? AND user_id IS NULL', c.req.param('id'))
    if (n) logged(c, 'news_deleted', n.title)
    db.run('DELETE FROM notices WHERE id = ? AND user_id IS NULL', c.req.param('id'))
    return ok(c)
  })
  // Keeps the colours: only the drawing goes.
  api.delete('/admin/users/:id/drawing', c => {
    const id = c.req.param('id')
    for (const s of db.all('SELECT DISTINCT lighter FROM skins WHERE other_id = ?', id)) if (isDrawing(parseDesign(s.lighter)?.art ?? '')) db.run('DELETE FROM skins WHERE other_id = ? AND lighter = ?', id, s.lighter)
    for (const b of db.all('SELECT event, lighter FROM badges WHERE user_id = ?', id)) if (isDrawing(parseDesign(b.lighter)?.art ?? '')) db.run("UPDATE badges SET lighter = '' WHERE user_id = ? AND event = ?", id, b.event)
    const d = parseDesign(db.get('SELECT lighter FROM users WHERE id = ?', id)?.lighter ?? '')
    if (d && isDrawing(d.art)) {
      db.run('UPDATE users SET lighter = ? WHERE id = ?', designText({ ...d, art: 'plain' }), id)
      logged(c, 'drawing_removed', db.get('SELECT handle FROM users WHERE id = ?', id)!.handle)
      notify(null, [id], r => r.lang === 'en'
        ? { title: 'Your drawing was removed', body: 'The moderators removed the drawing on your lighter. Colours and account stay.', url: '/app/me/lighter', tag: 'moderation' }
        : { title: 'Dein Bild wurde entfernt', body: 'Die Moderation hat das Bild auf deinem Feuerzeug entfernt. Farben und Konto bleiben.', url: '/app/me/lighter', tag: 'moderation' }, WEEK)
    }
    return ok(c)
  })
  api.put('/admin/users/:id', async c => {
    requireFresh(c) // suspending ends sessions and meetups, which do not come back
    const suspended = oneOf((await body(c)).suspended, [true, false]), id = c.req.param('id')
    if (id === c.get('user').id) throw new Fail(400, 'bad_request')
    const target = db.get('SELECT role, handle FROM users WHERE id = ?', id)
    if (target?.role && c.get('user').role !== 'admin') throw new Fail(403, 'is_mod')
    db.tx(() => {
      if (db.run('UPDATE users SET suspended = ? WHERE id = ? AND suspended <> ?', suspended ? 1 : 0, id, suspended ? 1 : 0)) logged(c, suspended ? 'suspended' : 'unsuspended', target!.handle)
      if (!suspended) return
      for (const t of ['sessions', 'checkins']) db.run(`DELETE FROM ${t} WHERE user_id = ?`, id)
      // Their meetups would stay hidden and come back with the account, so they end here, and the guests hear of it.
      callOff(id, 'sender_id = ?', id)
      db.run('DELETE FROM alerts WHERE sender_id = ? AND planned AND starts_at > ?', id, Date.now())
    })
    return ok(c)
  })
  api.all('*', () => { throw new Fail(404, 'gone') })

  app.route('/api', api)
  return { app, stream, remind }
}
