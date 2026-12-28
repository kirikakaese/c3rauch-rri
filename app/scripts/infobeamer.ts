// Writes deploy/infobeamer.html: one 1920x1080 slide for the screens at the venue, in the 40C3 design.
// Open it in a browser at that size and take a screenshot to get deploy/infobeamer.jpg.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'
import { lighterDefs, lighterShapes } from '../shared/lighter.ts'

const root = join(import.meta.dirname, '../..')
const origin = process.env.KIPPR_ORIGIN ?? 'https://robert-rauch-institut.de'
const art = (name: string) => `<i class="art">${readFileSync(join(root, 'app/client/40c3', name + '.svg'), 'utf8')}</i>`
const q = qrcode(0, 'Q')
q.addData(origin + '/app/')
q.make()
const lighter = `<svg class="lighter" viewBox="0 -50 100 290"><defs>${lighterDefs(['orange'])}</defs>${lighterShapes({ color: 'orange', cap: 'steel', art: 'bolt' }, .85, true)}</svg>`
const points = [['Sieh, wer gerade draußen steht', 'See who is outside right now'], ['Alarm an deine Gruppe', 'Ring your group'], ['Kein GPS, keine Werbung', 'No GPS, no ads']]

writeFileSync(join(root, 'deploy/infobeamer.html'), `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kippr, Infobeamer</title><style>
@font-face{font-family:Jersey;src:url(../app/client/40c3/jersey-10.woff2)}
@font-face{font-family:Hack;src:url(../app/client/40c3/hack-regular.woff2)}
@font-face{font-family:Hack;src:url(../app/client/40c3/hack-bold.woff2);font-weight:700}
*{box-sizing:border-box;margin:0}
body{width:1920px;height:1080px;overflow:hidden;background:#031202;color:#dfeed5;font:34px/1.35 Hack,monospace;padding:70px 90px;display:grid;grid-template:940px/1fr 540px;gap:90px;--key:#75b54b;--hot:#f28931}
.art{display:block;color:var(--key)}.art svg{display:block;width:100%}
main{display:flex;flex-direction:column;min-width:0}
.tag{align-self:flex-start;background:var(--hot);color:#031202;font:76px/1 Jersey;padding:2px 24px 10px}
h1{font:400 160px/.86 Jersey;white-space:nowrap;color:var(--key);text-transform:uppercase;margin-top:22px}
h1+p{font:56px/1 Jersey;margin-top:16px}
ul{list-style:none;padding:0;margin-top:34px;display:grid;gap:16px}
li{border-left:12px solid var(--key);padding-left:28px;font-weight:700}li span{display:block;font-weight:400;font-size:26px;line-height:1.2;color:#b4c8aa}
footer{margin-top:auto;display:flex;align-items:flex-end;gap:30px}
footer .art{width:110px;flex:none}footer b{font:66px/.9 Jersey;color:var(--key)}footer small{display:block;font-size:19px;white-space:nowrap;color:#7eae83;margin-top:10px}
aside{display:flex;flex-direction:column;gap:30px;min-height:0}
.frame{border:8px solid var(--key)}.frame b{display:block;font:400 68px/1 Jersey;color:var(--key);text-transform:uppercase;padding:6px 22px 14px;border-bottom:8px solid var(--key)}
.frame>svg{display:block;width:100%;height:auto}
.row{flex:1;display:flex;gap:30px;min-height:0}
.citizen{flex:1;border:8px solid #dfeed5;display:flex;justify-content:center;align-items:flex-end;overflow:hidden;padding-top:14px}
.lighter{height:100%;overflow:visible}
.deco{width:74px;display:flex;flex-direction:column;justify-content:space-between}
</style>
<main><p class="tag">Kippr</p><h1>Nie wieder allein<br>rauchen_</h1><p>Never smoke alone again.</p>
<ul>${points.map(([de, en]) => `<li>${de}<span>${en}</span></li>`).join('')}</ul>
<footer>${art('Lines3')}<div><b>${origin.replace(/^https?:\/\//, '')}/app</b><small>Ein Satireprojekt des Robert Rauch-Instituts. Keine Behörde. Aufhören? 0800 8 31 31 31</small></div></footer></main>
<aside><div class="frame"><b>Scan &amp; check in_</b>${q.createSvgTag({ cellSize: 8, margin: 24, scalable: true }).replace('fill="white"', 'fill="#dfeed5"').replace('fill="black"', 'fill="#031202"')}</div>
<div class="row"><div class="citizen">${lighter}</div><div class="deco">${art('Square1')}${art('Star')}${art('Icon_Swirl')}</div></div></aside>
</html>
`)

// The same ad small, for Pixelflut walls: flat colours only, so every pixel can be sent as it is. Screenshot at 440x140.
const small = qrcode(0, 'M')
small.addData(origin + '/app/')
small.make()
writeFileSync(join(root, 'deploy/pixelflut.html'), `<!doctype html><html lang="de"><meta charset="utf-8"><title>Kippr, Pixelflut</title><style>
@font-face{font-family:Jersey;src:url(../app/client/40c3/jersey-10.woff2)}
*{box-sizing:border-box;margin:0}
body{width:440px;height:140px;overflow:hidden;background:#031202;border:4px solid #75b54b;padding:8px 12px;display:flex;justify-content:space-between;font-family:Jersey;color:#75b54b}
b{display:inline-block;background:#f28931;color:#031202;font:400 20px/1 Jersey;padding:0 6px 2px}
h1{font:400 40px/.8 Jersey;text-transform:uppercase;margin-top:5px}
p{font:20px/1 Jersey;color:#dfeed5;margin-top:5px}
svg{display:block;width:${(small.getModuleCount() + 4) * 3}px;height:auto;flex:none;align-self:center;shape-rendering:crispEdges}
</style><main><b>Kippr</b><h1>Nie wieder allein rauchen_</h1><p>${origin.replace(/^https?:\/\//, '')}/app</p></main>
${small.createSvgTag({ cellSize: 3, margin: 6, scalable: true }).replace('fill="white"', 'fill="#dfeed5"').replace('fill="black"', 'fill="#031202"')}
</html>
`)
console.log('written to deploy/infobeamer.html and deploy/pixelflut.html')
