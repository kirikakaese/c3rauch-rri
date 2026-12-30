import phone from './40c3/Box_BTX.svg?raw'
import trojan from './40c3/Box_Trojan.svg?raw'
import post from './40c3/Chaospost.svg?raw'
import skyline from './40c3/Pattern0.svg?raw'
import star from './40c3/Star.svg?raw'
import type { ComponentChildren } from 'preact'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { designText, isDrawing } from '../shared/lighter.ts'
import type { Alert, Answer, Badge, Board, Collection, Lost, Notice, Person, PersonPage, State, Profile, Smokes } from '../shared/model.ts'
import { ALL_TAGS, ANSWERS, EVENT_ID, MAX_TAGS, TAGS } from '../shared/model.ts'
import { api, areaBySlug, areas, go, minutesLeft, useLive, useNow, useUi } from './app.ts'
import { Blocks, EVENTS } from './event.tsx'
import { areaName, areaWhere, date, type Key, lang, setLang, t, time, weekday, weekdayTime } from './i18n.ts'
import { Icon } from './icons.tsx'
import { num, Smoke, VenueMap } from './map.tsx'
import { barState, isThere, eyesMood, type Mood } from './now.ts'
import * as push from './push.ts'
import { SuggestDialog } from './spots.tsx'
import { Art, AreaSelect, CheckinForm, Choice, designOf, Dialog, Field, fuelOf, Hero, Lighter, Link, NoAreas, Pass, placeOf, Qr, RoleTag, Row, Slide, Stamp, Tags, useArea, useStored } from './ui.tsx'

const useState$ = () => useLive().state!
type Open = 'here' | 'soon' | null
export const CheckinDialog = ({ kind, area, onClose }: { kind: Open; area?: string; onClose: () => void }) =>
  kind && <Dialog title={t('checkin')} onClose={onClose}><CheckinForm start={kind} area={area} onDone={onClose} /></Dialog>

export function AlertCard({ a, home }: { a: Alert; /** My own is only cancelled on the Alert tab. */ home?: boolean }) {
  const { checkin: c } = useState$(), { run } = useUi(), now = useNow()
  const coming = a.answers.filter(x => x.answer === 'coming').map(x => x.handle)
  const when = a.planned ? weekdayTime(a.startsAt) : a.startsAt > now ? t('starts_in', { n: minutesLeft(a.startsAt, now) }) : t('starts_now')
  return <article class="card">
    <button class="person" onClick={() => go('/p/' + a.sender.id)}><Lighter of={a.sender} lit />
      <span><b>{a.planned && a.mine ? t('plan_mine') : t(a.planned ? 'plan_says' : 'alert_says', { who: a.sender.handle })}</b><small>{[a.groupName, placeOf(a.area), when, a.open && a.groupName && t('plan_open')].filter(Boolean).join(', ')}</small></span></button>
    {a.planned && <p class="hint">{coming.length ? t('plan_coming', { who: coming.join(', ') }) : a.coming ? t(a.coming === 1 ? 'one_coming' : 'n_coming', { n: a.coming }) : t('alert_waiting')}</p>}
    {a.mine ? !home && <button class="wide danger" onClick={() => confirm(t('plan_cancel_confirm')) && void run(() => api('DELETE', '/plans/' + a.id))}>{t('plan_cancel')}</button>
    : isThere(a, c, now) ? <p><b>{t(c!.kind === 'here' ? 'already_here' : 'already_soon')}</b></p>
    : <div class={a.planned ? 'two' : 'three'}>{ANSWERS.filter(x => !a.planned || x !== 'later').map(x => <button class={a.myAnswer === x ? 'primary' : ''} aria-pressed={a.myAnswer === x}
      onClick={() => run(() => api('PUT', `/alerts/${a.id}/answer`, { answer: x satisfies Answer }))}>{t(a.planned && x === 'no' ? 'a_cant' : `a_${x}` as Key)}</button>)}</div>}
  </article>
}

const statusOf = (p: Person, now: number) => p.kind === 'soon' ? t('soon') : t('minutes_left', { n: minutesLeft(p.expiresAt, now) })
const NOBODY: Person[] = []
/** Who just came and who just left, for as long as their tile moves. */
function useMoves(everyone: Person[]) {
  const last = useRef<Person[] | null>(null), [moves, setMoves] = useState({ came: NOBODY, left: NOBODY })
  useLayoutEffect(() => {
    const old = last.current
    last.current = everyone
    const has = (list: Person[], p: Person) => list.some(q => q.id === p.id)
    const came = old ? everyone.filter(p => !has(old, p)) : NOBODY, left = old?.filter(p => !has(everyone, p)) ?? NOBODY
    // Many at once means the phone was asleep, not that a crowd moved.
    const calm = came.length + left.length > 8 || matchMedia('(prefers-reduced-motion:reduce)').matches
    setMoves(calm ? { came: NOBODY, left: NOBODY } : { came, left })
    const timer = setTimeout(() => setMoves({ came: NOBODY, left: NOBODY }), 1200)
    return () => clearTimeout(timer)
  }, [everyone.map(p => p.id).sort().join()])
  return moves
}
/** The line under "nobody outside" depends on the hour. */
const mood = (h: number): Key => h >= 1 && h < 5 ? 'mood_late' : h >= 5 && h < 11 ? 'mood_morning' : h >= 11 && h < 17 ? 'mood_day' : h >= 17 && h < 22 ? 'mood_evening' : 'mood_night'

/** Someone here misses a lighter, or I do. */
function LostCard({ l }: { l: Lost }) {
  const { me } = useState$(), { run } = useUi()
  return <article class="card"><div class="person"><Lighter of={l.mine ? me : l.who!} /><span>
    <b>{l.mine ? t(l.who ? 'lost_back' : 'lost_mine', { who: l.who?.handle ?? '' }) : t('lost_says', { who: l.who!.handle })}</b>
    <small>{l.mine ? l.who ? t('lost_back_hint') : t('lost_mine_hint', { area: placeOf(l.area) }) : t('lost_check')}</small></span></div>
    {l.mine ? <button class="wide" onClick={() => run(() => api('DELETE', '/lost'))}>{t('lost_done')}</button>
      : <button class="primary wide" onClick={() => run(() => api('POST', `/lost/${l.id}/found`, {}), t('lost_thanks', { who: l.who!.handle }))}>{t('lost_found')}</button>}</article>
}
function LostDialog({ onClose }: { onClose: () => void }) {
  const { checkin } = useState$(), { run } = useUi(), [last] = useArea(), [area, setArea] = useState(checkin?.area ?? last)
  return <Dialog title={t('lost')} onClose={onClose}><form onSubmit={async e => { e.preventDefault(); if (await run(() => api('POST', '/lost', { area }), t('lost_sent'))) onClose() }}>
    <p>{t('lost_hint')}</p><AreaSelect value={area} onChange={setArea} /><button class="primary">{t('lost_ask')}</button></form></Dialog>
}

/** Home once the event is closed. */
export function Goodbye() {
  const s = useState$()
  return <div class="welcome"><header class="top"><h1>{t('bye_title')}</h1>
    <Link class="round bell" to="/news" label={s.unread ? `${t('news')}, ${t('news_unread', { n: s.unread })}` : t('news')}><Icon name="bell" size={22} />{s.unread > 0 && <b class="badge">{s.unread}</b>}</Link></header>
    <Hero of={s.me} fuel={.15} /><p>{t('bye_text', { who: s.me.handle })}</p>
    <div class="stack"><Link class="button primary" to="/stats/wrapped">{t('wrapped_open')}</Link><Link class="button" to="/me/collection">{t('coll')}</Link></div></div>
}

/** The lighters of everyone I clinked with. */
export function CollectionPage() {
  const { run } = useUi(), [c, setC] = useState<Collection | null>(null), { closed, me } = useState$(), [open, setOpen] = useState<Collection['met'][number] | null>(null)
  useEffect(() => { void run(async () => setC(await api('GET', '/collection'))) }, [])
  return <><header class="top"><Link class="round" to="/me" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('coll')}</h1></header>
    {!c ? <p>{t('loading')}</p> : <>
      <Ground lit={c.met.length > 0}>{c.met.length ? c.met.slice(0, 7).map(p => <Lighter key={p.id} of={{ handle: p.handle, lighter: p.skins[0]! }} lit />) : <Lighter of={me} fuel={1} />}</Ground>
      <p class="most"><b>{c.met.length}</b> <span>{t('coll_of', { n: c.total })}<small>{t('coll_skins', { n: c.met.reduce((n, p) => n + p.skins.length, 0) })}</small></span></p>
      {c.met.length ? <ul class="grid folders">{c.met.map(p => <li key={p.id}><button class="folder" onClick={() => setOpen(p)}><b>{p.handle}</b>
        <span>{p.skins.slice(0, 3).reverse().map(s => <Lighter key={s} of={{ handle: p.handle, lighter: s }} />)}</span><small>{t(p.skins.length === 1 ? 'coll_one' : 'coll_n', { n: p.skins.length })}</small></button></li>)}</ul>
        : <p class="empty">{t(closed ? 'coll_none' : 'coll_empty')}</p>}
      <p class="hint">{t('coll_what')}</p>
      {c.met.length > 0 && <button class="plain wide" onClick={() => confirm(t('coll_off_confirm')) && void run(async () => setC(await api('DELETE', '/collection')))}>{t('coll_off')}</button>}</>}
    {open && <Dialog title={open.handle} onClose={() => setOpen(null)}><ul class="skins">{open.skins.map(s => <li key={s}><Lighter of={{ handle: open.handle, lighter: s }} lit fuel={1} /></li>)}</ul>
      <p class="hint">{t('coll_more')}</p><button class="primary wide" onClick={() => go('/p/' + open.id)}>{t('coll_profile')}</button></Dialog>}</>
}

