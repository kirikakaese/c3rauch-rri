import { useEffect, useRef, useState } from 'preact/hooks'
import { COLORS } from '../shared/lighter.ts'
import type { Alert, Answer, Person } from '../shared/model.ts'
import { api, areaBySlug, go, minutesLeft, useLive, useNow, useUi } from './app.ts'
import { areaName, areaWhere, lang, t, time } from './i18n.ts'
import { Icon } from './icons.tsx'
import { barState, burnt } from './now.ts'
import { AlertCard, CheckinDialog, Clink, MeetRow } from './pages.tsx'
import { arrivedAt, designOf, Dialog, fuelOf, Lighter, Link, placeOf, Slide, struck, tooFast, useArea } from './ui.tsx'

/** Burns down from the right: filter, paper, ember. */
const Cigarette = ({ left }: { left: number }) => <span class="cig" aria-hidden="true"><i /><i style={{ width: left * 80 + '%' }} /><i /></span>
/** When this phone checked in here. The server keeps no start. */
const startOf = (user: string, area: string) => {
  const [id, at, ms] = localStorage.getItem('last')?.split(' ') ?? []
  return id === user && at === area ? Number(ms) : null
}
const names = (list: string[]) => new Intl.ListFormat(lang).format(list.length > 3 ? [...list.slice(0, 2), t('n_more', { n: list.length - 2 })] : list)

