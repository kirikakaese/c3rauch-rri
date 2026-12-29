import { startRegistration } from '@simplewebauthn/browser'
import { useEffect, useState } from 'preact/hooks'
import { api, ApiError, begin, go, passkey, signedOut, useLive, useUi } from './app.ts'
import { date, lang, t } from './i18n.ts'
import * as push from './push.ts'
import { Icon } from './icons.tsx'
import { Choice, Dialog, Field, Hero, Lighter, Link, Logo, Qr } from './ui.tsx'

const register = async (options: any) => {
  try { return await startRegistration({ optionsJSON: options }) } catch { throw new ApiError('passkey_cancelled') }
}
const METHODS = () => [{ value: 'passkey', label: t('with_passkey') }, { value: 'password', label: t('with_password') }]

export function Codes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { run } = useUi()
  return <section><h1>{t('codes_title')}</h1><p>{t('codes_text')}</p>
    <ul class="codes">{codes.map(c => <li>{c}</li>)}</ul>
    <div class="two"><button onClick={() => run(() => navigator.clipboard.writeText(codes.join('\n')), t('copied'))}>{t('codes_copy')}</button>
      <button class="primary" onClick={onDone}>{t('codes_done')}</button></div></section>
}

type Secret = { flow: string; secret: string; uri: string }
function TotpSetup({ s, onCode }: { s: Secret; onCode: (code: string) => void }) {
  const [code, setCode] = useState('')
  return <form onSubmit={e => { e.preventDefault(); onCode(code) }}>
    <h2>{t('scan')}</h2><Qr text={s.uri} label={t('scan')} />
    <p><a href={s.uri}>{t('open_authenticator')}</a></p><p>{t('secret_manual')} <code>{s.secret}</code></p>
    <CodeInput value={code} onInput={setCode} /><button class="primary">{t('confirm_code')}</button>
  </form>
}
const CodeInput = ({ value, onInput }: { value: string; onInput: (v: string) => void }) => <Field label={t('totp_code')}>
  <input name="code" required inputMode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={value} onInput={e => onInput(e.currentTarget.value)} /></Field>

/** With `onUp` the form opens in place, so a scanned QR code or invite keeps its address. */
export function Welcome({ onUp, onIn }: { onUp?: () => void; onIn?: () => void }) {
  const [closed, setClosed] = useState(false)
  useEffect(() => { api('GET', '/config').then(c => setClosed(c.closed), () => {}) }, [])
  if (closed) return <div class="welcome"><header><h1>{t('bye_title')}</h1><Logo /></header><Hero of={{ handle: 'kippe' }} fuel={.15} /><p>{t('bye_out')}</p>
    <div class="stack"><button class="primary" onClick={onIn ?? (() => go('/signin'))}>{t('sign_in')}</button></div></div>
  return <div class="welcome"><header><h1>{t('welcome')}</h1><Logo /></header><p>{t('welcome_text')}</p><Hero of={{ handle: 'kippe' }} fuel={.9} />
    <div class="stack"><button class="primary" onClick={onUp ?? (() => go('/signup'))}>{t('sign_up')}</button><button onClick={onIn ?? (() => go('/signin'))}>{t('sign_in')}</button></div><p class="hint">{t('qr_foot')}</p></div>
}

