// Everything one person may see about others is decided here, for the API and the live stream alike.
import type { AdminPlace, AdminStats, Alert, Area, Board, Collection, Everyone, Lost, Me, Meets, Notice, Person, PersonPage, Place, Profile, Ranked, Smokes, Splash, State, Wrapped } from '../shared/model.ts'
import { bulletin, type Figures, type Final } from '../shared/bulletin.ts'
import { EVENT_DAYS, EVENT_END, EVENT_ID } from '../shared/model.ts'
import { type Db, isClosed, type Row } from './db.ts'

export const ALERT_SHOWN = 30 * 60_000
const FIELDS = 'u.id, u.handle, u.pronouns, u.bio, u.dect, u.tags, u.lighter, u.role, u.created_at'

/** SQL condition: `u` is active and neither side has blocked the other. Binds the viewer twice. */
export const REACHABLE = `u.suspended = 0
  AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker = ? AND blocked = u.id)
  AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocker = u.id AND blocked = ?)`

const CLINK_SHOWN = 10 * 60_000
/** People checked in and visible to the viewer. Binds: viewer x2, now, viewer x2. */
const VISIBLE = `FROM checkins c JOIN users u ON u.id = c.user_id
  WHERE ${REACHABLE} AND c.expires_at > ? AND c.user_id <> ?
  AND (c.visibility = 'all' OR (c.visibility = 'groups' AND EXISTS (
    SELECT 1 FROM group_members a JOIN group_members b ON a.group_id = b.group_id
    WHERE a.user_id = ? AND b.user_id = c.user_id)))`

export function profile(r: Row, viewerFlirts: boolean): Profile {
  const tags = (JSON.parse(r.tags) as string[]).filter(t => t !== 'flirt' || viewerFlirts)
  return { id: r.id, handle: r.handle, pronouns: r.pronouns, bio: r.bio, dect: r.dect, tags, lighter: r.lighter, role: r.role, was40c3: r.created_at < EVENT_END }
}

export const flirts = (user: Row) => (JSON.parse(user.tags) as string[]).includes('flirt')

export const visibleCheckin = (db: Db, viewer: string, target: string) =>
  db.get(`SELECT c.id ${VISIBLE} AND c.user_id = ?`, viewer, viewer, Date.now(), viewer, viewer, target)

export function members(db: Db, viewer: Row, groupId: string) {
  return db.all(
    `SELECT ${FIELDS}, g.owner_id = u.id AS owner FROM group_members m JOIN users u ON u.id = m.user_id
     JOIN groups g ON g.id = m.group_id WHERE ${REACHABLE} AND m.group_id = ? ORDER BY m.joined_at, m.rowid`,
    viewer.id, viewer.id, groupId,
  ).map(r => ({ ...profile(r, flirts(viewer)), owner: !!r.owner }))
}

