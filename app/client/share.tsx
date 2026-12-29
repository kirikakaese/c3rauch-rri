// Turns the Wrapped into a picture. It is drawn on the phone and leaves it only when shared.
import { useEffect, useState } from 'preact/hooks'
import logo from './40c3/40C3_Logo_A.svg?raw'
import { lighterDefs, lighterShapes } from '../shared/lighter.ts'
import type { Profile, Wrapped } from '../shared/model.ts'
import { useUi } from './app.ts'
import { t } from './i18n.ts'
import { designOf, placeOf } from './ui.tsx'

const W = 1080, H = 1350, BG = '#031202', TEXT = '#dfeed5', BARS = ['#75b54b', '#13aea3', '#f28931', '#eb5d9d', '#999fcd']
const image = async (svg: string) => {
  const i = new Image()
  i.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  await i.decode()
  return i
}

async function draw(me: Profile, w: Wrapped, smoked: number | null) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!
  canvas.width = W; canvas.height = H
  const [lighter, mark] = await Promise.all([
    image(`<svg xmlns="http://www.w3.org/2000/svg" width="414" height="870" viewBox="-19 -50 138 290"><defs>${lighterDefs()}</defs>${lighterShapes(designOf(me), .6, true)}</svg>`),
    image(logo.replace('<svg', '<svg width="271" height="354"').replaceAll('currentColor', BG)),
    document.fonts.load('90px Jersey'), document.fonts.load('700 30px Hack'),
  ])
  const text = (s: string, x: number, y: number, size: number, width: number, color = TEXT, font = 'Jersey') => {
    c.font = `${size}px ${font}`
    while (size > 16 && c.measureText(s).width > width) c.font = `${size -= 2}px ${font}`
    c.fillStyle = color
    c.fillText(s, x, y)
  }
  c.fillStyle = BG
  c.fillRect(0, 0, W, H)
  BARS.forEach((color, i) => { c.fillStyle = color; c.fillRect(i * W / 5, 0, W / 5, 24); c.fillRect((4 - i) * W / 5, H - 24, W / 5, 24) })
  c.fillStyle = BARS[0]!
  c.fillRect(60, 84, 960, 250)
  c.drawImage(mark, 850, 114, 145, 189)
  text(me.handle, 95, 215, 140, 720, BG)
  text(t('share_was'), 98, 285, 52, 720, BG)
  c.strokeStyle = BARS[0]!
  c.lineWidth = 6
  c.strokeRect(63, 373, 384, 844)
  c.drawImage(lighter, 65, 395, 380, 800)
  const facts = ([[w.checkins, t('w_checkins')], [w.spot && placeOf(w.spot.area), t('w_spot')], [w.met, t('share_met')], [smoked, t('w_smoked')], [w.coming, t('w_coming')], [w.meets, t('plans')]] as [string | number | null, string][]).filter(([v]) => v).slice(0, 4)
  const gap = 24, h = facts.length ? (850 - gap * (facts.length - 1)) / Math.max(facts.length, 2) : 0
  facts.forEach(([v, label], i) => {
    const y = 370 + i * (h + gap)
    c.fillStyle = BARS[i + 1]!
    c.fillRect(480, y, 540, h)
    text(String(v), 510, y + h * .58, typeof v === 'number' ? 150 : 96, 480, BG)
    text(label, 512, y + h * .86, 46, 480, BG)
  })
  text('robert-rauch-institut.de', 60, 1290, 32, 960, TEXT, 'Hack')
  return canvas
}

export function SharePicture({ me, w }: { me: Profile; w: Wrapped }) {
  const { run } = useUi(), smoked = w.days.reduce((n, d) => n + d.n, 0)
  const [count, setCount] = useState(false), [pic, setPic] = useState<{ url: string; file: File } | null>(null)
  // Ready before the tap: iPhones only share right after one.
  useEffect(() => {
    let stale = false
    void run(async () => {
      const canvas = await draw(me, w, count ? smoked : null), blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok))
      if (!stale && blob) setPic({ url: canvas.toDataURL(), file: new File([blob], 'kippr-40c3.png', { type: 'image/png' }) })
    })
    return () => { stale = true }
  }, [count])
  const can = pic && navigator.canShare?.({ files: [pic.file] })
  return <section class="share"><h2>{t('share_title')}</h2>
    {pic && <img src={pic.url} width={W} height={H} alt={t('share_alt')} />}
    {smoked > 0 && <label class="check"><input type="checkbox" checked={count} onChange={e => setCount(e.currentTarget.checked)} /><span>{t('share_smokes')}</span></label>}
    <div class="stack">{can && <button class="primary" onClick={() => navigator.share({ files: [pic.file] }).catch(() => {})}>{t('share_do')}</button>}
      {pic && <a class={can ? 'button' : 'button primary'} href={pic.url} download="kippr-40c3.png">{t('share_save')}</a>}</div>
    <p class="hint">{t('share_hint')}</p></section>
}
