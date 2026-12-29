import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import halls from '../../halls.json' with { type: 'json' }
import venue from './map.svg'
import { MAP, type Place, type State } from '../shared/model.ts'
import { areas } from './app.ts'
import { areaName, t } from './i18n.ts'
import { Icon } from './icons.tsx'

/** Undecided suggestions have no label yet. */
export const num = (a?: Place) => a?.code || '?'

const Venue = ({ z }: { z: number }) => <>
  <image href={venue} width={800} height={560} />
  {halls.labels.map(l => <text x={l.x} y={l.y} font-size={(l.text.length > 2 ? 9 : 12) * z}>{l.text}</text>)}
</>
/** Pixel smoke, one puff per rect. */
export const Smoke = ({ n }: { n: number }) => <g class="smoke">{Array.from({ length: n }, () => <rect x={-4} y={-4} width={8} height={8} />)}</g>
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
/** Keeps the view inside the venue, in the middle where it is larger. */
const within = (n: number, min: number, size: number, seen: number) => seen >= size ? min + size / 2 : clamp(n, min + seen / 2, min + size - seen / 2)
/** As coarse as the numbers next to the map, so it says no more than they do. */
const puffs = (n?: number | '1-2') => !n ? 0 : n === '1-2' ? 2 : n < 10 ? 4 : 7
const Pin = ({ a, z, r = 9, cls = '', smoke = 0, flag, onClick }: { a: Place; z: number; r?: number; /** Time of the next meetup. */ flag?: string; cls?: string; smoke?: number; onClick?: () => void }) =>
  <g class={`pin ${a.hidden ? 'off ' : ''}${cls}`} transform={`translate(${a.x} ${MAP.top - a.y})`} onClick={onClick}>
    <title>{areaName(a)}</title>{smoke > 0 && <g transform={`scale(${z})`}><Smoke n={smoke} /></g>}{onClick && <circle class="hit" r={16 * z} />}<circle r={r * z} /><text dy={3.6 * z} font-size={(num(a).length > 2 ? 8 : 10) * z}>{num(a)}</text>
    {flag && <g class="flag" transform={`translate(0 ${(r + 2.5) * z}) scale(${z})`}><path d="M-3 0 0-3.5 3 0H15V12H-15V0Z" /><text y={9.4} font-size={10}>{flag}</text></g>}
  </g>

// The part with the official areas. The rest of the venue only shows once a spot is there.
const CORE = { x: 94, y: 114, w: 434, h: 332 }
/** The venue with its smoking areas. Tapping is a shortcut: every use has a list or select next to it.
 *  Pinch, mouse wheel and buttons zoom. One finger scrolls the page until the map has been zoomed, then it moves the map. */
