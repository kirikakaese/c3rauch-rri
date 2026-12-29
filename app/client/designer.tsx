import { useRef, useState } from 'preact/hooks'
import { BLANK, CAPS, type Cap, type Color, COLORS, COLS, type Design, designText, type Flame, FLAMES, isDrawing, lighterFor, PATTERNS, ROWS, SPECIAL } from '../shared/lighter.ts'
import { api, go, useLive, useUi } from './app.ts'
import { type Key, t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { Choice, designOf, Lighter, Link } from './ui.tsx'

const colors = Object.keys(COLORS) as Color[]

function Swatches(p: { legend: string; options: { id: string; label: string; fill: string }[]; value: string; onChange: (id: string) => void }) {
  return <fieldset><legend>{p.legend}</legend><div class="swatches">{p.options.map(o => <label class="swatch" title={o.label}>
    <input type="radio" name={p.legend} aria-label={o.label} checked={p.value === o.id} onChange={() => p.onChange(o.id)} />
    <svg viewBox="0 0 24 24" aria-hidden="true">{o.fill ? <circle cx="12" cy="12" r="12" fill={o.fill} /> : <path d="M4 4l16 16M20 4L4 20" stroke="currentColor" stroke-width="1.5" />}</svg>
  </label>)}</div></fieldset>
}

function Canvas({ art, base, brush, onStart, onPaint }: { art: string; base: string; brush: string; onStart: () => void; onPaint: (cells: number[]) => void }) {
  const last = useRef<[number, number] | null>(null), [cursor, setCursor] = useState(0)
  const cell = (e: PointerEvent): [number, number] => {
    const r = (e.currentTarget as Element).getBoundingClientRect()
    const at = (v: number, size: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v / size * n)))
    return [at(e.clientX - r.left, r.width, COLS), at(e.clientY - r.top, r.height, ROWS)]
  }
  const paint = (e: PointerEvent) => {
    const [x, y] = cell(e), [px, py] = last.current ?? [x, y], n = Math.max(Math.abs(x - px), Math.abs(y - py), 1)
    // Fill the gap between two events, or fast strokes would have holes.
    onPaint(Array.from({ length: n + 1 }, (_, i) => Math.round(py + (y - py) * i / n) * COLS + Math.round(px + (x - px) * i / n)))
    last.current = [x, y]
  }
  const x = cursor % COLS, y = Math.floor(cursor / COLS), here = art[cursor]!
  return <><svg class="canvas" viewBox={`0 0 ${COLS} ${ROWS}`} role="application" tabindex={0} aria-label={t('draw_canvas')}
    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); last.current = null; onStart(); paint(e) }}
    onPointerMove={e => { if (last.current) paint(e) }}
    onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }}
    onKeyDown={e => {
      const [dx, dy] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key] ?? [0, 0]
      if (e.key === ' ') { onStart(); onPaint([cursor]) } else if (dx || dy) setCursor(Math.max(0, Math.min(ROWS - 1, y + dy)) * COLS + Math.max(0, Math.min(COLS - 1, x + dx))); else return
      e.preventDefault()
    }}>
    <rect width={COLS} height={ROWS} fill={base} />
    {[...art].map((c, i) => <rect x={i % COLS} y={Math.floor(i / COLS)} width="1" height="1" fill={c === '-' ? 'transparent' : COLORS[colors[+c]!]} />)}
    <rect class="cursor" x={x} y={y} width="1" height="1" fill={brush === '-' ? 'none' : COLORS[colors[+brush]!]} fill-opacity=".5" />
  </svg><span class="sr" aria-live="polite">{t('draw_at', { x: x + 1, y: y + 1, what: here === '-' ? t('a_plain') : t(`c_${colors[+here]!}` as Key) })}</span></>
}