/** Official areas are numbered by c3nav, approved suggestions S1, S2 and so on, unless a moderator chose something else. */
export const defaultCode = (slug: string) => slug.replace(/^spot-/, 'S').replace(/^smoking-/, '')
/** Every place on the map, hidden ones included: areas.json, with what the moderators changed or added on top. */
export function places(db: Db, base: Area[]): Place[] {
  const rows = new Map(db.all("SELECT * FROM spots WHERE status <> 'pending' ORDER BY length(slug), slug").map(r => [r.slug as string, r]))
  const own = (r: Row, a?: Area): Place => ({
    slug: r.slug, code: r.code || defaultCode(r.slug), name_de: r.name_de, name_en: r.name_en, where_de: r.where_de, where_en: r.where_en, x: r.x, y: r.y,
    c3nav_url: a && a.x === r.x && a.y === r.y ? a.c3nav_url : `https://40c3.c3nav.de/l/c:0:${r.x}:${r.y}/`,
    own: !a || r.name_de !== a.name_de || r.name_en !== a.name_en, ...(r.status === 'hidden' && { hidden: true }),
  })
  return [
    ...base.filter(a => rows.get(a.slug)?.status !== 'deleted').map(a => rows.has(a.slug) ? own(rows.get(a.slug)!, a)
      : { slug: a.slug, code: defaultCode(a.slug), name_de: a.name_de, name_en: a.name_en, where_de: a.where_de, where_en: a.where_en, x: a.x, y: a.y, c3nav_url: a.c3nav_url }),
    ...[...rows.values()].filter(r => r.slug.startsWith('spot-') && r.status !== 'deleted').map(r => own(r)),
  ]
}
/** Everything the editor needs. Only for moderators: it names who suggested a spot. */
export function adminPlaces(db: Db, base: Area[]): AdminPlace[] {
  const changed = new Set(db.all('SELECT slug FROM spots').map(r => r.slug as string))
  return [
    ...db.all("SELECT s.*, u.handle FROM spots s JOIN users u ON u.id = s.user_id WHERE s.status = 'pending' ORDER BY s.created_at").map((r): AdminPlace => ({
      slug: r.slug, code: '', name_de: r.name_de, name_en: r.name_en, where_de: r.where_de, where_en: r.where_en, x: r.x, y: r.y, c3nav_url: '', own: true,
      status: 'pending', note: r.note, handle: r.handle, createdAt: r.created_at, changed: false })),
    ...places(db, base).map((p): AdminPlace => ({ ...p, status: p.hidden ? 'hidden' : 'live', note: '', handle: null, createdAt: 0, changed: !p.slug.startsWith('spot-') && changed.has(p.slug) })),
  ]
}
/** The part of the state that is the same for everyone. */
export const common = (db: Db, base: Area[], wrappedAt: number) => {
  const areas = places(db, base), closed = isClosed(db)
  return { areas, closed, wrappedAt: closed ? 0 : wrappedAt, counts: counts(db, areas.filter(a => !a.hidden).map(a => a.slug)) }
}

function counts(db: Db, slugs: string[], now = Date.now()) {
  const out: State['counts'] = Object.fromEntries(slugs.map(a => [a, 0]))
  for (const r of db.all(
    `SELECT c.area, count(*) n FROM checkins c JOIN users u ON u.id = c.user_id
     WHERE c.kind = 'here' AND c.expires_at > ? AND u.suspended = 0 GROUP BY c.area`, now))
    if (r.area in out) out[r.area] = r.n < 3 ? '1-2' : r.n
  return out
}

/** The date in Hamburg, whatever the server's time zone. */
export const today = (now = Date.now()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now)

// A few people could work out each other's number from the sum, and with three, two extra accounts were enough to do it to someone.
// So sums start at 5 people and come in steps of 5: total minus own numbers is then no longer one person's number.
// shortcut: someone with four extra accounts can still find the step by changing their own count; exact answers to that need random noise, add it if totals ever show for small rounds.
const MIN_PEOPLE = 5
const coarse = (n: number) => Math.round(n / 5) * 5
const sum = (r?: Row) => r && r.people >= MIN_PEOPLE ? coarse(r.n) : null
const perDay = (db: Db, userId: string, days: string[]) =>
  days.map(day => ({ day, n: (db.get('SELECT n FROM smokes WHERE user_id = ? AND day = ?', userId, day)?.n ?? 0) as number }))

export function smokes(db: Db, user: Row, wrappedAt: number, now = Date.now()): Smokes {
  const day = today(now), noon = Date.parse(day + 'T12:00:00Z')
  return {
    days: perDay(db, user.id, Array.from({ length: 7 }, (_, i) => new Date(noon - (6 - i) * 86400_000).toISOString().slice(0, 10))),
    total: db.get('SELECT coalesce(sum(n), 0) n FROM smokes WHERE user_id = ?', user.id)!.n,
    wrapped: { on: !!db.get('SELECT 1 FROM users WHERE id = ? AND wrapped = 1', user.id), opensAt: wrappedAt },
    meets: meets(db, user.id),
    all: {
      today: sum(db.get('SELECT sum(n) n, count(*) people FROM smokes WHERE day = ?', day)),
      total: sum(db.get('SELECT sum(n) n, count(DISTINCT user_id) people FROM smokes')),
    },
  }
}

/** Adds one to a total for the Wrapped, only for people who asked for it. Never a time. */
export const tally = (db: Db, userId: string, what: string) =>
  db.run('INSERT INTO tally SELECT id, ?, 1 FROM users WHERE id = ? AND wrapped = 1 ON CONFLICT DO UPDATE SET n = n + 1', what, userId)

