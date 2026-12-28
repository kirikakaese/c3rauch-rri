// Refreshes areas.json, halls.json (labels) and client/map.svg from c3nav. Prints the difference; add --write to save it.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Area } from '../shared/model.ts'

const BASE = 'https://40c3.c3nav.de', GROUP = 2340
const file = join(import.meta.dirname, '../../areas.json'), hallsFile = join(import.meta.dirname, '../../halls.json'), mapFile = join(import.meta.dirname, '../client/map.svg')

const load = async (lang: string) => {
  const r = await fetch(`${BASE}/api/v2/map/locations/full/?geometry=false`, { headers: { 'X-API-Key': 'anonymous', 'Accept-Language': lang } })
  if (!r.ok) throw new Error(`c3nav answered ${r.status}`)
  return ((await r.json()) as any[]).filter(l => l.groups?.includes(GROUP) && l.point)
}
// Subtitles read "Smoking area, 27K, Outside between B2 and B7, Level 0".
const where = (l: any) => l.subtitle.split(', ').slice(2, -1).join(', ')
// c3nav has translated these only partly.
const german = (s: string) => s.replace(' between ', ' zwischen ').replace(' and ', ' und ').replace('Nördlich', 'nördlich')
const [en, de] = await Promise.all([load('en'), load('de')])
const next: Area[] = en.map(l => {
  const n = l.titles.en.split(' ').at(-1)
  return {
    slug: 'smoking-' + n, name_de: l.titles.de, name_en: 'Smoking area ' + n,
    where_de: german(where(de.find(d => d.id === l.id))), where_en: where(l), level: Number(l.subtitle.match(/(-?\d+)$/)?.[1] ?? 0),
    c3nav_id: l.id, c3nav_url: `${BASE}/l/a:${l.id}/`, x: l.point[1], y: l.point[2],
    source: `c3nav location group ${GROUP} (smoking), read ${new Date().toISOString().slice(0, 10)}`,
  }
}).sort((a, b) => a.slug.localeCompare(b.slug, 'en', { numeric: true }))

if (!next.length || new Set(next.map(a => a.slug)).size !== next.length) throw new Error('c3nav returned no areas or duplicate names, nothing written')
const strip = (a?: Area) => a && JSON.stringify({ ...a, source: '' })
const old: Area[] = JSON.parse(readFileSync(file, 'utf8'))
let changes = 0