/** Above the menu, like the bar of a music player. On Home it is always there, on other pages only when something is going on. */
export function NowBar({ path }: { path: string }) {
  const s = useLive().state!, { me, checkin } = s, { run } = useUi(), now = useNow(), [last] = useArea()
  const [full, setFull] = useState(false), [ask, setAsk] = useState<'here' | 'soon' | 'leave' | null>(null)
  const b = barState(s, now), c = checkin && checkin.expiresAt > now ? checkin : null, here = c?.kind === 'here'
  useEffect(() => { setFull(false) }, [path])
  // Time ran out: the question how many it were comes next.
  useEffect(() => { if (!here) { setFull(false); setAsk(x => x === 'leave' ? null : x) } }, [here])
  if (path !== '/' && /^(in|out)$/.test(b.is) || path === '/alert' && b.is === 'answers') return null

  const out = s.people.filter(p => p.kind === 'here' && p.expiresAt > now), from = areaBySlug(last)
  const far = (p: Person) => { const to = areaBySlug(p.area); return from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0 }
  const near = out.reduce<Person | null>((a, p) => a && far(a) <= far(p) ? a : p, null), withMe = out.filter(p => p.area === c?.area)
  // The sheet asks when it cannot be true.
  const arrive = () => tooFast(me.id, c!.area) ? setAsk('here') : run(async () => {
    struck.at = Date.now()
    await api('POST', '/checkin', { area: c!.area, kind: 'here', minutes: 10, visibility: c!.visibility })
    arrivedAt(me.id, c!.area)
  })
  const extend = () => run(() => api('POST', '/checkin/extend', {})), cancel = () => run(() => api('DELETE', '/checkin'))
  const answer = (a: Alert, x: Answer) => run(() => api('PUT', `/alerts/${a.id}/answer`, { answer: x }))
  const mine = <Lighter of={me} lit={here} strike={here && Date.now() - struck.at < 4000} fuel={c ? fuelOf(c, now) : 1} />
  const left = c ? minutesLeft(c.expiresAt - (here ? 0 : 5 * 60_000), now) : 0, cig = here && <Cigarette left={burnt(startOf(me.id, c.area), c.expiresAt, now)} />
  const leave = <button class="round" aria-label={t('leave')} onClick={() => setAsk('leave')}><Icon name="leave" size={22} /></button>

  const light = <button class="round" aria-label={t('checkin')} onClick={() => setAsk('here')}><Icon name="flame" size={22} /></button>

  const [icon, text, buttons] = (() => {
    switch (b.is) {
      case 'here': return [mine, <><b>{placeOf(c!.area)}, {t('minutes_left', { n: left })}</b>{cig}{withMe.length > 0 && <small>{t('bar_with', { who: names(withMe.map(p => p.handle)) })}</small>}</>,
        <><button aria-label={t('extend')} onClick={extend}>+10</button>{leave}</>]
      case 'last': return [mine, <><b>{t('minutes_left', { n: left })}</b>{cig}</>, <><button class="primary" onClick={extend}>{t('one_more')}</button>{leave}</>]
      case 'soon': return [mine, <><b>{placeOf(c!.area)} {t('starts_in', { n: left })}</b><small>{t(`seen_${c!.visibility}`)}</small></>,
        <><button class="primary" onClick={arrive}>{t('arrived')}</button><button class="round" aria-label={t('cancel_soon')} onClick={cancel}><Icon name="x" size={22} /></button></>]
      case 'call': return [<Icon name="alarm" size={28} />, <><b>{t('calls_you', { who: b.a.sender.handle })}</b><small>{placeOf(b.a.area)}, {b.a.startsAt > now ? t('starts_in', { n: minutesLeft(b.a.startsAt, now) }) : t('starts_now')}</small></>,
        <><button onClick={() => answer(b.a, 'coming')}>{t('a_coming')}</button><button class="round" aria-label={t('a_no')} onClick={() => answer(b.a, 'no')}><Icon name="x" size={22} /></button></>]
      case 'answers': {
        const coming = b.a.answers.filter(x => x.answer === 'coming')
        return [coming.slice(0, 2).map(x => <Lighter key={x.handle} of={x} lit />), <><b>{t(coming.length === 1 ? 'one_coming' : 'n_coming', { n: coming.length })}</b><small>{b.a.groupName}, {placeOf(b.a.area)}</small></>,
          <><button onClick={() => go('/alert')}>{t('see_who')}</button>{light}</>]
      }
      case 'meet': return [<Icon name="plan" size={28} />, <><b>{time(b.a.startsAt)}, {placeOf(b.a.area)}</b><small>{b.a.mine ? t('plan_mine') : b.a.sender.handle}, {t('starts_in', { n: minutesLeft(b.a.startsAt, now) })}</small></>,
        <><a class="button" href={areaBySlug(b.a.area)?.c3nav_url} target="_blank" rel="noreferrer">{t('route_short')}</a>{light}</>]
      default: return [<Icon name="flame" size={28} />, out.length
        ? <><b>{t(out.length === 1 ? 'bar_one' : 'bar_out', { n: out.length })}</b><small>{t('bar_near', { area: placeOf(near!.area) })}</small></>
        : <><b>{t('inside')}</b><small>{t('inside_hint')}</small></>, <button class="primary" onClick={() => setAsk('here')}>{t('checkin')}</button>]
    }
  })()
  return <>
    <p class="sr" aria-live="polite">{b.is === 'call' && t('alert_says', { who: b.a.sender.handle })}</p>
    <section class={'now-bar is-' + b.is} aria-label={t('bar')}>
      <button class="body" onClick={() => setFull(true)}><i class="tab" aria-hidden="true"><Icon name="next" /></i>{icon}<span>{text}</span><span class="sr">{t('bar_open')}</span></button>
      {buttons}
    </section>
    {full && <Full onClose={() => setFull(false)} lighter={mine} cig={cig} left={left}
      controls={here ? { left: <button aria-label={t('extend')} onClick={extend}>+10</button>, right: leave }
        : c ? { left: <button class="primary" onClick={arrive}>{t('arrived')}</button>, right: <button onClick={cancel}>{t('cancel_soon')}</button> }
        : { left: <button class="primary" onClick={() => setAsk('here')}>{t('checkin')}</button>, right: <button onClick={() => setAsk('soon')}>{t('in_five')}</button> }} />}
    {ask === 'leave' ? <Dialog title={t('leave')} onClose={() => setAsk(null)}><Slide label={t('slide_out')} icon="leave" onDone={cancel} /></Dialog>
      : <CheckinDialog key={ask} kind={ask} area={c?.area ?? (b.is === 'answers' || b.is === 'meet' ? b.a.area : undefined)} onClose={() => setAsk(null)} />}
  </>
}