/** Two eyes in parts, `gap` apart, so that pupils, lids and the pair can move. */
const Pair = ({ gap }: { gap: number }) => <g class="pair">{[-1, 1].map(m => <g key={m} transform={`translate(${m * gap})`} style={{ '--m': m }}><g class="size"><g class="blink">
  <path class="pale-fill" d="M0 21.5C15.3 21.5 29.4 13.2 37 0 29.4-13.3 15.3-21.5 0-21.5S-29.4-13.3-37 0C-29.4 13.2-15.3 21.5 0 21.5Z" /><g class="gaze"><circle r="14.7" /></g>
  <g class="up"><path class="dark" d="M-45-90H45v65H-45z" /></g><g class="low"><ellipse class="dark" cy="60" rx="48" ry="34" /></g></g></g></g>)}</g>

/** Kiek, who lives in the box. The body is long, so its end never shows. */
export function Kiek() {
  const id = useId() // two may be around, and a hidden one clips everything away
  return <svg viewBox="-104 -52 208 900"><path class="skin" d="M-100 900V-20L-72-48H72L100-20V900Z" /><clipPath id={id}><path d="M-98 900V-20L-71-46H71L98-20V900Z" /></clipPath><g clip-path={`url(#${id})`}><g transform="translate(0 -4)"><Pair gap={46} /></g></g></svg>
}

type Visit = { at: 'bar' | 'edge' | 'sky'; n: number }
/** Kiek plays hide and seek: over the bar when somebody calls, behind the street
 *  when somebody arrives, and in between now and then. Not for people who turned off animations. */
function useVisits(call: string, came: string) {
  const [visit, setVisit] = useState<Visit | null>(null), n = useRef(0), sky = useRef(0)
  const come = (at: Visit['at']) => { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) setVisit({ at: innerHeight < 700 ? 'bar' : at, n: ++n.current }) } // only the bar has room on a small phone
  useEffect(() => { if (call) come('bar') }, [call])
  // At rush hour somebody arrives all the time, so not each time.
  useEffect(() => { if (came && !visit && Date.now() - sky.current > 3 * 60_000) { sky.current = Date.now(); come('sky') } }, [came])
  useEffect(() => {
    if (visit) return
    const id = setTimeout(() => come(Math.random() < .35 ? 'edge' : 'bar'), n.current ? 25_000 + Math.random() * 35_000 : 7000)
    return () => clearTimeout(id)
  }, [visit])
  return { visit, gone: () => setVisit(null) }
}
/** One visit. A tap scares it away. */
function Peek({ visit, mood, gone }: { visit: Visit; mood: Mood; gone: () => void }) {
  const [scared, setScared] = useState(false)
  return <div class={`visitor at-${visit.at}${scared ? ' scared' : ''}`} aria-hidden="true"><div onAnimationEnd={e => e.target === e.currentTarget && gone()}>
    <i class={'eyes ' + mood} onClick={() => setScared(true)}><Kiek /></i></div></div>
}

/** The box with eyes from the 40C3 style guide, on an empty Home. A tap annoys them. `out`: gone visiting, the box is shut. */
function Eyes({ mood, out }: { mood: Mood; out: boolean }) {
  const [poked, setPoked] = useState(0)
  useEffect(() => { if (poked) { const id = setTimeout(() => setPoked(0), 2600); return () => clearTimeout(id) } }, [poked])
  return <i class={`eyes box ${poked ? 'poked' : mood}${out ? ' out' : ''}`} aria-hidden="true" onClick={() => setPoked(poked + 1)}><svg viewBox="0 0 463.9 73.2">
    <path class="pale-fill" d="M463.9,0H0v73.2h463.9V0Z" /><svg x="8" y="8" width="447.9" height="57.2" viewBox="-224 -28.6 447.9 57.2"><path class="dark" d="M-224-29h448v58h-448z" />
      <Pair key={poked} gap={57.8} /></svg></svg></i>
}

type Out = { p: Person; gone: boolean }
/** Everyone outside, standing on the ground, area by area. */
function Street({ people, gone, came, empty, behind }: { people: Person[]; gone: Person[]; came: Person[]; empty: ComponentChildren; behind?: ComponentChildren }) {
  const now = useNow(), all: Out[] = [...people.map(p => ({ p, gone: false })), ...gone.map(p => ({ p, gone: true }))]
  const order = (slug: string) => { const i = areas.findIndex(a => a.slug === slug); return i < 0 ? Infinity : i }
  const spots = [...new Set(all.map(x => x.p.area))].sort((a, b) => order(a) - order(b))
  return <section class="street" aria-label={t('home_title')}>{behind}<Art svg={skyline} cls="skyline" />
    {spots.length ? <div class="walk">{spots.map(slug => <div key={slug}><ul>{all.filter(x => x.p.area === slug).map(({ p, gone }) => gone
      ? <li key={'gone-' + p.id} class="left" aria-hidden="true"><div class="figure"><b>{p.handle}</b><Lighter of={p} fuel={0} /></div><svg class="puff" viewBox="-30 -50 60 60"><Smoke n={5} /></svg></li>
      : <li key={p.id} class={came.some(q => q.id === p.id) ? 'came' : ''}><button class="figure" onClick={() => go('/p/' + p.id)}><b>{p.handle}</b><RoleTag of={p} />
        {p.kind === 'soon' ? <small>{t('soon')}</small> : <small class="sr">{statusOf(p, now)}</small>}<Lighter of={p} lit={p.kind === 'here'} strike={p.kind === 'here' && came.some(q => q.id === p.id)} fuel={fuelOf(p, now)} /></button></li>)}</ul>
      <b class="sign">{placeOf(slug)}</b></div>)}</div> : <div class="walk nobody"><div>{empty}</div></div>}
  </section>
}

export function Now() {
  const s = useState$(), now = useNow()
  const [filters, setFilters] = useState<string[]>([]), [inviting, setInviting] = useState(false), [losing, setLosing] = useState(false), [every, setEvery] = useState(false)
  const everyone = s.people.filter(p => p.expiresAt > now), outside = everyone.filter(p => p.kind === 'here').length
  const inAreas = filters.filter(f => areaBySlug(f)), withTags = filters.filter(f => !areaBySlug(f))
  const fits = (p: Person) => (!inAreas.length || inAreas.includes(p.area)) && withTags.every(x => p.tags.includes(x))
  const people = everyone.filter(fits), { came, left } = useMoves(everyone), gone = left.filter(fits), hour = new Date(now).getHours()
  // "1-2" in my own area may be just me.
  const hidden = areas.some(a => s.counts[a.slug] && !(s.counts[a.slug] === '1-2' && s.checkin?.area === a.slug))
  const options = [...areas.filter(a => filters.includes(a.slug) || everyone.some(p => p.area === a.slug)).map(a => ({ id: a.slug, label: areaName(a) })),
    ...ALL_TAGS.filter(x => filters.includes(x) || everyone.some(p => p.tags.includes(x))).map(x => ({ id: x, label: t(x as Key) }))]
  // What the bar shows is not here as well.
  const bar = barState(s, now), inBar = 'a' in bar ? bar.a.id : ''
  const open = [...s.alerts, ...s.nearby].filter(a => a.id !== inBar && a.myAnswer !== 'no'), calls = open.filter(a => !a.planned && !a.mine)
  const plans = open.filter(a => a.planned).sort((a, b) => a.startsAt - b.startsAt)
  const { visit, gone: away } = useVisits(bar.is === 'call' ? bar.a.id : '', came.map(p => p.id).join())
  const eyes = eyesMood(bar.is, !people.length && (hidden || everyone.length > 0), hour)
  return <div class="home">
    <header class="top"><h1>{outside ? t('n_outside', { n: outside }) : t('home_title')}</h1>
      <button class="round installed" aria-label={t('reload')} onClick={() => location.reload()}><Icon name="refresh" size={22} /></button>
      <button class="round" aria-label={t('invite_app')} onClick={() => setInviting(true)}><Icon name="qr" size={22} /></button>
      <Link class="round bell" to="/news" label={s.unread ? `${t('news')}, ${t('news_unread', { n: s.unread })}` : t('news')}><Icon name="bell" size={22} />{s.unread > 0 && <b class="badge">{s.unread}</b>}</Link></header>
    <div class="soon" aria-live="polite">
      {calls.map(a => <MeetRow key={a.id} a={a} home />)}
      {plans.slice(0, every ? undefined : 1).map(a => <MeetRow key={a.id} a={a} home />)}
      {!every && plans.length > 1 && <button class="plain" onClick={() => setEvery(true)}>{t('nearby_all', { n: plans.length })}</button>}
      {s.lost.map(l => <LostCard key={l.id} l={l} />)}
      {s.pings.map(p => <button class="card person" onClick={() => go('/p/' + p.id)}><Lighter of={p} /><span><b>{t('comes', { who: p.handle })}</b></span></button>)}
    </div>
    {(everyone.length > 5 || filters.length > 0) && <div class="chips scroll" role="group" aria-label={t('filters')}>
      <label class="pick"><input type="checkbox" checked={!filters.length} onChange={() => setFilters([])} /><span>{t('all')}</span></label>
      {options.map(o => <label class="pick" key={o.id}><input type="checkbox" checked={filters.includes(o.id)}
        onChange={() => setFilters(filters.includes(o.id) ? filters.filter(f => f !== o.id) : [...filters, o.id])} /><span>{o.label}</span></label>)}
    </div>}
    {visit && visit.at !== 'sky' && <Peek key={visit.n} visit={visit} mood={eyes} gone={away} />}
    <Street people={people} gone={gone} came={came} behind={visit?.at === 'sky' && <Peek key={visit.n} visit={visit} mood={eyes} gone={away} />} empty={<><p class="bubble above">{everyone.length ? t('filter_empty') : hidden ? t('home_hidden') : `${t('home_empty')} ${t(mood(hour), { n: hour })}`}</p>
      <Eyes mood={eyes} out={!!visit} /></>} />
    <p class="hint">{t(people.length ? 'street_hint' : 'street_alone')}</p>
    {areas.length > 0 && !s.lost.some(l => l.mine) && <button class="plain wide" onClick={() => setLosing(true)}><Icon name="search" />{t('lost')}</button>}
    {losing && <LostDialog onClose={() => setLosing(false)} />}
    {inviting && <InviteDialog onClose={() => setInviting(false)} />}
  </div>
}

