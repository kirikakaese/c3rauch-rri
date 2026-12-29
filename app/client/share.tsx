// Turns the Wrapped into a picture. It is drawn on the phone and leaves it only when shared.
import { useEffect, useState } from 'preact/hooks'
import skyline from './40c3/Pattern0.svg?raw'
import logo from './40c3/40C3_Logo_A.svg?raw'
import { lighterDefs, lighterShapes } from '../shared/lighter.ts'
import { useUi } from './app.ts'
import { lang, t } from './i18n.ts'
import { designOf } from './ui.tsx'

const W = 1080, H = 1350, BG = '#031202', TEXT = '#dfeed5', BARS = ['#75b54b', '#13aea3', '#f28931', '#eb5d9d', '#999fcd']
const image = async (svg: string) => {
  const i = new Image()
  i.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  await i.decode()
  return i
}

/** A number or a name, and what it is. Empty ones are left out. */
export type Fact = [string | number | null, string]
type Picture = { title: string; sub: string; lighter: { handle: string; lighter?: string }; facts: Fact[] }

async function draw(p: Picture) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!
  canvas.width = W; canvas.height = H
  const [lighter, mark, street] = await Promise.all([
    image(`<svg xmlns="http://www.w3.org/2000/svg" width="414" height="870" viewBox="-19 -50 138 290"><defs>${lighterDefs()}</defs>${lighterShapes(designOf(p.lighter), .6, true)}</svg>`),
    image(logo.replace('<svg', '<svg width="271" height="354"').replaceAll('currentColor', BG)),
    image(skyline.replace('<svg', '<svg width="1286" height="480"').replaceAll('currentColor', '#1f4a1b')),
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
  text(p.title, 95, 215, 140, 720, BG)
  text(p.sub, 98, 285, 52, 720, BG)
  // Night on the street, like Home.
  const night = c.createLinearGradient(0, 370, 0, 1220)
  night.addColorStop(0, BG)
  night.addColorStop(1, '#14361a')
  c.fillStyle = night
  c.fillRect(60, 370, 390, 850)
  c.drawImage(street, 300, 0, 390, 480, 60, 728, 390, 480)
  c.fillStyle = BARS[2]!
  c.fillRect(60, 1208, 390, 12)
  c.drawImage(lighter, 65, 408, 380, 800)
  const facts = p.facts.filter(([v]) => v).slice(0, 4)
  const gap = 24, h = facts.length ? (850 - gap * (facts.length - 1)) / Math.max(facts.length, 2) : 0
  facts.forEach(([v, label], i) => {
    const y = 370 + i * (h + gap)
    c.fillStyle = BARS[i + 1]!
    c.fillRect(480, y, 540, h)
    text(v!.toLocaleString(lang), 510, y + h * .58, typeof v === 'number' ? 150 : 96, 480, BG)
    text(label, 512, y + h * .86, 46, 480, BG)
  })
  text('robert-rauch-institut.de', 60, 1290, 32, 960, TEXT, 'Hack')
  return canvas
}

/** `extra` is only on the picture if the person says so. */
export function SharePicture({ extra, file, ...p }: Picture & { extra?: Fact; file: string }) {
  const { run } = useUi()
  const [count, setCount] = useState(false), [pic, setPic] = useState<{ url: string; file: File } | null>(null)
  // Ready before the tap: iPhones only share right after one.
  useEffect(() => {
    let stale = false
    void run(async () => {
      const canvas = await draw(count && extra ? { ...p, facts: [...p.facts.slice(0, 2), extra, ...p.facts.slice(2)] } : p), blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok))
      if (!stale && blob) setPic({ url: canvas.toDataURL(), file: new File([blob], file + '.png', { type: 'image/png' }) })
    })
    return () => { stale = true }
  }, [count])
  const can = pic && navigator.canShare?.({ files: [pic.file] })
  return <section class="share"><h2>{t('share_title')}</h2>
    {pic && <img src={pic.url} width={W} height={H} alt={t('share_alt')} />}
    {extra && <label class="check"><input type="checkbox" checked={count} onChange={e => setCount(e.currentTarget.checked)} /><span>{t('share_smokes')}</span></label>}
    <div class="stack">{can && <button class="primary" onClick={() => navigator.share({ files: [pic.file] }).catch(() => {})}>{t('share_do')}</button>}
      {pic && <a class={can ? 'button' : 'button primary'} href={pic.url} download={file + '.png'}>{t('share_save')}</a>}</div>
    <p class="hint">{t('share_hint')}</p></section>
}