// The map: outlines traced by hand, with the ground floor's rooms, coloured areas, tables and columns painted over them.
// Walls are what no room covers, the way c3nav draws them. SVG has y pointing down, c3nav up.
// Blocks stand inside the big halls, whose c3nav shapes run straight through them. Toilets and other small rooms go on top again.
const LEVEL = 2, HALLS = [3, 4, 5, 38, 67, 68, 69, 70, 71, 129, 130, 132, 174, 175, 372], RESTAURANT = 888
const LABELS = [38, 68, 70, 372, 3, 867, 868, 869, 881, 1320, 130, 129]
const TINTS: Record<string, string> = {
  'Lecture Hall': '#625c86', 'Self-organized Sessions': '#4a7a4c', Lounge: '#7a5580', Bar: '#6d5179', 'Catering / Food ': '#4a6a5e',
  Helpdesk: '#8a5254', Vending: '#466684', Project: '#7d6a52', WC: '#5d5945',
}
type Shape = { type: 'Polygon' | 'MultiPolygon'; coordinates: any }
const get = async (path: string) => {
  const r = await fetch(`${BASE}/api/v2/map${path}`, { headers: { 'X-API-Key': 'anonymous', 'Accept-Language': 'en' } })
  if (!r.ok) throw new Error(`c3nav answered ${r.status} for ${path}`)
  return await r.json() as any
}
const line = (ring: number[][]) => 'M' + ring.map(([x, y]) => `${+x!.toFixed(1)} ${+(560 - y!).toFixed(1)}`).join('L')
const d = (rings: number[][][]) => rings.map(r => line(r) + 'Z').join('')
const shape = (g: Shape | null) => !g ? '' : d(g.type === 'Polygon' ? g.coordinates : g.coordinates.flat())
const all = await get('/locations/full/') as any[]
const spaces = (await get('data/spaces/') as any[]).filter(s => s.level === LEVEL)
const rooms = new Map<number, string>(await Promise.all(spaces.map(async s => [s.id, shape((await get(`/locations/${s.id}/geometry/`)).geometry)] as const)))
const inside = async (kind: string) => (await get(`data/${kind}/?geometry=true`) as any[]).filter(x => rooms.has(x.space))
const [zones, tables, columns] = await Promise.all(['areas', 'obstacles', 'columns'].map(inside)) as [any[], any[], any[]]
const tint = (groups: number[]) => groups.map(g => TINTS[all.find(x => x.id === g)?.title]).find(Boolean)
const outlines = JSON.parse(readFileSync(join(import.meta.dirname, 'outlines.json'), 'utf8')) as Record<'ground' | 'buildings' | 'blocks' | 'fences', number[][][]>
const outdoor = (id: number) => spaces.find(s => s.id === id).outside || id === 865 // a roof without walls
const small = spaces.filter(s => !HALLS.includes(s.id) && !outdoor(s.id))
const paint = (fill: string, paths: string[], more = '') => `<path fill="${fill}"${more} d="${paths.join('')}"/>\n`
const FLOOR = '#2e2e32', SOLID = '#4b4b51', WALL = ' stroke="#77777e" stroke-width=".6"'
const clip = ' clip-path="url(#b)"'
const [open, closed] = [zones.filter(a => outdoor(a.space)), zones.filter(a => !outdoor(a.space))]
const coloured = (list: { fill?: string | undefined; path: string }[], more = '') => [...new Set(list.map(x => x.fill))].map(f => f ? paint(f, list.filter(x => x.fill === f).map(x => x.path), more) : '').join('')
const zone = (a: any) => ({ fill: tint(a.groups), path: shape(a.geometry) })
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560" width="800" height="560">
<clipPath id="b"><path d="${d(outlines.buildings)}"/></clipPath>
` + paint('#222225', [d(outlines.ground)], ' fill-rule="evenodd" stroke="#55555b" stroke-width=".8"')
  + `<path fill="none" stroke="#55555b" stroke-width=".8" d="${outlines.fences.map(line).join('')}"/>\n`
  + coloured(open.map(zone))
  + paint(SOLID, [d(outlines.buildings)], WALL)
  + paint(FLOOR, HALLS.map(id => rooms.get(id)!), clip) + coloured(closed.map(zone), clip)
  + paint(SOLID, [d(outlines.blocks)], WALL)
  + paint(FLOOR, small.map(s => rooms.get(s.id)!), clip)
  + coloured(small.map(s => ({ fill: s.id === RESTAURANT ? '#86672f' : tint(s.groups), path: rooms.get(s.id)! })), clip)
  + paint('#88888f', tables.map(o => shape(o.geometry)), ' fill-opacity=".45"') + paint('#8d8d94', columns.map(o => shape(o.geometry))) + '</svg>\n'
const halls = {
  source: `c3nav, read ${new Date().toISOString().slice(0, 10)}`,
  labels: LABELS.map(id => {
    const l = all.find(x => x.id === id)
    return { text: (l.label_override || l.title) as string, x: l.point[1] as number, y: 560 - l.point[2] }
  }),
}
for (const slug of new Set([...old, ...next].map(a => a.slug))) {
  const a = strip(old.find(x => x.slug === slug)), b = strip(next.find(x => x.slug === slug))
  if (a !== b) { changes++; console.log(`${slug}\n  - ${a ?? 'missing'}\n  + ${b ?? 'removed'}`) }
}
if (process.argv.includes('--write')) {
  writeFileSync(hallsFile, JSON.stringify(halls) + '\n')
  writeFileSync(mapFile, svg)
}
if (!changes) console.log(`No changes, ${next.length} areas.`)
else if (process.argv.includes('--write')) {
  writeFileSync(file, '[\n' + next.map(a => '  ' + JSON.stringify(a)).join(',\n') + '\n]\n')
  console.log(`Wrote ${next.length} areas.`)
} else console.log('\nNothing written. Run "npm run areas -- --write" to save.')
