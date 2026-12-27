// Writes deploy/qr-sheet.html: one A4 page per smoking area, for printing.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'
import { lighterDefs, lighterShapes } from '../shared/lighter.ts'
import type { Area } from '../shared/model.ts'

const root = join(import.meta.dirname, '../..')
const origin = process.env.KIPPR_ORIGIN ?? 'https://robert-rauch-institut.de'
const LIGHTER = `<svg class="lighter" viewBox="0 -50 100 290"><defs>${lighterDefs(['orange'])}</defs>${lighterShapes({ color: 'orange', cap: 'steel', art: 'label' }, .8, true)}</svg>`
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const pages = (JSON.parse(readFileSync(join(root, 'areas.json'), 'utf8')) as Area[]).map(a => {
  const url = `${origin}/app/a/${a.slug}`, q = qrcode(0, 'Q')
  q.addData(url)
  q.make()
  return `<section>${LIGHTER}<h1>Rauchen führt zu Gesprächen mit Fremden</h1>
<p class="big">Raucherbereich ${esc(a.slug.split('-').at(-1)!)}</p><p>${esc(a.where_de)}</p>${q.createSvgTag({ cellSize: 8, margin: 32, scalable: true })}
<p class="big">Hier einchecken / Check in here</p><p>${esc(url)}</p><small>Kippr, ein Satireprojekt des Robert Rauch-Instituts. Keine Behörde. Aufhören? 0800 8 31 31 31</small></section>`
})
writeFileSync(join(root, 'deploy/qr-sheet.html'), `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kippr QR-Codes</title><style>
@font-face{font-family:Schibsted;src:url(../site/fonts/schibsted-grotesk.woff2);font-weight:400 900}
@page{size:A4;margin:12mm}body{margin:0;font:16pt/1.35 Schibsted,sans-serif}
section{padding:4mm 10mm;print-color-adjust:exact;-webkit-print-color-adjust:exact;height:270mm;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;text-align:center;justify-content:space-between;break-after:page}
section:last-child{break-after:auto}h1{font-size:32pt;font-weight:600;line-height:1.1;margin:0;text-wrap:balance}p{margin:0}.big{font-size:24pt;font-weight:600}svg{width:105mm;height:105mm}.lighter{width:auto;height:55mm;overflow:visible}small{font-size:11pt}
</style>${pages.join('\n')}</html>\n`)
console.log(`${pages.length} pages written to deploy/qr-sheet.html`)