/** One line for a meetup or, on Home, a call. Tapping it shows everything about it. */
export function MeetRow({ a, home }: { a: Alert; /** Names the place, which the map already shows. */ home?: boolean }) {
  const { checkin } = useState$(), { run } = useUi(), now = useNow(), coming = a.myAnswer === 'coming', [open, setOpen] = useState(false)
  const there = isThere(a, checkin, now), title = a.mine ? t('plan_mine') : home ? t(a.planned ? 'plan_says' : 'alert_says', { who: a.sender.handle }) : a.sender.handle
  const day = a.planned && a.startsAt - now > 20 * 3600_000 && new Date(a.startsAt).toLocaleDateString(lang, { weekday: 'short' })
  return <div class={a.planned ? 'meet' : 'meet call'}><em>{a.planned ? time(a.startsAt) : <Icon name="alarm" size={26} />}</em>
    <button class="plain" onClick={() => setOpen(true)}><b>{title}</b>
      <small>{[day, home && placeOf(a.area), !home && a.groupName, there ? t(checkin!.kind === 'here' ? 'already_here' : 'already_soon') : !a.planned ? '' : a.coming ? t(a.coming === 1 ? 'one_coming' : 'n_coming', { n: a.coming }) : t('alert_waiting')].filter(Boolean).join(', ')}</small></button>
    {!a.mine && !there && <button class={coming ? 'primary' : ''} aria-pressed={coming} onClick={() => run(() => api('PUT', `/alerts/${a.id}/answer`, { answer: (coming ? 'no' : 'coming') satisfies Answer }))}>{t('a_coming')}</button>}
    {open && <Dialog title={t(a.planned ? 'plans' : 'alert')} onClose={() => setOpen(false)}><AlertCard a={a} home /></Dialog>}</div>
}

