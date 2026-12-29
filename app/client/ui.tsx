import type { ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import qrcode from 'qrcode-generator'
import corners from './40c3/Square3.svg?raw'
import cross from './40c3/Square1.svg?raw'
import logo from './40c3/40C3_Logo_A.svg?raw'
import skyline from './40c3/Pattern0.svg?raw'
import star from './40c3/Star.svg?raw'
import swirl from './40c3/Icon_Swirl.svg?raw'
import { LIGHTER_BOX, lighterDefs, lighterFor, lighterShapes, parseDesign, SPARKS } from '../shared/lighter.ts'
import type { Profile, Role, Splash, Visibility } from '../shared/model.ts'
import { DURATIONS, VISIBILITIES } from '../shared/model.ts'
import { api, areaBySlug, areas, go, useLive, useUi } from './app.ts'
import { EVENT } from './event.tsx'
import { areaName, areaWhere, type Key, t } from './i18n.ts'
import { Icon, type IconName } from './icons.tsx'
import { VenueMap } from './map.tsx'

export function Link(p: { to: string; class?: string; current?: boolean; label?: string; children: ComponentChildren }) {
  return <a href={'/app' + p.to} class={p.class} aria-label={p.label} aria-current={p.current ? 'page' : undefined} onClick={e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    go(p.to)
  }}>{p.children}</a>
}

const DEFS = lighterDefs()
/** Drawings from the 40C3 style guide. They take the text colour. */
export const Art = ({ svg, cls }: { svg: string; cls?: string }) => <i class={cls} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
export const Logo = () => <Art svg={logo} cls="logo" />
export const Hero = ({ of, fuel, lit = true }: { of: Owner; fuel: number; lit?: boolean }) => <div class="hero"><Lighter of={of} fuel={fuel} lit={lit} /><div class="deco">{[cross, corners, swirl, star].map(s => <Art svg={s} />)}</div></div>
/** Rendered once per page, every lighter refers to it. */
export const Defs = () => <svg class="defs" aria-hidden="true"><defs dangerouslySetInnerHTML={{ __html: DEFS }} /></svg>
export type Owner = { handle: string; lighter?: string | null }
export const designOf = (p: Owner) => parseDesign(p.lighter ?? '') ?? lighterFor(p.handle)
/** `strike` turns the wheel and lets the sparks fly. */
export function Lighter({ of, fuel = .75, lit = false, strike = false }: { of: Owner; fuel?: number; lit?: boolean; strike?: boolean }) {
  return <svg class={`lighter${lit ? ' lit' : ''}${strike ? ' strike' : ''}`} viewBox={LIGHTER_BOX} aria-hidden="true" dangerouslySetInnerHTML={{ __html: lighterShapes(designOf(of), fuel, lit) + (strike ? SPARKS : '') }} />
}
/** When this phone last checked in, so that the home screen can light the lighter as it comes into view. */
export const struck = { at: 0 }
const show = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'center' })
const WALK = 2 // metres a second in a straight line: a brisk walk, and real ways are longer
/** The last check-in, if nobody could have walked here from there since. Only this phone knows it, the server keeps no history. */
export function tooFast(user: string, slug: string, now = Date.now()) {
  const [id, area = '', at] = localStorage.getItem('last')?.split(' ') ?? [], from = areaBySlug(area), to = areaBySlug(slug)
  if (id !== user || !from || !to) return null
  const metres = Math.hypot(to.x - from.x, to.y - from.y), seconds = (now - Number(at)) / 1000
  return metres > 60 && seconds >= 0 && metres / seconds > WALK ? { area, metres: Math.round(metres / 10) * 10, minutes: Math.max(1, Math.round(seconds / 60)) } : null
}
export const arrivedAt = (user: string, slug: string) => localStorage.setItem('last', `${user} ${slug} ${Date.now()}`)
export const RoleTag = ({ of }: { of: { role?: Role } }) => of.role ? <i class={`role ${of.role}`}>{of.role === 'admin' ? 'Admin' : 'Mod'}</i> : null
/** Fuel shows the time left; 20 minutes is a full tank. */
export const fuelOf = (c: { kind: string; expiresAt: number }, now: number) => (c.kind === 'soon' ? 1 : (c.expiresAt - now) / (20 * 60_000))

