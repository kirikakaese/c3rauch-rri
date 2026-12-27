import type { ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import qrcode from 'qrcode-generator'
import type { Profile, Visibility } from '../shared/model.ts'
import { DURATIONS, VISIBILITIES } from '../shared/model.ts'
import { api, areas, go, useLive, useUi } from './app.ts'
import { areaName, areaWhere, type Key, t } from './i18n.ts'

export function Link(p: { to: string; class?: string; current?: boolean; children: ComponentChildren }) {
  return <a href={'/app' + p.to} class={p.class} aria-current={p.current ? 'page' : undefined} onClick={e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    go(p.to)
  }}>{p.children}</a>
}

const COLORS = ['#c98f45', '#e8541f', '#f7f5ef', '#a5a198', '#8a7a4c']
/** Mirrored 5x5 pattern from the handle. No uploads, nothing to moderate. */
export function Avatar({ handle }: { handle: string }) {
  let h = 2166136261
  for (const c of handle.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507) ^ (h >>> 13)
  const cells = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++)
    if ((h >>> (y * 3 + Math.min(x, 4 - x))) & 1) cells.push(<rect x={x + 1} y={y + 1} width="1.02" height="1.02" />)
  return <svg class="avatar" viewBox="0 0 7 7" aria-hidden="true"><rect width="7" height="7" fill="#2b2719" /><g fill={COLORS[(h >>> 20) % COLORS.length]}>{cells}</g></svg>
}

/** The countdown is a cigarette that burns down. */
export function Cigarette({ left }: { left: number }) {
  const paper = Math.max(0, Math.min(1, left)) * 74
  return <svg class="cig" viewBox="0 0 100 7" preserveAspectRatio="none" aria-hidden="true">
    <rect width="20" height="7" fill="#c98f45" /><rect x="20" width={paper} height="7" fill="#f7f5ef" stroke="#c9c5b8" stroke-width=".3" />
    <rect x={20 + paper} width="1.8" height="7" fill="#c8370a" /><rect x={21.8 + paper} width="4" height="7" fill="#a5a198" />
  </svg>
}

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
      <header><h2 id={id}>{p.title}</h2><button type="button" class="plain" onClick={() => ref.current!.close()}>{t('close')}</button></header>
      {p.children}
    </div>
  </dialog>
}

export function Choice<T extends string | number>(p: { legend: string; options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void; hint?: string }) {
  const name = useId()
  return <fieldset><legend>{p.legend}</legend>
    <div class="choices">{p.options.map(o => <label class="chip"><input type="radio" name={name} checked={p.value === o.value} onChange={() => p.onChange(o.value)} /><span>{o.label}</span></label>)}</div>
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

export function CheckinForm({ area, kind, onDone }: { area?: string; kind: 'here' | 'soon'; onDone: () => void }) {
  const { state } = useLive(), { run } = useUi()
  const [stored, setArea] = useStored('area', areas[0]!.slug, areas.map(a => a.slug))
  const [minutes, setMinutes] = useState<number>(20)
  const [visibility, setVisibility] = useState<Visibility>(state!.checkin?.visibility ?? state!.me.lastVisibility)
  const [busy, setBusy] = useState(false)
  const slug = area ?? stored
  return <form onSubmit={async e => {
    e.preventDefault()
    setBusy(true)
    if (await run(() => api('POST', '/checkin', { area: slug, kind, minutes, visibility }))) onDone()
    setBusy(false)
  }}>
    {!area && <AreaSelect value={slug} onChange={setArea} />}
    {kind === 'here' && <Choice legend={t('how_long')} value={minutes} onChange={setMinutes} options={DURATIONS.map(n => ({ value: n, label: t('minutes', { n }) }))} />}
    <Choice legend={t('seen_by')} value={visibility} onChange={setVisibility} hint={t(`vis_${visibility}_hint` as Key)}
      options={VISIBILITIES.map(v => ({ value: v, label: t(`vis_${v}` as Key) }))} />
    <button class="primary" disabled={busy}>{t(kind === 'here' ? 'checkin' : 'going_soon')}</button>
  </form>
}

export const Tags = ({ tags }: { tags: string[] }) => <ul class="tags">{tags.map(x => <li>{t(x as Key)}</li>)}</ul>

export function ProfileDialog({ p, action, onClose }: { p: Profile; action?: ComponentChildren; onClose: () => void }) {
  const { run } = useUi()
  const [reporting, setReporting] = useState(false), [reason, setReason] = useState('')
  return <Dialog title={p.handle} onClose={onClose}>
    <div class="who"><Avatar handle={p.handle} /><div>
      {p.pronouns && <p>{p.pronouns}</p>}{p.dect && <p>DECT <a href={'tel:' + p.dect}>{p.dect}</a></p>}
    </div></div>
    {p.bio && <p class="bio">{p.bio}</p>}
    <Tags tags={p.tags} />
    {action}
    {reporting ? <form onSubmit={async e => {
      e.preventDefault()
      if (await run(() => api('POST', '/reports', { userId: p.id, reason }), t('reported'))) setReporting(false)
    }}>
      <Field label={t('report_reason')}><textarea required minLength={3} maxLength={500} rows={3} value={reason} onInput={e => setReason(e.currentTarget.value)} /></Field>
      <button>{t('send_report')}</button>
    </form> : <div class="row">
      <button class="plain" onClick={() => setReporting(true)}>{t('report')}</button>
      <button class="plain" onClick={async () => {
        if (confirm(t('block_confirm', { who: p.handle })) && await run(() => api('POST', '/blocks', { userId: p.id }))) onClose()
      }}>{t('block')}</button>
    </div>}
  </Dialog>
}