/** The map fills the page. Every spot has a slim card below: swiping them moves the map, tapping a pin brings its card, tapping a card opens it. */
export function Areas() {
  const s = useState$(), now = useNow(), [checking, setChecking] = useState(''), [suggesting, setSuggesting] = useState(false), [show, setShow] = useState('all'), [more, setMore] = useState('')
  const [open, setOpen] = useState(() => s.checkin?.area ?? areas.find(a => s.counts[a.slug])?.slug ?? '')
  const deck = useRef<HTMLUListElement>(null), settled = useRef(0)
  const meets = [...s.alerts, ...s.nearby].filter(a => a.planned).sort((a, b) => a.startsAt - b.startsAt)
  const day = (a: Alert) => a.startsAt - now < 20 * 3600_000 ? '' : new Date(a.startsAt).toLocaleDateString(lang, { weekday: 'short' })
  const busy = areas.filter(a => s.counts[a.slug]), planned = areas.filter(a => meets.some(m => m.area === a.slug))
  const wanted = show === 'people' ? busy : show === 'meets' ? planned : areas, spots = wanted.length ? wanted : areas
  const selected = spots.find(a => a.slug === open)?.slug ?? spots[0]?.slug
  const bring = (slug: string | undefined, behavior: ScrollBehavior) => document.getElementById('spot-' + slug)?.scrollIntoView({ behavior, inline: 'center', block: 'nearest' })
  useLayoutEffect(() => bring(selected, 'instant'), [spots.map(a => a.slug).join()])
  const pick = (slug: string) => { setOpen(slug); bring(slug, matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth') }
  // The card in the middle once the swipe has come to rest. On a laptop the cards are a list and do not swipe.
  const swiped = () => {
    clearTimeout(settled.current)
    settled.current = window.setTimeout(() => {
      const el = deck.current
      if (!el || el.scrollWidth <= el.clientWidth) return
      const off = (c: HTMLElement) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - el.scrollLeft - el.clientWidth / 2)
      const slug = ([...el.children] as HTMLElement[]).reduce((a, b) => off(b) < off(a) ? b : a).dataset.spot
      if (slug) setOpen(slug)
    }, 90)
  }
  return <div class="explore">
    <h1 class="sr">{t('areas_title')}</h1>
    <VenueMap full places={spots} selected={selected} counts={s.counts} onPick={pick} flags={Object.fromEntries(planned.map(a => { const next = meets.find(m => m.area === a.slug)!; return [a.slug, day(next) || time(next.startsAt)] }))} />
    {areas.length > 0 && <div class="chips" role="group" aria-label={t('filters')}>{([['all', t('all'), 1], ['people', t('map_people'), busy.length], ['meets', t('plans'), planned.length]] as const).map(([k, label, n]) =>
      <label class={'pick by-' + k} key={k}><input type="radio" name="show" checked={show === k} disabled={!n} onChange={() => setShow(k)} /><span>{label}</span></label>)}</div>}
    <ul class="deck" ref={deck} onScroll={swiped} aria-label={t('areas_title')}>
      {spots.map(a => {
        const people = s.people.filter(p => p.area === a.slug && p.expiresAt > now), here = s.checkin?.kind === 'here' && s.checkin.area === a.slug && s.checkin.expiresAt > now
        const planned = meets.filter(m => m.area === a.slug), big = more === a.slug, count = s.counts[a.slug] ? t('people_here', { n: s.counts[a.slug]! }) : t('nobody_here')
        return <li key={a.slug} id={'spot-' + a.slug} data-spot={a.slug} class={a.slug === selected ? 'sel' : ''}>
          <header><i class={s.counts[a.slug] ? 'num on' : 'num'}>{num(a)}</i>
            <button class="plain" aria-expanded={big} onClick={() => { if (a.slug !== selected) pick(a.slug); setMore(big ? '' : a.slug) }}><h2>{areaName(a)}<Icon name="next" size={18} /></h2>
              <small>{[count, planned.length > 1 && `${t('plans')}: ${planned.length}`].filter(Boolean).join(', ')}</small></button>
            {here ? <b>{t('here_now')}</b> : <button class="primary" onClick={() => setChecking(a.slug)}>{t('checkin')}</button>}</header>
          {big && <><small>{areaWhere(a)}</small>
            {people.length > 0 && <div class="who-here">{people.slice(0, 6).map(p => <button key={p.id} onClick={() => go('/p/' + p.id)}><Lighter of={p} lit={p.kind === 'here'} fuel={fuelOf(p, now)} />{p.handle}</button>)}</div>}</>}
          {planned.slice(0, big ? undefined : 1).map(m => <MeetRow key={m.id} a={m} />)}
          {big && <a class="button wide" href={a.c3nav_url} target="_blank" rel="noreferrer"><Icon name="route" />{t('route')}</a>}
        </li>
      })}
      <li key="more"><h2>{t('map_more')}</h2>{areas.length ? <p class="hint">{t('areas_note')}</p> : <NoAreas />}
        <div class="stack"><button onClick={() => setSuggesting(true)}><Icon name="pin" />{t('spot_new')}</button>
          {s.me.role && <Link class="button" to="/admin/map"><Icon name="map" />{t('ed_title')}</Link>}</div></li>
    </ul>
    {suggesting && <SuggestDialog onClose={() => setSuggesting(false)} />}
    {checking && <CheckinDialog key={checking} kind="here" area={checking} onClose={() => setChecking('')} />}
  </div>
}

export function AreaLanding({ slug }: { slug: string }) {
  if (!areas.some(a => a.slug === slug)) return <><h1>{t('unknown_area')}</h1><Link to="/areas">{t('areas_title')}</Link></>
  return <><h1>{t('qr_title')}</h1><CheckinForm area={slug} onDone={() => go('/', true)} /></>
}

/** For datetime-local fields, which want local time without a zone. */
const localTime = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
function PlanDialog({ group, onClose }: { group: string; onClose: () => void }) {
  const { groups } = useState$(), { run } = useUi(), now = useNow(), [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false), [to, setTo] = useState(group), [area, setArea] = useArea()
  const [at, setAt] = useState(() => localTime(Math.ceil((now + 20 * 60_000) / 1800_000) * 1800_000))
  if (!areas.length) return <Dialog title={t('plan_new')} onClose={onClose}><NoAreas /></Dialog>
  return <Dialog title={t('plan_new')} onClose={onClose}><form onSubmit={async e => {
    e.preventDefault()
    setBusy(true)
    if (await run(() => api('POST', `/groups/${to}/plan`, { area, open, at: new Date(at).getTime() }), t('plan_done'))) onClose()
    setBusy(false)
  }}>
    {groups.length > 1 && <Choice chips legend={t('alert_group')} value={to} onChange={setTo} options={groups.map(g => ({ value: g.id, label: g.name }))} />}
    <Field label={t('when')} hint={t('plan_hint')}><input type="datetime-local" required value={at} min={localTime(now + 5 * 60_000)} max={localTime(now + 4 * 86400_000)} onInput={e => setAt(e.currentTarget.value)} /></Field>
    <AreaSelect value={area} onChange={setArea} />
    <Choice legend={t('plan_who')} value={open ? 'all' : 'group'} onChange={v => setOpen(v === 'all')} hint={t(open ? 'plan_all_hint' : 'plan_group_hint')}
      options={[{ value: 'group', label: t('plan_group') }, { value: 'all', label: t('vis_all') }]} />
    <button class="primary" disabled={busy}>{t('plan_send')}</button>
  </form></Dialog>
}

export function AlertPage() {
  const { groups, alerts, nearby, checkin, me } = useState$(), { run } = useUi(), now = useNow()
  const [group, setGroup] = useStored('alert-group', groups[0]?.id ?? '', groups.map(g => g.id))
  const [area, setArea] = useArea()
  const [when, setWhen] = useStored('alert-when', 'now', ['now', 'in5'])
  const [busy, setBusy] = useState(false), [again, setAgain] = useState(false), [planning, setPlanning] = useState(false), [open, setOpen] = useState<Open>(null)
  const target = groups.some(g => g.id === group) ? group : groups[0]?.id
  if (!target) return <><h1>{t('alert_title')}</h1><div class="lonely"><Lighter of={me} fuel={1} /><p>{t('alert_none')}</p><Link class="button primary" to="/groups">{t('groups')}</Link></div></>
  if (!areas.length) return <><h1>{t('alert_title')}</h1><NoAreas /></>
  const sent = again ? undefined : alerts.find(a => a.mine && !a.planned && a.groupId === target)
  const coming = sent?.answers.filter(x => x.answer === 'coming') ?? []
  // Everything from others is answered on Home. Here is only what I started, and what I said no to, in case I change my mind.
  const declined = [...alerts, ...nearby].filter(a => !a.mine && a.myAnswer === 'no'), plans = alerts.filter(a => a.planned && a.mine)
  return <>
    <header class="head"><h1>{t(sent ? 'alert_sent' : 'alert_title')}</h1><Art svg={phone} /></header>
    {groups.length > 1 && <Choice chips legend={t('alert_group')} value={target} onChange={setGroup} options={groups.map(g => ({ value: g.id, label: g.name }))} />}
    {sent ? <section class="sent" aria-live="polite">
      <div class="come">{(coming.length ? coming.slice(0, 5) : [me]).map(x => <Lighter key={x.handle} of={x} lit />)}</div>
      <h2>{coming.length ? t(coming.length === 1 ? 'one_coming' : 'n_coming', { n: coming.length }) : t('alert_waiting')}</h2>
      <p class="hint">{sent.groupName}, {placeOf(sent.area)}, {sent.startsAt > now ? t('starts_in', { n: minutesLeft(sent.startsAt, now) }) : t('starts_now')}</p>
      <ul class="rows">{sent.answers.map(x => <li class="row"><span class="mini"><Lighter of={x} /></span><span><b>{x.handle}</b></span><em class={x.answer === 'coming' ? 'yes' : ''}>{t(`a_${x.answer}` as Key)}</em></li>)}</ul>
      {(!checkin || checkin.expiresAt <= now) && <button class="primary wide" onClick={() => setOpen('here')}>{t('checkin_at', { area: placeOf(sent.area) })}</button>}
      <button class="wide" onClick={() => setAgain(true)}>{t('alert_again')}</button>
      <CheckinDialog kind={open} area={sent.area} onClose={() => setOpen(null)} />
    </section> : <form onSubmit={async e => {
      e.preventDefault()
      setBusy(true)
      if (await run(() => api('POST', `/groups/${target}/alert`, { area, when }))) setAgain(false)
      setBusy(false)
    }}>
      <button class="ignite" disabled={busy}><Lighter of={me} fuel={1} lit={busy} /><i class="ring"><Icon name="alarm" size={40} /></i><b>{t('alert_button')}</b><small>{t('alert_tap', { group: groups.find(g => g.id === target)!.name })}</small></button>
      <Choice legend={t('when')} value={when} onChange={setWhen} options={[{ value: 'now', label: t('when_now') }, { value: 'in5', label: t('when_in5') }]} />
      <AreaSelect value={area} onChange={setArea} />
    </form>}
    <section aria-live="polite"><h2>{t('plans_mine')}</h2><p class="hint">{t('plans_note')}</p>{plans.map(a => <AlertCard key={a.id} a={a} />)}
      <button class="wide plan" onClick={() => setPlanning(true)}>{t('plan_new')}</button></section>
    {planning && <PlanDialog group={target} onClose={() => setPlanning(false)} />}
    <PushHint />
    {declined.length > 0 && <section aria-live="polite"><h2>{t('declined')}</h2>{declined.map(a => <AlertCard key={a.id} a={a} />)}</section>}
  </>
}

function PushSettings() {
  const { run } = useUi(), [, redraw] = useState(0)
  const act = (f: () => Promise<void>) => run(f).then(() => redraw(n => n + 1))
  if (push.enabled()) return <><p>{t('push_active')}</p><button class="wide" onClick={() => act(push.disable)}>{t('push_off')}</button></>
  if (push.needsInstall) return <><p>{t('push_ios')}</p><ol><li>{t('push_ios1')}</li><li>{t('push_ios2')}</li><li>{t('push_ios3')}</li></ol></>
  if (!push.supported) return <p>{t('push_unsupported')}</p>
  if (Notification.permission === 'denied') return <p>{t('push_denied')}</p>
  return <><p>{t('push_why')}</p><button class="primary wide" onClick={() => act(push.enable)}>{t('push_on')}</button></>
}
const PushHint = () => push.enabled() || !push.supported && !push.needsInstall ? null : <section class="card"><h2>{t('push')}</h2><PushSettings /></section>

function NameForm({ value = '', button, onSave }: { value?: string; button: string; onSave: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState(value)
  return <form class="inline" onSubmit={async e => { e.preventDefault(); if (await onSave(name) && !value) setName('') }}>
    <Field label={t('group_name')}><input required maxLength={40} value={name} onInput={e => setName(e.currentTarget.value)} /></Field><button>{button}</button>
  </form>
}

type Member = Profile & { owner: boolean }
/** Lighters on the ground in front of the skyline. */
const Ground = ({ children, lit }: { children: ComponentChildren; lit?: boolean }) => <div class={lit ? 'ground lit' : 'ground'}><Art svg={skyline} cls="skyline" /><div>{children}</div></div>
/** Only what this viewer may see anyway: someone hidden simply stays unlit. */
const checkinOf = (s: State, m: Profile, now: number) => [m.id === s.me.id ? s.checkin : s.people.find(p => p.id === m.id)].find(c => c && c.kind === 'here' && c.expiresAt > now)
const callGroup = (id: string) => { localStorage.setItem('alert-group', id); go('/alert') }
const CallBell = ({ id, name }: { id: string; name: string }) => <button class="ring" aria-label={t('group_call', { name })} onClick={() => callGroup(id)}><Icon name="alarm" size={24} /></button>

export function Groups() {
  const s = useState$(), { groups, me } = s, { run } = useUi(), now = useNow(), [who, setWho] = useState<Record<string, Member[]>>({}), [adding, setAdding] = useState(false)
  useEffect(() => { void run(async () => setWho(await api('GET', '/groups'))) }, [s])
  const form = <NameForm button={t('group_create')} onSave={name => run(async () => go('/groups/' + (await api('POST', '/groups', { name })).id))} />
  return <>
    <header class="top"><h1>{t('groups_title')}</h1>{groups.length > 0 && <button class="round" aria-label={t('group_new')} onClick={() => setAdding(true)}><Icon name="plus" size={26} /></button>}</header>
    {groups.length ? <ul class="crews">{groups.map(g => {
      const all = (who[g.id] ?? []).map(m => ({ m, c: checkinOf(s, m, now) })).sort((a, b) => +!!b.c - +!!a.c), out = all.filter(x => x.c).length
      return <li key={g.id}><header><Link to={'/groups/' + g.id}><b>{g.name}</b>
        <small>{[out ? t('group_outside', { n: out, max: all.length }) : t('group_inside'), g.owner && t('owner'), g.muted && t('muted')].filter(Boolean).join(', ')}</small></Link><CallBell id={g.id} name={g.name} /></header>
        <Ground lit={out > 0}>{all.slice(0, 6).map(({ m, c }) => <Lighter key={m.id} of={m} lit={!!c} fuel={c ? fuelOf(c, now) : .75} />)}{all.length > 6 && <b>+{all.length - 6}</b>}</Ground></li>
    })}</ul>
      : <><div class="lonely"><Lighter of={me} fuel={1} /><p>{t('groups_empty')}</p></div><section class="card"><h2>{t('group_new')}</h2>{form}</section></>}
    {groups.length > 0 && <PushHint />}
    {adding && <Dialog title={t('group_new')} onClose={() => setAdding(false)}>{form}</Dialog>}
  </>
}

function ShareLink({ url, children }: { url: string; children?: ComponentChildren }) {
  const { run } = useUi()
  return <><Qr text={url} label={url} /><p class="link">{url}</p><div class="stack">
    {'share' in navigator && <button class="primary" onClick={() => navigator.share({ title: 'Kippr', url }).catch(() => {})}>{t('share')}</button>}
    <button onClick={() => run(() => navigator.clipboard.writeText(url), t('copied'))}>{t('copy')}</button>{children}</div></>
}
/** For everyone: the plain sign-up address, so it never expires and says nothing about who shared it. */
const InviteDialog = ({ onClose }: { onClose: () => void }) =>
  <Dialog title={t('invite_app')} onClose={onClose}><p class="hint">{t('invite_app_hint')}</p><ShareLink url={location.origin + '/app/signup'} /></Dialog>

type GroupInfo = { id: string; name: string; owner: boolean; members: Member[]; invite: { token: string } | null }
export function Group({ id }: { id: string }) {
  const s = useState$(), { run } = useUi(), now = useNow()
  const [g, setG] = useState<GroupInfo | null>(null), [dialog, setDialog] = useState<'invite' | 'rename' | null>(null)
  const load = async () => setG(await api('GET', '/groups/' + id))
  useEffect(() => { load().catch(e => { if (e.message === 'gone') go('/groups', true) }) }, [id, s])
  if (!g) return <p>{t('loading')}</p>
  const muted = s.groups.find(x => x.id === id)?.muted ?? false
  const act = (method: string, path: string, json?: unknown, done?: string) => run(async () => { await api(method, `/groups/${id}${path}`, json); await load() }, done)
  const away = (path: string) => run(async () => { await api('DELETE', `/groups/${id}${path}`); go('/groups', true) })
  const link = g.invite && `${location.origin}/app/i/${g.invite.token}`
  const outside = (m: Profile) => checkinOf(s, m, now), out = g.members.filter(outside).length
  return <>
    <header class="top"><Link class="round" to="/groups" label={t('back')}><Icon name="back" size={22} /></Link><h1>{g.name}</h1><CallBell id={id} name={g.name} /></header>
    <p class="hint">{out ? t('group_outside', { n: out, max: g.members.length }) : t('group_inside')}</p>
    <Ground lit={out > 0}><ul class="shelf">{g.members.map(m => { const c = outside(m); return <li key={m.id}><button onClick={() => go(m.id === s.me.id ? '/me' : '/p/' + m.id)}>
      <Lighter of={m} lit={!!c} fuel={c ? fuelOf(c, now) : .75} /><b>{m.handle}</b><RoleTag of={m} />{m.owner && <small>{t('owner')}</small>}</button></li> })}</ul></Ground>
    <ul class="rows">
      {g.owner && <Row icon="qr" label={t('invite')} value={t('invite_hint')} onClick={() => setDialog('invite')} />}
      <Row icon="bell" label={t('group_alerts')} on={!muted} onClick={() => act('PUT', '/mute', { muted: !muted })} />
      {g.owner && <Row icon="pencil" label={t('rename')} onClick={() => setDialog('rename')} />}
      <Row icon="leave" label={t('group_leave')} onClick={() => confirm(t('group_leave_confirm')) && away('/members/' + s.me.id)} />
      {g.owner && <Row icon="trash" danger label={t('group_delete')} onClick={() => confirm(t('group_delete_confirm')) && away('')} />}
    </ul>
    <PushHint />
    {dialog === 'rename' && <Dialog title={t('rename')} onClose={() => setDialog(null)}><NameForm value={g.name} button={t('save')} onSave={async name => { const ok = await act('PUT', '', { name }, t('saved')); if (ok) setDialog(null); return ok }} /></Dialog>}
    {dialog === 'invite' && <Dialog title={t('invite')} onClose={() => setDialog(null)}><p class="hint">{t('invite_hint')}</p>
      {link ? <ShareLink url={link}><button class="plain" onClick={() => act('DELETE', '/invite')}>{t('invite_revoke')}</button></ShareLink>
        : <button class="primary wide" onClick={() => act('POST', '/invite', {})}>{t('invite_new')}</button>}
    </Dialog>}
  </>
}

export function Invite({ token }: { token: string }) {
  const { run } = useUi(), [name, setName] = useState<string | null>(null), [gone, setGone] = useState(false)
  useEffect(() => { api('GET', '/invites/' + encodeURIComponent(token)).then(r => setName(r.name), () => setGone(true)) }, [token])
  if (gone) return <><h1>{t('e_invite_gone')}</h1><Link to="/groups">{t('groups')}</Link></>
  if (name === null) return <p>{t('loading')}</p>
  return <><h1>{t('join_title', { name })}</h1><p>{t('join_note')}</p>
    <button class="primary wide" onClick={() => run(async () => go('/groups/' + (await api('POST', '/invites/' + encodeURIComponent(token), {})).id, true))}>{t('join')}</button></>
}

const isSmall = (version: string) => version.split('.').length > 2
/** Folded to the first line or two, a tap anywhere on it opens the rest. Small updates like 2.0.1 fold to their title. */
function Post({ n, onDelete }: { n: Notice; onDelete?: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null), [open, setOpen] = useState(false), [cut, setCut] = useState(false)
  const small = isSmall(n.version), folds = !!n.version || cut, id = useId()
  useEffect(() => {
    if (open || !ref.current) return
    const p = ref.current, o = new ResizeObserver(() => { if (p.classList.contains('fold')) setCut(p.scrollHeight > p.clientHeight + 1) })
    o.observe(p)
    return () => o.disconnect()
  }, [open, n.body])
  const meta = <small>{n.unread && <b>{t('news_new')} </b>}{n.team ? t('news_team') : t('news_you')}, {date(n.createdAt)}, {time(n.createdAt)}</small>
  const toggle = folds && <button class="toggle" aria-expanded={open} aria-labelledby={id} onClick={() => setOpen(!open)}><Icon name="next" size={20} /></button>
  return <li class={`${n.unread ? 'new' : ''}${n.version ? ' update' : ''}${small ? ' small' : ''}`}>
    {n.version ? <header><Icon name="flame" size={16} /><b>v{n.version}</b><h2 id={id}>{n.title}</h2>{toggle}</header>
      : <><header>{meta}{toggle}</header><h2 id={id}>{n.url ? <Link to={n.url.replace(/^\/app/, '')}>{n.title}</Link> : n.title}</h2></>}
    {n.version && open && meta}
    {n.body && (open || !small) && <p ref={ref} class={open ? '' : 'fold'}>{open ? n.body : n.body.replace(/\n+/g, '\n')}</p>}
    {onDelete && (open || !folds) && <button class="danger" onClick={onDelete}>{t('news_delete')}</button>}
  </li>
}
export function News() {
  const s = useState$(), { run } = useUi(), [items, setItems] = useState<Notice[] | null>(null), [tab, setTab] = useState<'news' | 'patch'>('news')
  const [title, setTitle] = useState(''), [text, setText] = useState(''), [push, setPush] = useState(false), [version, setVersion] = useState(''), [busy, setBusy] = useState(false)
  // Load first, then mark as read, so that new entries still stand out while this page is open.
  const load = async () => {
    const list: Notice[] = await api('GET', '/news')
    setItems(old => list.map(n => ({ ...n, unread: n.unread || !!old?.find(o => o.id === n.id)?.unread })))
    if (list.some(n => n.unread)) await api('PUT', '/news/seen', {})
  }
  useEffect(() => { if (!items || s.unread) void run(load) }, [s.unread])
  // Small updates like 2.0.1 are only under patch notes.
  const shown = items?.filter(n => tab === 'patch' ? n.version : !isSmall(n.version))
  return <>
    <header class="top"><Link class="round" to="/" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('news')}</h1><Art svg={post} cls="post" /></header>
    {s.me.role && <details class="card"><summary>{t('news_write')}</summary><form onSubmit={async e => {
      e.preventDefault()
      setBusy(true)
      // Emptying the form is part of the action, so that it also happens when the action runs again after confirming the sign-in.
      await run(async () => { await api('POST', '/admin/news', { title, body: text, push, version }); await load(); setTitle(''); setText(''); setVersion(''); setPush(false) }, t('news_done'))
      setBusy(false)
    }}>
      <Field label={t('news_title')}><input required maxLength={80} value={title} onInput={e => setTitle(e.currentTarget.value)} /></Field>
      <Field label={`${t('news_text')} (${t('optional')})`}><textarea rows={5} maxLength={2000} value={text} onInput={e => setText(e.currentTarget.value)} /></Field>
      <Field label={`${t('news_version')} (${t('optional')})`} hint={t('news_version_hint')}><input maxLength={12} placeholder="1.4" value={version} onInput={e => setVersion(e.currentTarget.value)} /></Field>
      <label class="check"><input type="checkbox" checked={push} onChange={e => setPush(e.currentTarget.checked)} /><span>{t('news_push')}</span></label>
      <button class="primary" disabled={busy}>{t('news_send')}</button></form></details>}
    <Choice legend={t('stats_show')} value={tab} onChange={setTab} options={[{ value: 'news', label: t('news') }, { value: 'patch', label: t('news_patch') }]} />
    {!shown ? <p>{t('loading')}</p> : !shown.length ? <p class="empty">{t('news_none')}</p>
      : <ul class="news">{shown.map(n => <Post key={n.id} n={n} onDelete={n.team && s.me.role ? () => { if (confirm(t('news_delete_confirm'))) void run(async () => { await api('DELETE', '/admin/news/' + n.id); await load() }) } : undefined} />)}</ul>}
    <p class="hint">{t('news_hint')}</p>
  </>
}

export const Bars = ({ days, mark }: { days: { day: string; n: /** Too few people to say. */ number | null }[]; mark?: string }) => {
  const max = Math.max(1, ...days.map(d => d.n ?? 0))
  return <ol class="bars">{days.map(d => <li key={d.day} class={d.day === mark ? 'now' : ''}><b>{d.n?.toLocaleString(lang) ?? '?'}</b><i class={d.n ? '' : 'none'} style={{ '--n': (d.n ?? 0) / max }} /><small>{weekday(d.day)}</small></li>)}</ol>
}

function BoardTab() {
  const { run } = useUi(), [b, setB] = useState<Board | null>(null), [by, setBy] = useState<'meets' | 'smokes'>('meets')
  useEffect(() => { void run(async () => setB(await api('GET', '/board'))) }, [])
  if (!b) return <p>{t('loading')}</p>
  return <>
    <ul class="rows"><Row icon="users" label={t('board_on')} value={t('board_hint')} on={b.on} onClick={() => run(async () => setB(await api('PUT', '/me/board', { on: !b.on })))} /></ul>
    <section><Choice legend={t('board_by')} value={by} onChange={setBy} options={[{ value: 'meets', label: t('plans') }, { value: 'smokes', label: t('w_smoked') }]} />
      {b[by].length ? <><Ground lit><ol class="podium" aria-hidden="true">{[b[by][1], b[by][0], b[by][2]].map(p => p && <li key={p.id} class={'p' + p.rank}><b>{p.handle}</b><Lighter of={p} lit fuel={1} /><i>{p.rank}</i></li>)}</ol></Ground><ol class="board">{b[by].map(p => <li key={p.id}><button class={p.me ? 'row me' : 'row'} onClick={() => go(p.me ? '/me' : '/p/' + p.id)}>
        <i class="num">{p.rank}</i><span class="mini"><Lighter of={p} /></span><span><b>{p.handle} <RoleTag of={p} /></b>{p.me && <small>{t('board_you')}</small>}</span><em>{p.n}</em></button></li>)}</ol></>
        : <p class="empty">{t('board_none')}</p>}
      <p class="hint">{t(by === 'meets' ? 'board_meets' : 'board_smokes')}</p></section>
  </>
}

/** Lighters that stand for others, so that nobody in particular is shown. */
export const COMPANY = ['pink.gold.heart', 'green.black.check', 'yellow.steel.label', 'black.copper.bolt', 'red.gold.dot'].map(lighter => ({ handle: '', lighter }))

export function Stats() {
  const { me } = useState$(), { run } = useUi(), [tab, setTab] = useState<'smokes' | 'meets' | 'board'>('smokes'), [s, setS] = useState<Smokes | null>(null), [busy, setBusy] = useState(false)
  const act = async (method: string, json?: unknown, path = '/smokes') => {
    setBusy(true)
    await run(async () => setS(await api(method, path, json)))
    setBusy(false)
  }
  useEffect(() => { void act('GET') }, [])
  if (!s) return <><h1>{t('stats')}</h1><p>{t('loading')}</p></>
  const now = s.days.at(-1)!, before = s.days.at(-2)!.n, diff = now.n && before ? now.n - before : null, w = s.wrapped, open = w.opensAt <= Date.now()
  const counting = <Row icon="gift" label={t('wrapped_on')} value={t('wrapped_hint')} on={w.on}
    onClick={() => (!w.on || confirm(t('wrapped_off_confirm'))) && void act('PUT', { on: !w.on }, '/me/wrapped')} />
  return <>
    <h1>{t('stats')}</h1>
    <Choice legend={t('stats_show')} value={tab} onChange={setTab} options={[{ value: 'smokes', label: t('w_smoked') }, { value: 'meets', label: t('plans') }, { value: 'board', label: t('board') }]} />
    {tab === 'board' && <BoardTab />}
    {tab === 'meets' && <><section><Ground lit={s.meets.most > 0}>{Array.from({ length: Math.min(8, s.meets.most) || 1 }, (_, i) => <Lighter key={i} of={i ? COMPANY[i % COMPANY.length]! : me} lit={s.meets.most > 0} />)}</Ground>
      <p class="most"><b>{s.meets.most}</b> {t('m_most')}</p><dl class="sums">
      {([['m_hosted', s.meets.hosted], ['m_joined', s.meets.joined], ['w_alerts', s.meets.alerts], ['w_coming', s.meets.coming]] as [Key, number][]).map(([k, n]) =>
        <div key={k}><dt>{t(k)}</dt><dd>{n}</dd></div>)}</dl><p class="hint">{t('m_hint')}</p></section>
      {!w.on && <ul class="rows">{counting}</ul>}</>}
    {tab === 'smokes' && <>
    <section class="today">
      <p aria-live="polite"><b>{now.n}</b><span><strong>{t('smoked_today')}</strong>{diff !== null && <small>{diff ? t(diff > 0 ? 'more_than' : 'fewer_than', { n: Math.abs(diff) }) : t('same_as')}</small>}</span></p>
      <div><button aria-label={t('smoked_undo')} disabled={busy || !now.n} onClick={() => act('POST', { n: -1 })}><Icon name="minus" size={24} /></button>
        <button class="primary" aria-label={t('smoked_one')} disabled={busy} onClick={() => act('POST', { n: 1 })}><Icon name="plus" size={28} /></button></div>
    </section>
    <section class="pack" aria-label={t('last_days')}><Art svg={skyline} cls="skyline" /><Bars days={s.days} mark={now.day} /></section>
    <p class="hint">{t('smoked_consent')}</p>
    <section><h2>{t('smoked_total')}</h2><dl class="sums">
      <div><dt>{t('you_total')}</dt><dd>{s.total}</dd></div>
      <div><dt>{t('all_today')}</dt><dd>{s.all.today ?? t('too_few')}</dd></div>
      <div><dt>{t('all_total')}</dt><dd>{s.all.total ?? t('too_few')}</dd></div></dl></section>
    <section class="card"><h2>{t('wrapped')}</h2>
      {open ? <Link class="button primary" to="/stats/wrapped">{t('wrapped_open')}</Link> : <p>{t('wrapped_soon', { date: date(w.opensAt), time: time(w.opensAt) })}</p>}
      <ul class="rows">{counting}</ul>
    </section>
    <ul class="rows">
      <Row icon="heart" label={t('quit_help')} value={`${t('quit_text')} 0800 8 31 31 31`} href="tel:+498008313131" />
      {s.total > 0 && <Row icon="trash" danger label={t('smoked_reset')} onClick={() => confirm(t('smoked_reset_confirm')) && void act('DELETE')} />}
    </ul>
    </>}
  </>
}

export function ProfilePage({ id }: { id: string }) {
  const s = useState$(), { run } = useUi(), now = useNow(), [p, setP] = useState<PersonPage | null>(null), [gone, setGone] = useState(false)
  const [tab, setTab] = useState<'about' | 'meets' | 'stats'>('about'), [reporting, setReporting] = useState(false), [reason, setReason] = useState(''), [lighting, setLighting] = useState(false)
  const load = async () => setP(await api('GET', '/people/' + encodeURIComponent(id)))
  useEffect(() => { load().catch(e => { if (e.message === 'gone') setGone(true); else void run(load) }) }, [])
  const top = <header class="top"><button class="round" aria-label={t('back')} onClick={() => history.length > 1 ? history.back() : go('/')}><Icon name="back" size={22} /></button><h1>{t('p_about')}</h1></header>
  if (gone) return <>{top}<p class="empty">{t('p_gone')}</p></>
  if (!p) return <>{top}<p>{t('loading')}</p></>
  const mine = id === s.me.id, seen = s.people.find(x => x.id === id && x.expiresAt > now)
  const c = mine ? s.checkin && s.checkin.expiresAt > now ? s.checkin : undefined : seen, lit = c?.kind === 'here'
  const together = !mine && lit && s.checkin?.kind === 'here' && s.checkin.area === c.area && s.checkin.expiresAt > now
  const plans = [...s.alerts, ...s.nearby].filter(a => a.planned && a.sender.id === id)
  const told = seen?.pinged || s.alerts.some(a => a.sender.id === id && !a.planned && a.area === c?.area && a.myAnswer === 'coming')
  const act = (method: string, path: string, json?: unknown) => run(async () => { await api(method, path, json); setGone(false); await load().catch(() => setGone(true)) })
  return <>{top}
    <Pass of={p} lighter={<Lighter of={p} lit={lit} fuel={c ? fuelOf(c, now) : .75} />}>{c && <p>{placeOf(c.area)}{seen && `, ${statusOf(seen, now)}`}</p>}</Pass>
    {together ? <button class="primary wide" onClick={() => setLighting(true)}>{t('clink')}</button>
      : seen && <button class="primary wide" disabled={told} onClick={() => run(() => api('POST', '/ping', { userId: id }))}>{t(told ? 'coming_sent' : 'coming')}</button>}
    <Choice legend={t('stats_show')} value={tab} onChange={setTab} options={[{ value: 'about', label: t('p_about') }, { value: 'meets', label: t('plans') }, { value: 'stats', label: t('stats') }]} />
    {tab === 'about' && <section class="about">
      {!p.bio && !p.tags.length && !p.dect && !p.groups.length && <p class="empty">{t('p_quiet', { who: p.handle })}</p>}
      {p.bio && <p class="bio">{p.bio}</p>}<Tags tags={p.tags} />
      <ul class="rows">
        {p.dect && <Row icon="phone" label={`DECT ${p.dect}`} href={'tel:' + p.dect} />}
        {p.groups.map(g => <><Row key={g.id} icon="users" label={g.name} value={t('p_group')} to={'/groups/' + g.id} />
          {g.mine && <li class="two"><button onClick={() => confirm(t('owner_confirm', { who: p.handle })) && act('PUT', `/groups/${g.id}/owner`, { userId: id })}>{t('make_owner')}</button>
            <button onClick={() => confirm(t('remove_confirm', { who: p.handle })) && act('DELETE', `/groups/${g.id}/members/${id}`)}>{t('remove')}</button></li>}</>)}
      </ul></section>}
    {tab === 'meets' && (plans.length ? plans.map(a => <AlertCard key={a.id} a={a} />) : <p class="empty">{t('p_no_plans')}</p>)}
    {tab === 'stats' && (p.board ? <><section class="card sums"><p><b>{p.board.meets}</b> {t('plans')}</p><p><b>{p.board.smokes}</b> {t('w_smoked')}</p></section><p class="hint">{t('p_board')}</p></>
      : <p class="empty">{t(mine ? 'p_no_stats_me' : 'p_no_stats', { who: p.handle })}</p>)}
    {!mine && (reporting ? <form onSubmit={async e => {
      e.preventDefault()
      if (await run(() => api('POST', '/reports', { userId: id, reason }), t('reported'))) setReporting(false)
    }}>
      <Field label={t('report_reason')}><textarea required minLength={3} maxLength={500} rows={3} value={reason} onInput={e => setReason(e.currentTarget.value)} /></Field>
      <button>{t('send_report')}</button>
    </form> : <div class="quiet">
      <button class="plain" onClick={() => setReporting(true)}><Icon name="flag" size={16} />{t('report')}</button>
      <button class="plain" onClick={async () => { if (confirm(t('block_confirm', { who: p.handle })) && await run(() => api('POST', '/blocks', { userId: id }))) go('/', true) }}><Icon name="ban" size={16} />{t('block')}</button>
    </div>)}
    {lighting && <Clink who={p} onClose={() => setLighting(false)} />}
  </>
}

/** Open on both phones at once. The lighters meet when both tap in the same moment, and land in both collections. */
export function Clink({ who, onClose }: { who: Profile; onClose: () => void }) {
  const { me, clinks } = useState$(), { run } = useUi(), them = clinks.find(p => p.id === who.id)
  const [met, setMet] = useState(false), [missed, setMissed] = useState(false), [busy, setBusy] = useState(false)
  useEffect(() => {
    void run(() => api('POST', '/clink', { userId: who.id })).then(ok => { if (!ok) onClose() })
    return () => { void api('DELETE', '/clink/' + who.id).catch(() => {}) }
  }, [])
  // Seen here, so it does not open once more after closing.
  useEffect(() => { if (them) localStorage.setItem('clink', String(them.at)) }, [them?.at])
  const hit = async () => {
    setBusy(true)
    setMissed(false)
    await run(async () => {
      const r = await api('POST', '/clink/hit', { userId: who.id })
      setMet(r.met)
      setMissed(!r.met)
      if (r.met) navigator.vibrate?.([1, 700, 60, 420, 140]) // on the two hits
    })
    setBusy(false)
  }
  return <Dialog title={t('clink_title')} onClose={onClose}>
    <div class={met ? 'clink hit' : them ? busy ? 'clink there tap' : 'clink there' : 'clink'} aria-hidden="true"><Lighter of={me} lit fuel={1} /><Lighter of={who} lit fuel={1} /><Art svg={star} /></div>
    <p aria-live="polite">{met ? <b>{t('coll_added', { who: who.handle })}</b> : t(!them ? 'clink_wait' : missed ? 'clink_missed' : 'clink_ready', { who: who.handle })}</p>
    {met ? <button class="primary wide" onClick={onClose}>{t('clink_ok')}</button>
      : <><button class="primary wide big" disabled={!them || busy} onClick={hit}>{t('clink_hit')}</button><p class="hint">{t('coll_consent')}</p></>}
  </Dialog>
}
/** Shows each "Got a light?" from someone else once, on any page. */
export function ClinkWatch() {
  const { clinks } = useState$(), now = useNow(), [who, setWho] = useState<State['clinks'][number] | null>(null)
  useEffect(() => {
    const next = clinks.find(c => c.at > Number(localStorage.getItem('clink')))
    if (!next || document.querySelector('dialog[open]:not(.full)')) return
    localStorage.setItem('clink', String(next.at))
    setWho(next)
  }, [clinks, now])
  return who && <Clink key={who.id} who={who} onClose={() => setWho(null)} />
}

/** Asks how many it were once a check-in ends, by leaving or by running out, also if the app was closed meanwhile. */
export function AfterSmoke() {
  const { me, checkin } = useState$(), { run } = useUi(), now = useNow(), [ask, setAsk] = useState(false), [s, setS] = useState<Smokes | null>(null), [gig, setGig] = useState(false), [busy, setBusy] = useState(false)
  const here = checkin?.kind === 'here' && checkin.expiresAt > now ? checkin.expiresAt : 0
  useEffect(() => {
    if (here) return localStorage.setItem('smoking', `${me.id} ${here}`)
    const [id, until] = localStorage.getItem('smoking')?.split(' ') ?? []
    // Never on top of something else someone is doing: then it waits.
    if (!id || document.querySelector('dialog[open]')) return
    localStorage.removeItem('smoking')
    if (id === me.id && now - Number(until) < 6 * 3600_000) { setS(null); setAsk(true) }
  }, [here, now])
  const add = async (n: number) => {
    setBusy(true)
    setGig(n > 0)
    await run(async () => setS(await (n ? api('POST', '/smokes', { n }) : api('GET', '/smokes'))))
    setBusy(false)
  }
  if (!ask) return null
  return <Dialog title={t('after_title')} onClose={() => setAsk(false)}>{s
    ? <>{gig && <p class="gig">{t('gig')}</p>}<section class="card count" aria-live="polite"><p><b>{s.days.at(-1)!.n}</b> {t('smoked_today')}</p><p>{t('you_total')}: {s.total}</p></section>
      <button class="primary wide" onClick={() => { setAsk(false); go('/stats') }}>{t('after_stats')}</button></>
    : <><p>{t('after_ask')}</p>
      <div class="four">{[0, 1, 2, 3].map(n => <button disabled={busy} onClick={() => add(n)}>{n || t('after_none')}</button>)}</div>
      <button class="plain wide" onClick={() => setAsk(false)}>{t('after_skip')}</button>
      <p class="hint">{t('smoked_consent')}</p></>}</Dialog>
}

export function ProfileForm() {
  const { me } = useState$(), { run } = useUi()
  const [p, setP] = useState({ pronouns: me.pronouns, bio: me.bio, dect: me.dect, tags: me.tags })
  const toggle = (x: string) => setP({ ...p, tags: p.tags.includes(x) ? p.tags.filter(y => y !== x) : [...p.tags, x] })
  const label = (k: Key) => `${t(k)} (${t('optional')})`
  return <form onSubmit={async e => { e.preventDefault(); if (await run(() => api('PUT', '/me', p), t('saved'))) go('/me') }}>
    <header class="top"><Link class="round" to="/me" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('edit_profile')}</h1></header>
    <Field label={label('pronouns')}><input maxLength={30} value={p.pronouns} onInput={e => setP({ ...p, pronouns: e.currentTarget.value })} /></Field>
    <Field label={label('bio')}><textarea maxLength={140} rows={3} value={p.bio} onInput={e => setP({ ...p, bio: e.currentTarget.value })} /></Field>
    <Field label={label('dect')}><input inputMode="numeric" pattern="[0-9]{2,6}" maxLength={6} value={p.dect} onInput={e => setP({ ...p, dect: e.currentTarget.value })} /></Field>
    <h2>{t('tags')} <small aria-live="polite">{t('tags_count', { n: p.tags.length, max: MAX_TAGS })}</small></h2>
    {Object.entries(TAGS).map(([group, tags]) => <fieldset><legend>{t(`t_${group}` as Key)}</legend><div class="chips">{tags.map(x =>
      <label class="pick"><input type="checkbox" checked={p.tags.includes(x)} disabled={p.tags.length >= MAX_TAGS && !p.tags.includes(x)} onChange={() => toggle(x)} /><span>{t(x as Key)}</span></label>)}</div></fieldset>)}
    <p class="hint">{t('flirt_hint')}</p>
    <p class="hint">{t('profile_consent')}</p>
    <button class="primary">{t('save')}</button>
  </form>
}