export function SignUp({ onCodes }: { onCodes: (c: string[]) => void }) {
  const { run } = useUi()
  const [method, setMethod] = useState('passkey'), [handle, setHandle] = useState(''), [password, setPassword] = useState(''), [adult, setAdult] = useState(false)
  const [busy, setBusy] = useState(false)
  const act = async (f: () => Promise<unknown>) => { setBusy(true); await run(f); setBusy(false) }
  return <form onSubmit={e => {
    e.preventDefault()
    void act(async () => {
      if (method === 'password') return onCodes((await api('POST', '/signup/password', { handle, password, adult, lang })).codes)
      const { flow, options } = await api('POST', '/signup/passkey/options', { handle, adult })
      onCodes((await api('POST', '/signup/passkey/verify', { flow, response: await register(options), lang })).codes)
    })
  }}>
    <header class="mint"><Lighter of={{ handle }} fuel={1} lit={handle.length > 1} /><div><h1>{t('sign_up')}</h1><p class="hint">{t('your_lighter')}</p></div></header>
    <Field label={t('handle')} hint={t('handle_hint')}><input name="username" required minLength={2} maxLength={24} autocomplete="username" autocapitalize="none" spellcheck={false} value={handle} onInput={e => setHandle(e.currentTarget.value.trim())} /></Field>
    <Choice legend={t('method')} value={method} onChange={setMethod} options={METHODS()} />
    {method === 'password' && <Field label={t('password')} hint={t('password_hint')}><input name="password" type="password" required minLength={12} maxLength={256} autocomplete="new-password" value={password} onInput={e => setPassword(e.currentTarget.value)} /></Field>}
    <label class="check"><input type="checkbox" required checked={adult} onChange={e => setAdult(e.currentTarget.checked)} /><span>{t('adult')}</span></label>
    <button class="primary" disabled={busy}>{t('sign_up')}</button>
    <Link class="button plain" to="/signin">{t('sign_in')}</Link>
  </form>
}

export function SignIn() {
  const { run } = useUi()
  const [method, setMethod] = useState('passkey'), [handle, setHandle] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false)
  return <form onSubmit={async e => {
    e.preventDefault()
    setBusy(true)
    await run(async () => {
      if (method === 'passkey') {
        const { flow, options } = await api('POST', '/signin/passkey/options', {})
        await api('POST', '/signin/passkey/verify', { flow, response: await passkey(options) })
      } else await api('POST', '/signin/password', { handle, password: method === 'password' ? password : '', code })
      await begin()
      if (method === 'recovery') go('/me/security', true)
    })
    setBusy(false)
  }}>
    <h1>{t('sign_in')}</h1>
    <Choice chips legend={t('method')} value={method} onChange={setMethod} options={[...METHODS(), { value: 'recovery', label: t('passkey_lost') }]} />
    {method !== 'passkey' && <Field label={t('handle')}><input name="username" required maxLength={24} autocomplete="username" autocapitalize="none" spellcheck={false} value={handle} onInput={e => setHandle(e.currentTarget.value.trim())} /></Field>}
    {method === 'password' && <Field label={t('password')}><input name="password" type="password" required maxLength={256} autocomplete="current-password" value={password} onInput={e => setPassword(e.currentTarget.value)} /></Field>}
    {method !== 'passkey' && <Field label={t(method === 'password' ? 'code_any' : 'recovery_code')} hint={method === 'recovery' ? `${t('password_account_hint')} ${t('recovery_hint')}` : undefined}>
      <input name="code" required={method === 'recovery'} maxLength={40} autocomplete="one-time-code" autocapitalize="none" value={code} onInput={e => setCode(e.currentTarget.value)} /></Field>}
    <button class="primary" disabled={busy}>{t('sign_in')}</button>
    <Link class="button plain" to="/signup">{t('sign_up')}</Link>
  </form>
}