/** The bar, folded out over the whole screen. The bell that calls the group lives here. */
function Full(p: { onClose: () => void; lighter: preact.JSX.Element; cig: preact.JSX.Element | false; left: number; controls: { left: preact.JSX.Element; right: preact.JSX.Element } }) {
  const s = useLive().state!, now = useNow(), ref = useRef<HTMLDialogElement>(null), list = useRef<HTMLElement>(null), [clink, setClink] = useState<Person | null>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  const c = s.checkin && s.checkin.expiresAt > now ? s.checkin : null, here = c?.kind === 'here', area = c && areaBySlug(c.area), since = here ? startOf(s.me.id, c.area) : null
  const around = c ? s.people.filter(q => q.area === c.area && q.expiresAt > now) : [], ready = here ? around.filter(q => q.kind === 'here') : []
  const known = new Set(around.map(q => q.handle))
  const coming = [...s.pings, ...s.alerts.filter(a => a.mine && !a.planned).flatMap(a => a.answers.filter(x => x.answer === 'coming'))].filter(x => !known.has(x.handle) && known.add(x.handle))
  const calls = s.alerts.filter(a => !a.mine && !a.planned && a.myAnswer !== 'no')
  const meets = [...s.alerts, ...s.nearby].filter(a => a.planned && a.myAnswer !== 'no').sort((a, b) => a.startsAt - b.startsAt).slice(0, 2)
  const show = () => list.current?.scrollIntoView({ block: 'start' })
  const open = (path: string) => { p.onClose(); go(path) }
  return <dialog ref={ref} class="full" aria-label={t('bar')} onClose={e => { if (e.target === ref.current) p.onClose() }} style={{ '--glow': COLORS[designOf(s.me).color] }}>
    <header><button class="round" aria-label={t('close')} onClick={() => ref.current!.close()}><Icon name="next" size={24} /></button><b>{t(here ? 'smoking_now' : c ? 'soon' : 'home_title')}</b>
      <button class="round" aria-label={t('areas')} onClick={() => open('/areas')}><Icon name="map" size={24} /></button></header>
    <div class="big">{p.lighter}</div>
    <div class="at"><h2>{area ? areaName(area) : t('inside')}</h2><p>{area ? areaWhere(area) : t('inside_hint')}</p>
      {p.cig}{c && <p class="times"><span>{since && t('here_since', { time: time(since) })}</span><span>{t(here ? 'minutes_left' : 'starts_in', { n: p.left })}</span></p>}</div>
    <div class={here ? 'controls here' : 'controls'}>
      {here && <button aria-label={t('clink')} disabled={!ready.length} onClick={() => ready.length === 1 ? setClink(ready[0]!) : show()}><Icon name="hand" size={24} /></button>}
      {p.controls.left}
      <button class="ring" aria-label={t('alert')} onClick={() => open('/alert')}><Icon name="alarm" size={36} /></button>
      {here && <button aria-label={t('people_here', { n: around.length })} onClick={show}><Icon name="users" size={24} />{around.length}</button>}
      {p.controls.right}</div>
    <section ref={list}><h2>{t('up_next')}</h2>
      {calls.map(a => <AlertCard key={a.id} a={a} />)}
      <ul>{around.map(q => <li key={q.id}><Lighter of={q} lit={q.kind === 'here'} fuel={fuelOf(q, now)} /><span><b>{q.handle}</b><small>{q.kind === 'soon' ? t('soon') : t('minutes_left', { n: minutesLeft(q.expiresAt, now) })}</small></span>
        {ready.includes(q) && <button onClick={() => setClink(q)}>{t('clink')}</button>}</li>)}
        {coming.map(x => <li key={x.handle}><Lighter of={x} /><span><b>{x.handle}</b><small>{t('soon')}</small></span></li>)}</ul>
      {meets.map(a => <MeetRow key={a.id} a={a} home />)}
      {!calls.length && !around.length && !coming.length && !meets.length && <p class="hint">{t('up_none')}</p>}</section>
    {clink && <Clink who={clink} onClose={() => setClink(null)} />}
  </dialog>
}