const Numbers = ({ of }: { of: Partial<Badge> }) => <dl>{([['w_smoked', of.smoked], ['plans', of.meets], ['share_met', of.met]] as const).map(([k, n]) =>
  <div key={k}><dt>{t(k)}</dt><dd>{n ?? '\u00a0'}</dd></div>)}</dl>

/** The badge on its lanyard: who you are on the front, the rest and the badges from earlier events on the back. */
export function MePage() {
  const { me, checkin, closed } = useState$(), { run } = useUi(), now = useNow()
  const [turned, setTurned] = useState(false), [smoked, setSmoked] = useState<Smokes>(), [met, setMet] = useState<number>(), [old, setOld] = useState<Badge[]>([])
  const [blocked, setBlocked] = useState<{ id: string; handle: string; lighter: string }[]>([]), [dialog, setDialog] = useState<'invite' | 'quiet' | 'push' | 'blocked' | null>(null)
  const loadBlocked = async () => setBlocked(await api('GET', '/blocks'))
  useEffect(() => {
    void loadBlocked().catch(() => {})
    void api('GET', '/badges').then(setOld, () => {})
    void api('GET', '/smokes').then(setSmoked, () => {})
    void api('GET', '/collection').then((c: Collection) => setMet(c.met.length), () => {})
  }, [])
  const quiet = me.quietUntil > now, here = checkin?.kind === 'here' && checkin.expiresAt > now, close = () => setDialog(null)
  const other = lang === 'de' ? 'en' : 'de'
  const numbers = { smoked: smoked?.total, meets: smoked && smoked.meets.hosted + smoked.meets.joined, met }
  const badges = [...me.was40c3 ? [{ event: EVENT_ID, lighter: me.lighter, ...numbers }] : [], ...old]
  return <>
    <div class={`lanyard event-${EVENT_ID}${turned ? ' turned' : ''}`}>
      <i class="strap" aria-hidden="true" /><i class="strap" aria-hidden="true" />
      <button class="turn" aria-pressed={turned} onClick={() => setTurned(!turned)}><Icon name="refresh" />{t('badge_turn')}</button>
      <div class="flip">
        <section class="face" inert={turned}><Blocks />
          <div class="name"><h1>{me.handle}</h1><RoleTag of={me} />{me.pronouns && <p>{me.pronouns}</p>}</div>
          <div class="mid"><Link to="/me/lighter" label={t('edit_lighter')}><Lighter of={me} lit={here} fuel={here ? fuelOf(checkin, now) : 1} /></Link>
            <div>{!closed && <button aria-label={t('invite_app')} onClick={() => setDialog('invite')}><Qr text={location.origin + '/app/signup'} label="" /><small>{t('badge_scan')}</small></button>}<Stamp of={me} /></div></div>
          <Numbers of={numbers} /><Blocks /></section>
        <section class="face back" inert={!turned}><Blocks />
          <div class="misc">
            {(me.bio || me.tags.length > 0 || me.dect) && <div class="about">{me.bio && <p>{me.bio}</p>}<Tags tags={me.tags} />{me.dect && <p>DECT <span class="mono">{me.dect}</span></p>}</div>}
            <h2>{t('badges')}</h2>
            <ul class="badges">{badges.map(b => <li key={b.event} class={`event-${b.event}`}><Blocks /><Lighter of={{ handle: me.handle, lighter: b.lighter }} /><Art svg={EVENTS[b.event]?.logo ?? ''} /><b class="sr">{EVENTS[b.event]?.name}</b><Numbers of={b} /></li>)}</ul>
            <p class="hint">{t('badges_hint')}</p>
            <p class="hint">{t('quit_help')}: {t('quit_text')} <a href="tel:+498008313131">0800 8 31 31 31</a></p>
          </div><Blocks /></section>
      </div>
    </div>
    <div class="quick">
      <Link class="button" to="/me/lighter"><Icon name="palette" />{t('edit_lighter')}</Link>
      <Link class="button" to="/me/collection"><Icon name="book" />{t('coll')}</Link>
      <Link class="button" to="/me/edit"><Icon name="pencil" />{t('edit_profile')}</Link>
      <button role="switch" aria-checked={quiet} class={quiet ? 'primary' : ''} onClick={() => quiet ? run(() => api('PUT', '/me/quiet', { minutes: 0 })) : setDialog('quiet')}><Icon name="moon" />{quiet ? t('quiet_until', { time: time(me.quietUntil) }) : t('quiet')}</button>
      {me.role && <Link class="button" to="/admin"><Icon name="shield" />{t('admin')}</Link>}
    </div>
    <ul class="rows settings">
      <Row icon="bell" label={t('push')} on={push.enabled()} onClick={() => setDialog('push')} />
      <Row icon="tour" label={t('tour_again')} onClick={() => { localStorage.removeItem('tour'); go('/') }} />
      <Row icon="key" label={t('security')} to="/me/security" />
      <Row icon="language" label={t('language')} value={lang === 'de' ? 'Deutsch' : 'English'} onClick={() => { setLang(other); void run(() => api('PUT', '/me/lang', { lang: other })) }} />
      <Row icon="user" label={t('view_me')} to={'/p/' + me.id} />
      <Row icon="ban" label={t('blocked_people')} value={blocked.length ? String(blocked.length) : t('blocked_none')} onClick={() => setDialog('blocked')} />
    </ul>
    {dialog === 'invite' && <InviteDialog onClose={close} />}
    {dialog === 'quiet' && <Dialog title={t('quiet')} onClose={close}><p>{t('quiet_hint')}</p><div class="three">{[1, 4, 10].map(n =>
      <button onClick={async () => { if (await run(() => api('PUT', '/me/quiet', { minutes: n * 60 }))) close() }}>{t('hours', { n })}</button>)}</div></Dialog>}
    {dialog === 'push' && <Dialog title={t('push')} onClose={close}><PushSettings /></Dialog>}
    {dialog === 'blocked' && <Dialog title={t('blocked_people')} onClose={close}>{blocked.length ? <ul class="rows">{blocked.map(b => <li class="row"><span class="mini"><Lighter of={b} /></span><span><b>{b.handle}</b></span>
      <button onClick={() => run(async () => { await api('DELETE', '/blocks/' + b.id); await loadBlocked() })}>{t('unblock')}</button></li>)}</ul> : <p>{t('blocked_none')}</p>}</Dialog>}
  </>
}

