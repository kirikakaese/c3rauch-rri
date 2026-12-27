import { useEffect, useState } from 'preact/hooks'
import type { Alert, Answer, Person, Profile } from '../shared/model.ts'
import { ALL_TAGS, ANSWERS, MAX_TAGS, TAGS } from '../shared/model.ts'
import { api, areaBySlug, areas, go, minutesLeft, useLive, useNow, useUi } from './app.ts'
import { areaName, areaWhere, date, type Key, lang, setLang, t, time } from './i18n.ts'
import * as push from './push.ts'
import { AreaSelect, Avatar, CheckinForm, Choice, Cigarette, Dialog, Field, Link, ProfileDialog, Qr, Tags, useStored } from './ui.tsx'

const useState$ = () => useLive().state!

function MyStatus() {
  const { checkin: c } = useState$(), { run } = useUi(), now = useNow()
  const [open, setOpen] = useState<'here' | 'soon' | null>(null)
  if (!c || c.expiresAt <= now) return <>
    <div class="two"><button class="primary" onClick={() => setOpen('here')}>{t('checkin')}</button><button onClick={() => setOpen('soon')}>{t('going_soon')}</button></div>
    {open && <Dialog title={t(open === 'here' ? 'checkin' : 'going_soon')} onClose={() => setOpen(null)}><CheckinForm kind={open} onDone={() => setOpen(null)} /></Dialog>}
  </>
  const n = minutesLeft(c.expiresAt, now), here = c.kind === 'here'
  return <section class="warning">
    <h2>{t(here ? 'checked_in' : 'soon_status')}</h2>
    <p>{areaName(areaBySlug(c.area))}, {t('minutes_left', { n })}</p>
    <Cigarette left={(c.expiresAt - now) / ((here ? 40 : 10) * 60_000)} />
    <p class="small">{t('seen_by')}: {t(`vis_${c.visibility}` as Key)}</p>
    <div class="two">
      {here ? <button class="primary" onClick={() => run(() => api('POST', '/checkin/extend', {}))}>{t('extend')}</button>
        : <button class="primary" onClick={() => run(() => api('POST', '/checkin', { area: c.area, kind: 'here', minutes: 20, visibility: c.visibility }))}>{t('arrived')}</button>}
      <button onClick={() => run(() => api('DELETE', '/checkin'))}>{t(here ? 'leave' : 'cancel_soon')}</button>
    </div>
  </section>
}

function AlertCard({ a }: { a: Alert }) {
  const { run } = useUi(), now = useNow(), [who, setWho] = useState(false)
  const when = a.startsAt > now ? t('starts_in', { n: minutesLeft(a.startsAt, now) }) : t('starts_now')
  return <article class="warning">
    <h3>{a.mine ? t('alert_mine') : t('alert_says', { who: a.sender.handle })}</h3>
    <p>{a.groupName}: {areaName(areaBySlug(a.area))}, {when}</p>
    {a.mine ? (a.answers.length ? <ul class="answers">{a.answers.map(x => <li><b>{x.handle}</b> {t(`a_${x.answer}` as Key)}</li>)}</ul> : <p class="small">{t('alert_waiting')}</p>)
      : <><div class="three">{ANSWERS.map(x => <button class={a.myAnswer === x ? 'primary' : ''} aria-pressed={a.myAnswer === x}
        onClick={() => run(() => api('PUT', `/alerts/${a.id}/answer`, { answer: x satisfies Answer }))}>{t(`a_${x}` as Key)}</button>)}</div>
        <button class="plain" onClick={() => setWho(true)}>{t('profile')}</button></>}
    {who && <ProfileDialog p={a.sender} onClose={() => setWho(false)} />}
  </article>
}