export function Qr({ text, label }: { text: string; label: string }) {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  const n = q.getModuleCount()
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`
  return <svg class="qr" viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={label} shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d={d} /></svg>
}

export function Dialog(p: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} aria-labelledby={id} onClose={p.onClose} onClick={e => { if (e.target === ref.current) ref.current!.close() }}>
    <div class="sheet">
      <header><h2 id={id}>{p.title}</h2><button type="button" class="round" aria-label={t('close')} onClick={() => ref.current!.close()}><Icon name="x" size={20} /></button></header>
      {p.children}
    </div>
  </dialog>
}

/** The welcome for new people, and later each update with its patch notes. */
export function SplashScreen({ splash, onClose }: { splash: NonNullable<Splash>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), { run } = useUi(), me = useLive().state!.me, update = splash === 'welcome' ? null : splash
  useEffect(() => { ref.current!.showModal() }, [])
  return <dialog ref={ref} class="splash" aria-labelledby={id} onClose={() => { onClose(); void run(() => api('PUT', '/splash/seen', { id: update?.id ?? '' })) }}>
    <div>
      <Hero of={me} fuel={1} />
      {update && <b class="version">v{update.version}</b>}
      <h1 id={id}>{update ? update.title : t('splash_title')}</h1>
      {update ? update.body && <p class="notes" tabIndex={0}>{update.body}</p>
        : <ul>{([['map', 'splash_1'], ['alarm', 'splash_2'], ['users', 'splash_3']] as [IconName, Key][]).map(([icon, k]) => <li key={k}><Icon name={icon} size={22} /><span>{t(k)}</span></li>)}</ul>}
      <button class="primary" autofocus onClick={() => ref.current!.close()}>{t(update ? 'splash_ok' : 'splash_go')}</button>
    </div>
  </dialog>
}

/** One choice out of a few: as a segmented control, or as chips when labels come from users. */
export function Choice<T extends string | number>(p: { legend: string; options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void; hint?: string; chips?: boolean }) {
  const name = useId()
  return <fieldset><legend>{p.legend}</legend>
    <div class={p.chips ? 'chips' : 'seg'}>{p.options.map(o => <label class="pick"><input type="radio" name={name} checked={p.value === o.value} onChange={() => p.onChange(o.value)} /><span>{o.label}</span></label>)}</div>
    {p.hint && <p class="hint">{p.hint}</p>}
  </fieldset>
}
export function Field(p: { label: string; hint?: string; children: ComponentChildren }) {
  return <label class="field"><span>{p.label}</span>{p.children}{p.hint && <small>{p.hint}</small>}</label>
}
export function AreaSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Field label={t('where')}><select value={value} onChange={e => onChange(e.currentTarget.value)}>
    {areas.map(a => <option value={a.slug}>{areaName(a)}: {areaWhere(a)}</option>)}
  </select></Field>
}
/** Remembers a choice on this device. */
export function useStored(key: string, fallback: string, allowed: string[]) {
  const [v, set] = useState(() => { const s = localStorage.getItem(key); return s && allowed.includes(s) ? s : fallback })
  return [v, (n: string) => { localStorage.setItem(key, n); set(n) }] as const
}

/** The area picked last, or the first one if that is gone. Empty while there are none. */
export function useArea() {
  const [v, set] = useStored('area', '', areas.map(a => a.slug))
  return [areas.some(a => a.slug === v) ? v : areas[0]?.slug ?? '', set] as const
}
export const NoAreas = () => <p class="empty">{t('no_areas')}</p>

/** A settings line: icon, label, optional value. Becomes a button, a link or a switch. */
export function Row(p: { icon: IconName; label: string; value?: string; to?: string; href?: string; onClick?: () => void; on?: boolean; danger?: boolean }) {
  const inner = <><Icon name={p.icon} /><span><b>{p.label}</b>{p.value && <small>{p.value}</small>}</span>{p.on === undefined ? <Icon name="next" /> : <i class="switch" />}</>
  const cls = p.danger ? 'row danger' : 'row'
  return <li>{p.to ? <Link class={cls} to={p.to}>{inner}</Link> : p.href ? <a class={cls} href={p.href}>{inner}</a>
    : <button type="button" class={cls} role={p.on === undefined ? undefined : 'switch'} aria-checked={p.on} onClick={p.onClick}>{inner}</button>}</li>
}

/** Slide to the end to confirm, so a pocket cannot do it. A real range input: arrow keys and screen readers work too, and Enter confirms at once. */
export function Slide({ label, icon, onDone }: { label: string; icon: IconName; onDone: () => unknown }) {
  const [v, setV] = useState(0), from = useRef<number | null>(null)
  const done = async () => { from.current = null; setV(100); await onDone(); setV(0) }
  return <div class="slide-to" style={{ '--v': v / 100 }}>
    <span aria-hidden="true">{label}</span><i aria-hidden="true"><Icon name={icon} size={24} /></i>
    <input type="range" min="0" max="100" step="5" value={v} aria-label={label}
      onPointerDown={() => { from.current = v }}
      onInput={e => {
        const n = e.currentTarget.valueAsNumber
        // A tap on the far end makes some browsers jump there. That is no sliding.
        if (from.current !== null && Math.abs(n - from.current) > 60) { e.currentTarget.value = String(v); return }
        if (from.current !== null) from.current = n
        setV(n)
      }}
      onChange={e => { if (e.currentTarget.valueAsNumber >= 95) void done(); else if (from.current !== null) { from.current = null; e.currentTarget.value = '0'; setV(0) } }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void done() } }} />
  </div>
}

/** `start` is what is picked first. Without it there is nothing to pick: whoever scanned the code at a spot stands there. */
export function CheckinForm({ area, start, onDone }: { area?: string; start?: 'here' | 'soon'; onDone: () => void }) {
  const [kind, setKind] = useState(start ?? 'here')
  const { state } = useLive(), { run } = useUi()
  const [stored, setArea] = useArea()
  const [picked, setPicked] = useState(area)
  const [minutes, setMinutes] = useState<number>(10)
  const [visibility, setVisibility] = useState<Visibility>(state!.checkin?.visibility ?? state!.me.lastVisibility)
  const [busy, setBusy] = useState(false), [doubt, setDoubt] = useState<ReturnType<typeof tooFast>>(null), user = state!.me.id
  const slug = picked ?? stored, pick = (v: string) => { setPicked(v); setArea(v); setDoubt(null) }
  if (!areas.length) return <NoAreas />
  const send = async (sure = false) => {
    const odd = kind === 'here' && !sure ? tooFast(user, slug) : null
    if (odd) return setDoubt(odd)
    setBusy(true)
    if (await run(() => api('POST', '/checkin', { area: slug, kind, minutes, visibility }))) { if (kind === 'here') { arrivedAt(user, slug); struck.at = Date.now() } onDone() }
    setBusy(false)
  }
  return <form onSubmit={e => { e.preventDefault(); void send() }}>
    <div class="mapbox"><VenueMap close selected={slug} counts={state!.counts} onPick={pick} /></div>
    <AreaSelect value={slug} onChange={pick} />
    {start && <Choice legend={t('when')} value={kind} onChange={k => { setKind(k); setDoubt(null) }} options={[{ value: 'here', label: t('when_now') }, { value: 'soon', label: t('when_in5') }]} />}
    {kind === 'here' && <Choice legend={t('how_long')} value={minutes} onChange={setMinutes} options={DURATIONS.map(n => ({ value: n, label: t('minutes', { n }) }))} />}
    <Choice legend={t('seen_by')} value={visibility} onChange={setVisibility} hint={t(`vis_${visibility}_hint` as Key)}
      options={VISIBILITIES.map(v => ({ value: v, label: t(`vis_${v}` as Key) }))} />
    {doubt ? <div class="card doubt" role="alert" ref={show}><p><b>{t('fast_title')}</b></p><p>{t(doubt.minutes === 1 ? 'fast_one' : 'fast_n', { area: placeOf(doubt.area), n: doubt.minutes, m: doubt.metres })}</p>
      <div class="two"><button type="button" class="primary" disabled={busy} onClick={() => send(true)}>{t('fast_yes')}</button><button type="button" onClick={() => setDoubt(null)}>{t('fast_no')}</button></div></div>
      : kind === 'here' ? <Slide label={t('slide_in')} icon="flame" onDone={() => send()} /> : <button class="primary" disabled={busy}>{t('going_soon')}</button>}
  </form>
}

export const Tags = ({ tags }: { tags: string[] }) => tags.length ? <ul class="tags">{tags.map(x => <li>{t(x as Key)}</li>)}</ul> : null

/** With the logo of the event it stands for. */
export const Stamp = ({ of }: { of: Profile }) => of.was40c3 ? <p class="stamp"><Art svg={EVENT.logo} />{t('was_there')}</p> : null

/** The card at the top of a profile: lighter, name, and what goes under it. */
export const Pass = ({ of, lighter, children }: { of: Profile; lighter: ComponentChildren; children?: ComponentChildren }) => <section class="pass"><p class="strip"><span>Model Citizen</span><Art svg={star} /></p>
  <div class="who me"><Art svg={skyline} cls="skyline" />{lighter}<div><h1>{of.handle}</h1><RoleTag of={of} />{of.pronouns && <p>{of.pronouns}</p>}{children}</div></div>
  <Stamp of={of} /></section>
export const placeOf = (slug: string) => areaName(areaBySlug(slug))