type Report = { id: string; userId: string | null; handle: string; reason: string; createdAt: number; bio: string | null; pronouns: string | null; lighter: string | null; suspended: number | null; reporter?: string | null }
/** Only for the people named in the server's settings. */
function Mods() {
  const { run } = useUi(), [mods, setMods] = useState<{ id: string; handle: string }[]>([]), [name, setName] = useState('')
  const load = async () => setMods(await api('GET', '/admin/mods'))
  useEffect(() => { void run(load) }, [])
  const put = (handle: string, on: boolean) => run(async () => { await api('PUT', '/admin/mods', { handle, on }); setName(''); await load() }, t(on ? 'mod_added' : 'mod_removed', { who: handle }))
  return <section><h2>{t('mods')}</h2><p class="hint">{t('mods_hint')}</p>
    <ul class="list">{mods.map(m => <li key={m.id}><b>{m.handle}</b><button onClick={() => confirm(t('mod_remove_confirm', { who: m.handle })) && void put(m.handle, false)}>{t('remove')}</button></li>)}</ul>
    <form onSubmit={e => { e.preventDefault(); if (confirm(t('mod_add_confirm', { who: name.trim() }))) void put(name.trim(), true) }}>
      <Field label={t('mod_nick')}><input required maxLength={40} autocapitalize="none" autocomplete="off" value={name} onInput={e => setName(e.currentTarget.value)} /></Field>
      <button>{t('mod_add')}</button></form></section>
}

