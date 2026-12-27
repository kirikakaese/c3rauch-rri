// Writes deploy/qr-sheet.html: one A4 page per smoking area, for printing.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'
import type { Area } from '../shared/model.ts'

const root = join(import.meta.dirname, '../..')
const origin = process.env.KIPPR_ORIGIN ?? 'https://robert-rauch-institut.de'
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const pages = (JSON.parse(readFileSync(join(root, 'areas.json'), 'utf8')) as Area[]).map(a => {
  const url = `${origin}/app/a/${a.slug}`, q = qrcode(0, 'Q')
  q.addData(url)
  q.make()
  return `<section><h1>Rauchen führt zu Gesprächen mit Fremden.</h1>
<p class="big">${esc(a.name_de)}</p><p>${esc(a.where_de)}</p>${q.createSvgTag({ cellSize: 8, margin: 32, scalable: true })}
<p class="big">Hier einchecken / Check in here</p><p>${esc(url)}</p><small>Kippr, ein Satireprojekt des Robert Rauch-Instituts. Keine Behörde. Aufhören? 0800 8 31 31 31</small></section>`
})
writeFileSync(join(root, 'deploy/qr-sheet.html'), `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kippr QR-Codes</title><style>
@page{size:A4;margin:12mm}body{margin:0;font:16pt/1.35 Helvetica,Arial,sans-serif}
section{border:7mm solid #000;padding:10mm;height:270mm;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;text-align:center;justify-content:space-between;break-after:page}
section:last-child{break-after:auto}h1{font-size:32pt;line-height:1.1;margin:0}p{margin:0}.big{font-size:24pt;font-weight:700}svg{width:105mm;height:105mm}small{font-size:11pt}
</style>${pages.join('\n')}</html>\n`)
console.log(`${pages.length} pages written to deploy/qr-sheet.html`)