export function meets(db: Db, userId: string): Meets {
  const n = Object.fromEntries(db.all('SELECT what, n FROM tally WHERE user_id = ?', userId).map(r => [r.what, r.n as number]))
  return { hosted: n['meet:host'] ?? 0, joined: n['meet:join'] ?? 0, most: n['meet:most'] ?? 0, alerts: n.alert ?? 0, coming: n.coming ?? 0 }
}

/** Only people who joined the leaderboard are in it. Top 20 plus the viewer. */
/** Someone's page, for people who could see them anyway: outside right now, in a group together, at an open meetup, saying "Coming!" or in the ranking. */
export function person(db: Db, me: Row, id: string, now = Date.now()): PersonPage | null {
  const v = me.id
  const u = id === v ? me : db.get(
    `SELECT ${FIELDS}, u.board FROM users u WHERE u.id = ? AND ${REACHABLE} AND (u.board = 1
       OR EXISTS (SELECT 1 FROM group_members a JOIN group_members b ON a.group_id = b.group_id WHERE a.user_id = ? AND b.user_id = u.id)
       OR EXISTS (SELECT 1 FROM alerts WHERE sender_id = u.id AND open AND starts_at > ? AND starts_at < ?)
       OR EXISTS (SELECT 1 FROM checkins c JOIN pings p ON p.checkin_id = c.id WHERE c.user_id = ? AND c.expires_at > ? AND p.from_id = u.id)
       OR EXISTS (SELECT 1 FROM checkins c JOIN clinks p ON p.checkin_id = c.id WHERE c.user_id = ? AND c.expires_at > ? AND p.from_id = u.id)
       OR EXISTS (SELECT 1 FROM met WHERE user_id = ? AND other_id = u.id)
       OR EXISTS (SELECT 1 FROM lost WHERE user_id = ? AND finder_id = u.id AND expires_at > ?)
       OR EXISTS (SELECT 1 FROM lost l JOIN checkins c ON c.area = l.area AND c.kind = 'here' WHERE l.user_id = u.id AND l.expires_at > ? AND c.user_id = ? AND c.expires_at > ?)
       OR ?)`,
    id, v, v, v, now - ALERT_SHOWN, now + 86400_000, v, now, v, now, v, v, now, now, v, now, visibleCheckin(db, v, id) ? 1 : 0)
  if (!u) return null
  const n = (sql: string, ...p: string[]) => (db.get(sql, id, ...p)!.n ?? 0) as number
  return {
    ...profile(u, flirts(me)),
    groups: id === v ? [] : db.all(
      `SELECT g.id, g.name, g.owner_id = ? AS mine FROM groups g JOIN group_members a ON a.group_id = g.id AND a.user_id = ?
       JOIN group_members b ON b.group_id = g.id AND b.user_id = ? ORDER BY g.name`, v, v, id).map(g => ({ id: g.id, name: g.name, mine: !!g.mine })),
    // The numbers of the ranking, only for those who take part in it.
    board: u.board ? {
      meets: n("SELECT sum(n) n FROM tally WHERE user_id = ? AND what IN ('meet:host', 'meet:join')"),
      smokes: n('SELECT sum(n) n FROM smokes WHERE user_id = ? AND day BETWEEN ? AND ?', EVENT_DAYS[0]!, EVENT_DAYS.at(-1)!),
    } : null,
  }
}

export function board(db: Db, me: Row): Board {
  const rank = (source: string, ...params: string[]) => db.all(
    `SELECT * FROM (SELECT ${FIELDS}, s.n, rank() OVER (ORDER BY s.n DESC) AS place FROM (${source}) s JOIN users u ON u.id = s.user_id
     WHERE u.board = 1 AND s.n > 0 AND ${REACHABLE}) WHERE place <= 20 OR id = ? ORDER BY place, handle LIMIT 50`,
    ...params, me.id, me.id, me.id,
  ).map((r): Ranked => ({ ...profile(r, flirts(me)), n: r.n, rank: r.place, me: r.id === me.id }))
  return {
    on: !!db.get('SELECT 1 FROM users WHERE id = ? AND board = 1', me.id),
    meets: rank("SELECT user_id, sum(n) n FROM tally WHERE what IN ('meet:host', 'meet:join') GROUP BY user_id"),
    smokes: rank('SELECT user_id, sum(n) n FROM smokes WHERE day BETWEEN ? AND ? GROUP BY user_id', EVENT_DAYS[0]!, EVENT_DAYS.at(-1)!),
  }
}

