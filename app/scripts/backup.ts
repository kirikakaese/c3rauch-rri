// Nightly copy without check-ins, alerts or sessions, because the app promises no history. Keeps 7 days.
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const data = process.env.KIPPR_DATA ?? join(import.meta.dirname, '../data')
const dir = join(data, 'backups')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const name = `kippr-${new Date().toISOString().slice(0, 10)}.db`
const file = join(dir, name), partial = file + '.partial'
rmSync(partial, { force: true })
const db = new DatabaseSync(join(data, 'kippr.db'))
db.exec('PRAGMA busy_timeout=5000')
db.prepare('VACUUM INTO ?').run(partial)
db.close()
const copy = new DatabaseSync(partial)
copy.exec('PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON; DELETE FROM checkins; DELETE FROM alerts; DELETE FROM lost; DELETE FROM notices WHERE user_id IS NOT NULL; DELETE FROM sessions; DELETE FROM invites; VACUUM')
copy.close()
rmSync(file, { force: true })
renameSync(partial, file)
for (const old of readdirSync(dir).filter(f => /^kippr-[\d-]+\.db$/.test(f)).sort().slice(0, -7)) rmSync(join(dir, old))
console.log('backup written', name)
