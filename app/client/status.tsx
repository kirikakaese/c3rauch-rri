// How the app is doing and its totals, for everyone, signed in or not.
import { useEffect, useState } from 'preact/hooks'
import type { AdminStats, Status, Total } from '../shared/model.ts'
import { api, useUi } from './app.ts'
import { date, type Key, t, time } from './i18n.ts'
import { Icon } from './icons.tsx'
import { Bars } from './pages.tsx'
import { Hero, Link } from './ui.tsx'

const EVERY = 15_000
const when = (ms: number) => `${date(ms)}, ${time(ms)}`
const Top = ({ to, title }: { to: string; title: string }) => <header class="top"><Link class="round" to={to} label={t('back')}><Icon name="back" size={22} /></Link><h1>{title}</h1></header>

/** The lighter burns while the server answers. Works signed out, and from the offline copy when the server is gone. */
export function StatusPage() {
  const [s, setS] = useState<{ ms: number; d: Status | null } | null>(null)
  useEffect(() => {
    const check = async () => {
      const began = performance.now()
      const d = await api<Status>('GET', '/status').catch(() => null)
      setS({ ms: Math.round(performance.now() - began), d })
    }
    void check()
    const i = setInterval(check, EVERY)
    return () => clearInterval(i)
  }, [])
  if (!s) return <><Top to="/" title={t('status')} /><p>{t('loading')}</p></>
  const d = s.d, late = !!d?.backupAt && Date.now() - d.backupAt > 26 * 3600_000 // nightly, so a day and a bit
  return <><Top to="/" title={t('status')} />
    <Hero of={{ handle: 'kippe' }} fuel={d ? 1 : .04} lit={!!d} />
    <section role="status"><h2 class={d ? '' : 'bad'}>{t(d ? 'st_up' : 'st_down')}</h2><p>{t(d ? 'st_up_text' : 'st_down_text')}</p></section>
    {d && <dl class="sums">
      <div><dt>{t('st_server')}</dt><dd>{s.ms} ms</dd></div>
      <div><dt>{t('st_online')}</dt><dd>{d.online}</dd></div>
      <div><dt>{t('st_since')}</dt><dd>{when(d.since)}</dd></div>
      {d.version && <div><dt>{t('st_version')}</dt><dd>v{d.version}</dd></div>}
      <div><dt>{t('st_backup')}</dt><dd class={late ? 'bad' : ''}>{d.backupAt ? when(d.backupAt) : t('st_backup_none')}</dd></div>
    </dl>}
    <section><p class="hint">{t('st_hint')}</p></section>
  </>
}

export function NumbersPage() {
  const { run } = useUi(), [s, setS] = useState<AdminStats | null>(null)
  useEffect(() => {
    const load = async () => setS(await api('GET', '/numbers'))
    void run(load)
    const i = setInterval(() => void load().catch(() => {}), EVERY) // the first failure already said why
    return () => clearInterval(i)
  }, [])
  if (!s) return <><Top to="/" title={t('as_title')} /><p>{t('loading')}</p></>
  // What only moderators get is simply missing for everyone else.
  const sums = <T extends object>(group: T, keys: (keyof T & string)[]) => <dl class="sums">{keys.filter(k => k in group).map(k =>
    <div key={k}><dt>{t(('as_' + k) as Key)}</dt><dd>{(group[k] as Total | null) ?? t('too_few')}</dd></div>)}</dl>
  const tiles: [Key, Total, boolean?][] = [['as_all', s.people.all], ['as_online', s.people.online, !!s.people.online], ['as_signedIn', s.people.signedIn], ['as_here', s.now.here, !!s.now.here]]
  return <><Top to="/" title={t('as_title')} />
    <ul class="tiles">{tiles.map(([k, n, on]) => <li key={k}><div class="row"><i class={on ? 'num on' : 'num'}>{n}</i><span><b>{t(k)}</b></span></div></li>)}</ul>
    <section><h2>{t('as_new')}</h2><Bars days={s.days} mark={s.days.at(-1)!.day} /></section>
    <section><h2>{t('as_people')}</h2>{sums(s.people, ['today', 'peak', 'passkey', 'password', 'en', 'suspended'])}<p class="hint">{t('as_hint')}</p></section>
    <section><h2>{t('as_now')}</h2>{sums(s.now, ['soon', 'alerts', 'plans', 'open'])}</section>
    <section><h2>{t('as_totals')}</h2>{sums(s.totals, ['groups', 'inGroups', 'devices', 'counting', 'smoked', 'wrapped', 'board', 'spots', 'pending', 'reports'])}</section>
  </>
}