export function Now() {
  const s = useState$(), now = useNow(), { run } = useUi()
  const [area, setArea] = useState(''), [tag, setTag] = useState(''), [openId, setOpen] = useState(''), [pinger, setPinger] = useState<Profile | null>(null)
  const everyone = s.people.filter(p => p.expiresAt > now)
  const people = everyone.filter(p => (!area || p.area === area) && (!tag || p.tags.includes(tag)))
  const open = everyone.find(p => p.id === openId)
  const status = (p: Person) => p.kind === 'soon' ? t('soon') : t('minutes_left', { n: minutesLeft(p.expiresAt, now) })
  const usedTags = ALL_TAGS.filter(x => x === tag || everyone.some(p => p.tags.includes(x)))
  return <>
    <h1>{t('home_title')}</h1>
    <MyStatus />
    <div aria-live="polite">
      {s.pings.map(p => <button class="ping" onClick={() => setPinger(p)}><Avatar handle={p.handle} />{t('comes', { who: p.handle })}</button>)}
      {s.alerts.filter(a => !a.mine && a.myAnswer !== 'no').map(a => <AlertCard key={a.id} a={a} />)}
    </div>
    {everyone.length > 0 && <div class="two filters">
      <Field label={t('filter_area')}><select value={area} onChange={e => setArea(e.currentTarget.value)}><option value="">{t('all_areas')}</option>{areas.map(a => <option value={a.slug}>{areaName(a)}</option>)}</select></Field>
      <Field label={t('filter_tag')}><select value={tag} onChange={e => setTag(e.currentTarget.value)}><option value="">{t('all_tags')}</option>{usedTags.map(x => <option value={x}>{t(x as Key)}</option>)}</select></Field>
    </div>}
    {people.length ? <ul class="grid">{people.map(p => <li key={p.id}><button class="card" onClick={() => setOpen(p.id)}>
      <Avatar handle={p.handle} /><b>{p.handle}</b><span>{areaName(areaBySlug(p.area))}</span><span class={p.kind}>{status(p)}</span>
      {p.tags.length > 0 && <span class="muted">{p.tags.slice(0, 2).map(x => t(x as Key)).join(', ')}</span>}
    </button></li>)}</ul> : <p class="empty">{t(everyone.length ? 'filter_empty' : 'home_empty')}</p>}
    {open && <ProfileDialog p={open} onClose={() => setOpen('')} action={<>
      <p>{areaName(areaBySlug(open.area))}, {status(open)}</p>
      <button class="primary" disabled={open.pinged} onClick={() => run(() => api('POST', '/ping', { userId: open.id }))}>{t(open.pinged ? 'coming_sent' : 'coming')}</button>
    </>} />}
    {pinger && <ProfileDialog p={pinger} onClose={() => setPinger(null)} />}
  </>
}

export function Areas() {
  const { counts } = useState$(), [map, setMap] = useState(false), [open, setOpen] = useState('')
  return <>
    <h1>{t('areas_title')}</h1>
    <p class="muted">{t('areas_note')}</p>
    <div class="maps">{map ? <iframe class="map" src="https://40c3.c3nav.de/embed/l/smoking/" title={t('areas_title')} referrerpolicy="no-referrer" />
      : <><button onClick={() => setMap(true)}>{t('map_load')}</button><p class="hint">{t('map_note')}</p></>}</div>
    <ul class="list">{areas.map(a => <li>
      <div><h2>{areaName(a)}</h2><p>{areaWhere(a)}, {t('level', { n: a.level })}</p><a href={a.c3nav_url} target="_blank" rel="noreferrer">{t('route')}</a></div>
      <div class="end"><b>{counts[a.slug] ? t('people_here', { n: counts[a.slug]! }) : t('nobody_here')}</b><button onClick={() => setOpen(a.slug)}>{t('checkin')}</button></div>
    </li>)}</ul>
    {open && <Dialog title={areaName(areaBySlug(open))} onClose={() => setOpen('')}><CheckinForm area={open} kind="here" onDone={() => { setOpen(''); go('/') }} /></Dialog>}
  </>
}

export function AreaLanding({ slug }: { slug: string }) {
  const a = areaBySlug(slug)
  if (!a) return <><h1>{t('unknown_area')}</h1><Link to="/areas">{t('areas_title')}</Link></>
  return <><h1>{t('qr_title')}</h1><p>{areaName(a)}: {areaWhere(a)}</p><CheckinForm area={slug} kind="here" onDone={() => go('/', true)} /></>
}