/** The Wrapped of everyone. Totals only add up what is shown, so that nothing left out can be worked out from them. */
export function everyone(db: Db, base: Area[]): Everyone {
  const n = (sql: string) => db.get(sql, EVENT_END)!.n as number
  const tallied = (where: string) => sum(db.get(`SELECT sum(n) n, count(DISTINCT user_id) people FROM tally WHERE ${where}`))
  const days = EVENT_DAYS.map(day => ({ day, n: sum(db.get('SELECT sum(n) n, count(*) people FROM smokes WHERE day = ?', day)) as number | null }))
  const known = new Set(places(db, base).filter(p => !p.hidden).map(p => p.slug))
  const spots = db.all(`SELECT substr(what, 4) area, sum(n) n FROM tally WHERE what LIKE 'at:%' GROUP BY what HAVING count(*) >= ${MIN_PEOPLE} ORDER BY n DESC, what`).map(r => ({ area: r.area as string, n: coarse(r.n) }))
  return {
    people: n('SELECT count(*) n FROM users WHERE suspended = 0 AND created_at < ?'), groups: db.get('SELECT count(*) n FROM groups')!.n,
    days, smoked: days.some(d => d.n !== null) ? days.reduce((all, d) => all + (d.n ?? 0), 0) : null,
    spots: spots.filter(p => known.has(p.area)).slice(0, 3), checkins: spots.length ? spots.reduce((all, p) => all + p.n, 0) : null,
    alerts: tallied("what = 'alert'"), coming: tallied("what = 'coming'"), meets: tallied("what = 'meet:host'"),
    // Both sides of a pair are stored.
    clinks: sum(db.get('SELECT count(*) / 2 n, count(DISTINCT user_id) people FROM met')),
  }
}

export function wrapped(db: Db, userId: string, base: Area[]): Wrapped {
  const rows = db.all('SELECT what, n FROM tally WHERE user_id = ? ORDER BY n DESC, what', userId)
  const spots = rows.filter(r => r.what.startsWith('at:')).map(r => ({ area: r.what.slice(3) as string, n: r.n as number }))
  const known = new Set(places(db, base).map(p => p.slug)) // a deleted spot has no name to show, its check-ins still count
  const met = collection(db, userId).met
  const count = (what: string) => (rows.find(r => r.what === what)?.n ?? 0) as number
  return {
    days: perDay(db, userId, EVENT_DAYS), spot: spots.find(s => known.has(s.area)) ?? null, checkins: spots.reduce((n, s) => n + s.n, 0),
    alerts: count('alert'), coming: count('coming'), meets: count('meet:host') + count('meet:join'), met: met.length,
    lighters: met.slice(0, 5).map(p => p.skins[0]!), everyone: everyone(db, base),
  }
}

/** Lighters of the people someone clinked with. Whoever blocked them or got suspended is left out. */
export function collection(db: Db, id: string): Collection {
  const met = db.all(`SELECT ${FIELDS} FROM met m JOIN users u ON u.id = m.other_id WHERE ${REACHABLE} AND m.user_id = ? ORDER BY m.rowid DESC`, id, id, id)
    .map(r => ({ ...profile(r, false), skins: db.all('SELECT lighter FROM skins WHERE user_id = ? AND other_id = ? ORDER BY rowid DESC', id, r.id).map(s => s.lighter as string) }))
    .map(p => p.skins.length ? p : { ...p, skins: [p.lighter] }) // met before designs were kept
  return { met,
    total: Math.max(met.length, db.get('SELECT count(*) n FROM users WHERE suspended = 0 AND id <> ?', id)!.n) }
}