function ModLog() {
  const { run } = useUi(), [log, setLog] = useState<{ actor: string; action: string; target: string; createdAt: number }[]>([])
  useEffect(() => { void run(async () => setLog(await api('GET', '/admin/log'))) }, [])
  return <section><h2>{t('modlog')}</h2><p class="hint">{t('modlog_hint')}</p>
    {log.length ? <ul class="list">{log.map(l => <li><div><p><b>{l.actor}</b> {t(('log_' + l.action) as Key, { who: l.target })}</p><p class="muted">{date(l.createdAt)} {time(l.createdAt)}</p></div></li>)}</ul> : <p class="hint">{t('modlog_none')}</p>}</section>
}

export function Admin() {
  const { me, closed } = useState$(), { run } = useUi(), [d, setD] = useState<{ reports: Report[]; suspended: { id: string; handle: string }[] } | null>(null)
  const load = async () => setD(await api('GET', '/admin/reports'))
  useEffect(() => { void run(load) }, [])
  const act = (method: string, path: string, json?: unknown) => run(async () => { await api(method, '/admin' + path, json); await load() })
  if (!d) return <p>{t('loading')}</p>
  return <><header class="head"><h1>{t('admin')}</h1><Art svg={trojan} /></header>
    <ul class="rows"><Row icon="map" label={t('ed_title')} value={t('ed_row')} to="/admin/map" />
      <Row icon="qr" label={t('qr_codes')} value={t('qr_row')} to="/admin/qr" />
      <Row icon="chart" label={t('as_title')} value={t('as_row')} to="/numbers" /></ul>
    {me.role === 'admin' && <Mods />}
    {me.role === 'admin' && <section><h2>{t('close_title')}</h2><p class="hint">{t(closed ? 'close_is' : 'close_hint')}</p>
      <button class={closed ? 'wide' : 'wide danger'} onClick={() => confirm(t(closed ? 'open_confirm' : 'close_confirm')) && void run(() => api('PUT', '/admin/closed', { on: !closed }), t('saved'))}>{t(closed ? 'open_event' : 'close_event')}</button></section>}
    {!d.reports.length && <p class="empty">{t('admin_none')}</p>}
    <ul class="list">{d.reports.map(r => <li>{r.userId && <Lighter of={r} />}<div><h2>{r.handle}</h2><p>{r.reason}</p>{r.bio && <p class="muted">{t('bio')}: {r.bio}</p>}
      <p class="muted">{date(r.createdAt)} {time(r.createdAt)}{r.reporter && ', ' + t('reported_by', { who: r.reporter })}{!r.userId && ', ' + t('account_gone')}</p></div>
      <div class="end">{r.userId && isDrawing(designOf(r).art) && <button onClick={() => act('DELETE', `/users/${r.userId}/drawing`)}>{t('remove_drawing')}</button>}
        {r.userId && !r.suspended && <button class="danger" onClick={() => act('PUT', '/users/' + r.userId, { suspended: true })}>{t('suspend')}</button>}
        <button onClick={() => act('DELETE', '/reports/' + r.id)}>{t('dismiss')}</button></div></li>)}</ul>
    {d.suspended.length > 0 && <section><h2>{t('suspended_people')}</h2><ul class="list">{d.suspended.map(u => <li><b>{u.handle}</b><button onClick={() => act('PUT', '/users/' + u.id, { suspended: false })}>{t('unsuspend')}</button></li>)}</ul></section>}
    {me.role === 'admin' && <ModLog />}
  </>
}

export const Privacy = () => <><h1>{t('privacy')}</h1><ul class="told">{(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12'] as const).map(k => <li>{t(k)}</li>)}</ul></>
