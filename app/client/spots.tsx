// Suggesting smoking spots, and the moderators' map editor.
import { useEffect, useState } from 'preact/hooks'
import type { AdminPlace, Place } from '../shared/model.ts'
import { api, areas, useLive, useUi } from './app.ts'
import { areaName, areaWhere, date, officialName, t, time } from './i18n.ts'
import { Icon } from './icons.tsx'
import { num, PlaceMap, type Point, VenueMap } from './map.tsx'
import { Dialog, Field, Link } from './ui.tsx'

export function SuggestDialog({ onClose }: { onClose: () => void }) {
  const { run } = useUi(), [at, setAt] = useState<Point | null>(null), [f, setF] = useState({ name: '', where: '', note: '' }), [busy, setBusy] = useState(false)
  return <Dialog title={t('spot_new')} onClose={onClose}><form onSubmit={async e => {
    e.preventDefault()
    setBusy(true)
    if (await run(() => at ? api('POST', '/spots', { ...f, ...at }) : Promise.reject(new Error('no_place')), t('spot_sent'))) onClose()
    setBusy(false)
  }}>
    <PlaceMap at={at} onPlace={setAt} others={areas} />
    <Field label={t('spot_name')}><input required maxLength={40} value={f.name} onInput={e => setF({ ...f, name: e.currentTarget.value })} /></Field>
    <Field label={t('spot_where')} hint={t('spot_where_hint')}><input required minLength={3} maxLength={80} value={f.where} onInput={e => setF({ ...f, where: e.currentTarget.value })} /></Field>
    <Field label={t('spot_note')} hint={t('spot_note_hint')}><textarea required minLength={3} maxLength={300} rows={2} value={f.note} onInput={e => setF({ ...f, note: e.currentTarget.value })} /></Field>
    <button class="primary" disabled={busy}>{t('spot_send')}</button>
  </form></Dialog>
}

/** The suggestion for a new spot: S and the next number. */
const nextCode = (all: Place[]) => 'S' + (1 + Math.max(0, ...all.map(a => Number(/^S(\d+)$/i.exec(a.code)?.[1] ?? 0))))