export function Reauth({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { run } = useUi(), { hasPassword, hasTotp } = useLive().state!.me, [code, setCode] = useState(''), [password, setPassword] = useState('')
  return <Dialog title={t('reauth')} onClose={onClose}>
    <button class="primary wide" onClick={() => run(async () => {
      const { flow, options } = await api('POST', '/account/reauth/options', {})
      await api('POST', '/account/reauth/passkey', { flow, response: await passkey(options) })
      onDone()
    })}>{t('reauth_passkey')}</button>
    {hasPassword && !hasTotp && <form onSubmit={e => { e.preventDefault(); void run(async () => { await api('POST', '/account/reauth/password', { password }); onDone() }) }}>
      <Field label={t('password')}><input type="password" required maxLength={256} autocomplete="current-password" value={password} onInput={e => setPassword(e.currentTarget.value)} /></Field><button>{t('reauth_password')}</button></form>}
    {hasTotp && <form onSubmit={e => { e.preventDefault(); void run(async () => { await api('POST', '/account/reauth/totp', { code }); onDone() }) }}>
      <CodeInput value={code} onInput={setCode} /><button>{t('confirm_code')}</button></form>}
  </Dialog>
}

type Info = { passkeys: { id: string; createdAt: number }[]; sessions: { id: string; label: string; createdAt: number; current: boolean }[]; codesLeft: number }
export function Security() {
  const { me } = useLive().state!, { run } = useUi()
  const [info, setInfo] = useState<Info | null>(null), [codes, setCodes] = useState<string[] | null>(null), [secret, setSecret] = useState<Secret | null>(null), [password, setPassword] = useState('')
  const load = async () => setInfo(await api('GET', '/account/security'))
  useEffect(() => { void run(load) }, [])
  const act = (f: () => Promise<unknown>, done?: string) => run(async () => { await f(); await load() }, done)
  if (codes) return <Codes codes={codes} onDone={() => setCodes(null)} />
  if (secret) return <TotpSetup s={secret} onCode={code => act(async () => { await api('POST', '/account/totp/confirm', { flow: secret.flow, code }); setSecret(null) }, t('saved'))} />
  if (!info) return <p>{t('loading')}</p>
  const forgetPush = async () => { if (push.enabled()) await push.disable().catch(() => {}); localStorage.removeItem('push') }
  return <>
    <header class="top"><Link class="round" to="/me" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('security')}</h1></header>
    <section class="card"><h2>{t('passkeys')}</h2><ul class="list">{info.passkeys.map(p => <li><span>{t('passkey_added', { date: date(p.createdAt) })}</span><button onClick={() => act(() => api('DELETE', '/account/passkeys/' + p.id))}>{t('remove')}</button></li>)}</ul>
      <button onClick={() => act(async () => {
        const { flow, options } = await api('POST', '/account/passkeys/options', {})
        await api('POST', '/account/passkeys', { flow, response: await register(options) })
      }, t('saved'))}>{t('passkey_add')}</button></section>
    {me.hasPassword && <section class="card"><h2>{t('password_change')}</h2><form class="inline" onSubmit={e => { e.preventDefault(); void act(async () => { await api('POST', '/account/password', { password }); setPassword('') }, t('saved')) }}>
      <Field label={t('new_password')} hint={t('password_hint')}><input type="password" required minLength={12} maxLength={256} autocomplete="new-password" value={password} onInput={e => setPassword(e.currentTarget.value)} /></Field><button>{t('save')}</button></form>
    </section>}
    {me.hasPassword && <section class="card"><h2>{t('totp')}</h2><p class="hint">{t(me.hasTotp ? 'totp_is_on' : 'totp_is_off')}</p>
      <button onClick={() => run(async () => setSecret(await api('POST', '/account/totp', {})))}>{t(me.hasTotp ? 'totp_change' : 'totp_on')}</button>
      {me.hasTotp && <button class="plain" onClick={() => confirm(t('totp_off_confirm')) && void act(() => api('DELETE', '/account/totp'), t('saved'))}>{t('totp_off')}</button>}</section>}
    <section class="card"><h2>{t('codes_left', { n: info.codesLeft })}</h2><button onClick={() => act(async () => setCodes((await api('POST', '/account/recovery', {})).codes))}>{t('codes_new')}</button></section>
    <section class="card"><h2>{t('sessions')}</h2><ul class="list">{info.sessions.map(s => <li><div><b>{s.label}</b><p class="muted">{s.current ? t('this_device') : t('since', { date: date(s.createdAt) })}</p></div>
      {!s.current && <button onClick={() => act(() => api('DELETE', '/account/sessions/' + s.id))}>{t('sign_out_device')}</button>}</li>)}</ul></section>
    <div class="two"><button onClick={() => run(async () => { await forgetPush(); await api('POST', '/signout', {}); signedOut(); go('/') })}>{t('sign_out')}</button>
      <button class="danger" onClick={() => confirm(t('delete_confirm')) && run(async () => { await api('DELETE', '/account/me'); localStorage.removeItem('push'); signedOut(); go('/') })}>{t('delete_account')}</button></div>
  </>
}
