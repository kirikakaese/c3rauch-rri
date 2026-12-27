// Refreshes areas.json and halls.json from c3nav. Prints the difference; add --write to save it.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Area } from '../shared/model.ts'

const BASE = 'https://40c3.c3nav.de', GROUP = 2340
const file = join(import.meta.dirname, '../../areas.json'), hallsFile = join(import.meta.dirname, '../../halls.json')
// Ground floor spaces drawn as the background of the app's own map.
const HALLS = [3, 5, 174, 130, 4, 175, 70, 68, 38, 132, 129, 372, 71, 69], OUTSIDE = [227, 865, 233, 241, 242]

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

// SVG has y pointing down, c3nav up. MAP_TOP in client/map.tsx is the same constant.
const outline = async (id: number) => {
  const r = await fetch(`${BASE}/api/v2/map/locations/${id}/geometry/`, { headers: { 'X-API-Key': 'anonymous' } })
  const g = ((await r.json()) as any).geometry
  const polygons: number[][][][] = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
  return polygons.flat().map(ring => 'M' + ring.map(([x, y]) => `${x!.toFixed(1)} ${(560 - y!).toFixed(1)}`).join('L') + 'Z').join('')
}
const all = (await (await fetch(`${BASE}/api/v2/map/locations/full/`, { headers: { 'X-API-Key': 'anonymous', 'Accept-Language': 'en' } })).json()) as any[]
const halls = {
  source: `c3nav, read ${new Date().toISOString().slice(0, 10)}`,
  outside: await Promise.all(OUTSIDE.map(outline)),
  halls: await Promise.all(HALLS.map(async id => {
    const l = all.find(x => x.id === id)
    return { label: (l.title.match(/^Hall ([AB]\d)/)?.[1] ?? '') as string, x: l.point[1] as number, y: 560 - l.point[2], d: await outline(id) }
  })),
}
for (const slug of new Set([...old, ...next].map(a => a.slug))) {
  const a = strip(old.find(x => x.slug === slug)), b = strip(next.find(x => x.slug === slug))
  if (a !== b) { changes++; console.log(`${slug}\n  - ${a ?? 'missing'}\n  + ${b ?? 'removed'}`) }
}
if (process.argv.includes('--write')) writeFileSync(hallsFile, JSON.stringify(halls) + '\n')
if (!changes) console.log(`No changes, ${next.length} areas.`)
else if (process.argv.includes('--write')) {
  writeFileSync(file, '[\n' + next.map(a => '  ' + JSON.stringify(a)).join(',\n') + '\n]\n')
  console.log(`Wrote ${next.length} areas.`)
} else console.log('\nNothing written. Run "npm run areas -- --write" to save.')