/** Totals for the daily bulletin. Nothing in it comes from fewer than 5 people, see `sum`. */
export function figures(db: Db, base: Area[], now = Date.now()): Figures {
  const day = today(now), smoked = (d: string) => sum(db.get('SELECT sum(n) n, count(*) people FROM smokes WHERE day = ?', d))
  const known = new Map(places(db, base).filter(p => !p.hidden).map(p => [p.slug, p]))
  const top = db.all(`SELECT substr(what, 4) slug, sum(n) n FROM tally WHERE what LIKE 'at:%' GROUP BY what HAVING count(*) >= ${MIN_PEOPLE} ORDER BY n DESC, what`).find(r => known.has(r.slug))
  const area = top && known.get(top.slug)!
  return {
    day, smoked: smoked(day), before: smoked(today(now - 86400_000)), people: Math.max(1, db.get('SELECT count(*) n FROM users')!.n),
    joined: db.all('SELECT created_at FROM users WHERE created_at > ?', now - 86400_000).filter(r => today(r.created_at) === day).length,
    area: area ? named(area, coarse(top.n)) : null,
  }
}
const named = (p: ReturnType<typeof places>[number], n: number) => ({ de: p.own ? p.name_de : `Bereich ${p.code}`, en: p.own ? p.name_en : `Area ${p.code}`, n })
/** The event in numbers, the same as in the Wrapped of everyone. */
export function finalFigures(db: Db, base: Area[]): Final {
  const { people, smoked, checkins, meets, clinks, spots: [top] } = everyone(db, base)
  return { event: EVENT_ID, people, smoked, checkins, meets, clinks, spot: top ? named(places(db, base).find(p => p.slug === top.area)!, top.n) : null }
}
/** Bulletins are posts to everyone that hold figures instead of text, so that everyone reads them in their language. */
const isBulletin = (n: Row) => n.id.startsWith('rri-')
export const lastBulletin = (db: Db, lang: string) => {
  const n = db.get("SELECT body FROM notices WHERE id LIKE 'rri-%' AND user_id IS NULL ORDER BY created_at DESC LIMIT 1")
  return n ? bulletin(JSON.parse(n.body), lang) : null
}

const NEWS = `FROM notices n LEFT JOIN users u ON u.id = n.from_id
   WHERE (n.user_id = ? OR n.user_id IS NULL) AND (n.expires_at IS NULL OR n.expires_at > ?)
   AND (n.from_id IS NULL OR (${REACHABLE}))`
/** Small updates like 2.0.1 are only in the list of patch notes: no splash screen, nothing on the bell. */
const LOUD = "n.version NOT GLOB '*.*.*'"
const seenUntil = (me: Row) => Math.max(me.news_seen, me.created_at)
export const unread = (db: Db, me: Row, now: number) =>
  db.get(`SELECT count(*) n ${NEWS} AND ${LOUD} AND n.created_at > ?`, me.id, now, me.id, me.id, seenUntil(me))!.n as number
export const news = (db: Db, me: Row, now = Date.now()): Notice[] => db.all(
  `SELECT n.* ${NEWS} ORDER BY n.created_at DESC LIMIT 100`, me.id, now, me.id, me.id,
).map(n => ({ id: n.id, team: !n.user_id, ...(isBulletin(n) ? bulletin(JSON.parse(n.body), me.lang) : { title: n.title, body: n.body }), url: n.url, createdAt: n.created_at,
  unread: n.created_at > seenUntil(me), version: n.version }))
export const splash = (db: Db, me: Row): Splash => {
  const n = db.get(`SELECT id, version, title, body FROM notices n WHERE version <> '' AND ${LOUD} AND created_at > ? ORDER BY created_at DESC LIMIT 1`, Math.max(me.splash_seen, me.created_at))
  return n ? { id: n.id, version: n.version, title: n.title, body: n.body } : me.splash_seen ? null : 'welcome'
}