function Editor({ place, others, onClose, onChange }: { place?: AdminPlace; others: Place[]; onClose: () => void; onChange: () => Promise<void> }) {
  const { run } = useUi(), pending = place?.status === 'pending', admin = useLive().state!.me.role === 'admin'
  const [at, setAt] = useState<Point | null>(place ? { x: place.x, y: place.y } : null), [busy, setBusy] = useState(false), [reason, setReason] = useState<string | null>(null)
  const plain = place && !place.own // c3nav's own names are shown as "Area 2", so start from that
  const [f, setF] = useState({ code: place?.code || nextCode(others), name_de: plain ? officialName(place.code, 'de') : place?.name_de ?? '', name_en: plain ? officialName(place.code, 'en') : place?.name_en ?? '', where_de: place?.where_de ?? '', where_en: place?.where_en ?? '' })
  const send = async (method: string, path: string, json: unknown, done: string) => {
    setBusy(true)
    // Closing is part of the action, so that it also happens when the action runs again after confirming the sign-in.
    await run(async () => { if (!at) throw new Error('no_place'); await api(method, '/admin/spots' + path, json); await onChange(); onClose() }, done)
    setBusy(false)
  }
  const save = (status: 'live' | 'hidden', done: string) => send(place ? 'PUT' : 'POST', place ? '/' + place.slug : '', { ...f, ...at, status }, done)
  // "Area 2" follows its number, a name someone chose stays.
  const setCode = (code: string) => setF({ ...f, code, ...(f.name_de === officialName(f.code, 'de') && { name_de: officialName(code, 'de') }), ...(f.name_en === officialName(f.code, 'en') && { name_en: officialName(code, 'en') }) })
  const field = (k: Exclude<keyof typeof f, 'code'>, max: number, required = false) => <Field label={required ? t(`ed_${k}`) : `${t(`ed_${k}`)} (${t('optional')})`}>
    <input required={required} maxLength={max} value={f[k]} onInput={e => setF({ ...f, [k]: e.currentTarget.value })} /></Field>
  return <Dialog title={place ? areaName(place) : t('ed_new')} onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); void save('live', t(pending ? 'ed_approved' : 'saved')) }}>
      {pending && <div><p>{t('ed_by', { who: place.handle ?? '?' })}, {date(place.createdAt)}, {time(place.createdAt)}</p><p class="hint">{place.note}</p></div>}
      <PlaceMap at={at} onPlace={setAt} others={others} />
      <Field label={`${t('ed_code')} (${t('optional')})`} hint={t('ed_code_hint')}><input maxLength={3} value={f.code} onInput={e => setCode(e.currentTarget.value)} /></Field>
      {field('name_de', 40, true)}{field('where_de', 80, true)}{field('name_en', 40)}{field('where_en', 80)}
      <button class="primary" disabled={busy}>{t(pending ? 'ed_approve' : place?.hidden ? 'ed_show' : place ? 'save' : 'ed_add')}</button>
      {place && !pending && !place.hidden && <button type="button" class="wide danger" disabled={busy} onClick={() => confirm(t('ed_hide_confirm')) && void save('hidden', t('ed_hidden_done'))}>{t('ed_hide')}</button>}
      {place?.changed && <button type="button" class="wide plain" disabled={busy} onClick={() => confirm(t('ed_reset_confirm')) && void send('DELETE', '/' + place.slug, undefined, t('saved'))}>{t('ed_reset')}</button>}
      {admin && place && !pending && <button type="button" class="wide danger" disabled={busy} onClick={() => confirm(t('ed_delete_confirm', { name: areaName(place) })) && void send('DELETE', `/${place.slug}/forever`, undefined, t('ed_deleted'))}>{t('ed_delete')}</button>}
      {pending && reason === null && <button type="button" class="wide danger" onClick={() => setReason('')}>{t('ed_reject')}</button>}
    </form>
    {pending && reason !== null && <form class="reject" onSubmit={e => { e.preventDefault(); void send('POST', `/${place.slug}/reject`, { reason }, t('ed_rejected')) }}>
      <Field label={`${t('ed_reason')} (${t('optional')})`} hint={t('ed_reason_hint')}><textarea maxLength={200} rows={2} value={reason} onInput={e => setReason(e.currentTarget.value)} /></Field>
      <button class="danger" disabled={busy}>{t('ed_reject')}</button></form>}
  </Dialog>
}

export function MapEditor() {
  const { run } = useUi(), { counts, me } = useLive().state!, [all, setAll] = useState<AdminPlace[] | null>(null), [open, setOpen] = useState<string | null>(null)
  const load = async () => setAll(await api('GET', '/admin/spots'))
  useEffect(() => { void run(load) }, [])
  const list = (title: string, places: AdminPlace[]) => places.length > 0 && <section><h2>{title}</h2><ul class="rows">{places.map(a => <li key={a.slug}>
    <button class="row" onClick={() => setOpen(a.slug)}><i class={a.status === 'pending' ? 'num on' : 'num'}>{num(a)}</i><span><b>{areaName(a)}</b><small>{areaWhere(a)}</small></span><Icon name="next" /></button></li>)}</ul></section>
  return <>
    <header class="top"><Link class="round" to="/admin" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('ed_title')}</h1></header>
    {!all ? <p>{t('loading')}</p> : <>
      <div class="mapbox tall"><VenueMap places={all} selected={open ?? undefined} counts={counts} onPick={setOpen} /></div>
      <p class="hint">{t('ed_hint')}</p>
      <button class="wide" onClick={() => setOpen('')}>{t('ed_new')}</button>
      {list(t('ed_pending'), all.filter(a => a.status === 'pending'))}
      {list(t('ed_live'), all.filter(a => a.status === 'live'))}
      {list(t('ed_hidden'), all.filter(a => a.status === 'hidden'))}
      {me.role === 'admin' && all.some(a => a.status === 'live') && <button class="wide danger" onClick={() => confirm(t('ed_clear_confirm')) && void run(async () => { await api('DELETE', '/admin/spots'); await load() }, t('ed_hidden_done'))}>{t('ed_clear')}</button>}
      {open !== null && <Editor key={open} place={all.find(a => a.slug === open)} others={all.filter(a => a.slug !== open)} onClose={() => setOpen(null)} onChange={load} />}
    </>}
  </>
}
