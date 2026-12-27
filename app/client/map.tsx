import halls from '../../halls.json' with { type: 'json' }
import type { State } from '../shared/model.ts'
import { areas } from './app.ts'
import { areaName, t } from './i18n.ts'

const MAP_TOP = 560 // c3nav y points up, SVG y points down
export const num = (slug: string) => slug.split('-').at(-1)!

/** The venue with its smoking areas. Tapping is a shortcut: every use has a list or select next to it. */
export function VenueMap({ selected, counts, onPick, close = false }: { selected?: string; counts: State['counts']; onPick: (slug: string) => void; close?: boolean }) {
  const s = areas.find(a => a.slug === selected)
  const w = close ? 120 : 366, h = close ? 72 : 260, z = close ? .42 : 1.15
  const [x, y] = close && s ? [s.x - w / 2, MAP_TOP - s.y - h / 2] : [130, 180]
  return <svg class="map" viewBox={`${x} ${y} ${w} ${h}`} preserveAspectRatio={`xMidYMid ${close ? 'slice' : 'meet'}`} role="img" aria-label={t('map_label')}>
    {halls.outside.map(d => <path class="out" d={d} />)}
    {halls.halls.map(b => <path class="hall" d={b.d} fill-rule="evenodd" />)}
    {halls.halls.map(b => <text x={b.x} y={b.y} font-size={12 * z}>{b.label}</text>)}
    {areas.map(a => <g class={`pin${a.slug === selected ? ' sel' : counts[a.slug] ? ' on' : ''}`} transform={`translate(${a.x} ${MAP_TOP - a.y})`} onClick={() => onPick(a.slug)}>
      <title>{areaName(a)}</title><circle class="hit" r={16 * z} /><circle r={(a.slug === selected ? 12 : 9) * z} /><text dy={3.6 * z} font-size={10 * z}>{num(a.slug)}</text>
    </g>)}
  </svg>
}