export function LighterForm() {
  const { me, wrappedAt } = useLive().state!, { run } = useUi(), original = lighterFor(me.handle)
  const [d, setD] = useState<Design>(() => designOf(me)), [brush, setBrush] = useState(() => (d.color === 'white' ? '5' : '4'))
  const [drawing, setDrawing] = useState(isDrawing(d.art) ? d.art : BLANK), [history, setHistory] = useState<string[]>([])
  const draws = isDrawing(d.art)
  const show = (art: string) => { setDrawing(art); setD(x => ({ ...x, art })) }
  const remember = () => setHistory(h => [...h.slice(-49), drawing])
  const palette = colors.map(c => ({ id: c as string, label: t(`c_${c}` as Key), fill: COLORS[c] }))
  return <form class="designer" onSubmit={async e => {
    e.preventDefault()
    const lighter = designText(d) === designText(original) ? '' : designText(d)
    if (await run(() => api('PUT', '/me/lighter', { lighter }), t('saved'))) go('/me')
  }}>
    <header class="top"><Link class="round" to="/me" label={t('back')}><Icon name="back" size={22} /></Link><h1>{t('edit_lighter')}</h1></header>
    <div class={draws ? 'stage draws' : 'stage'}>
      <Lighter of={{ handle: me.handle, lighter: designText(d) }} fuel={1} lit />
      {draws && <Canvas art={drawing} base={COLORS[d.color]} brush={brush} onStart={remember} onPaint={cells => {
        // Pointer events can outrun rendering, so build on the latest state, not on this render's.
        const put = (art: string) => { const a = [...art]; for (const i of cells) a[i] = brush; return a.join('') }
        setDrawing(put)
        setD(x => ({ ...x, art: put(x.art) }))
      }} />}
    </div>
    <Choice legend={t('l_shape')} value={d.round ? 'round' : 'flat'} onChange={v => setD({ ...d, round: v === 'round' })} options={[{ value: 'flat', label: t('l_flat') }, { value: 'round', label: t('l_round') }]} />
    {draws && <>
      <Swatches legend={t('brush')} value={brush === '-' ? '-' : colors[+brush]!} onChange={c => setBrush(c === '-' ? '-' : String(colors.indexOf(c as Color)))} options={[...palette, { id: '-', label: t('eraser'), fill: '' }]} />
      <div class="two"><button type="button" disabled={!history.length} onClick={() => { show(history.at(-1)!); setHistory(history.slice(0, -1)) }}><Icon name="undo" />{t('undo')}</button>
        <button type="button" disabled={drawing === BLANK} onClick={() => { remember(); show(BLANK) }}><Icon name="trash" />{t('clear')}</button></div>
      <p class="hint">{t('draw_hint')}</p>
    </>}
    <Swatches legend={t('l_flame')} value={d.flame ?? 'fire'} onChange={f => setD({ ...d, flame: f as Flame })} options={Object.entries(FLAMES).map(([id, [, low]]) => ({ id, label: t(id === 'fire' ? 'l_fire' : `c_${id}` as Key), fill: low! }))} />
    <fieldset><legend>{t('l_art')}</legend><div class="chips">
      <label class="pick"><input type="radio" name="art" checked={draws} onChange={() => setD({ ...d, art: drawing })} /><span>{t('draw')}</span></label>
      {[...Object.keys(SPECIAL).filter(a => a === designOf(me).art || me.was40c3 && wrappedAt <= Date.now()), ...Object.keys(PATTERNS)].map(a => <label class="pick"><input type="radio" name="art" checked={d.art === a} onChange={() => setD({ ...d, art: a })} /><span>{t(`a_${a}` as Key)}</span></label>)}
    </div></fieldset>
    <Swatches legend={t('l_color')} value={d.color} onChange={c => setD({ ...d, color: c as Color })} options={palette} />
    <Swatches legend={t('l_cap')} value={d.cap} onChange={c => setD({ ...d, cap: c as Cap })} options={Object.entries(CAPS).map(([id, fill]) => ({ id, label: t(`cap_${id}` as Key), fill }))} />
    <button class="primary">{t('save')}</button>
    <button type="button" class="plain" onClick={() => setD(original)}>{t('l_reset')}</button>
  </form>
}
