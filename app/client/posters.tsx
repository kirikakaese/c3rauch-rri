// QR codes to show or print, in the 40C3 design (CC0, https://events.ccc.de/congress/2026/infos/styleguide/).
import { useRef, useState } from 'preact/hooks'
import swirl from './40c3/Icon_Swirl.svg?raw'
import logo from './40c3/40C3_Logo_A.svg?raw'
import ruler from './40c3/Lines3.svg?raw'
import cross from './40c3/Square1.svg?raw'
import half from './40c3/Square2.svg?raw'
import corners from './40c3/Square3.svg?raw'
import star from './40c3/Star.svg?raw'
import { areas } from './app.ts'
import { areaName, areaWhere, t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { Field, Lighter, Link, Qr } from './ui.tsx'

const Art = ({ svg, cls }: { svg: string; cls: string }) => <i class={cls} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />

/** One code to sign up, one per area to check in. The area codes also work for people without an account. */
export function QrSheets() {
  const [pick, setPick] = useState(''), [light, setLight] = useState(false), box = useRef<HTMLDivElement>(null)
  const sheets = [{ id: '', head: t('qr_signup_head'), title: t('qr_signup'), text: t('qr_signup_text'), path: '/signup' },
    ...areas.map(a => ({ id: a.slug, head: t('qr_area_head'), title: areaName(a), text: areaWhere(a), path: '/a/' + a.slug }))]
  const shown = sheets.some(s => s.id === pick) ? pick : ''
  const print = (all: boolean) => { box.current!.classList.toggle('all', all); window.print() }
  return <>
    <header class="top"><Link class="round" to="/admin" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('qr_codes')}</h1></header>
    <Field label={t('qr_pick')} hint={t(shown ? 'qr_area_hint' : 'qr_signup_hint')}><select value={shown} onChange={e => setPick(e.currentTarget.value)}>
      {sheets.map(s => <option key={s.id} value={s.id}>{s.id ? `${t('checkin')}: ${s.title}` : s.title}</option>)}</select></Field>
    <label class="check"><input type="checkbox" checked={light} onChange={e => setLight(e.currentTarget.checked)} /><span>{t('qr_light')}</span></label>
    <div class="stack"><button class="primary" onClick={() => print(false)}>{t('qr_print')}</button><button onClick={() => print(true)}>{t('qr_print_all', { n: sheets.length })}</button></div>
    <p class="hint">{t('qr_print_hint')}</p>
    <div class={light ? 'posters light' : 'posters'} ref={box}>{sheets.map(s => {
      const url = location.origin + '/app' + s.path
      return <section key={s.id} class={s.id === shown ? 'poster shown' : 'poster'}><div class="a4">
        <header><h2>{s.head}</h2><Art svg={logo} cls="logo" /></header>
        <div class="place"><h3>{s.title}</h3><p>{s.text}</p></div>
        <div class="scan"><div class="frame"><b>{t(s.id ? 'checkin' : 'sign_up')}</b><Qr text={url} label={url} /></div>
          <aside><div class="citizen"><Lighter of={{ handle: 'kippe', lighter: 'green.steel.plain' }} fuel={.9} lit /></div><Art svg={cross} cls="deco" /><Art svg={half} cls="deco" /><Art svg={swirl} cls="deco" /></aside></div>
        <p class="say">{t(s.id ? 'qr_scan_area' : 'qr_scan_signup')}</p>
        <div class="line"><Art svg={ruler} cls="ruler" /><Art svg={star} cls="deco" /><Art svg={corners} cls="deco" /></div>
        <footer><b>{url.replace(/^https?:\/\//, '')}</b><span>{t('qr_foot')}</span></footer>
      </div></section>
    })}</div>
  </>
}
