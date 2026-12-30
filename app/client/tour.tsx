import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from './i18n.ts'
import { Kiek } from './pages.tsx'

const STEPS = [['', 'tour_0'], ['.now-bar', 'tour_1'], ['.now-bar .tab', 'tour_2'], ['.street', 'tour_3'], ['nav .to-areas', 'tour_4'], ['nav .to-me', 'tour_5']] as const
type Spot = { x: number; y: number; w: number; h: number }

/** Kiek says hello and shows around: everything dark but one thing, Kiek looks out from behind it and talks. */
export function Tour({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), bubble = useRef<HTMLDivElement>(null), id = useId(), [i, setI] = useState(0), [at, setAt] = useState<Spot | null>(null), [sel, key] = STEPS[i]!, last = i === STEPS.length - 1
  useEffect(() => { ref.current!.showModal() }, [])
  useLayoutEffect(() => {
    const target = sel ? document.querySelector(sel) : null
    const look = () => {
      if (!sel) return setAt({ x: innerWidth / 2, y: innerHeight * .65, w: 0, h: 0 })
      const r = target?.getBoundingClientRect()
      if (!r) return
      const pad = 6, x = Math.max(3, r.x - pad), y = Math.max(3, r.y - pad)
      setAt({ x, y, w: Math.min(innerWidth - 3, r.right + pad) - x, h: Math.min(innerHeight - 3, r.bottom + pad) - y })
    }
    target?.scrollIntoView({ block: 'nearest' })
    look()
    const watch = new ResizeObserver(look)
    watch.observe(document.documentElement)
    if (target) watch.observe(target)
    addEventListener('resize', look)
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) bubble.current?.animate([{ transform: 'scale(0)' }, {}], { duration: 250, delay: 450, fill: 'backwards', easing: 'ease-out' })
    return () => { watch.disconnect(); removeEventListener('resize', look) }
  }, [sel])
  const width = Math.min(340, innerWidth - 32), mid = at ? at.x + at.w / 2 : 0, x = Math.min(Math.max(16, mid - width / 2), innerWidth - width - 16)
  const above = at ? at.y > innerHeight - at.y - at.h : false
  const beyond = at ? above ? innerHeight - at.y : at.y + at.h : 0, size = sel ? 128 : 220, peek = size * .67
  // Too little room next to a big thing: the bubble keeps to the bottom of the screen, and Kiek looks over it.
  const tight = !!at && (above ? at.y : innerHeight - at.y - at.h) < 310
  return <dialog ref={ref} class="tour" aria-labelledby={id} onClose={onClose}>
    {at && <><i class={sel ? 'hole' : 'hole floor'} style={{ left: at.x + 'px', top: at.y + 'px', width: at.w + 'px', height: at.h + 'px' }} />
      {!tight && <div key={i} class={above ? 'kiek' : 'kiek down'} aria-hidden="true" style={{ left: Math.min(Math.max(16, mid - size / 2), innerWidth - size - 16) + 'px', width: size + 'px', height: peek + 'px', [above ? 'bottom' : 'top']: beyond + 'px' }}><i class="eyes"><Kiek /></i></div>}
      <div ref={bubble} class={tight ? 'bubble tight' : above ? 'bubble above' : 'bubble'} aria-live="polite" style={{ left: x + 'px', width: width + 'px', top: above || tight ? 'auto' : beyond + peek + 18 + 'px', bottom: tight ? '1rem' : above ? beyond + peek + 18 + 'px' : 'auto', '--tail': Math.min(Math.max(64, mid - x - 13), width - 90) + 'px' }}>
        {tight && <div class="kiek" aria-hidden="true"><i class="eyes"><Kiek /></i></div>}
        <h2 id={id}>{t(key)}</h2><p>{t(`${key}_text`)}</p>
        <div>{i > 0 && <span role="img" aria-label={`${i}/${STEPS.length - 1}`}>{STEPS.slice(1).map((_, k) => <i class={k < i ? 'on' : ''} />)}</span>}
          {!last && <button class="plain" onClick={() => ref.current!.close()}>{t(i ? 'tour_skip' : 'tour_no')}</button>}
          <button class="primary" autofocus onClick={() => last ? ref.current!.close() : setI(i + 1)}>{t(last ? 'tour_done' : i ? 'tour_next' : 'tour_go')}</button></div>
      </div></>}
  </dialog>
}
