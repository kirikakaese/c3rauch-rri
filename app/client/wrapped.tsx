// The Wrapped: one coloured scene after the other, for oneself and for everyone together.
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { designText, isDrawing } from '../shared/lighter.ts'
import type { Everyone, Wrapped } from '../shared/model.ts'
import skyline from './40c3/Pattern0.svg?raw'
import { api, areaBySlug, useLive, useUi } from './app.ts'
import { type Key, lang, t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { num } from './map.tsx'
import { Bars, COMPANY } from './pages.tsx'
import { type Fact, SharePicture } from './share.tsx'
import { Art, Choice, designOf, Lighter, Link, placeOf } from './ui.tsx'

const big = (n: number) => n.toLocaleString(lang)
const best = <T extends { n: number | null }>(days: T[]) => days.reduce((a, b) => (b.n ?? 0) > (a.n ?? 0) ? b : a)
/** A king size cigarette is 84 mm long. */
const row = (n: number) => t(n >= 20 ? 'w_packs' : 'w_long', { packs: big(Math.round(n / 20)), m: (n * .084).toLocaleString(lang, { maximumFractionDigits: n < 120 ? 1 : 0 }) })

/** Text on top, people on the street below. Without a colour it is night. */
const Scene = ({ color, n, title, text, children }: { color?: 'teal' | 'pink' | 'orange' | 'lilac' | 'yellow' | 'green'; n?: string; title: string; text?: ComponentChildren; children?: ComponentChildren }) =>
  <section class={`scene ${color ?? 'night'}`}><Art svg={skyline} cls="skyline" />
    <div>{n && <strong class={n.length > 5 ? 'long' : ''}>{n}</strong>}<h2>{title}</h2>{text && <p>{text}</p>}</div>{children}</section>
const Line = ({ children }: { children: ComponentChildren }) => <div class="lineup">{children}</div>

/** The 40C3 design, for everyone who was there. */
function Gift() {
  const { me } = useLive().state!, { run } = useUi(), d = designOf(me), lighter = designText({ ...d, art: '40c3' }), on = d.art === '40c3'
  return me.was40c3 && <Scene color="yellow" title={t('gift')} text={t(on ? 'gift_on' : 'gift_text')}>
    {!on && <button class="wide" onClick={() => (!isDrawing(d.art) || confirm(t('gift_confirm'))) && void run(() => api('PUT', '/me/lighter', { lighter }))}>{t('gift_wear')}</button>}
    <Line><Lighter of={{ handle: me.handle, lighter }} lit fuel={1} /></Line></Scene>
}

function Mine({ w }: { w: Wrapped }) {
  const { me } = useLive().state!, mine = w.days.reduce((n, d) => n + d.n, 0), smoked: Fact = [mine, t('w_smoked')]
  const facts: Fact[] = [[w.checkins, t('w_checkins')], [w.spot && placeOf(w.spot.area), t('w_spot')], [w.met, t('share_met')], [w.coming, t('w_coming')], [w.meets, t('plans')]]
  return <>
    <Scene title={t('w_hello', { who: me.handle })} text={t('w_hello_text')}><Line><Lighter of={me} lit fuel={.6} /></Line></Scene>
    {mine > 0 && <Scene n={big(mine)} title={t('w_smoked')} text={row(mine)}><Bars days={w.days} mark={best(w.days).day} /></Scene>}
    {w.spot && <Scene color="teal" n={num(areaBySlug(w.spot.area))} title={t('w_spot_is', { area: placeOf(w.spot.area) })} text={t('w_spot_n', { n: w.spot.n, max: w.checkins })}><Line><Lighter of={me} lit /></Line></Scene>}
    {w.met > 0 && <Scene color="pink" n={big(w.met)} title={t('share_met')} text={t('w_met_text')}><Line>{w.lighters.map(l => <Lighter key={l} of={{ handle: '', lighter: l }} lit />)}</Line></Scene>}
    {w.alerts + w.coming > 0 && <Scene color="orange" n={big(w.alerts + w.coming)} title={t('w_company')} text={t('w_company_n', { alerts: w.alerts, coming: w.coming })}><Line><Lighter of={me} lit />{COMPANY.slice(0, w.coming ? 2 : 0).map(o => <Lighter key={o.lighter} of={o} />)}</Line></Scene>}
    {w.meets > 0 && <Scene color="lilac" n={big(w.meets)} title={t('plans')} text={t('w_meets_text')}><Line>{[me, ...COMPANY.slice(0, 3)].map((o, i) => <Lighter key={i} of={o} lit />)}</Line></Scene>}
    <Gift />
    <SharePicture key="me" title={me.handle} sub={t('share_was')} lighter={me} facts={facts} extra={mine ? smoked : undefined} file="kippr-40c3" />
  </>
}

function All({ e }: { e: Everyone }) {
  const { me } = useLive().state!, order = [e.spots[1], e.spots[0], e.spots[2]], company = (e.alerts ?? 0) + (e.coming ?? 0)
  const facts: Fact[] = [[e.people, t('w_people')], [e.smoked, t('w_smoked')], [e.clinks, t('w_clinks')], [e.spots[0] ? placeOf(e.spots[0].area) : null, t('w_top')], [e.checkins, t('w_checkins')]]
  return <>
    <Scene n={big(e.people)} title={t('w_people')} text={t(e.groups === 1 ? 'w_groups_one' : 'w_groups', { n: e.groups })}><Line>{[...COMPANY.slice(0, 2), me, ...COMPANY.slice(2, 4)].map((o, i) => <Lighter key={i} of={o} lit />)}</Line></Scene>
    {e.smoked !== null && <Scene n={big(e.smoked)} title={t('w_all_smoked')} text={row(e.smoked)}><Bars days={e.days} mark={best(e.days).day} /></Scene>}
    {e.spots.length > 0 && <Scene color="teal" title={t('w_top_is', { area: placeOf(e.spots[0]!.area) })} text={t('w_top_n', { n: big(e.checkins ?? 0) })}>
      <ol class="podium">{order.map((s, i) => s && <li key={s.area} class={'p' + [2, 1, 3][i]}><b>{t('w_visits', { n: big(s.n) })}</b><Lighter of={COMPANY[i]!} lit /><i>{num(areaBySlug(s.area))}</i></li>)}</ol></Scene>}
    {!!e.clinks && <Scene color="pink" n={big(e.clinks)} title={t('w_clinks')} text={t('w_clinks_text')}><div class="lineup cheers"><Lighter of={COMPANY[3]!} lit /><Lighter of={COMPANY[1]!} lit /></div></Scene>}
    {company > 0 && <Scene color="orange" n={big(company)} title={t('w_company')} text={t('w_company_all', { alerts: e.alerts === null ? '?' : big(e.alerts), coming: e.coming === null ? '?' : big(e.coming) })}><Line>{COMPANY.slice(0, 4).map((o, i) => <Lighter key={i} of={o} lit={!!i} />)}</Line></Scene>}
    {!!e.meets && <Scene color="lilac" n={big(e.meets)} title={t('plans')} text={t('w_meets_text')}><Line>{COMPANY.map((o, i) => <Lighter key={i} of={o} lit />)}</Line></Scene>}
    <p class="hint">{t('w_all_hint')}</p>
    <SharePicture key="all" title={t('w_all_us')} sub={t('w_all_sub')} lighter={{ handle: '', lighter: 'green.steel.40c3' }} facts={facts} file="kippr-40c3-alle" />
  </>
}

export function WrappedPage() {
  const [w, setW] = useState<Wrapped | null>(null), [early, setEarly] = useState(false), [tab, setTab] = useState<'me' | 'all'>('me')
  useEffect(() => { api('GET', '/wrapped').then(setW, () => setEarly(true)) }, [])
  const nothing = w && !w.days.some(d => d.n) && !w.checkins && !w.alerts && !w.coming && !w.meets && !w.met
  return <><header class="top"><Link class="round" to="/stats" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('wrapped')}</h1></header>
    {!w ? <p>{t(early ? 'wrapped_early' : 'loading')}</p> : <>
      <Choice legend={t('w_whose')} value={tab} onChange={setTab} options={[{ value: 'me', label: t('w_me') }, { value: 'all', label: t('w_everyone') }]} />
      <div class="scenes">{tab === 'all' ? <All e={w.everyone} /> : nothing ? <><p class="empty">{t('wrapped_none')}</p><Gift /></> : <Mine w={w} />}</div>
      <p class="hint">{t('w_end')}</p></>}</>
}