export function AlertPage() {
  const { groups, alerts } = useState$(), { run } = useUi()
  const [group, setGroup] = useStored('alert-group', groups[0]?.id ?? '', groups.map(g => g.id))
  const [area, setArea] = useStored('area', areas[0]!.slug, areas.map(a => a.slug))
  const [when, setWhen] = useStored('alert-when', 'now', ['now', 'in5'])
  const [busy, setBusy] = useState(false)
  const target = groups.some(g => g.id === group) ? group : groups[0]?.id
  if (!target) return <><h1>{t('alert_title')}</h1><p class="empty">{t('alert_none')}</p><Link class="button primary" to="/groups">{t('groups')}</Link></>
  return <>
    <h1>{t('alert_title')}</h1>
    <form onSubmit={async e => {
      e.preventDefault()
      setBusy(true)
      await run(() => api('POST', `/groups/${target}/alert`, { area, when }), t('alert_sent'))
      setBusy(false)
    }}>
      <Choice legend={t('alert_group')} value={target} onChange={setGroup} options={groups.map(g => ({ value: g.id, label: g.name }))} />
      <AreaSelect value={area} onChange={setArea} />
      <Choice legend={t('when')} value={when} onChange={setWhen} options={[{ value: 'now', label: t('when_now') }, { value: 'in5', label: t('when_in5') }]} />
      <button class="primary huge" disabled={busy}>{t('alert_button')}</button>
    </form>
    <PushSettings />
    {alerts.length > 0 && <section aria-live="polite"><h2>{t('recent_alerts')}</h2>{alerts.map(a => <AlertCard key={a.id} a={a} />)}</section>}
  </>
}

function PushSettings({ always = false }) {
  const { run } = useUi(), [, redraw] = useState(0)
  const act = (f: () => Promise<void>) => run(f).then(() => redraw(n => n + 1))
  if (push.enabled()) return always ? <section><h2>{t('push')}</h2><p>{t('push_active')}</p><button onClick={() => act(push.disable)}>{t('push_off')}</button></section> : null
  return <section><h2>{t('push')}</h2>
    {push.needsInstall ? <><p>{t('push_ios')}</p><ol><li>{t('push_ios1')}</li><li>{t('push_ios2')}</li><li>{t('push_ios3')}</li></ol></>
      : !push.supported ? <p>{t('push_unsupported')}</p>
      : Notification.permission === 'denied' ? <p>{t('push_denied')}</p>
      : <><p>{t('push_why')}</p><button onClick={() => act(push.enable)}>{t('push_on')}</button></>}
  </section>
}