export function VenueMap({ selected, counts, onPick, close = false, full = false, flags = {}, places = areas }: { /** Fills its box and glides to the selected place. */ full?: boolean; flags?: Record<string, string>; selected?: string; counts: State['counts']; onPick: (slug: string) => void; close?: boolean; places?: Place[] }) {
  const s = places.find(a => a.slug === selected)
  const core = places.every(a => a.x > CORE.x && a.x < CORE.x + CORE.w && MAP.top - a.y > CORE.y && MAP.top - a.y < CORE.y + CORE.h) ? CORE : MAP
  const [size, setSize] = useState({ w: 390, h: 780 }), home = useRef(s)
  // Cards cover the lower part, so the place sits above the middle.
  const at = (p: Place, w: number) => ({ x: within(p.x, MAP.x, MAP.w, w), y: MAP.top - p.y + w * size.h / size.w * .1 })
  const start = () => { const w = size.w * .4, h = size.h * .4, m = home.current ? at(home.current, w) : { x: MAP.x + MAP.w / 2, y: MAP.y + MAP.h / 2 }; return { x: m.x - w / 2, y: m.y - h / 2, w, h } }
  const box = full ? start() : close ? { x: s ? s.x - 60 : core.x, y: s ? MAP.top - s.y - 36 : core.y, w: 120, h: 72 } : core
  const [view, setView] = useState<{ x: number; y: number; w: number } | null>(null) // x and y are the middle
  const { x, y, w } = view ?? { x: box.x + box.w / 2, y: box.y + box.h / 2, w: box.w }
  const h = w * box.h / box.w, z = Math.min(1.5, full ? 1.8 * w / size.w : (close ? .42 : 1.3) * w / (close ? 120 : CORE.w))
  const svg = useRef<SVGSVGElement>(null), fingers = useRef(new Map<number, Point>()), moved = useRef(false)
  useEffect(() => { if (close) setView(null) }, [selected])
  useLayoutEffect(() => {
    if (!full) return
    const watch = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width || 390, h: e!.contentRect.height || 780 }))
    watch.observe(svg.current!)
    return () => watch.disconnect()
  }, [])
  const glide = useRef(0), first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!full || !s) return
    const to = at(s, w), began = performance.now(), still = matchMedia('(prefers-reduced-motion:reduce)').matches
    const step = (now: number) => {
      const p = still ? 1 : Math.min(1, Math.max(0, now - began) / 300), e = 1 - (1 - p) ** 3
      setView({ x: x + (to.x - x) * e, y: y + (to.y - y) * e, w })
      if (p < 1) glide.current = requestAnimationFrame(step)
    }
    glide.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(glide.current)
  }, [selected])
  const reset = () => setView(full && s ? { ...at(s, box.w), w: box.w } : null)

  /** Shows `scale` times as much of the venue and moves what was at `from` on the screen to `to`. */
  const change = (scale: number, from?: Point, to = from) => {
    const r = svg.current!.getBoundingClientRect(), mx = r.x + r.width / 2, my = r.y + r.height / 2
    const next = clamp(w * scale, 40, MAP.w), u = 1 / svg.current!.getScreenCTM()!.a, v = u * next / w
    cancelAnimationFrame(glide.current)
    setView({
      w: next,
      x: within(x + ((from?.x ?? mx) - mx) * u - ((to?.x ?? mx) - mx) * v, MAP.x, MAP.w, next),
      y: full ? clamp(y + ((from?.y ?? my) - my) * u - ((to?.y ?? my) - my) * v, MAP.y, MAP.y + MAP.h + 60)
        : within(y + ((from?.y ?? my) - my) * u - ((to?.y ?? my) - my) * v, MAP.y, MAP.h, next * box.h / box.w),
    })
  }
  const grip = () => {
    const [a, b = a] = [...fingers.current.values()] as [Point, Point?]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  const down = (e: PointerEvent) => {
    if (e.isPrimary) { fingers.current.clear(); moved.current = false }
    if (fingers.current.size < 2) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.current.size === 2) moved.current = true
  }
  const up = (e: PointerEvent) => fingers.current.delete(e.pointerId)
  const move = (e: PointerEvent) => {
    const last = fingers.current.get(e.pointerId)
    if (!last) return
    if (!e.buttons) return void up(e)
    if (fingers.current.size === 1 && !view && !full && e.pointerType === 'touch') return
    if (!moved.current && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6) return // still a tap
    if (!moved.current) { moved.current = true; svg.current!.setPointerCapture(e.pointerId) }
    const from = grip()
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const to = grip()
    change(from.spread && to.spread ? from.spread / to.spread : 1, from, to)
  }
  const pinch = (e: TouchEvent) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault() } // or the page scrolls along
  return <>
    <svg ref={svg} class={`map${view || full ? ' free' : ''}`} viewBox={`${x - w / 2} ${y - h / 2} ${w} ${h}`} preserveAspectRatio={`xMidYMid ${close ? 'slice' : 'meet'}`} role="img" aria-label={t('map_label')}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onTouchStart={pinch} onTouchMove={pinch}
      onWheel={e => { e.preventDefault(); change(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -100, 100) * (e.ctrlKey ? .01 : .003)), { x: e.clientX, y: e.clientY }) }}>
      <Venue z={z} />
      {places.map(a => <Pin key={a.slug} a={a} z={z} flag={flags[a.slug]} smoke={puffs(counts[a.slug])} r={a.slug === selected ? 12 : 9} cls={a.slug === selected ? 'sel' : counts[a.slug] || num(a) === '?' ? 'on' : ''} onClick={() => { if (!moved.current) onPick(a.slug) }} />)}
    </svg>
    {(!close || view) && <div class="zoom">
      {view && (!full || Math.abs(w - box.w) > 1) && <button type="button" class="round" aria-label={t('zoom_reset')} onClick={reset}><Icon name="undo" size={20} /></button>}
      <button type="button" class="round" aria-label={t('zoom_less')} disabled={w >= MAP.w} onClick={() => change(1.6)}><Icon name="minus" size={20} /></button>
      <button type="button" class="round" aria-label={t('zoom_in')} disabled={w <= 40} onClick={() => change(1 / 1.6)}><Icon name="plus" size={20} /></button>
    </div>}
  </>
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
