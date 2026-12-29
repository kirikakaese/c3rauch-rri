import { randomUUID } from 'node:crypto'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { widened } from '../shared/lighter.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pronouns TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', dect TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]', lang TEXT NOT NULL DEFAULT 'de',
  password_hash BLOB, totp_secret BLOB, totp_last_step INTEGER NOT NULL DEFAULT 0,
  suspended INTEGER NOT NULL DEFAULT 0, quiet_until INTEGER NOT NULL DEFAULT 0,
  last_visibility TEXT NOT NULL DEFAULT 'all',
  adult_confirmed INTEGER NOT NULL CHECK (adult_confirmed = 1), created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  public_key BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL, created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys(user_id);
CREATE TABLE IF NOT EXISTS recovery_codes (
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, hash TEXT NOT NULL, PRIMARY KEY (user_id, hash)
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  label TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, fresh_until INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS checkins (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  area TEXT NOT NULL, kind TEXT NOT NULL, visibility TEXT NOT NULL, expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS pings (
  checkin_id TEXT NOT NULL REFERENCES checkins ON DELETE CASCADE,
  from_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (checkin_id, from_id)
) STRICT;
CREATE INDEX IF NOT EXISTS pings_from ON pings(from_id);
CREATE TABLE IF NOT EXISTS clinks (
  checkin_id TEXT NOT NULL REFERENCES checkins ON DELETE CASCADE,
  from_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (checkin_id, from_id)
) STRICT;
CREATE INDEX IF NOT EXISTS clinks_from ON clinks(from_id);
-- The lighter collection: both clinked at the same moment, one row for each side. No time, on purpose.
CREATE TABLE IF NOT EXISTS met (
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  other_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (user_id, other_id)
) STRICT;
CREATE INDEX IF NOT EXISTS met_other ON met(other_id);
CREATE TABLE IF NOT EXISTS skins (
  user_id TEXT NOT NULL, other_id TEXT NOT NULL, lighter TEXT NOT NULL,
  PRIMARY KEY (user_id, other_id, lighter), FOREIGN KEY (user_id, other_id) REFERENCES met ON DELETE CASCADE
) STRICT;
CREATE TABLE IF NOT EXISTS lost (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  area TEXT NOT NULL, finder_id TEXT REFERENCES users ON DELETE SET NULL, expires_at INTEGER NOT NULL
) STRICT;
-- Badges of earlier events, as they were. The current one is not in here.
CREATE TABLE IF NOT EXISTS badges (
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, event TEXT NOT NULL, lighter TEXT NOT NULL,
  smoked INTEGER NOT NULL, meets INTEGER NOT NULL, met INTEGER NOT NULL, PRIMARY KEY (user_id, event)
) STRICT;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users
) STRICT;
CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL REFERENCES groups ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  muted INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL, PRIMARY KEY (group_id, user_id)
) STRICT;
CREATE INDEX IF NOT EXISTS members_user ON group_members(user_id, group_id);
CREATE TABLE IF NOT EXISTS invites (
  group_id TEXT PRIMARY KEY REFERENCES groups ON DELETE CASCADE, token TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  area TEXT NOT NULL, starts_at INTEGER NOT NULL, created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS alerts_group ON alerts(group_id, created_at);
CREATE TABLE IF NOT EXISTS alert_answers (
  alert_id TEXT NOT NULL REFERENCES alerts ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, answer TEXT NOT NULL, PRIMARY KEY (alert_id, user_id)
) STRICT;
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS blocks (
  blocker TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  blocked TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (blocker, blocked)
) STRICT;
CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks(blocked);
CREATE TABLE IF NOT EXISTS smokes (
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, day)
) STRICT;
CREATE TABLE IF NOT EXISTS tally (
  user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, what TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, what)
) STRICT;
-- The news feed. No user_id: a post for everyone. from_id: whose action caused it, so that blocks apply.
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users ON DELETE CASCADE, from_id TEXT REFERENCES users ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER
) STRICT;
-- Which entries of changelog.json were posted, so that a deleted post does not come back.
CREATE TABLE IF NOT EXISTS changelog (version TEXT PRIMARY KEY) STRICT;
CREATE INDEX IF NOT EXISTS notices_user ON notices(user_id, created_at);
-- Changes to the areas from areas.json (same slug), approved spots (spot-1, ...) and suggestions waiting for a moderator (random slug).
-- Status 'deleted' is an emptied row: it keeps an official area away and a number from being used again.
CREATE TABLE IF NOT EXISTS spots (
  slug TEXT PRIMARY KEY, status TEXT NOT NULL, name_de TEXT NOT NULL, name_en TEXT NOT NULL, where_de TEXT NOT NULL, where_en TEXT NOT NULL,
  x REAL NOT NULL, y REAL NOT NULL, note TEXT NOT NULL DEFAULT '', user_id TEXT REFERENCES users ON DELETE CASCADE, created_at INTEGER NOT NULL
) STRICT;
-- Names of deleted accounts, as a hash and nothing else, until they may be taken again.
CREATE TABLE IF NOT EXISTS gone (handle_hash TEXT PRIMARY KEY, until INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users ON DELETE SET NULL, handle TEXT NOT NULL,
  reporter_id TEXT REFERENCES users ON DELETE CASCADE, reason TEXT NOT NULL, created_at INTEGER NOT NULL
) STRICT;
-- What the moderation did, for the admins to read. Names and not ids, so an entry outlives the accounts. Kept 30 days, like reports.
CREATE TABLE IF NOT EXISTS modlog (
  id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created_at INTEGER NOT NULL
) STRICT;
`

export type Row = Record<string, any>

export function openDb(path: string) {
  const raw = new DatabaseSync(path)
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000')
  raw.exec(SCHEMA)
  const add = (table: string, column: string, type: string) => {
    if (!raw.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
  }
  add('users', 'lighter', "TEXT NOT NULL DEFAULT ''")
  add('users', 'wrapped', 'INTEGER NOT NULL DEFAULT 0')
  add('users', 'news_seen', 'INTEGER NOT NULL DEFAULT 0')
  // 'admin' follows KIPPR_ADMINS at every start, 'mod' is given by an admin in the app.
  add('users', 'role', "TEXT NOT NULL DEFAULT ''")
  add('users', 'splash_seen', 'INTEGER NOT NULL DEFAULT 0')
  // Only on posts about an update. Those are shown large once.
  add('notices', 'version', "TEXT NOT NULL DEFAULT ''")
  add('users', 'board', 'INTEGER NOT NULL DEFAULT 0')
  // 0 = alert, 1 = meetup still to be announced shortly before, 2 = announced, 3 = started and counted.
  add('alerts', 'planned', 'INTEGER NOT NULL DEFAULT 0')
  // Everyone may see and join the meetup, not only the group.
  add('alerts', 'open', 'INTEGER NOT NULL DEFAULT 0')
  // The short label on the map. Empty: the number from the slug, which never changes, so printed QR codes stay valid.
  add('spots', 'code', "TEXT NOT NULL DEFAULT ''")
  // Drawings became one column wider. Saved ones get the new column once; after that none has the old length.
  for (const u of raw.prepare("SELECT id, lighter FROM users WHERE length(lighter) > 120").all() as Row[])
    if (widened(u.lighter) !== u.lighter) raw.prepare('UPDATE users SET lighter = ? WHERE id = ?').run(widened(u.lighter), u.id)
  const cache = new Map<string, ReturnType<typeof raw.prepare>>()
  const stmt = (sql: string) => {
    let s = cache.get(sql)
    if (!s) cache.set(sql, (s = raw.prepare(sql)))
    return s
  }
  return {
    get: (sql: string, ...p: SQLInputValue[]) => stmt(sql).get(...p) as Row | undefined,
    all: (sql: string, ...p: SQLInputValue[]) => stmt(sql).all(...p) as Row[],
    /** Returns the number of changed rows. */
    run: (sql: string, ...p: SQLInputValue[]) => Number(stmt(sql).run(...p).changes),
    tx<T>(fn: () => T): T {
      raw.exec('BEGIN IMMEDIATE')
      try {
        const r = fn()
        raw.exec('COMMIT')
        return r
      } catch (e) {
        raw.exec('ROLLBACK')
        throw e
      }
    },
    close: () => raw.close(),
  }
}
export type Db = ReturnType<typeof openDb>

/** Posts what is new in changelog.json (oldest first) to everyone's news, once per version. One that was posted by hand is skipped. */
export function postChangelog(db: Db, entries: { version: string; title: string; body: string[] }[], now = Date.now()) {
  entries.forEach((e, i) => db.tx(() => {
    if (db.run('INSERT OR IGNORE INTO changelog VALUES (?)', e.version) && !db.get('SELECT 1 FROM notices WHERE version = ?', e.version))
      db.run("INSERT INTO notices VALUES (?,NULL,NULL,?,?,'',?,NULL,?)", randomUUID(), e.title, e.body.join('\n'), now + i, e.version)
  }))
}

/** At every start. Once the app runs for another event, whoever was at the last one keeps that badge.
 *  shortcut: having an account counts as having been there, and the numbers run on across events. Settle both when the second event is added. */
export function keepBadges(db: Db, event: string, end: number) {
  const [last, lastEnd] = (db.get("SELECT value FROM settings WHERE key = 'event'")?.value ?? '').split(' ')
  db.tx(() => {
    if (last && last !== event)
      db.run(`INSERT OR IGNORE INTO badges SELECT id, ?, lighter, (SELECT coalesce(sum(n), 0) FROM smokes WHERE user_id = u.id),
        (SELECT coalesce(sum(n), 0) FROM tally WHERE user_id = u.id AND what IN ('meet:host', 'meet:join')), (SELECT count(*) FROM met WHERE user_id = u.id)
        FROM users u WHERE created_at < ?`, last, Number(lastEnd))
    db.run("INSERT OR REPLACE INTO settings VALUES ('event', ?)", `${event} ${end}`)
  })
}

export const isClosed = (db: Db) => !!db.get("SELECT 1 FROM settings WHERE key = 'closed'")
export const ALERT_KEEP = 2 * 3600_000
export function cleanup(db: Db, now = Date.now()) {
  db.run('DELETE FROM checkins WHERE expires_at <= ?', now)
  db.run('DELETE FROM lost WHERE expires_at <= ?', now)
  db.run('DELETE FROM sessions WHERE expires_at <= ?', now)
  db.run('DELETE FROM invites WHERE expires_at <= ?', now)
  db.run('DELETE FROM notices WHERE expires_at <= ?', now)
  db.run('DELETE FROM alerts WHERE CASE WHEN planned THEN starts_at ELSE created_at END <= ?', now - ALERT_KEEP)
  db.run('DELETE FROM reports WHERE created_at <= ?', now - 30 * 86400_000)
  db.run('DELETE FROM modlog WHERE created_at <= ?', now - 30 * 86400_000)
  db.run('DELETE FROM gone WHERE until <= ?', now)
}