function NameForm({ value = '', button, onSave }: { value?: string; button: string; onSave: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState(value)
  return <form class="inline" onSubmit={async e => { e.preventDefault(); if (await onSave(name) && !value) setName('') }}>
    <Field label={t('group_name')}><input required maxLength={40} value={name} onInput={e => setName(e.currentTarget.value)} /></Field><button>{button}</button>
  </form>
}

export function Groups() {
  const { groups } = useState$(), { run } = useUi()
  return <>
    <h1>{t('groups_title')}</h1>
    {groups.length ? <ul class="list">{groups.map(g => <li><Link to={'/groups/' + g.id}><h2>{g.name}</h2></Link>
      <span class="muted">{[g.owner && t('owner'), g.muted && t('muted')].filter(Boolean).join(', ')}</span></li>)}</ul> : <p class="empty">{t('groups_empty')}</p>}
    <NameForm button={t('group_create')} onSave={name => run(async () => go('/groups/' + (await api('POST', '/groups', { name })).id))} />
    {groups.length > 0 && <PushSettings />}
  </>
}

type GroupInfo = { id: string; name: string; owner: boolean; members: (Profile & { owner: boolean })[]; invite: { token: string } | null }
export function Group({ id }: { id: string }) {
  const s = useState$(), { run } = useUi()
  const [g, setG] = useState<GroupInfo | null>(null), [who, setWho] = useState('')
  const load = async () => setG(await api('GET', '/groups/' + id))
  useEffect(() => { load().catch(e => { if (e.message === 'gone') go('/groups', true) }) }, [id, s])
  if (!g) return <p>{t('loading')}</p>
  const muted = s.groups.find(x => x.id === id)?.muted ?? false
  const act = (method: string, path: string, json?: unknown, done?: string) => run(async () => { await api(method, `/groups/${id}${path}`, json); await load() }, done)
  const away = (path: string) => run(async () => { await api('DELETE', `/groups/${id}${path}`); go('/groups', true) })
  const link = g.invite && `${location.origin}/app/i/${g.invite.token}`
  const person = g.members.find(m => m.id === who)
  return <>
    <Link class="back" to="/groups">{t('back')}</Link>
    <h1>{g.name}</h1>
    <button onClick={() => act('PUT', '/mute', { muted: !muted })}>{t(muted ? 'unmute' : 'mute')}</button>
    {g.owner && <section><h2>{t('invite')}</h2><p class="hint">{t('invite_hint')}</p>
      {link ? <><Qr text={link} label={link} /><p class="break">{link}</p><div class="row">
        <button onClick={() => run(() => navigator.clipboard.writeText(link), t('copied'))}>{t('copy')}</button>
        {'share' in navigator && <button onClick={() => navigator.share({ title: 'Kippr', url: link }).catch(() => {})}>{t('share')}</button>}
        <button onClick={() => act('DELETE', '/invite')}>{t('invite_revoke')}</button></div></>
        : <button class="primary" onClick={() => act('POST', '/invite', {})}>{t('invite_new')}</button>}
    </section>}
    <section><h2>{t('members')}</h2><ul class="list">{g.members.map(m => <li>
      <button class="person" onClick={() => m.id !== s.me.id && setWho(m.id)}><Avatar handle={m.handle} /><b>{m.handle}</b></button>
      {m.owner && <span class="muted">{t('owner')}</span>}
    </li>)}</ul></section>
    <PushSettings />
    {g.owner && <section><h2>{t('rename')}</h2><NameForm key={g.name} value={g.name} button={t('save')} onSave={name => act('PUT', '', { name }, t('saved'))} /></section>}
    <div class="row">
      <button class="danger" onClick={() => confirm(t('group_leave_confirm')) && away('/members/' + s.me.id)}>{t('group_leave')}</button>
      {g.owner && <button class="danger" onClick={() => confirm(t('group_delete_confirm')) && away('')}>{t('group_delete')}</button>}
    </div>
    {person && <ProfileDialog p={person} onClose={() => setWho('')} action={g.owner && <div class="row">
      <button onClick={() => confirm(t('owner_confirm', { who: person.handle })) && act('PUT', '/owner', { userId: person.id })}>{t('make_owner')}</button>
      <button onClick={() => confirm(t('remove_confirm', { who: person.handle })) && act('DELETE', '/members/' + person.id)}>{t('remove')}</button>
    </div>} />}
  </>
}

export function Invite({ token }: { token: string }) {
  const { run } = useUi(), [name, setName] = useState<string | null>(null), [gone, setGone] = useState(false)
  useEffect(() => { api('GET', '/invites/' + encodeURIComponent(token)).then(r => setName(r.name), () => setGone(true)) }, [token])
  if (gone) return <><h1>{t('e_invite_gone')}</h1><Link to="/groups">{t('groups')}</Link></>
  if (name === null) return <p>{t('loading')}</p>
  return <><h1>{t('join_title', { name })}</h1><p>{t('join_note')}</p>
    <button class="primary" onClick={() => run(async () => go('/groups/' + (await api('POST', '/invites/' + encodeURIComponent(token), {})).id, true))}>{t('join')}</button></>
}

export function ProfileForm() {
  const { me } = useState$(), { run } = useUi()
  const [p, setP] = useState({ pronouns: me.pronouns, bio: me.bio, dect: me.dect, tags: me.tags })
  const toggle = (x: string) => setP({ ...p, tags: p.tags.includes(x) ? p.tags.filter(y => y !== x) : [...p.tags, x] })
  const label = (k: Key) => `${t(k)} (${t('optional')})`
  return <form onSubmit={async e => { e.preventDefault(); if (await run(() => api('PUT', '/me', p), t('saved'))) go('/me') }}>
    <Link class="back" to="/me">{t('back')}</Link><h1>{t('edit_profile')}</h1>
    <Field label={label('pronouns')}><input maxLength={30} value={p.pronouns} onInput={e => setP({ ...p, pronouns: e.currentTarget.value })} /></Field>
    <Field label={label('bio')}><textarea maxLength={140} rows={3} value={p.bio} onInput={e => setP({ ...p, bio: e.currentTarget.value })} /></Field>
    <Field label={label('dect')}><input inputMode="numeric" pattern="[0-9]{2,6}" maxLength={6} value={p.dect} onInput={e => setP({ ...p, dect: e.currentTarget.value })} /></Field>
    <h2>{t('tags')} <small aria-live="polite">{t('tags_count', { n: p.tags.length, max: MAX_TAGS })}</small></h2>
    {Object.entries(TAGS).map(([group, tags]) => <fieldset><legend>{t(`t_${group}` as Key)}</legend><div class="choices">{tags.map(x =>
      <label class="chip"><input type="checkbox" checked={p.tags.includes(x)} disabled={p.tags.length >= MAX_TAGS && !p.tags.includes(x)} onChange={() => toggle(x)} /><span>{t(x as Key)}</span></label>)}</div></fieldset>)}
    <p class="hint">{t('flirt_hint')}</p>
    <button class="primary">{t('save')}</button>
  </form>
}

export function MePage() {
  const { me } = useState$(), { run } = useUi(), now = useNow()
  const [blocked, setBlocked] = useState<{ id: string; handle: string }[]>([])
  const loadBlocked = async () => setBlocked(await api('GET', '/blocks'))
  useEffect(() => { void loadBlocked().catch(() => {}) }, [])
  return <>
    <div class="who"><Avatar handle={me.handle} /><div><h1>{me.handle}</h1><p>{[me.pronouns, me.dect && 'DECT ' + me.dect].filter(Boolean).join(', ')}</p></div></div>
    {me.bio && <p class="bio">{me.bio}</p>}<Tags tags={me.tags} />
    <Link class="button" to="/me/edit">{t('edit_profile')}</Link>
    <section><h2>{t('quiet')}</h2><p class="hint">{t('quiet_hint')}</p>
      {me.quietUntil > now ? <div class="row"><b>{t('quiet_until', { time: time(me.quietUntil) })}</b><button onClick={() => run(() => api('PUT', '/me/quiet', { minutes: 0 }))}>{t('quiet_off')}</button></div>
        : <div class="three">{[1, 4, 10].map(n => <button onClick={() => run(() => api('PUT', '/me/quiet', { minutes: n * 60 }))}>{t('hours', { n })}</button>)}</div>}
    </section>
    <PushSettings always />
    <section><h2>{t('language')}</h2><div class="two">{(['de', 'en'] as const).map(l => <button aria-pressed={lang === l} class={lang === l ? 'primary' : ''}
      onClick={() => { setLang(l); void run(() => api('PUT', '/me/lang', { lang: l })) }}>{l === 'de' ? 'Deutsch' : 'English'}</button>)}</div></section>
    <section><h2>{t('blocked_people')}</h2>{blocked.length ? <ul class="list">{blocked.map(b => <li><b>{b.handle}</b>
      <button onClick={() => run(async () => { await api('DELETE', '/blocks/' + b.id); await loadBlocked() })}>{t('unblock')}</button></li>)}</ul> : <p class="muted">{t('blocked_none')}</p>}</section>
    <section><h2>{t('quit_help')}</h2><p>{t('quit_text')} <a href="tel:+498008313131">0800 8 31 31 31</a></p></section>
    <div class="stack">
      <Link class="button" to="/me/security">{t('security')}</Link>
      {me.isAdmin && <Link class="button" to="/admin">{t('admin')}</Link>}
    </div>
  </>
}

type Report = { id: string; userId: string | null; handle: string; reason: string; createdAt: number; bio: string | null; pronouns: string | null; suspended: number | null; reporter: string | null }
export function Admin() {
  const { run } = useUi(), [d, setD] = useState<{ reports: Report[]; suspended: { id: string; handle: string }[] } | null>(null)
  const load = async () => setD(await api('GET', '/admin/reports'))
  useEffect(() => { void run(load) }, [])
  const act = (method: string, path: string, json?: unknown) => run(async () => { await api(method, '/admin' + path, json); await load() })
  if (!d) return <p>{t('loading')}</p>
  return <><h1>{t('admin')}</h1>
    {!d.reports.length && <p class="empty">{t('admin_none')}</p>}
    <ul class="list">{d.reports.map(r => <li><div><h2>{r.handle}</h2><p>{r.reason}</p>{r.bio && <p class="muted">{t('bio')}: {r.bio}</p>}
      <p class="muted">{date(r.createdAt)} {time(r.createdAt)}{r.reporter && ', ' + t('reported_by', { who: r.reporter })}{!r.userId && ', ' + t('account_gone')}</p></div>
      <div class="end">{r.userId && !r.suspended && <button class="danger" onClick={() => act('PUT', '/users/' + r.userId, { suspended: true })}>{t('suspend')}</button>}
        <button onClick={() => act('DELETE', '/reports/' + r.id)}>{t('dismiss')}</button></div></li>)}</ul>
    {d.suspended.length > 0 && <section><h2>{t('suspended_people')}</h2><ul class="list">{d.suspended.map(u => <li><b>{u.handle}</b><button onClick={() => act('PUT', '/users/' + u.id, { suspended: false })}>{t('unsuspend')}</button></li>)}</ul></section>}
  </>
}

export const Privacy = () => <><h1>{t('privacy')}</h1><ul>{(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'] as const).map(k => <li>{t(k)}</li>)}</ul></>
