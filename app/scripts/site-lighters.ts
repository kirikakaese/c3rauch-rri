// Draws the institute's lighters into site/img. Run after changing shared/lighter.ts.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Color, lighterDefs, lighterShapes, type Pattern } from '../shared/lighter.ts'

const out = join(import.meta.dirname, '../../site/img')
const lighters: Record<string, [Color, Pattern, number]> = {
  'rri-0413': ['red', 'stripes', .25], 'rri-0414': ['blue', 'plain', .4], 'rri-0416': ['yellow', 'dot', .6], 'rri-0417': ['green', 'label', .7],
  'rri-0418': ['pink', 'heart', .8], 'rri-0419': ['black', 'bolt', .9], 'rri-0420': ['white', 'check', .3],
  'tag-1': ['blue', 'plain', .94], 'tag-2': ['blue', 'plain', .61], 'tag-3': ['blue', 'plain', .27], 'tag-4': ['orange', 'plain', .03],
}
mkdirSync(out, { recursive: true })
const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="14 26 78 212">${inner}</svg>\n`
for (const [name, [color, pattern, fuel]] of Object.entries(lighters))
  writeFileSync(join(out, name + '.svg'), svg(`<defs>${lighterDefs([color])}</defs>${lighterShapes({ color, cap: 'steel', art: pattern }, fuel, false)}`))
writeFileSync(join(out, 'rri-0415.svg'), svg('<path d="M26 92V60q0-10 9-11l26 6q13 3 13 9v28q6 3 6 13v116q0 13-13 13H33q-13 0-13-13V105q0-10 6-13z" fill="none" stroke="#7b8080" stroke-width="1.5" stroke-dasharray="4 4"/>'))
