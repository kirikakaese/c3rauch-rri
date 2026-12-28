import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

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
CREATE INDEX IF NOT EXISTS notices_user ON notices(user_id, created_at);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users ON DELETE SET NULL, handle TEXT NOT NULL,
  reporter_id TEXT REFERENCES users ON DELETE CASCADE, reason TEXT NOT NULL, created_at INTEGER NOT NULL
) STRICT;
`

export type Row = Record<string, any>

export function openDb(path: string) {
  const raw = new DatabaseSync(path)
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000')
  raw.exec(SCHEMA)
  if (!raw.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'lighter'))
    raw.exec("ALTER TABLE users ADD COLUMN lighter TEXT NOT NULL DEFAULT ''")
  if (!raw.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'wrapped'))
    raw.exec('ALTER TABLE users ADD COLUMN wrapped INTEGER NOT NULL DEFAULT 0')
  if (!raw.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'news_seen'))
    raw.exec('ALTER TABLE users ADD COLUMN news_seen INTEGER NOT NULL DEFAULT 0')
  // planned: 0 = alert, 1 = meetup still to be announced shortly before, 2 = already announced.
  if (!raw.prepare('PRAGMA table_info(alerts)').all().some(c => c.name === 'planned'))
    raw.exec('ALTER TABLE alerts ADD COLUMN planned INTEGER NOT NULL DEFAULT 0')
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

export const ALERT_KEEP = 2 * 3600_000
export function cleanup(db: Db, now = Date.now()) {
  db.run('DELETE FROM checkins WHERE expires_at <= ?', now)
  db.run('DELETE FROM sessions WHERE expires_at <= ?', now)
  db.run('DELETE FROM invites WHERE expires_at <= ?', now)
  db.run('DELETE FROM notices WHERE expires_at <= ?', now)
  db.run('DELETE FROM alerts WHERE CASE WHEN planned THEN starts_at ELSE created_at END <= ?', now - ALERT_KEEP)
  db.run('DELETE FROM reports WHERE created_at <= ?', now - 30 * 86400_000)
}
