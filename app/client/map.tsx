import { useState } from 'preact/hooks'
import halls from '../../halls.json' with { type: 'json' }
import { MAP, type Place, type State } from '../shared/model.ts'
import { areas } from './app.ts'
import { areaName, t } from './i18n.ts'
import { Icon } from './icons.tsx'

/** Official areas are numbered by c3nav, approved suggestions S1, S2 and so on. Undecided ones have no number yet. */
export const num = (slug: string) => slug.startsWith('smoking-') ? slug.slice(8) : slug.startsWith('spot-') ? 'S' + slug.slice(5) : '?'

const Venue = ({ z }: { z: number }) => <>
  {halls.outside.map(d => <path class="out" d={d} />)}
  {halls.halls.map(b => <path class="hall" d={b.d} fill-rule="evenodd" />)}
  {halls.halls.map(b => <text x={b.x} y={b.y} font-size={12 * z}>{b.label}</text>)}
</>
const Pin = ({ a, z, r = 9, cls = '', onClick }: { a: Place; z: number; r?: number; cls?: string; onClick?: () => void }) =>
  <g class={`pin ${a.hidden ? 'off ' : ''}${cls}`} transform={`translate(${a.x} ${MAP.top - a.y})`} onClick={onClick}>
    <title>{areaName(a)}</title>{onClick && <circle class="hit" r={16 * z} />}<circle r={r * z} /><text dy={3.6 * z} font-size={(num(a.slug).length > 2 ? 8 : 10) * z}>{num(a.slug)}</text>
  </g>

// The part with the official areas. The rest of the venue only shows once a spot is there.
const CORE = { x: 130, y: 180, w: 366, h: 260 }
/** The venue with its smoking areas. Tapping is a shortcut: every use has a list or select next to it. */
export function VenueMap({ selected, counts, onPick, close = false, places = areas }: { selected?: string; counts: State['counts']; onPick: (slug: string) => void; close?: boolean; places?: Place[] }) {
  const s = places.find(a => a.slug === selected)
  const box = places.every(a => a.x > CORE.x && a.x < CORE.x + CORE.w && MAP.top - a.y > CORE.y && MAP.top - a.y < CORE.y + CORE.h) ? CORE : MAP
  const w = close ? 120 : box.w, h = close ? 72 : box.h, z = close ? .42 : box === CORE ? 1.15 : 1.4
  const [x, y] = close && s ? [s.x - w / 2, MAP.top - s.y - h / 2] : [box.x, box.y]
  return <svg class="map" viewBox={`${x} ${y} ${w} ${h}`} preserveAspectRatio={`xMidYMid ${close ? 'slice' : 'meet'}`} role="img" aria-label={t('map_label')}>
    <Venue z={z} />
    {places.map(a => <Pin key={a.slug} a={a} z={z} r={a.slug === selected ? 12 : 9} cls={a.slug === selected ? 'sel' : counts[a.slug] || num(a.slug) === '?' ? 'on' : ''} onClick={() => onPick(a.slug)} />)}
  </svg>
}

export type Point = { x: number; y: number }
/** Picks a position: tap, drag or arrow keys. */
export function PlaceMap({ at, onPlace, others }: { at: Point | null; onPlace: (p: Point) => void; others: Place[] }) {
  const [zoom, setZoom] = useState<Point | null>(null) // the middle of the close-up; it stays put while dragging
  const f = zoom ? .22 : 1, z = zoom ? .35 : 1.4, w = MAP.w * f, h = MAP.h * f, x = zoom ? zoom.x - w / 2 : MAP.x, y = zoom ? MAP.top - zoom.y - h / 2 : MAP.y
  const fit = (n: number, min: number, size: number) => Math.round(Math.min(min + size, Math.max(min, n)) * 10) / 10
  const place = (px: number, py: number) => onPlace({ x: fit(px, MAP.x, MAP.w), y: fit(py, MAP.top - MAP.y - MAP.h, MAP.h) })
  const touch = (e: PointerEvent & { currentTarget: SVGSVGElement }) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse())
    place(p.x, MAP.top - p.y)
  }
  const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
  return <div><div class="mapbox place">
    <svg class="map" viewBox={`${x} ${y} ${w} ${h}`} role="application" tabindex={0} aria-label={t('place_label')}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); touch(e) }} onPointerMove={e => { if (e.buttons) touch(e) }}
      onKeyDown={e => {
        const d = move[e.key], from = at ?? { x: MAP.x + MAP.w / 2, y: MAP.top - MAP.y - MAP.h / 2 }, step = e.shiftKey ? 10 : 2
        if (!d) return
        e.preventDefault()
        place(from.x + d[0] * step, from.y + d[1] * step)
      }}>
      <Venue z={z} />
      {others.map(a => <Pin key={a.slug} a={a} z={z} />)}
      {at && <g class="pin sel" transform={`translate(${at.x} ${MAP.top - at.y})`}><circle class="hit" r={18 * z} /><circle class="ring" r={12 * z} /><circle r={4 * z} /></g>}
    </svg>
    <button type="button" class="round" aria-label={t(zoom ? 'zoom_out' : 'zoom_in')} disabled={!at && !zoom} onClick={() => setZoom(zoom ? null : at)}><Icon name={zoom ? 'minus' : 'plus'} size={20} /></button>
  </div><p class="hint" aria-live="polite">{at ? t('place_at', { x: at.x, y: at.y }) : t('place_hint')}</p></div>
}