export function state(db: Db, me: Row, shared: ReturnType<typeof common>): State {
  const now = Date.now(), v = me.id as string, f = flirts(me)
  const mine = new Set(JSON.parse(me.tags) as string[])
  const own = db.get('SELECT * FROM checkins WHERE user_id = ? AND expires_at > ?', v, now)
  const score = (p: Person) => (p.area === own?.area ? 100 : 0) + p.tags.filter(t => mine.has(t)).length
  // shortcut: at most 300 people per viewer, add paging if one venue ever has more checked in.
  const people: Person[] = db.all(
    `SELECT ${FIELDS}, c.area, c.kind, c.expires_at,
       EXISTS (SELECT 1 FROM pings WHERE checkin_id = c.id AND from_id = ?) AS pinged
     ${VISIBLE} ORDER BY c.area = ? DESC, c.expires_at DESC LIMIT 300`,
    v, v, v, now, v, v, own?.area ?? '',
  ).map(r => ({ ...profile(r, f), area: r.area, kind: r.kind, expiresAt: r.expires_at, pinged: !!r.pinged }))
  people.sort((a, b) => score(b) - score(a) || a.handle.localeCompare(b.handle))

  const toAlert = (r: Row, member: boolean): Alert => {
    const answers = !member || r.id !== v && !r.planned ? [] : db.all(
      `SELECT u.handle, u.lighter, x.answer FROM alert_answers x JOIN users u ON u.id = x.user_id
       WHERE ${REACHABLE} AND x.alert_id = ? ORDER BY x.rowid`, v, v, r.alert_id,
    ).map(a => ({ handle: a.handle, lighter: a.lighter, answer: a.answer }))
    return {
      id: r.alert_id, groupId: member ? r.group_id : '', groupName: member ? r.group_name : '', area: r.area, startsAt: r.starts_at,
      planned: !!r.planned, open: !!r.open, mine: r.id === v, sender: profile(r, f), myAnswer: r.answer,
      coming: member ? answers.filter(a => a.answer === 'coming').length : r.coming, answers,
    }
  }
  const alerts = db.all(
    `SELECT ${FIELDS}, a.id AS alert_id, a.group_id, g.name AS group_name, a.area, a.starts_at, a.planned, a.open, x.answer
     FROM alerts a JOIN groups g ON g.id = a.group_id JOIN users u ON u.id = a.sender_id
     JOIN group_members m ON m.group_id = a.group_id AND m.user_id = ?
     LEFT JOIN alert_answers x ON x.alert_id = a.id AND x.user_id = m.user_id
     WHERE ${REACHABLE} AND a.starts_at > ? AND (a.planned OR m.joined_at <= a.created_at)
     AND (a.planned OR u.id = m.user_id OR (m.muted = 0 AND ? <= ?)) ORDER BY a.planned, CASE WHEN a.planned THEN a.starts_at ELSE -a.created_at END`,
    v, v, v, now - ALERT_SHOWN, me.quiet_until, now,
  ).map(r => toAlert(r, true))

  // Open meetups of other people in the next day. The phone sorts them by distance, so the server never learns where anyone is.
  const nearby = db.all(
    `SELECT ${FIELDS}, a.id AS alert_id, a.group_id, a.area, a.starts_at, a.planned, a.open, x.answer,
       (SELECT count(*) FROM alert_answers y WHERE y.alert_id = a.id AND y.answer = 'coming') AS coming
     FROM alerts a JOIN users u ON u.id = a.sender_id LEFT JOIN alert_answers x ON x.alert_id = a.id AND x.user_id = ?
     WHERE ${REACHABLE} AND a.open AND a.starts_at > ? AND a.starts_at < ?
     AND NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = a.group_id AND m.user_id = ?) ORDER BY a.starts_at LIMIT 30`,
    v, v, v, now - ALERT_SHOWN, now + 86400_000, v,
  ).map(r => toAlert(r, false))

  return {
    splash: splash(db, me), unread: unread(db, me, now),
    me: toMe(me),
    checkin: own ? { id: own.id, area: own.area, kind: own.kind, visibility: own.visibility, expiresAt: own.expires_at } : null,
    ...shared, people, alerts, nearby,
    pings: own ? db.all(
      `SELECT ${FIELDS} FROM pings p JOIN users u ON u.id = p.from_id WHERE ${REACHABLE} AND p.checkin_id = ? ORDER BY p.rowid`,
      v, v, own.id).map(r => profile(r, f)) : [],
    lost: db.all(
      `SELECT l.id AS lost_id, l.area, l.user_id, l.finder_id FROM lost l JOIN users u ON u.id = l.user_id
       WHERE l.expires_at > ? AND (l.user_id = ? OR (l.finder_id IS NULL AND l.area = ? AND ${REACHABLE})) ORDER BY l.user_id = ? DESC, l.expires_at`,
      now, v, own?.kind === 'here' ? own.area : '', v, v, v,
    ).map((l): Lost => {
      const mine = l.user_id === v, who = mine ? l.finder_id : l.user_id, u = who && db.get(`SELECT ${FIELDS} FROM users u WHERE ${REACHABLE} AND u.id = ?`, v, v, who)
      return { id: l.lost_id, area: l.area, mine, who: u ? profile(u, f) : null }
    }),
    clinks: own ? db.all(
      `SELECT ${FIELDS}, p.created_at AS at FROM clinks p JOIN users u ON u.id = p.from_id WHERE ${REACHABLE} AND p.checkin_id = ? AND p.created_at > ? ORDER BY p.created_at`,
      v, v, own.id, now - CLINK_SHOWN).map(r => ({ ...profile(r, f), at: r.at })) : [],
    groups: db.all(
      `SELECT g.id, g.name, m.muted, g.owner_id FROM groups g JOIN group_members m ON m.group_id = g.id
       WHERE m.user_id = ? ORDER BY m.joined_at`, v,
    ).map(r => ({ id: r.id, name: r.name, muted: !!r.muted, owner: r.owner_id === v })),
  }
}

