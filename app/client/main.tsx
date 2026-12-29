import { render } from 'preact'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Splash } from '../shared/model.ts'
import { begin, go, type Ui, UiContext, useLive, useOutdated, useRoute } from './app.ts'
import { Codes, Reauth, Security, SignIn, SignUp, Welcome } from './auth.tsx'
import { LighterForm } from './designer.tsx'
import { errorText, type Key, lang, setLang, t } from './i18n.ts'
import { Admin, AfterSmoke, AlertPage, ClinkWatch, AreaLanding, Areas, CollectionPage, Goodbye, Group, Groups, Invite, MePage, News, Now, ProfilePage, Privacy, ProfileForm, Stats } from './pages.tsx'
import { WrappedPage } from './wrapped.tsx'
import { QrSheets } from './posters.tsx'
import { MapEditor } from './spots.tsx'
import { NumbersPage, StatusPage } from './status.tsx'
import { NowBar } from './bar.tsx'
import { isThere } from './now.ts'
import { Tour } from './tour.tsx'
import * as push from './push.ts'
import { Icon, type IconName } from './icons.tsx'
import { Defs, Link, Logo, SplashScreen } from './ui.tsx'
import './style.css'

type Toast = { text: string; retry?: () => void }

function App() {
  const live = useLive(), path = useRoute(), outdated = useOutdated()
  const [toast, setToast] = useState<Toast | null>(null), [codes, setCodes] = useState<string[] | null>(null)
  const [reauth, setReauth] = useState<(() => void) | null>(null)
  const timer = useRef(0), toastBox = useRef<HTMLDivElement>(null)
  // A popover sits above open dialogs. Re-showing it puts it on top again.
  useEffect(() => { toastBox.current?.hidePopover?.(); if (toast) toastBox.current?.showPopover?.() }, [toast])

  const run = useCallback<Ui['run']>(async (action, done) => {
    const show = (x: Toast | null) => {
      clearTimeout(timer.current)
      setToast(x)
      if (x && !x.retry) timer.current = window.setTimeout(() => setToast(null), 6000)
    }
    try {
      await action()
      show(done ? { text: done } : null)
      return true
    } catch (e) {
      const code = (e as Error).message
      if (code === 'reauth') setReauth(() => () => { setReauth(null); void run(action, done) })
      else show({ text: errorText(code), ...(code === 'offline' && { retry: () => void run(action, done) }) })
      return false
    }
  }, [])

  const signedIn = !!live.state
  useEffect(() => { if (signedIn && push.enabled()) void push.subscribe().catch(() => {}) }, [signedIn])
  // Only when the home screen opens, so it never covers what someone is doing.
  const [splash, setSplash] = useState<Splash>(null), [, setToured] = useState(0)
  // Also when an update arrives while the app is open: installed apps are rarely reloaded.
  const due = live.state?.splash ?? null, dueId = due && (due === 'welcome' ? due : due.id)
  useEffect(() => { if (signedIn && !codes && /^\/(signin|signup)?$/.test(path)) setSplash(due) }, [signedIn, codes, path, dueId])
  // Every section has its own colour, set in style.css.
  const first = path.split('/')[1]!, section = !signedIn ? 'now' : first === 'a' ? 'areas' : first === 'i' ? 'groups' : first === 'p' ? 'me' : /^(areas|alert|groups|stats|me|news|admin)$/.test(first) ? first : 'now'
  useLayoutEffect(() => { document.documentElement.dataset.page = section }, [section])
  useEffect(() => { document.title = 'Kippr'; document.querySelector('main')?.focus({ preventScroll: true }) }, [path])

  const page = () => {
    if (codes) return <Codes codes={codes} onDone={() => { setCodes(null); void begin() }} />
    if (path === '/privacy') return <Privacy />
    if (path === '/status') return <StatusPage />
    if (path === '/numbers') return <NumbersPage />
    if (!live.ready) return <p>{t('loading')}</p>
    if (!live.state) {
      if (path === '/signup') return <SignUp onCodes={setCodes} />
      if (path === '/signin') return <SignIn />
      // Deep links keep their address and open after signing in.
      return live.online ? <Entry onCodes={setCodes} deep={/^\/[ai]\//.test(path)} /> : <p>{t('offline')}</p>
    }
    const [, a, b] = path.split('/')
    if (live.state.closed && !/^(news|stats|me|p|admin)$/.test(a!)) return <Goodbye />
    if (path === '/' || a === 'signin' || a === 'signup') return <Now />
    if (path === '/areas') return <Areas />
    if (a === 'a' && b) return <AreaLanding slug={b} />
    if (path === '/alert') return <AlertPage />
    if (path === '/groups') return <Groups />
    if (a === 'groups' && b) return <Group key={b} id={b} />
    if (a === 'i' && b) return <Invite token={b} />
    if (a === 'p' && b) return <ProfilePage key={b} id={b} />
    if (path === '/news') return <News />
    if (path === '/stats/wrapped') return <WrappedPage />
    if (path === '/stats') return <Stats />
    if (path === '/me') return <MePage />
    if (path === '/me/edit') return <ProfileForm />
    if (path === '/me/lighter') return <LighterForm />
    if (path === '/me/collection') return <CollectionPage />
    if (path === '/me/security') return <Security />
    if (path === '/admin' && live.state.me.role) return <Admin />
    if (path === '/admin/qr' && live.state.me.role) return <QrSheets />
    if (path === '/admin/map' && live.state.me.role) return <MapEditor />
    return <><h1>{t('not_found')}</h1><Link to="/">{t('now')}</Link></>
  }
  const home = /^\/(signin|signup)?$/.test(path)
  const touring = signedIn && !codes && !due && !splash && !live.state!.closed && home && !localStorage.getItem('tour')
  const waiting = live.state?.alerts.filter(a => !a.mine && !a.myAnswer && !isThere(a, live.state!.checkin, Date.now())).length ?? 0
  return <UiContext.Provider value={{ run }}>
    {live.ready && !live.online && <p class="offline" role="status">{t('offline')}</p>}
    <div role="status" class="update-bar">{outdated && <><b>{t('new_version')}</b><button onClick={() => location.reload()}><Icon name="refresh" />{t('reload')}</button></>}</div>
    <Defs />
    <main tabIndex={-1}>{page()}</main>
    <footer>
      <Link to="/privacy">{t('privacy')}</Link><Link to="/status">{t('status')}</Link><Link to="/numbers">{t('as_title')}</Link><a href="/impressum.html">{t('legal')}</a><a href="/datenschutz.html">{t('legal_privacy')}</a>
      {!signedIn && <button class="plain" onClick={() => { setLang(lang === 'de' ? 'en' : 'de'); go(path, true); setToast(null); void begin() }}>{lang === 'de' ? 'English' : 'Deutsch'}</button>}
    </footer>
    {signedIn && !codes && <nav aria-label="Kippr"><Logo />{([['now', 'flame'], ['areas', 'map'], ['groups', 'users'], ['stats', 'chart'], ['me', 'user']] as [Key, IconName][]).filter(([k]) => !live.state!.closed || /^(now|stats|me)$/.test(k)).map(([k, icon]) => {
      const to = k === 'now' ? '/' : '/' + k
      return <Link key={k} class={'to-' + k} to={to} current={k === 'now' ? /^\/(signin|signup|alert)?$/.test(path) : path.startsWith(to)}><Icon name={icon} size={22} /><span>{t(k)}</span>{k === 'now' && waiting > 0 && <b class="badge">{waiting}</b>}</Link>
    })}</nav>}
    {signedIn && !codes && !live.state!.closed && <NowBar path={home ? '/' : path} />}
    <div class="toasts" role="status" popover="manual" ref={toastBox}>{toast && <div class="toast"><span>{toast.text}</span>{toast.retry
      ? <button onClick={toast.retry}>{t('retry')}</button> : <button class="plain" onClick={() => setToast(null)}>{t('close')}</button>}</div>}</div>
    {splash && live.state && <SplashScreen splash={splash} onClose={() => setSplash(null)} />}
    {live.state && !codes && !splash && !touring && <><AfterSmoke /><ClinkWatch /></>}
    {touring && <Tour onClose={() => { localStorage.setItem('tour', '1'); setToured(n => n + 1) }} />}
    {reauth && live.state && <Reauth onDone={reauth} onClose={() => setReauth(null)} />}
  </UiContext.Provider>
}

/** Someone who scanned a QR code or opened an invite signs in on the spot, so the link is not lost. */
function Entry({ deep, onCodes }: { deep: boolean; onCodes: (c: string[]) => void }) {
  const [mode, setMode] = useState<'up' | 'in' | null>(null)
  if (!deep) return <Welcome />
  if (mode === 'up') return <SignUp onCodes={onCodes} />
  if (mode === 'in') return <SignIn />
  return <Welcome onUp={() => setMode('up')} onIn={() => setMode('in')} />
}

setLang(lang)
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' })
void begin()
render(<App />, document.getElementById('root')!)