export const toMe = (u: Row): Me => ({
  ...profile(u, true), lang: u.lang, quietUntil: u.quiet_until, lastVisibility: u.last_visibility,
  hasPassword: u.password_hash !== null, hasTotp: u.totp_secret !== null,
})

/** All totals, as the moderators see them. Counts only: no names, and the cigarettes follow the same rule of 5 as everywhere. */
export function adminStats(db: Db, online: number, peak: number, now = Date.now()): AdminStats {
  const n = (sql: string, ...p: number[]) => (db.get(sql, ...p)!.n ?? 0) as number
  const noon = Date.parse(today(now) + 'T12:00:00Z'), joined = db.all('SELECT created_at FROM users WHERE created_at > ?', now - 8 * 86400_000).map(r => today(r.created_at))
  const days = Array.from({ length: 7 }, (_, i) => new Date(noon - (6 - i) * 86400_000).toISOString().slice(0, 10)).map(day => ({ day, n: joined.filter(d => d === day).length }))
  const u = db.get('SELECT count(*) n, sum(suspended) suspended, sum(lang = \'en\') en, sum(password_hash IS NOT NULL) password, sum(wrapped) wrapped, sum(board) board FROM users')!
  const c = db.get("SELECT sum(kind = 'here') here, sum(kind = 'soon') soon FROM checkins WHERE expires_at > ?", now)!
  const a = db.get('SELECT sum(NOT planned AND created_at > ?) alerts, sum(planned AND starts_at > ?) plans, sum(planned AND open AND starts_at > ?) open FROM alerts', now - ALERT_SHOWN, now, now)!
  const s = db.get("SELECT sum(status = 'live' AND slug LIKE 'spot-%') live, sum(status = 'pending') pending FROM spots")!
  const smoked = db.get('SELECT sum(n) n, count(DISTINCT user_id) people FROM smokes')!
  return {
    days,
    people: {
      all: u.n, today: days.at(-1)!.n, signedIn: n('SELECT count(DISTINCT user_id) n FROM sessions WHERE expires_at > ?', now), online, peak,
      passkey: n('SELECT count(DISTINCT user_id) n FROM passkeys'), password: u.password ?? 0, en: u.en ?? 0, suspended: u.suspended ?? 0,
    },
    now: { here: c.here ?? 0, soon: c.soon ?? 0, alerts: a.alerts ?? 0, plans: a.plans ?? 0, open: a.open ?? 0 },
    totals: {
      groups: n('SELECT count(*) n FROM groups'), inGroups: n('SELECT count(DISTINCT user_id) n FROM group_members'), devices: n('SELECT count(*) n FROM push_subscriptions'),
      counting: smoked.people, smoked: sum(smoked), wrapped: u.wrapped ?? 0, board: u.board ?? 0, spots: s.live ?? 0, pending: s.pending ?? 0, reports: n('SELECT count(*) n FROM reports'),
    },
  }
}
/** The totals as everyone else sees them: nothing about moderation, and no number small enough to point at a person. */
export function publicStats(s: AdminStats): AdminStats {
  const { suspended, ...people } = s.people, { pending, reports, ...totals } = s.totals
  const blur = <T extends object>(group: T) => Object.fromEntries(Object.entries(group).map(([k, n]) => [k, n === 1 || n === 2 ? '1-2' : n])) as T
  // A day's bars need a number, so a single sign-up shows as 2.
  return { days: s.days.map(d => ({ ...d, n: d.n === 1 ? 2 : d.n })), people: blur(people), now: blur(s.now), totals: blur(totals) }
}
